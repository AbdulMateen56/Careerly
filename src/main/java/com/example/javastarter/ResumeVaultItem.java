package com.example.javastarter;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

@Entity
@Table(name = "resume_vault_items")
public class ResumeVaultItem {
    @Id
    @Column(nullable = false, updatable = false)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(name = "original_file_name", nullable = false, length = 255)
    private String originalFileName;

    @Lob
    @Column(name = "resume_text", nullable = false)
    private String resumeText;

    @Column(name = "is_default", nullable = false)
    private boolean defaultResume;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected ResumeVaultItem() {
    }

    public ResumeVaultItem(UUID userId, String title, String originalFileName, String resumeText) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.title = title;
        this.originalFileName = originalFileName;
        this.resumeText = resumeText;
        this.defaultResume = false;
        this.createdAt = Instant.now();
        this.updatedAt = this.createdAt;
    }

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public String getTitle() { return title; }
    public String getOriginalFileName() { return originalFileName; }
    public String getResumeText() { return resumeText; }
    public boolean isDefaultResume() { return defaultResume; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setDefaultResume(boolean defaultResume) { this.defaultResume = defaultResume; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
