package com.example.javastarter;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

@Component
public class CareerContextStore {
    private static final Duration TTL = Duration.ofHours(24);

    private final Map<String, StoredContext> contexts = new ConcurrentHashMap<>();

    public void store(String contextId, String resumeText, String jobDescription) {
        store(contextId, resumeText, jobDescription, null);
    }

    public void store(
            String contextId,
            String resumeText,
            String jobDescription,
            MatchReport report) {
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

        String resumeSummary = buildResumeSummary(boundedResume, report);
        String jobDescriptionSummary = buildJobDescriptionSummary(boundedJobDescription, report);
        String matchSummary = buildMatchSummary(report);
        contexts.put(contextId, new StoredContext(
                new CareerContext(
                        boundedResume,
                        boundedJobDescription,
                        resumeSummary,
                        jobDescriptionSummary,
                        matchSummary),
                Instant.now()));
    }

    private String buildResumeSummary(String resumeText, MatchReport report) {
        StringBuilder summary = new StringBuilder();
        if (report != null && report.matchedSkills() != null && !report.matchedSkills().isEmpty()) {
            summary.append("Verified resume evidence:\n");
            for (MatchReport.SkillMatch match : report.matchedSkills()) {
                summary.append("- ").append(match.skill()).append(": ")
                        .append(match.evidence()).append('\n');
                if (summary.length() >= 3_800) {
                    break;
                }
            }
        }
        if (summary.length() == 0 && !resumeText.isBlank()) {
            summary.append("Resume context: ")
                    .append(resumeText.substring(0, Math.min(resumeText.length(), 3_800)));
        }
        return truncate(summary.toString(), 4_000);
    }

    private String buildJobDescriptionSummary(String jobDescription, MatchReport report) {
        StringBuilder summary = new StringBuilder();
        if (report != null && report.skillGaps() != null && !report.skillGaps().isEmpty()) {
            summary.append("Role gaps and priorities:\n");
            for (MatchReport.SkillGap gap : report.skillGaps()) {
                summary.append("- ").append(gap.skill()).append(" (")
                        .append(gap.evidenceStatus()).append("): ")
                        .append(gap.recommendation()).append('\n');
                if (summary.length() >= 1_800) {
                    break;
                }
            }
        }
        summary.append("Job description context:\n");
        summary.append(jobDescription.substring(0, Math.min(jobDescription.length(), 2_000)));
        return truncate(summary.toString(), 4_000);
    }

    private String buildMatchSummary(MatchReport report) {
        if (report == null) {
            return "";
        }
        StringBuilder summary = new StringBuilder();
        summary.append("Match score: ").append(report.matchScore()).append("/100\n")
                .append("Explanation: ").append(report.scoreExplanation()).append('\n')
                .append("Summary: ").append(report.summary()).append('\n');

        if (report.resumeImprovements() != null && !report.resumeImprovements().isEmpty()) {
            summary.append("Priority resume improvements:\n");
            report.resumeImprovements().stream().limit(5).forEach(item ->
                    summary.append("- ").append(item).append('\n'));
        }
        if (report.careerInsights() != null && !report.careerInsights().isEmpty()) {
            summary.append("Career insights:\n");
            report.careerInsights().stream().limit(5).forEach(item ->
                    summary.append("- ").append(item).append('\n'));
        }
        return truncate(summary.toString(), 3_000);
    }

    private String truncate(String value, int limit) {
        return value == null ? "" : value.substring(0, Math.min(value.length(), limit));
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

    public boolean rotate(String oldContextId, String newContextId) {
        if (oldContextId == null || oldContextId.isBlank()
                || newContextId == null || newContextId.isBlank()
                || oldContextId.equals(newContextId)) {
            return false;
        }

        StoredContext stored = contexts.get(oldContextId);
        if (stored == null) {
            return false;
        }
        if (stored.createdAt().plus(TTL).isBefore(Instant.now())) {
            contexts.remove(oldContextId, stored);
            return false;
        }

        contexts.put(newContextId, new StoredContext(stored.context(), Instant.now()));
        contexts.remove(oldContextId, stored);
        return true;
    }

    public void delete(String contextId) {
        if (contextId != null && !contextId.isBlank()) {
            contexts.remove(contextId);
        }
    }

    private record StoredContext(CareerContext context, Instant createdAt) {
    }
}
