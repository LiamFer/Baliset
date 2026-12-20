package com.baliset.song;

import com.baliset.audio.AudioAsset;
import com.baliset.auth.User;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "songs")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Song {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 180)
    private String title;

    @Column(nullable = false, length = 180)
    private String artist;

    @Column(nullable = false, length = 40)
    @Builder.Default
    private String tuning = "E Standard";

    @Column(nullable = false)
    @Builder.Default
    private Integer bpm = 120;

    @Column(name = "duration_sec", nullable = false)
    @Builder.Default
    private Integer durationSec = 240;

    @Column(name = "practiced_seconds", nullable = false)
    @Builder.Default
    private Integer practicedSeconds = 0;

    @Column(name = "last_practiced_at", nullable = false)
    private Instant lastPracticedAt;

    @Column(nullable = false, length = 32)
    private String morphology;

    @Column(name = "pos_x")
    private Double posX;

    @Column(name = "pos_z")
    private Double posZ;

    @Column(name = "dune_seed")
    private Long duneSeed;

    @Column(name = "youtube_url", length = 500)
    private String youtubeUrl;

    @Column(name = "youtube_id", length = 32)
    private String youtubeId;

    @Column(name = "share_code", length = 16, unique = true)
    private String shareCode;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "audio_asset_id")
    private AudioAsset audioAsset;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @OneToMany(mappedBy = "song", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC")
    @Builder.Default
    private List<Passage> passages = new ArrayList<>();

    @OneToOne(mappedBy = "song", cascade = CascadeType.ALL, orphanRemoval = true)
    private SongLyrics lyrics;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (lastPracticedAt == null) lastPracticedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
