package com.baliset.room;

import com.baliset.audio.AudioAsset;
import com.baliset.audio.MinioStorageService;
import com.baliset.audio.SseNotificationService;
import com.baliset.common.ApiException;
import com.baliset.song.Song;
import com.baliset.song.SongLyrics;
import com.baliset.song.SongRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Service
@RequiredArgsConstructor
public class RoomService {

    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final List<String> VOCALIST_COLORS = List.of("#F2A81D", "#5FD6FF", "#FF7854", "#8DE07A", "#D7A3FF");
    private static final SecureRandom RNG = new SecureRandom();

    private final SongRepository songRepository;
    private final SseNotificationService sseNotificationService;
    private final MinioStorageService minioStorageService;
    private final TransactionTemplate transactionTemplate;

    private final ConcurrentHashMap<UUID, Object> songLocks = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, RoomDtos.LiveStateDto> liveStates = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> liveStateEpochs = new ConcurrentHashMap<>();
    private final AtomicLong liveSeqGen = new AtomicLong(1L);

    @Transactional
    public RoomDtos.ShareResponse ensureShareCode(UUID userId, UUID songId) {
        Song song = songRepository.findByIdAndUserId(songId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Música não encontrada."));
        if (song.getShareCode() == null || song.getShareCode().isBlank()) {
            String code = generateUniqueCode();
            song.setShareCode(code);
            songRepository.save(song);
        }
        return new RoomDtos.ShareResponse(song.getId(), song.getShareCode());
    }

    @Transactional(readOnly = true)
    public void pushLiveState(UUID userId, UUID songId, RoomDtos.LiveStateRequest req) {
        Song song = songRepository.findByIdAndUserId(songId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Música não encontrada."));
        if (song.getShareCode() == null || song.getShareCode().isBlank()) return;
        String code = song.getShareCode().trim().toUpperCase();
        RoomDtos.LiveStateDto dto = new RoomDtos.LiveStateDto(
                song.getId(),
                req.playing(),
                Math.max(0.0, req.time()),
                Math.max(0.25, Math.min(2.0, req.speed() > 0 ? req.speed() : 1.0)),
                liveSeqGen.incrementAndGet()
        );
        liveStates.put(code, dto);
        liveStateEpochs.put(code, System.currentTimeMillis());
        sseNotificationService.notifyRoom(code, "live-state", dto);
    }

    @Transactional(readOnly = true)
    public String getRoomPreviewObjectKey(String rawCode) {
        Song song = findByCodeOrThrow(rawCode);
        AudioAsset asset = song.getAudioAsset();
        if (asset == null || asset.getStemsJson() == null || !asset.getStemsJson().containsKey("mix")) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Preview MP3 ainda não disponível.");
        }
        return asset.getStemsJson().get("mix");
    }

    @Transactional(readOnly = true)
    public RoomDtos.LiveStateDto sendTransportCommand(String rawCode, RoomDtos.TransportCommandRequest req) {
        Song song = findByCodeOrThrow(rawCode);
        String code = song.getShareCode().trim().toUpperCase();
        long now = System.currentTimeMillis();
        RoomDtos.LiveStateDto prev = liveStates.get(code);
        Long prevEpoch = liveStateEpochs.get(code);

        double curTime = 0.0;
        double curSpeed = 1.0;
        boolean curPlaying = false;
        if (prev != null) {
            curSpeed = prev.speed();
            curPlaying = prev.playing();
            curTime = prev.time();
            if (curPlaying && prevEpoch != null) {
                curTime += Math.max(0.0, (now - prevEpoch) / 1000.0) * curSpeed;
            }
        }

        double maxDur = Math.max(1.0, song.getDurationSec());
        String action = req.action().trim().toUpperCase(Locale.ROOT);
        double nextTime = req.time() != null ? req.time() : curTime;
        double nextSpeed = req.speed() != null ? req.speed() : curSpeed;
        boolean nextPlaying = curPlaying;

        switch (action) {
            case "PLAY" -> nextPlaying = true;
            case "PAUSE" -> nextPlaying = false;
            case "TOGGLE" -> nextPlaying = !curPlaying;
            case "RESTART" -> {
                nextTime = 0.0;
                nextPlaying = true;
            }
            case "SEEK" -> {
                if (req.time() != null) nextTime = req.time();
            }
            case "SPEED" -> {
                if (req.speed() != null) nextSpeed = req.speed();
            }
            default -> throw new ApiException(HttpStatus.BAD_REQUEST, "Ação inválida: " + action);
        }

        nextTime = Math.max(0.0, Math.min(maxDur, nextTime));
        nextSpeed = Math.max(0.5, Math.min(2.0, nextSpeed));

        RoomDtos.LiveStateDto dto = new RoomDtos.LiveStateDto(song.getId(), nextPlaying, nextTime, nextSpeed, liveSeqGen.incrementAndGet());
        liveStates.put(code, dto);
        liveStateEpochs.put(code, now);
        sseNotificationService.notifyRoom(code, "live-state", dto);
        sseNotificationService.notifyUser(song.getUser().getId(), "live-command", dto);
        return dto;
    }

    @Transactional(readOnly = true)
    public RoomDtos.RoomSnapshotResponse getRoomSnapshot(String rawCode) {
        Song song = findByCodeOrThrow(rawCode);
        return toSnapshot(song);
    }

    public RoomDtos.RoomSnapshotResponse mutateLines(String rawCode, RoomDtos.LineMutationRequest req) {
        Song initial = findByCodeOrThrow(rawCode);
        Object lock = songLocks.computeIfAbsent(initial.getId(), k -> new Object());
        synchronized (lock) {
            RoomDtos.RoomSnapshotResponse snapshot = transactionTemplate.execute(status -> {
                Song song = findByCodeOrThrow(rawCode);
                SongLyrics lyr = ensureLyricsEntity(song);
                Set<String> targetLineIds = new HashSet<>(req.lineIds());
                Set<String> validVocIds = new HashSet<>();
                for (Map<String, Object> v : lyr.getVocalistsJson()) {
                    if (v.get("id") != null) validVocIds.add(String.valueOf(v.get("id")));
                }

                List<String> reqVocIds = new ArrayList<>();
                if (req.vocalistIds() != null) {
                    for (String vid : req.vocalistIds()) {
                        if (vid != null && validVocIds.contains(vid) && !reqVocIds.contains(vid)) {
                            reqVocIds.add(vid);
                        }
                    }
                }

                String action = req.action().trim().toUpperCase(Locale.ROOT);
                List<Map<String, Object>> updatedLines = new ArrayList<>(lyr.getLinesJson().size());
                for (Map<String, Object> orig : lyr.getLinesJson()) {
                    String lineId = orig.get("id") != null ? String.valueOf(orig.get("id")) : "";
                    if (!targetLineIds.contains(lineId)) {
                        updatedLines.add(orig);
                        continue;
                    }
                    Map<String, Object> copy = new LinkedHashMap<>(orig);
                    List<String> current = extractVocalistIds(orig);
                    List<String> next = new ArrayList<>(current);

                    switch (action) {
                        case "SET" -> next = new ArrayList<>(reqVocIds);
                        case "ADD" -> {
                            for (String vid : reqVocIds) {
                                if (!next.contains(vid)) next.add(vid);
                            }
                        }
                        case "REMOVE" -> next.removeAll(reqVocIds);
                        case "TOGGLE" -> {
                            if (reqVocIds.isEmpty()) {
                                next.clear();
                            } else {
                                boolean allPresent = next.containsAll(reqVocIds);
                                if (allPresent) {
                                    next.removeAll(reqVocIds);
                                } else {
                                    for (String vid : reqVocIds) {
                                        if (!next.contains(vid)) next.add(vid);
                                    }
                                }
                            }
                        }
                        default -> throw new ApiException(HttpStatus.BAD_REQUEST, "Ação inválida: " + action);
                    }

                    copy.put("vocalistIds", next);
                    copy.put("vocalistId", next.isEmpty() ? null : next.get(0));
                    updatedLines.add(copy);
                }

                lyr.setLinesJson(updatedLines);
                Song saved = songRepository.save(song);
                return toSnapshot(saved);
            });

            broadcastLyricsSync(initial.getUser().getId(), snapshot);
            return snapshot;
        }
    }

    public RoomDtos.RoomSnapshotResponse mutateVocalist(String rawCode, RoomDtos.VocalistMutationRequest req) {
        Song initial = findByCodeOrThrow(rawCode);
        Object lock = songLocks.computeIfAbsent(initial.getId(), k -> new Object());
        synchronized (lock) {
            RoomDtos.RoomSnapshotResponse snapshot = transactionTemplate.execute(status -> {
                Song song = findByCodeOrThrow(rawCode);
                SongLyrics lyr = ensureLyricsEntity(song);
                List<Map<String, Object>> vocalists = new ArrayList<>(lyr.getVocalistsJson());
                String action = req.action().trim().toUpperCase(Locale.ROOT);

                switch (action) {
                    case "ADD" -> {
                        if (vocalists.size() >= VOCALIST_COLORS.size()) {
                            throw new ApiException(HttpStatus.BAD_REQUEST, "Limite de vocalistas atingido.");
                        }
                        Set<String> usedColors = new HashSet<>();
                        for (Map<String, Object> v : vocalists) {
                            if (v.get("color") != null) usedColors.add(String.valueOf(v.get("color")));
                        }
                        String color = req.color();
                        if (color == null || color.isBlank()) {
                            color = VOCALIST_COLORS.stream()
                                    .filter(c -> !usedColors.contains(c))
                                    .findFirst()
                                    .orElse(VOCALIST_COLORS.get(vocalists.size() % VOCALIST_COLORS.size()));
                        }
                        String name = (req.name() != null && !req.name().isBlank())
                                ? req.name().trim()
                                : "Vocal " + (vocalists.size() + 1);
                        String id = "v-" + Long.toString(System.currentTimeMillis(), 36);
                        Map<String, Object> created = new LinkedHashMap<>();
                        created.put("id", id);
                        created.put("name", name.length() > 32 ? name.substring(0, 32) : name);
                        created.put("color", color);
                        vocalists.add(created);
                        lyr.setVocalistsJson(vocalists);
                    }
                    case "RENAME" -> {
                        if (req.vocalistId() == null || req.name() == null || req.name().isBlank()) {
                            throw new ApiException(HttpStatus.BAD_REQUEST, "Dados inválidos para renomear vocalista.");
                        }
                        String clean = req.name().trim();
                        if (clean.length() > 32) clean = clean.substring(0, 32);
                        for (int i = 0; i < vocalists.size(); i++) {
                            Map<String, Object> v = vocalists.get(i);
                            if (req.vocalistId().equals(String.valueOf(v.get("id")))) {
                                Map<String, Object> copy = new LinkedHashMap<>(v);
                                copy.put("name", clean);
                                vocalists.set(i, copy);
                            }
                        }
                        lyr.setVocalistsJson(vocalists);
                    }
                    case "REMOVE" -> {
                        if (req.vocalistId() == null || vocalists.size() <= 1) {
                            throw new ApiException(HttpStatus.BAD_REQUEST, "Mantenha ao menos um vocalista.");
                        }
                        vocalists.removeIf(v -> req.vocalistId().equals(String.valueOf(v.get("id"))));
                        lyr.setVocalistsJson(vocalists);
                        List<Map<String, Object>> cleanedLines = new ArrayList<>(lyr.getLinesJson().size());
                        for (Map<String, Object> ln : lyr.getLinesJson()) {
                            List<String> ids = extractVocalistIds(ln);
                            if (ids.remove(req.vocalistId())) {
                                Map<String, Object> copy = new LinkedHashMap<>(ln);
                                copy.put("vocalistIds", ids);
                                copy.put("vocalistId", ids.isEmpty() ? null : ids.get(0));
                                cleanedLines.add(copy);
                            } else {
                                cleanedLines.add(ln);
                            }
                        }
                        lyr.setLinesJson(cleanedLines);
                    }
                    default -> throw new ApiException(HttpStatus.BAD_REQUEST, "Ação inválida: " + action);
                }

                Song saved = songRepository.save(song);
                return toSnapshot(saved);
            });

            broadcastLyricsSync(initial.getUser().getId(), snapshot);
            return snapshot;
        }
    }

    private void broadcastLyricsSync(UUID ownerUserId, RoomDtos.RoomSnapshotResponse snapshot) {
        Map<String, Object> payload = Map.of(
                "songId", snapshot.songId(),
                "source", snapshot.source(),
                "isSynced", snapshot.isSynced(),
                "vocalists", snapshot.vocalists(),
                "lines", snapshot.lines()
        );
        sseNotificationService.notifyRoom(snapshot.shareCode(), "lyrics-updated", payload);
        sseNotificationService.notifyUser(ownerUserId, "lyrics-updated", payload);
    }

    private Song findByCodeOrThrow(String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Sala não encontrada.");
        }
        return songRepository.findByShareCodeIgnoreCase(rawCode.trim())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Sala de letra não encontrada ou expirada."));
    }

