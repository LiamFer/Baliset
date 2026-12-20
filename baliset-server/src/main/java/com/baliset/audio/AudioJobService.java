package com.baliset.audio;

import com.baliset.common.ApiException;
import com.baliset.song.Song;
import com.baliset.song.SongLyrics;
import com.baliset.song.SongRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AudioJobService {

    private final AudioAssetRepository assetRepository;
    private final AudioJobRepository jobRepository;
    private final SongRepository songRepository;
    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final SseNotificationService sseNotificationService;
    private final MinioStorageService minioStorageService;

    @Value("${baliset.audio.queue-key}")
    private String queueKey;

    @Value("${baliset.audio.demucs-model}")
    private String demucsModel;

    @Transactional
    public void attachOrEnqueue(Song song, UUID userId) {
        String youtubeId = song.getYoutubeId();
        String youtubeUrl = song.getYoutubeUrl();
        if (youtubeId == null || youtubeId.isBlank() || youtubeUrl == null || youtubeUrl.isBlank()) {
            return;
        }

        AudioAsset asset = assetRepository.findByYoutubeId(youtubeId).orElse(null);
        if (asset == null) {
            asset = assetRepository.save(AudioAsset.builder()
                    .youtubeId(youtubeId)
                    .status(AudioAsset.Status.PENDING)
                    .modelName(demucsModel)
                    .build());
            song.setAudioAsset(asset);
            enqueueJob(asset, userId, youtubeUrl, song.getTitle(), song.getArtist());
            return;
        }

        song.setAudioAsset(asset);
        if (asset.getStatus() == AudioAsset.Status.READY) {
            if (asset.getBpm() != null && asset.getBpm() >= 30 && asset.getBpm() <= 300) {
                song.setBpm(asset.getBpm());
            }
            if (asset.getDurationSec() != null && asset.getDurationSec() >= 10) {
                song.setDurationSec(asset.getDurationSec());
            }
        } else {
            boolean stalePending = asset.getStatus() == AudioAsset.Status.PENDING
                    && asset.getUpdatedAt() != null
                    && asset.getUpdatedAt().isBefore(Instant.now().minusSeconds(60));
            boolean staleProcessing = asset.getStatus() == AudioAsset.Status.PROCESSING
                    && asset.getUpdatedAt() != null
                    && asset.getUpdatedAt().isBefore(Instant.now().minusSeconds(900));
            if (asset.getStatus() == AudioAsset.Status.FAILED || stalePending || staleProcessing) {
                asset.setStatus(AudioAsset.Status.PENDING);
                asset.setErrorMessage(null);
                asset.setUpdatedAt(Instant.now());
                assetRepository.save(asset);
                enqueueJob(asset, userId, youtubeUrl, song.getTitle(), song.getArtist());
            }
        }
    }

    @Transactional
    public Song forceReprocess(Song song, UUID userId) {
        if (song.getYoutubeId() == null || song.getYoutubeId().isBlank() || song.getYoutubeUrl() == null || song.getYoutubeUrl().isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Música sem link do YouTube configurado.");
        }
        AudioAsset asset = song.getAudioAsset();
        if (asset == null) {
            asset = assetRepository.findByYoutubeId(song.getYoutubeId()).orElseGet(() ->
                    assetRepository.save(AudioAsset.builder()
                            .youtubeId(song.getYoutubeId())
                            .status(AudioAsset.Status.PENDING)
                            .modelName(demucsModel)
                            .build())
            );
            song.setAudioAsset(asset);
        }
        if (asset.getStatus() == AudioAsset.Status.PROCESSING) {
            return song;
        }
        asset.setStatus(AudioAsset.Status.PENDING);
        asset.setErrorMessage(null);
        assetRepository.save(asset);
        enqueueJob(asset, userId, song.getYoutubeUrl(), song.getTitle(), song.getArtist());
        return songRepository.save(song);
    }

    @Transactional(readOnly = true)
    public AudioDtos.StemsResponse getSongStems(Song song) {
        AudioAsset asset = song.getAudioAsset();
        if (asset == null) {
            return new AudioDtos.StemsResponse(song.getId(), song.getYoutubeId(), "NONE", demucsModel, false, song.getBpm(), song.getDurationSec(), Map.of(), null);
        }
        boolean hasPreview = asset.getStemsJson() != null && asset.getStemsJson().containsKey("mix");
        Map<String, String> urls = (asset.getStatus() == AudioAsset.Status.READY || hasPreview)
                ? minioStorageService.presignStems(asset.getStemsJson())
                : Map.of();
        return new AudioDtos.StemsResponse(
                song.getId(),
                asset.getYoutubeId(),
                asset.getStatus().name(),
                asset.getModelName(),
                hasPreview,
                asset.getBpm(),
                asset.getDurationSec(),
                urls,
                asset.getErrorMessage()
        );
    }

    @Transactional(readOnly = true)
    public AudioDtos.JobLyricsContextResponse getJobLyricsContext(UUID jobId) {
        AudioJob job = jobRepository.findWithAssetById(jobId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Job de áudio não encontrado."));
        AudioAsset asset = job.getAsset();
        List<Song> linked = songRepository.findAllByAudioAssetId(asset.getId());
        if (linked.isEmpty()) {
            return new AudioDtos.JobLyricsContextResponse(jobId, null, null, asset.getDurationSec(), List.of());
        }
        UUID requesterId = job.getRequestedByUserId();
        Song song = linked.stream()
                .filter(s -> requesterId != null && s.getUser() != null && requesterId.equals(s.getUser().getId())
                        && s.getLyrics() != null && s.getLyrics().getLinesJson() != null && !s.getLyrics().getLinesJson().isEmpty())
                .findFirst()
                .or(() -> linked.stream()
                        .filter(s -> s.getLyrics() != null && s.getLyrics().getLinesJson() != null && !s.getLyrics().getLinesJson().isEmpty())
                        .findFirst())
                .or(() -> linked.stream()
                        .filter(s -> requesterId != null && s.getUser() != null && requesterId.equals(s.getUser().getId()))
                        .findFirst())
                .orElse(linked.get(0));
        SongLyrics lyr = song.getLyrics();
        List<Map<String, Object>> lines = lyr != null && lyr.getLinesJson() != null ? lyr.getLinesJson() : List.of();
        return new AudioDtos.JobLyricsContextResponse(jobId, song.getTitle(), song.getArtist(), song.getDurationSec(), lines);
    }

    @Transactional
    public void markJobStarted(UUID jobId) {
        AudioJob job = jobRepository.findWithAssetById(jobId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Job de áudio não encontrado."));
        job.setStatus(AudioJob.Status.PROCESSING);
        job.setAttempts(job.getAttempts() + 1);
        job.setStartedAt(Instant.now());
        jobRepository.save(job);

        AudioAsset asset = job.getAsset();
        asset.setStatus(AudioAsset.Status.PROCESSING);
        asset.setErrorMessage(null);
        assetRepository.save(asset);

        notifyLinkedSongs(asset, "audio-status", "AUDIO_PROCESSING");
    }

    @Transactional
    public void markPreviewReady(UUID jobId, AudioDtos.PreviewWebhookRequest req) {
        AudioJob job = jobRepository.findWithAssetById(jobId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Job de áudio não encontrado."));

        AudioAsset asset = job.getAsset();
        Map<String, String> stems = asset.getStemsJson() != null ? new HashMap<>(asset.getStemsJson()) : new HashMap<>();
        stems.put("mix", req.mixKey());
        asset.setStemsJson(stems);
        if (req.bpm() != null && req.bpm() >= 30 && req.bpm() <= 300) asset.setBpm(req.bpm());
        if (req.durationSec() != null && req.durationSec() >= 10) asset.setDurationSec(req.durationSec());
        asset.setUpdatedAt(Instant.now());
        assetRepository.save(asset);

        List<Song> linked = songRepository.findAllByAudioAssetId(asset.getId());
        for (Song song : linked) {
            if (req.bpm() != null && req.bpm() >= 30 && req.bpm() <= 300) song.setBpm(req.bpm());
            if (req.durationSec() != null && req.durationSec() >= 10) song.setDurationSec(req.durationSec());
            songRepository.save(song);
            sseNotificationService.notifyUser(
                    song.getUser().getId(),
                    "audio-preview",
                    new AudioDtos.AudioEventPayload(
                            "AUDIO_PREVIEW_READY",
                            song.getId(),
                            asset.getId(),
                            asset.getYoutubeId(),
                            asset.getStatus().name(),
                            asset.getModelName(),
                            true,
                            song.getBpm(),
                            song.getDurationSec(),
                            null,
                            null,
                            null
                    )
            );
        }
    }

    @Transactional
    public void markJobCompleted(UUID jobId, AudioDtos.CompleteWebhookRequest req) {
        AudioJob job = jobRepository.findWithAssetById(jobId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Job de áudio não encontrado."));

        job.setStatus(AudioJob.Status.SUCCEEDED);
        job.setFinishedAt(Instant.now());
        job.setErrorMessage(null);
        jobRepository.save(job);

        AudioAsset asset = job.getAsset();
        asset.setStatus(AudioAsset.Status.READY);
        if (req.bpm() != null) asset.setBpm(req.bpm());
        if (req.durationSec() != null) asset.setDurationSec(req.durationSec());
        Map<String, String> mergedStems = new HashMap<>();
        if (asset.getStemsJson() != null && asset.getStemsJson().containsKey("mix")) {
            mergedStems.put("mix", asset.getStemsJson().get("mix"));
        }
        mergedStems.putAll(req.stems());
        asset.setStemsJson(mergedStems);
        asset.setErrorMessage(null);
        assetRepository.save(asset);

        boolean hasAligned = req.alignedLines() != null && !req.alignedLines().isEmpty();
        boolean hasPreview = mergedStems.containsKey("mix");

        List<Song> linked = songRepository.findAllByAudioAssetId(asset.getId());
        for (Song song : linked) {
            if (req.bpm() != null && req.bpm() >= 30 && req.bpm() <= 300) {
                song.setBpm(req.bpm());
            }
            if (req.durationSec() != null && req.durationSec() >= 10) {
                song.setDurationSec(req.durationSec());
            }

            List<Map<String, Object>> finalLines = null;
            String lyricsSource = null;
            if (hasAligned) {
                SongLyrics lyr = song.getLyrics();
                if (lyr == null) {
                    lyr = SongLyrics.builder().song(song).build();
                    song.setLyrics(lyr);
                }
                finalLines = mergeVocalistTags(lyr.getLinesJson(), req.alignedLines());
                lyr.setLinesJson(finalLines);
                lyr.setIsSynced(true);
                if (req.lyricsSource() != null && !req.lyricsSource().isBlank()) {
                    lyr.setSource(req.lyricsSource());
                }
                lyricsSource = lyr.getSource();
            }

            songRepository.save(song);
            sseNotificationService.notifyUser(
                    song.getUser().getId(),
                    "audio-ready",
                    new AudioDtos.AudioEventPayload(
                            "AUDIO_READY",
                            song.getId(),
                            asset.getId(),
                            asset.getYoutubeId(),
                            asset.getStatus().name(),
                            asset.getModelName(),
                            hasPreview,
                            song.getBpm(),
                            song.getDurationSec(),
                            null,
                            finalLines,
                            lyricsSource
                    )
            );
            if (song.getShareCode() != null && hasAligned && song.getLyrics() != null) {
                sseNotificationService.notifyRoom(
                        song.getShareCode(),
                        "lyrics-updated",
                        Map.of(
                                "songId", song.getId(),
                                "source", song.getLyrics().getSource(),
                                "isSynced", Boolean.TRUE.equals(song.getLyrics().getIsSynced()),
                                "vocalists", song.getLyrics().getVocalistsJson(),
                                "lines", song.getLyrics().getLinesJson()
                        )
                );
            }
        }
    }

    private List<Map<String, Object>> mergeVocalistTags(List<Map<String, Object>> existing, List<Map<String, Object>> aligned) {
        if (existing == null || existing.isEmpty()) return aligned;
        List<Map<String, Object>> merged = new java.util.ArrayList<>(aligned.size());
        for (int i = 0; i < aligned.size(); i++) {
            Map<String, Object> item = new HashMap<>(aligned.get(i));
            if (i < existing.size() && existing.get(i) != null) {
                Map<String, Object> old = existing.get(i);
                Object oldIdsObj = old.get("vocalistIds");
                List<String> preservedIds = new java.util.ArrayList<>();
                if (oldIdsObj instanceof List<?> list) {
                    for (Object v : list) {
                        if (v != null && !String.valueOf(v).isBlank()) preservedIds.add(String.valueOf(v));
                    }
                }
                if (preservedIds.isEmpty() && old.get("vocalistId") != null && !String.valueOf(old.get("vocalistId")).isBlank()) {
                    preservedIds.add(String.valueOf(old.get("vocalistId")));
                }
                if (!preservedIds.isEmpty()) {
                    item.put("vocalistIds", preservedIds);
                    item.put("vocalistId", preservedIds.get(0));
                }
            }
            merged.add(item);
        }
        return merged;
    }

    @Transactional
    public void markJobFailed(UUID jobId, AudioDtos.FailWebhookRequest req) {
        AudioJob job = jobRepository.findWithAssetById(jobId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Job de áudio não encontrado."));

        String err = req.errorMessage().length() > 500
                ? req.errorMessage().substring(0, 500)
                : req.errorMessage();

        job.setStatus(AudioJob.Status.FAILED);
        job.setFinishedAt(Instant.now());
        job.setErrorMessage(err);
        jobRepository.save(job);

        AudioAsset asset = job.getAsset();
        asset.setStatus(AudioAsset.Status.FAILED);
        asset.setErrorMessage(err);
        assetRepository.save(asset);

        notifyLinkedSongs(asset, "audio-failed", "AUDIO_FAILED");
    }

    private void notifyLinkedSongs(AudioAsset asset, String sseEvent, String type) {
        boolean hasPreview = asset.getStemsJson() != null && asset.getStemsJson().containsKey("mix");
        List<Song> linked = songRepository.findAllByAudioAssetId(asset.getId());
        for (Song song : linked) {
            sseNotificationService.notifyUser(
                    song.getUser().getId(),
                    sseEvent,
                    new AudioDtos.AudioEventPayload(
                            type,
                            song.getId(),
                            asset.getId(),
                            asset.getYoutubeId(),
                            asset.getStatus().name(),
                            asset.getModelName(),
                            hasPreview,
                            song.getBpm(),
                            song.getDurationSec(),
                            asset.getErrorMessage(),
                            null,
                            null
                    )
            );
        }
    }

    private void enqueueJob(AudioAsset asset, UUID userId, String youtubeUrl, String title, String artist) {
        AudioJob job = jobRepository.save(AudioJob.builder()
                .asset(asset)
                .requestedByUserId(userId)
                .youtubeUrl(youtubeUrl)
                .status(AudioJob.Status.QUEUED)
                .build());

        AudioDtos.QueueJobPayload payload = new AudioDtos.QueueJobPayload(
                job.getId(),
                asset.getId(),
                asset.getYoutubeId(),
                youtubeUrl,
                asset.getModelName(),
                title,
                artist
        );

        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Erro ao serializar job de áudio.", ex);
        }

        // Publica no Redis apenas após commit no Postgres para o worker nunca ler job antes da transação existir
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    redisTemplate.opsForList().leftPush(queueKey, json);
                    log.info("Job {} (youtubeId={}) enfileirado em '{}'.", job.getId(), asset.getYoutubeId(), queueKey);
                }
            });
        } else {
            redisTemplate.opsForList().leftPush(queueKey, json);
        }
    }
}
