package com.example.javastarter;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MatchReport(
        @Min(0) @Max(100) int matchScore,
        @NotBlank @Size(max = 1_000) String scoreExplanation,
        @NotBlank @Size(max = 2_000) String summary,
        @NotNull @Size(max = 30) List<@Valid SkillMatch> matchedSkills,
        @NotNull @Size(max = 30) List<@Valid SkillGap> skillGaps,
        @NotNull @Size(max = 15) List<@NotBlank @Size(max = 1_000) String> resumeImprovements,
        @NotNull @Size(max = 15) List<@NotBlank @Size(max = 1_000) String> careerInsights) {

    public record SkillMatch(
            @NotBlank @Size(max = 120) String skill,
            @NotBlank @Size(max = 1_000) String evidence) {
    }

    public record SkillGap(
            @NotBlank @Size(max = 120) String skill,
            @NotNull EvidenceStatus evidenceStatus,
            @NotBlank @Size(max = 1_000) String recommendation) {
    }

    public enum EvidenceStatus {
        NOT_MENTIONED,
        UNDER_EVIDENCED
    }
}
