package com.baliset.practice;

import com.baliset.auth.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/practice")
@RequiredArgsConstructor
public class PracticeController {

    private final PracticeService practiceService;

    @PostMapping("/start")
    public PracticeDtos.PracticeSessionResponse start(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody PracticeDtos.StartPracticeRequest req
    ) {
        return practiceService.start(principal.id(), req.songId());
    }

    @PostMapping("/{sessionId}/ping")
    public PracticeDtos.PracticeSessionResponse ping(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID sessionId
    ) {
        return practiceService.ping(principal.id(), sessionId);
    }

    @PostMapping("/{sessionId}/stop")
    public PracticeDtos.PracticeSessionResponse stop(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID sessionId
    ) {
        return practiceService.stop(principal.id(), sessionId);
    }
}
