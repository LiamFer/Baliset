package com.baliset.audio;

import com.baliset.common.ApiException;
import com.baliset.song.Song;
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
            enqueueJob(asset, userId, youtubeUrl);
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
                enqueueJob(asset, userId, youtubeUrl);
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
        enqueueJob(asset, userId, song.getYoutubeUrl());
        return songRepository.save(song);
    }

    @Transactional(readOnly = true)
    public AudioDtos.StemsResponse getSongStems(Song song) {
        AudioAsset asset = song.getAudioAsset();
        if (asset == null) {
            return new AudioDtos.StemsResponse(song.getId(), song.getYoutubeId(), "NONE", demucsModel, song.getBpm(), song.getDurationSec(), Map.of(), null);
        }
        Map<String, String> urls = asset.getStatus() == AudioAsset.Status.READY
                ? minioStorageService.presignStems(asset.getStemsJson())
                : Map.of();
        return new AudioDtos.StemsResponse(
                song.getId(),
                asset.getYoutubeId(),
                asset.getStatus().name(),
                asset.getModelName(),
                asset.getBpm(),
                asset.getDurationSec(),
                urls,
                asset.getErrorMessage()
        );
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
    public void markJobCompleted(UUID jobId, AudioDtos.CompleteWebhookRequest req) {
        AudioJob job = jobRepository.findWithAssetById(jobId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Job de áudio não encontrado."));

        job.setStatus(AudioJob.Status.SUCCEEDED);
        job.setFinishedAt(Instant.now());
        job.setErrorMessage(null);
        jobRepository.save(job);

        AudioAsset asset = job.getAsset();
        asset.setStatus(AudioAsset.Status.READY);
        asset.setBpm(req.bpm());
        asset.setDurationSec(req.durationSec());
        asset.setStemsJson(new HashMap<>(req.stems()));
        asset.setErrorMessage(null);
        assetRepository.save(asset);

        List<Song> linked = songRepository.findAllByAudioAssetId(asset.getId());
        for (Song song : linked) {
            if (req.bpm() != null && req.bpm() >= 30 && req.bpm() <= 300) {
                song.setBpm(req.bpm());
            }
            if (req.durationSec() != null && req.durationSec() >= 10) {
                song.setDurationSec(req.durationSec());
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
                            song.getBpm(),
                            song.getDurationSec(),
                            null
                    )
            );
        }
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
                            song.getBpm(),
                            song.getDurationSec(),
                            asset.getErrorMessage()
                    )
            );
        }
    }

    private void enqueueJob(AudioAsset asset, UUID userId, String youtubeUrl) {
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
                asset.getModelName()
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
