package com.baliset.audio;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class AudioDtos {

    private AudioDtos() {}

    public record QueueJobPayload(
            UUID jobId,
            UUID assetId,
            String youtubeId,
            String youtubeUrl,
            String model,
            String title,
            String artist
    ) {}

    public record PreviewWebhookRequest(
            Integer bpm,
            Integer durationSec,
            @NotBlank(message = "Chave do áudio preview obrigatória.")
            String mixKey
    ) {}

    public record CompleteWebhookRequest(
            Integer bpm,
            Integer durationSec,
            @NotEmpty(message = "Stems obrigatórios na conclusão.")
            Map<String, String> stems,
            List<Map<String, Object>> alignedLines,
            String lyricsSource
    ) {}

    public record FailWebhookRequest(
            @NotBlank(message = "Mensagem de erro obrigatória.")
            String errorMessage
    ) {}

    public record JobLyricsContextResponse(
            UUID jobId,
            String title,
            String artist,
            Integer durationSec,
            List<Map<String, Object>> lines
    ) {}

    public record StemsResponse(
            UUID songId,
            String youtubeId,
            String status,
            String model,
            boolean hasPreview,
            Integer bpm,
            Integer durationSec,
            Map<String, String> stemUrls,
            String errorMessage
    ) {}

    public record AudioEventPayload(
            String type,
            UUID songId,
            UUID assetId,
            String youtubeId,
            String status,
            String model,
            boolean hasPreview,
            Integer bpm,
            Integer durationSec,
            String errorMessage,
            List<Map<String, Object>> alignedLines,
            String lyricsSource
    ) {}
}
