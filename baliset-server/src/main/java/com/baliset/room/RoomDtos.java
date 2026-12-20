package com.baliset.room;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class RoomDtos {

    private RoomDtos() {}

    public record ShareResponse(
            UUID songId,
            String shareCode
    ) {}

    public record LiveStateRequest(
            boolean playing,
            double time,
            double speed
    ) {}

    public record LiveStateDto(
            UUID songId,
            boolean playing,
            double time,
            double speed,
            long seq
    ) {}

    public record TransportCommandRequest(
            @NotBlank(message = "Ação de transporte obrigatória.")
            String action,
            Double time,
            Double speed
    ) {}

    public record RoomSnapshotResponse(
            String shareCode,
            UUID songId,
            String title,
            String artist,
            int bpm,
            int dur,
            String audioStatus,
            boolean hasPreview,
            String previewUrl,
            String source,
            boolean isSynced,
            List<Map<String, Object>> vocalists,
            List<Map<String, Object>> lines,
            LiveStateDto liveState
    ) {}

    public record LineMutationRequest(
            @NotBlank(message = "Ação obrigatória.")
            String action,
            @NotEmpty(message = "Informe ao menos uma linha.")
            List<String> lineIds,
            List<String> vocalistIds
    ) {}

    public record VocalistMutationRequest(
            @NotBlank(message = "Ação obrigatória.")
            String action,
            String vocalistId,
            String name,
            String color
    ) {}
}
