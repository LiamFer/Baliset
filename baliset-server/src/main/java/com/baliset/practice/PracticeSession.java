package com.baliset.practice;

import com.baliset.auth.User;
import com.baliset.song.Song;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "practice_sessions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PracticeSession {

    public enum Status {
        ACTIVE,
        CLOSED,
        EXPIRED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "song_id", nullable = false)
    private Song song;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    @Column(name = "last_ping_at", nullable = false)
    private Instant lastPingAt;

    @Column(name = "ended_at")
    private Instant endedAt;

    @Column(name = "credited_seconds", nullable = false)
    @Builder.Default
    private Integer creditedSeconds = 0;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private Status status = Status.ACTIVE;
}
