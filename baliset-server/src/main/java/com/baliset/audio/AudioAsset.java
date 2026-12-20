package com.baliset.audio;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "audio_assets")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AudioAsset {

    public enum Status {
        PENDING,
        PROCESSING,
        READY,
        FAILED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "youtube_id", nullable = false, unique = true, length = 32)
    private String youtubeId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    @Builder.Default
    private Status status = Status.PENDING;

    @Column(name = "model_name", nullable = false, length = 32)
    @Builder.Default
    private String modelName = "htdemucs_6s";

    private Integer bpm;

    @Column(name = "duration_sec")
    private Integer durationSec;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "stems_json", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private Map<String, String> stemsJson = new HashMap<>();

    @Column(name = "error_message", length = 500)
    private String errorMessage;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
