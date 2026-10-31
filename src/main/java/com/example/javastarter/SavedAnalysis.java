package com.example.javastarter;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

@Entity
@Table(name = "saved_analyses")
public class SavedAnalysis {
    @Id
    @Column(nullable = false, updatable = false)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(nullable = false, length = 160)
    private String title;

    @Lob
    @Column(name = "job_description", nullable = false)
    private String jobDescription;

    @Column(name = "match_score", nullable = false)
    private int matchScore;

    @Lob
    @Column(name = "match_report_json", nullable = false)
    private String matchReportJson;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected SavedAnalysis() {
    }

    public SavedAnalysis(UUID userId, String title, String jobDescription, int matchScore, String matchReportJson) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.title = title;
        this.jobDescription = jobDescription;
        this.matchScore = matchScore;
        this.matchReportJson = matchReportJson;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public String getTitle() { return title; }
    public String getJobDescription() { return jobDescription; }
    public int getMatchScore() { return matchScore; }
    public String getMatchReportJson() { return matchReportJson; }
    public Instant getCreatedAt() { return createdAt; }
}
