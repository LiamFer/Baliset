package com.baliset.practice;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface PracticeSessionRepository extends JpaRepository<PracticeSession, UUID> {

    Optional<PracticeSession> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("""
            UPDATE PracticeSession ps
               SET ps.status = com.baliset.practice.PracticeSession$Status.CLOSED,
                   ps.endedAt = ps.lastPingAt
             WHERE ps.user.id = :userId
               AND ps.status = com.baliset.practice.PracticeSession$Status.ACTIVE
            """)
    int closeActiveSessionsForUser(@Param("userId") UUID userId);
}
