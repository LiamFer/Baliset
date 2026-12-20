package com.baliset.audio;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.Map;
import java.util.UUID;

public final class AudioDtos {

    private AudioDtos() {}

    public record QueueJobPayload(
            UUID jobId,
            UUID assetId,
            String youtubeId,
            String youtubeUrl,
            String model
    ) {}

    public record CompleteWebhookRequest(
            Integer bpm,
            Integer durationSec,
            @NotEmpty(message = "Stems obrigatórios na conclusão.")
            Map<String, String> stems
    ) {}

    public record FailWebhookRequest(
            @NotBlank(message = "Mensagem de erro obrigatória.")
            String errorMessage
    ) {}

    public record StemsResponse(
            UUID songId,
            String youtubeId,
            String status,
            String model,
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
            Integer bpm,
            Integer durationSec,
            String errorMessage
    ) {}
}
