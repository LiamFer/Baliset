package com.baliset.song;

import com.baliset.audio.AudioAsset;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class SongDtos {

    private SongDtos() {}

    public record PassageDto(
            UUID id,
            @NotBlank(message = "Informe o nome do trecho.")
            @Size(max = 120)
            String n,
            @Min(0) int a,
            @Min(1) int b
    ) {}

    public record CreateSongRequest(
            @NotBlank(message = "Informe o título da música.")
            @Size(max = 180)
            String title,
            @Size(max = 180)
            String artist,
            @Size(max = 40)
            String tuning,
            @Min(30) @Max(300)
            Integer bpm,
            @Min(10) @Max(7200)
            Integer dur,
            @Size(max = 32)
            String morphology,
            Double x,
            Double z,
            Long duneSeed,
            @Size(max = 500)
            String youtubeUrl,
            @Size(max = 32)
            String youtubeId,
            List<Map<String, Object>> vocalists
    ) {}

    public record UpdateSongRequest(
            @Size(min = 1, max = 180)
            String title,
            @Size(max = 180)
            String artist,
            @Size(max = 40)
            String tuning,
            @Min(30) @Max(300)
            Integer bpm,
            @Min(10) @Max(7200)
            Integer dur,
            @Size(max = 32)
            String morphology,
            Double x,
            Double z,
            Long duneSeed,
            @Size(max = 500)
            String youtubeUrl,
            @Size(max = 32)
            String youtubeId
    ) {}

    public record ReplacePassagesRequest(
            @NotNull @Valid
            List<PassageDto> passages
    ) {}

    public record LyricsUpdateRequest(
            @Size(max = 40)
            String source,
            Long selectedMatchId,
            Boolean isSynced,
            List<Map<String, Object>> vocalists,
            List<Map<String, Object>> lines
    ) {}

    public record LyricsStateDto(
            String status,
            String source,
            Long selectedMatchId,
            boolean isSynced,
            List<Map<String, Object>> lines
    ) {}

    public record AudioStateDto(
            String status,
            String model,
            boolean hasPreview,
            String errorMessage
    ) {}

    public record SongResponse(
            UUID id,
            String title,
            String artist,
            String tuning,
            int bpm,
            int dur,
            double minutes,
            int practicedSeconds,
            long ago,
            Instant lastPracticedAt,
            String morphology,
            Double x,
            Double z,
            Long duneSeed,
            String youtubeUrl,
            String youtubeId,
            String shareCode,
            List<PassageDto> passages,
            List<Map<String, Object>> vocalists,
            LyricsStateDto lyricsState,
            AudioStateDto audioState
    ) {
        public static SongResponse from(Song s) {
            long agoDays = Math.max(0L, ChronoUnit.DAYS.between(s.getLastPracticedAt(), Instant.now()));
            double mins = Math.round((s.getPracticedSeconds() / 60.0) * 10.0) / 10.0;

            List<PassageDto> passageDtos = s.getPassages().stream()
                    .map(p -> new PassageDto(p.getId(), p.getName(), p.getStartSec(), p.getEndSec()))
                    .toList();

            SongLyrics lyr = s.getLyrics();
            List<Map<String, Object>> vocalists = lyr != null && lyr.getVocalistsJson() != null
                    ? lyr.getVocalistsJson()
                    : List.of();
            List<Map<String, Object>> lines = lyr != null && lyr.getLinesJson() != null
                    ? lyr.getLinesJson()
                    : List.of();
            LyricsStateDto lyricsDto = new LyricsStateDto(
                    lines.isEmpty() ? "idle" : "ready",
                    lyr != null ? lyr.getSource() : "LRCLIB",
                    lyr != null ? lyr.getSelectedMatchId() : null,
                    lyr != null && Boolean.TRUE.equals(lyr.getIsSynced()),
                    lines
            );

            AudioAsset asset = s.getAudioAsset();
            boolean hasPreview = asset != null
                    && asset.getStemsJson() != null
                    && asset.getStemsJson().containsKey("mix");
            AudioStateDto audioDto = asset != null
                    ? new AudioStateDto(asset.getStatus().name(), asset.getModelName(), hasPreview, asset.getErrorMessage())
                    : new AudioStateDto("NONE", "htdemucs_6s", false, null);

            return new SongResponse(
                    s.getId(),
                    s.getTitle(),
                    s.getArtist(),
                    s.getTuning(),
                    s.getBpm(),
                    s.getDurationSec(),
                    mins,
                    s.getPracticedSeconds(),
                    agoDays,
                    s.getLastPracticedAt(),
                    s.getMorphology(),
                    s.getPosX(),
                    s.getPosZ(),
                    s.getDuneSeed(),
                    s.getYoutubeUrl(),
                    s.getYoutubeId(),
                    s.getShareCode(),
                    passageDtos,
                    vocalists,
                    lyricsDto,
                    audioDto
            );
        }
    }
}
