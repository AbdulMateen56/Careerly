package com.example.javastarter;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

@Component
public class CareerContextStore {
    private static final Duration TTL = Duration.ofMinutes(30);

    private final Map<String, StoredContext> contexts = new ConcurrentHashMap<>();

    public void store(String contextId, String resumeText, String jobDescription) {
        if (contextId == null || contextId.isBlank()) {
            return;
        }
        Instant now = Instant.now();
        contexts.forEach((id, stored) -> {
            if (stored.createdAt().plus(TTL).isBefore(now)) {
                contexts.remove(id, stored);
            }
        });
        String boundedResume = resumeText == null ? "" : resumeText.substring(0, Math.min(resumeText.length(), 20_000));
        String boundedJobDescription = jobDescription == null
                ? ""
                : jobDescription.substring(0, Math.min(jobDescription.length(), 30_000));
        contexts.put(contextId, new StoredContext(
                new CareerContext(boundedResume, boundedJobDescription), Instant.now()));
    }

    public Optional<CareerContext> get(String contextId) {
        if (contextId == null || contextId.isBlank()) {
            return Optional.empty();
        }

        StoredContext stored = contexts.get(contextId);
        if (stored == null) {
            return Optional.empty();
        }
        if (stored.createdAt().plus(TTL).isBefore(Instant.now())) {
            contexts.remove(contextId, stored);
            return Optional.empty();
        }

        contexts.put(contextId, new StoredContext(stored.context(), Instant.now()));
        return Optional.of(stored.context());
    }

    private record StoredContext(CareerContext context, Instant createdAt) {
    }
}
