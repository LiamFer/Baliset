package com.baliset.practice;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public final class PracticeDtos {

    private PracticeDtos() {}

    public record StartPracticeRequest(
            @NotNull(message = "Informe o ID da música.")
            UUID songId
    ) {}

    public record PracticeSessionResponse(
            UUID sessionId,
            UUID songId,
            String status,
            int sessionCreditedSeconds,
            int songPracticedSeconds,
            double songMinutes,
            long songAgo
    ) {}
}
