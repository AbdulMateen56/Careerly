package com.example.javastarter;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

@Component
public class ChatRateLimiter {
    private static final int MAX_REQUESTS_PER_MINUTE = 10;

    private final Map<String, Deque<Long>> requestsByClient = new ConcurrentHashMap<>();

    public void enforceLimit(String clientKey) {
        long now = Instant.now().getEpochSecond();
        Deque<Long> timestamps = requestsByClient.computeIfAbsent(clientKey, ignored -> new ArrayDeque<>());

        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst() <= now - 60) {
                timestamps.removeFirst();
            }
            if (timestamps.size() >= MAX_REQUESTS_PER_MINUTE) {
                throw new ChatRateLimitException("Too many chat requests. Please wait before asking another question.");
            }
            timestamps.addLast(now);
        }
    }
}
