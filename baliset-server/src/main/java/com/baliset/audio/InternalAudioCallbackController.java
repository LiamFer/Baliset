package com.baliset.audio;

import com.baliset.common.ApiException;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;

@RestController
@RequestMapping("/internal/audio-jobs")
@RequiredArgsConstructor
public class InternalAudioCallbackController {

    private final AudioJobService audioJobService;

    @Value("${baliset.audio.internal-secret}")
    private String internalSecret;

    @GetMapping("/{jobId}/lyrics")
    public AudioDtos.JobLyricsContextResponse getLyricsContext(
            @PathVariable UUID jobId,
            @RequestHeader(value = "X-Baliset-Timestamp", required = false) String timestamp,
            @RequestHeader(value = "X-Baliset-Signature", required = false) String signature
    ) {
        verifySignature(jobId, timestamp, signature);
        return audioJobService.getJobLyricsContext(jobId);
    }

    @PostMapping("/{jobId}/started")
    public ResponseEntity<Void> started(
            @PathVariable UUID jobId,
            @RequestHeader(value = "X-Baliset-Timestamp", required = false) String timestamp,
            @RequestHeader(value = "X-Baliset-Signature", required = false) String signature
    ) {
        verifySignature(jobId, timestamp, signature);
        audioJobService.markJobStarted(jobId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{jobId}/preview")
    public ResponseEntity<Void> previewReady(
            @PathVariable UUID jobId,
            @RequestHeader(value = "X-Baliset-Timestamp", required = false) String timestamp,
            @RequestHeader(value = "X-Baliset-Signature", required = false) String signature,
            @Valid @RequestBody AudioDtos.PreviewWebhookRequest req
    ) {
        verifySignature(jobId, timestamp, signature);
        audioJobService.markPreviewReady(jobId, req);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{jobId}/complete")
    public ResponseEntity<Void> complete(
            @PathVariable UUID jobId,
            @RequestHeader(value = "X-Baliset-Timestamp", required = false) String timestamp,
            @RequestHeader(value = "X-Baliset-Signature", required = false) String signature,
            @Valid @RequestBody AudioDtos.CompleteWebhookRequest req
    ) {
        verifySignature(jobId, timestamp, signature);
        audioJobService.markJobCompleted(jobId, req);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{jobId}/fail")
    public ResponseEntity<Void> fail(
            @PathVariable UUID jobId,
            @RequestHeader(value = "X-Baliset-Timestamp", required = false) String timestamp,
            @RequestHeader(value = "X-Baliset-Signature", required = false) String signature,
            @Valid @RequestBody AudioDtos.FailWebhookRequest req
    ) {
        verifySignature(jobId, timestamp, signature);
        audioJobService.markJobFailed(jobId, req);
        return ResponseEntity.noContent().build();
    }

    private void verifySignature(UUID jobId, String timestamp, String signature) {
        if (timestamp == null || timestamp.isBlank() || signature == null || signature.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Assinatura interna ausente.");
        }
        try {
            long ts = Long.parseLong(timestamp.trim());
            long now = Instant.now().getEpochSecond();
            if (Math.abs(now - ts) > 300) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Assinatura expirada.");
            }
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(internalSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] expected = mac.doFinal((ts + "." + jobId).getBytes(StandardCharsets.UTF_8));
            byte[] provided = HexFormat.of().parseHex(signature.trim().toLowerCase());
            if (!MessageDigest.isEqual(expected, provided)) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Assinatura inválida.");
            }
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Falha ao validar assinatura interna.");
        }
    }
}
