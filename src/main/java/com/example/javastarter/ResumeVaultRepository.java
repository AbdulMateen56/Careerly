package com.example.javastarter;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ResumeVaultRepository extends JpaRepository<ResumeVaultItem, UUID> {
    List<ResumeVaultItem> findByUserIdOrderByUpdatedAtDesc(UUID userId);
    Optional<ResumeVaultItem> findByIdAndUserId(UUID id, UUID userId);
}
