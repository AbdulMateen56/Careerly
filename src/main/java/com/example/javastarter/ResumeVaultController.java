package com.example.javastarter;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/resumes")
public class ResumeVaultController {
    private final ResumeVaultRepository repository;
    private final UserAccountRepository userRepository;
    private final ResumeTextExtractor resumeTextExtractor;

    public ResumeVaultController(
            ResumeVaultRepository repository,
            UserAccountRepository userRepository,
            ResumeTextExtractor resumeTextExtractor) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.resumeTextExtractor = resumeTextExtractor;
    }

    @GetMapping
    public List<ResumeVaultResponse> list(Authentication authentication) {
        UserAccount user = currentUser(authentication);
        return repository.findByUserIdOrderByUpdatedAtDesc(user.getId()).stream()
                .map(item -> toResponse(item))
                .toList();
    }

    @PostMapping
    public ResumeVaultResponse upload(
            @RequestParam("title") @NotBlank @Size(max = 160) String title,
            @RequestParam("resume") MultipartFile resume,
            Authentication authentication) {
        UserAccount user = currentUser(authentication);
        String text = resumeTextExtractor.extract(resume);
        ResumeVaultItem item = new ResumeVaultItem(
                user.getId(), title.strip(), resume.getOriginalFilename() == null ? "resume" : resume.getOriginalFilename(), text);
        boolean noExistingResumes = repository.findByUserIdOrderByUpdatedAtDesc(user.getId()).isEmpty();
        item.setDefaultResume(noExistingResumes);
        if (noExistingResumes) {
            repository.save(item);
        } else {
            repository.save(item);
        }
        return toResponse(item);
    }

    @PostMapping("/{id}/default")
    public ResumeVaultResponse setDefault(@PathVariable UUID id, Authentication authentication) {
        UserAccount user = currentUser(authentication);
        ResumeVaultItem selected = ownedItem(id, user);
        repository.findByUserIdOrderByUpdatedAtDesc(user.getId()).forEach(item -> {
            item.setDefaultResume(item.getId().equals(id));
            item.setUpdatedAt(Instant.now());
            repository.save(item);
        });
        return toResponse(selected);
    }

    @DeleteMapping("/{id}")
    public void delete(@PathVariable UUID id, Authentication authentication) {
        UserAccount user = currentUser(authentication);
        ResumeVaultItem item = ownedItem(id, user);
        repository.delete(item);
        if (item.isDefaultResume()) {
            repository.findByUserIdOrderByUpdatedAtDesc(user.getId()).stream()
                    .findFirst()
                    .ifPresent(next -> {
                        next.setDefaultResume(true);
                        repository.save(next);
                    });
        }
    }

    private ResumeVaultItem ownedItem(UUID id, UserAccount user) {
        return repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Resume not found."));
    }

    private UserAccount currentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to continue.");
        }
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to continue."));
    }

    private ResumeVaultResponse toResponse(ResumeVaultItem item) {
        return new ResumeVaultResponse(
                item.getId().toString(), item.getTitle(), item.getOriginalFileName(),
                item.getResumeText(), item.isDefaultResume(), item.getCreatedAt().toString(), item.getUpdatedAt().toString());
    }

    public record ResumeVaultResponse(
            String id,
            String title,
            String originalFileName,
            String resumeText,
            boolean defaultResume,
            String createdAt,
            String updatedAt) {
    }
}