    private SongLyrics ensureLyricsEntity(Song song) {
        SongLyrics lyr = song.getLyrics();
        if (lyr == null) {
            lyr = SongLyrics.builder()
                    .song(song)
                    .source("LRCLIB")
                    .isSynced(false)
                    .vocalistsJson(new ArrayList<>())
                    .linesJson(new ArrayList<>())
                    .build();
            song.setLyrics(lyr);
        }
        return lyr;
    }

    private List<String> extractVocalistIds(Map<String, Object> line) {
        List<String> result = new ArrayList<>();
        Object rawIds = line.get("vocalistIds");
        if (rawIds instanceof List<?> list) {
            for (Object item : list) {
                if (item != null) {
                    String s = String.valueOf(item);
                    if (!s.isBlank() && !result.contains(s)) result.add(s);
                }
            }
        }
        if (result.isEmpty() && line.get("vocalistId") != null) {
            String legacy = String.valueOf(line.get("vocalistId"));
            if (!legacy.isBlank()) result.add(legacy);
        }
        return result;
    }

    private RoomDtos.RoomSnapshotResponse toSnapshot(Song song) {
        SongLyrics lyr = song.getLyrics();
        AudioAsset asset = song.getAudioAsset();
        boolean hasPreview = asset != null && asset.getStemsJson() != null && asset.getStemsJson().containsKey("mix");
        String previewUrl = null;
        if (hasPreview) {
            previewUrl = "/api/rooms/" + song.getShareCode().toUpperCase() + "/audio";
        }
        String code = song.getShareCode() != null ? song.getShareCode().toUpperCase() : "";
        RoomDtos.LiveStateDto curLive = liveStates.get(code);
        if (curLive != null && curLive.playing()) {
            Long ep = liveStateEpochs.get(code);
            if (ep != null) {
                double adv = curLive.time() + Math.max(0.0, (System.currentTimeMillis() - ep) / 1000.0) * curLive.speed();
                curLive = new RoomDtos.LiveStateDto(curLive.songId(), true, Math.min(song.getDurationSec(), adv), curLive.speed(), curLive.seq());
            }
        }
        return new RoomDtos.RoomSnapshotResponse(
                code,
                song.getId(),
                song.getTitle(),
                song.getArtist(),
                song.getBpm(),
                song.getDurationSec(),
                asset != null ? asset.getStatus().name() : "NONE",
                hasPreview,
                previewUrl,
                lyr != null ? lyr.getSource() : "LRCLIB",
                lyr != null && Boolean.TRUE.equals(lyr.getIsSynced()),
                lyr != null && lyr.getVocalistsJson() != null ? lyr.getVocalistsJson() : List.of(),
                lyr != null && lyr.getLinesJson() != null ? lyr.getLinesJson() : List.of(),
                curLive
        );
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder sb = new StringBuilder(6);
            for (int i = 0; i < 6; i++) {
                sb.append(CODE_ALPHABET.charAt(RNG.nextInt(CODE_ALPHABET.length())));
            }
            String candidate = sb.toString();
            if (songRepository.findByShareCodeIgnoreCase(candidate).isEmpty()) {
                return candidate;
            }
        }
        throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Não foi possível gerar código da sala.");
    }
}
