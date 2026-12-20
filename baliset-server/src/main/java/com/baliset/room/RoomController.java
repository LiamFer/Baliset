package com.baliset.room;

import com.baliset.audio.MinioStorageService;
import com.baliset.audio.SseNotificationService;
import com.baliset.auth.UserPrincipal;
import io.minio.StatObjectResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class RoomController {

    private final RoomService roomService;
    private final SseNotificationService sseNotificationService;
    private final MinioStorageService minioStorageService;

    @PostMapping("/api/songs/{songId}/share")
    public RoomDtos.ShareResponse shareSong(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId
    ) {
        return roomService.ensureShareCode(principal.id(), songId);
    }

    @PostMapping("/api/songs/{songId}/live-state")
    public ResponseEntity<Void> pushLiveState(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId,
            @RequestBody RoomDtos.LiveStateRequest req
    ) {
        roomService.pushLiveState(principal.id(), songId, req);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/rooms/{code}")
    public RoomDtos.RoomSnapshotResponse getRoom(@PathVariable String code) {
        return roomService.getRoomSnapshot(code);
    }

    @GetMapping(value = "/api/rooms/{code}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamRoom(@PathVariable String code) {
        RoomDtos.RoomSnapshotResponse snap = roomService.getRoomSnapshot(code);
        return sseNotificationService.subscribeRoom(snap.shareCode());
    }

    @PatchMapping("/api/rooms/{code}/lines")
    public RoomDtos.RoomSnapshotResponse mutateLines(
            @PathVariable String code,
            @Valid @RequestBody RoomDtos.LineMutationRequest req
    ) {
        return roomService.mutateLines(code, req);
    }

    @PostMapping("/api/rooms/{code}/vocalists")
    public RoomDtos.RoomSnapshotResponse mutateVocalists(
            @PathVariable String code,
            @Valid @RequestBody RoomDtos.VocalistMutationRequest req
    ) {
        return roomService.mutateVocalist(code, req);
    }

    @PostMapping("/api/rooms/{code}/transport")
    public RoomDtos.LiveStateDto transport(
            @PathVariable String code,
            @Valid @RequestBody RoomDtos.TransportCommandRequest req
    ) {
        return roomService.sendTransportCommand(code, req);
    }

    @GetMapping("/api/rooms/{code}/audio")
    public ResponseEntity<InputStreamResource> streamRoomAudio(
            @PathVariable String code,
            @RequestHeader(value = HttpHeaders.RANGE, required = false) String rangeHeader
    ) {
        String objectKey = roomService.getRoomPreviewObjectKey(code);
        StatObjectResponse stat = minioStorageService.statObject(objectKey);
        long total = stat.size();
        long start = 0;
        long end = total - 1;
        boolean partial = false;

        if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
            List<HttpRange> ranges = HttpRange.parseRanges(rangeHeader);
            if (!ranges.isEmpty()) {
                HttpRange r = ranges.get(0);
                start = r.getRangeStart(total);
                end = r.getRangeEnd(total);
                partial = true;
            }
        }
        long length = Math.max(0, end - start + 1);
        InputStreamResource body = new InputStreamResource(minioStorageService.getObjectRange(objectKey, start, length));
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.ACCEPT_RANGES, "bytes");
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setContentLength(length);
        if (partial) {
            headers.set(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + total);
            return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT).headers(headers).body(body);
        }
        return ResponseEntity.ok().headers(headers).body(body);
    }
}
