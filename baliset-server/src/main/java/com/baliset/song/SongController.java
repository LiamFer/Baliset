package com.baliset.song;

import com.baliset.audio.AudioDtos;
import com.baliset.auth.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/songs")
@RequiredArgsConstructor
public class SongController {

    private final SongService songService;

    @GetMapping
    public List<SongDtos.SongResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
        return songService.listUserSongs(principal.id());
    }

    @PostMapping
    public ResponseEntity<SongDtos.SongResponse> create(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody SongDtos.CreateSongRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(songService.createSong(principal.id(), req));
    }

    @PatchMapping("/{songId}")
    public SongDtos.SongResponse update(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId,
            @Valid @RequestBody SongDtos.UpdateSongRequest req
    ) {
        return songService.updateSong(principal.id(), songId, req);
    }

    @DeleteMapping("/{songId}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId
    ) {
        songService.deleteSong(principal.id(), songId);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{songId}/passages")
    public SongDtos.SongResponse replacePassages(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId,
            @Valid @RequestBody SongDtos.ReplacePassagesRequest req
    ) {
        return songService.replacePassages(principal.id(), songId, req);
    }

    @PutMapping("/{songId}/lyrics")
    public SongDtos.SongResponse updateLyrics(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId,
            @Valid @RequestBody SongDtos.LyricsUpdateRequest req
    ) {
        return songService.updateLyrics(principal.id(), songId, req);
    }

    @GetMapping("/{songId}/stems")
    public AudioDtos.StemsResponse getStems(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId
    ) {
        return songService.getSongStems(principal.id(), songId);
    }

    @PostMapping("/{songId}/reprocess")
    public SongDtos.SongResponse reprocessAudio(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID songId
    ) {
        return songService.reprocessAudio(principal.id(), songId);
    }
}
