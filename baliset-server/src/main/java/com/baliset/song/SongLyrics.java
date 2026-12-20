package com.baliset.song;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "song_lyrics")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SongLyrics {

    @Id
    @Column(name = "song_id")
    private UUID songId;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "song_id")
    private Song song;

    @Column(nullable = false, length = 40)
    @Builder.Default
    private String source = "LRCLIB";

    @Column(name = "selected_match_id")
    private Long selectedMatchId;

    @Column(name = "is_synced", nullable = false)
    @Builder.Default
    private Boolean isSynced = false;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "vocalists_json", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<Map<String, Object>> vocalistsJson = new ArrayList<>();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "lines_json", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<Map<String, Object>> linesJson = new ArrayList<>();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    void touch() {
        updatedAt = Instant.now();
    }
}
