package com.baliset.practice;

import com.baliset.auth.User;
import com.baliset.auth.UserRepository;
import com.baliset.common.ApiException;
import com.baliset.song.Song;
import com.baliset.song.SongRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PracticeService {

    private static final long MIN_PING_INTERVAL_SEC = 8;
    private static final long MAX_GAP_SEC = 55;
    private static final int REVIVE_THRESHOLD_SEC = 10;

    private final PracticeSessionRepository sessionRepository;
    private final SongRepository songRepository;
    private final UserRepository userRepository;

    @Transactional
    public PracticeDtos.PracticeSessionResponse start(UUID userId, UUID songId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Usuário não encontrado."));
        Song song = songRepository.findByIdAndUserId(songId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Música não encontrada."));

        // Garante no máximo 1 sessão ativa por usuário (fecha sessões antigas usando último ping válido).
        sessionRepository.closeActiveSessionsForUser(userId);

        Instant now = Instant.now();
        PracticeSession session = PracticeSession.builder()
                .user(user)
                .song(song)
                .startedAt(now)
                .lastPingAt(now)
                .creditedSeconds(0)
                .status(PracticeSession.Status.ACTIVE)
                .build();

        PracticeSession saved = sessionRepository.save(session);
        return toResponse(saved, song, now);
    }

    @Transactional
    public PracticeDtos.PracticeSessionResponse ping(UUID userId, UUID sessionId) {
        PracticeSession session = sessionRepository.findByIdAndUserId(sessionId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Sessão de prática não encontrada."));
        Song song = session.getSong();
        Instant now = Instant.now();

        if (session.getStatus() != PracticeSession.Status.ACTIVE) {
            return toResponse(session, song, now);
        }

        long elapsed = Math.max(0L, Duration.between(session.getLastPingAt(), now).getSeconds());
        if (elapsed < MIN_PING_INTERVAL_SEC) {
            // Anti-spam: ignora pings acelerados sem somar segundos extras.
            return toResponse(session, song, now);
        }

        if (elapsed > MAX_GAP_SEC) {
            // Sem ping dentro da janela esperada (ex.: PC hibernou / aba morta): encerra sem tempo fantasma.
            session.setStatus(PracticeSession.Status.EXPIRED);
            session.setEndedAt(session.getLastPingAt());
            sessionRepository.save(session);
            return toResponse(session, song, now);
        }

        creditElapsed(session, song, (int) elapsed, now);
        session.setLastPingAt(now);
        sessionRepository.save(session);
        songRepository.save(song);

        return toResponse(session, song, now);
    }

    @Transactional
    public PracticeDtos.PracticeSessionResponse stop(UUID userId, UUID sessionId) {
        PracticeSession session = sessionRepository.findByIdAndUserId(sessionId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Sessão de prática não encontrada."));
        Song song = session.getSong();
        Instant now = Instant.now();

        if (session.getStatus() != PracticeSession.Status.ACTIVE) {
            return toResponse(session, song, now);
        }

        long elapsed = Math.max(0L, Duration.between(session.getLastPingAt(), now).getSeconds());
        if (elapsed > 0 && elapsed <= MAX_GAP_SEC) {
            creditElapsed(session, song, (int) elapsed, now);
            songRepository.save(song);
        }

        session.setStatus(PracticeSession.Status.CLOSED);
        session.setEndedAt(elapsed <= MAX_GAP_SEC ? now : session.getLastPingAt());
        sessionRepository.save(session);

        return toResponse(session, song, now);
    }

    private void creditElapsed(PracticeSession session, Song song, int elapsedSec, Instant now) {
        int nextSessionSec = session.getCreditedSeconds() + elapsedSec;
        session.setCreditedSeconds(nextSessionSec);
        song.setPracticedSeconds(song.getPracticedSeconds() + elapsedSec);
        if (nextSessionSec >= REVIVE_THRESHOLD_SEC) {
            song.setLastPracticedAt(now);
        }
    }

    private PracticeDtos.PracticeSessionResponse toResponse(PracticeSession session, Song song, Instant now) {
        long ago = Math.max(0L, ChronoUnit.DAYS.between(song.getLastPracticedAt(), now));
        double mins = Math.round((song.getPracticedSeconds() / 60.0) * 10.0) / 10.0;
        return new PracticeDtos.PracticeSessionResponse(
                session.getId(),
                song.getId(),
                session.getStatus().name(),
                session.getCreditedSeconds(),
                song.getPracticedSeconds(),
                mins,
                ago
        );
    }
}
