package com.example.javastarter;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SavedAnalysisRepository extends JpaRepository<SavedAnalysis, UUID> {
    List<SavedAnalysis> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<SavedAnalysis> findByIdAndUserId(UUID id, UUID userId);
}
