package com.baliset.song;

import com.baliset.audio.AudioDtos;
import com.baliset.audio.AudioJobService;
import com.baliset.audio.SseNotificationService;
import com.baliset.auth.User;
import com.baliset.auth.UserRepository;
import com.baliset.common.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SongService {

    private static final List<Map<String, Object>> DEFAULT_VOCALISTS = List.of(
            Map.of("id", "v-1", "name", "Vocal 1", "color", "#F2A81D"),
            Map.of("id", "v-2", "name", "Vocal 2", "color", "#5FD6FF")
    );

    private final SongRepository songRepository;
    private final UserRepository userRepository;
    private final AudioJobService audioJobService;
    private final SseNotificationService sseNotificationService;

    @Transactional(readOnly = true)
    public List<SongDtos.SongResponse> listUserSongs(UUID userId) {
        return songRepository.findAllByUserIdOrderByCreatedAtAsc(userId).stream()
                .map(SongDtos.SongResponse::from)
                .toList();
    }

    @Transactional
    public SongDtos.SongResponse createSong(UUID userId, SongDtos.CreateSongRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Usuário não encontrado."));

        String title = req.title().trim();
        String artist = (req.artist() == null || req.artist().isBlank())
                ? "Artista não identificado"
                : req.artist().trim();

        Song song = Song.builder()
                .user(user)
                .title(title)
                .artist(artist)
                .tuning(req.tuning() == null || req.tuning().isBlank() ? "E Standard" : req.tuning().trim())
                .bpm(req.bpm() != null ? req.bpm() : 120)
                .durationSec(req.dur() != null ? req.dur() : 240)
                .morphology(req.morphology() == null || req.morphology().isBlank() ? "barchan" : req.morphology().trim())
                .posX(req.x())
                .posZ(req.z())
                .duneSeed(req.duneSeed())
                .youtubeUrl(trimOrNull(req.youtubeUrl()))
                .youtubeId(trimOrNull(req.youtubeId()))
                .build();

        List<Map<String, Object>> initialVocalists = (req.vocalists() != null && !req.vocalists().isEmpty())
                ? new ArrayList<>(req.vocalists())
                : new ArrayList<>(DEFAULT_VOCALISTS);

        SongLyrics lyrics = SongLyrics.builder()
                .song(song)
                .source("LRCLIB")
                .isSynced(false)
                .vocalistsJson(initialVocalists)
                .linesJson(new ArrayList<>())
                .build();
        song.setLyrics(lyrics);

        Song saved = songRepository.save(song);
        audioJobService.attachOrEnqueue(saved, userId);
        return SongDtos.SongResponse.from(saved);
    }

    @Transactional
    public SongDtos.SongResponse updateSong(UUID userId, UUID songId, SongDtos.UpdateSongRequest req) {
        Song song = findOwnedSong(userId, songId);

        if (req.title() != null && !req.title().isBlank()) song.setTitle(req.title().trim());
        if (req.artist() != null) {
            song.setArtist(req.artist().isBlank() ? "Artista não identificado" : req.artist().trim());
        }
        if (req.tuning() != null && !req.tuning().isBlank()) song.setTuning(req.tuning().trim());
        if (req.bpm() != null) song.setBpm(req.bpm());
        if (req.dur() != null) song.setDurationSec(req.dur());
        if (req.morphology() != null && !req.morphology().isBlank()) song.setMorphology(req.morphology().trim());
        if (req.x() != null) song.setPosX(req.x());
        if (req.z() != null) song.setPosZ(req.z());
        if (req.duneSeed() != null) song.setDuneSeed(req.duneSeed());
        if (req.youtubeUrl() != null) song.setYoutubeUrl(trimOrNull(req.youtubeUrl()));
        if (req.youtubeId() != null) song.setYoutubeId(trimOrNull(req.youtubeId()));

        Song saved = songRepository.save(song);
        if (req.youtubeId() != null || req.youtubeUrl() != null) {
            audioJobService.attachOrEnqueue(saved, userId);
        }
        return SongDtos.SongResponse.from(saved);
    }

    @Transactional
    public void deleteSong(UUID userId, UUID songId) {
        Song song = findOwnedSong(userId, songId);
        songRepository.delete(song);
    }

    @Transactional
    public SongDtos.SongResponse replacePassages(UUID userId, UUID songId, SongDtos.ReplacePassagesRequest req) {
        Song song = findOwnedSong(userId, songId);
        song.getPassages().clear();

        int idx = 0;
        for (SongDtos.PassageDto dto : req.passages()) {
            if (dto.b() <= dto.a()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Fim do trecho deve ser maior que o início.");
            }
            song.getPassages().add(Passage.builder()
                    .song(song)
                    .name(dto.n().trim())
                    .startSec(dto.a())
                    .endSec(dto.b())
                    .sortOrder(idx++)
                    .build());
        }

        Song saved = songRepository.save(song);
        if (saved.getShareCode() != null) {
            SongLyrics savedLyr = saved.getLyrics();
            Map<String, Object> evt = Map.of(
                    "songId", saved.getId(),
                    "source", savedLyr.getSource(),
                    "isSynced", Boolean.TRUE.equals(savedLyr.getIsSynced()),
                    "vocalists", savedLyr.getVocalistsJson(),
                    "lines", savedLyr.getLinesJson()
            );
            sseNotificationService.notifyRoom(saved.getShareCode(), "lyrics-updated", evt);
        }
        return SongDtos.SongResponse.from(saved);
    }

    @Transactional
    public SongDtos.SongResponse updateLyrics(UUID userId, UUID songId, SongDtos.LyricsUpdateRequest req) {
        Song song = findOwnedSong(userId, songId);
        SongLyrics lyr = song.getLyrics();
        if (lyr == null) {
            lyr = SongLyrics.builder()
                    .song(song)
                    .vocalistsJson(new ArrayList<>(DEFAULT_VOCALISTS))
                    .linesJson(new ArrayList<>())
                    .build();
            song.setLyrics(lyr);
        }

        if (req.source() != null && !req.source().isBlank()) lyr.setSource(req.source().trim());
        if (req.selectedMatchId() != null) lyr.setSelectedMatchId(req.selectedMatchId());
        if (req.isSynced() != null) lyr.setIsSynced(req.isSynced());
        if (req.vocalists() != null) lyr.setVocalistsJson(new ArrayList<>(req.vocalists()));
        if (req.lines() != null) lyr.setLinesJson(new ArrayList<>(req.lines()));

        Song saved = songRepository.save(song);
        if (saved.getShareCode() != null) {
            SongLyrics savedLyr = saved.getLyrics();
            Map<String, Object> evt = Map.of(
                    "songId", saved.getId(),
                    "source", savedLyr.getSource(),
                    "isSynced", Boolean.TRUE.equals(savedLyr.getIsSynced()),
                    "vocalists", savedLyr.getVocalistsJson(),
                    "lines", savedLyr.getLinesJson()
            );
            sseNotificationService.notifyRoom(saved.getShareCode(), "lyrics-updated", evt);
        }
        return SongDtos.SongResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public AudioDtos.StemsResponse getSongStems(UUID userId, UUID songId) {
        return audioJobService.getSongStems(findOwnedSong(userId, songId));
    }

    @Transactional
    public SongDtos.SongResponse reprocessAudio(UUID userId, UUID songId) {
        Song updated = audioJobService.forceReprocess(findOwnedSong(userId, songId), userId);
        return SongDtos.SongResponse.from(updated);
    }

    private Song findOwnedSong(UUID userId, UUID songId) {
        return songRepository.findByIdAndUserId(songId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Território musical não encontrado."));
    }

    private String trimOrNull(String val) {
        if (val == null || val.isBlank()) return null;
        return val.trim();
    }
}
