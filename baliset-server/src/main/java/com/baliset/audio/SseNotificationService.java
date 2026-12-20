package com.baliset.audio;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

@Slf4j
@Service
public class SseNotificationService {

    private static final long SSE_TIMEOUT_MS = 30 * 60 * 1000L;
    private final ConcurrentHashMap<UUID, CopyOnWriteArraySet<SseEmitter>> emitters = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CopyOnWriteArraySet<SseEmitter>> roomEmitters = new ConcurrentHashMap<>();

    public SseEmitter subscribe(UUID userId) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        emitters.computeIfAbsent(userId, k -> new CopyOnWriteArraySet<>()).add(emitter);

        Runnable cleanup = () -> removeEmitter(userId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (IOException ex) {
            cleanup.run();
        }
        return emitter;
    }

    public SseEmitter subscribeRoom(String shareCode) {
        String key = shareCode.trim().toUpperCase();
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        roomEmitters.computeIfAbsent(key, k -> new CopyOnWriteArraySet<>()).add(emitter);

        Runnable cleanup = () -> removeRoomEmitter(key, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (IOException ex) {
            cleanup.run();
        }
        return emitter;
    }

    public void notifyUser(UUID userId, String eventName, Object payload) {
        Set<SseEmitter> userEmitters = emitters.get(userId);
        if (userEmitters == null || userEmitters.isEmpty()) return;

        for (SseEmitter emitter : userEmitters) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (Exception ex) {
                log.debug("Removendo SSE inativo do usuário {}: {}", userId, ex.getMessage());
                removeEmitter(userId, emitter);
            }
        }
    }

    public void notifyRoom(String shareCode, String eventName, Object payload) {
        if (shareCode == null || shareCode.isBlank()) return;
        String key = shareCode.trim().toUpperCase();
        Set<SseEmitter> targets = roomEmitters.get(key);
        if (targets == null || targets.isEmpty()) return;

        for (SseEmitter emitter : targets) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (Exception ex) {
                log.debug("Removendo SSE inativo da sala {}: {}", key, ex.getMessage());
                removeRoomEmitter(key, emitter);
            }
        }
    }

    private void removeEmitter(UUID userId, SseEmitter emitter) {
        CopyOnWriteArraySet<SseEmitter> set = emitters.get(userId);
        if (set != null) {
            set.remove(emitter);
            if (set.isEmpty()) {
                emitters.remove(userId, set);
            }
        }
    }

    private void removeRoomEmitter(String key, SseEmitter emitter) {
        CopyOnWriteArraySet<SseEmitter> set = roomEmitters.get(key);
        if (set != null) {
            set.remove(emitter);
            if (set.isEmpty()) {
                roomEmitters.remove(key, set);
            }
        }
    }
}
