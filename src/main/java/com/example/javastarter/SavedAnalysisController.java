package com.example.javastarter;

import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/analyses")
public class SavedAnalysisController {
    private final SavedAnalysisRepository repository;
    private final UserAccountRepository userRepository;
    private final CareerContextStore careerContextStore;
    private final ObjectMapper objectMapper;

    public SavedAnalysisController(
            SavedAnalysisRepository repository,
            UserAccountRepository userRepository,
            CareerContextStore careerContextStore,
            ObjectMapper objectMapper) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.careerContextStore = careerContextStore;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public SavedAnalysisResponse save(@Valid @RequestBody SaveAnalysisRequest request, Authentication authentication) {
        UserAccount user = currentUser(authentication);
        String reportJson;
        try {
            reportJson = objectMapper.writeValueAsString(request.report());
        } catch (JsonProcessingException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not save the analysis.");
        }

        String resumeText = request.resumeText();
        if ((resumeText == null || resumeText.isBlank()) && request.conversationId() != null) {
            resumeText = careerContextStore.get(request.conversationId())
                    .map(CareerContext::resumeText)
                    .orElse(null);
        }
        String chatHistoryJson = "[]";
        if (request.chatHistory() != null) {
            try {
                chatHistoryJson = objectMapper.writeValueAsString(request.chatHistory());
            } catch (JsonProcessingException exception) {
                throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not save the chat history.");
            }
        }

        SavedAnalysis saved = repository.save(new SavedAnalysis(
                user.getId(), request.title().trim(), request.jobDescription().trim(),
                request.report().matchScore(), reportJson, resumeText,
                request.resumeFileName(), chatHistoryJson));
        return toResponse(saved);
    }

    @GetMapping
    public List<SavedAnalysisResponse> list(Authentication authentication) {
        UserAccount user = currentUser(authentication);
        return repository.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(this::toResponse)
                .toList();
    }

    @GetMapping("/{id}")
    public SavedAnalysisResponse get(@PathVariable UUID id, Authentication authentication) {
        UserAccount user = currentUser(authentication);
        SavedAnalysis saved = repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved analysis not found."));
        return toResponse(saved);
    }

    @PostMapping("/{id}/restore")
    public SavedAnalysisResponse restore(
            @PathVariable UUID id,
            @Valid @RequestBody RestoreRequest request,
            Authentication authentication) {
        UserAccount user = currentUser(authentication);
        SavedAnalysis saved = repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved analysis not found."));
        MatchReport report = readReport(saved);
        careerContextStore.store(
                request.conversationId(), saved.getResumeText(), saved.getJobDescription(), report);
        return toResponse(saved);
    }

    @DeleteMapping("/{id}")
    public void delete(@PathVariable UUID id, Authentication authentication) {
        UserAccount user = currentUser(authentication);
        SavedAnalysis saved = repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved analysis not found."));
        repository.delete(saved);
    }

    private UserAccount currentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to continue.");
        }
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to continue."));
    }

    private SavedAnalysisResponse toResponse(SavedAnalysis saved) {
        MatchReport report = readReport(saved);
        return new SavedAnalysisResponse(
                saved.getId().toString(), saved.getTitle(), saved.getJobDescription(),
                saved.getMatchScore(), saved.getCreatedAt().toString(), saved.getResumeFileName(),
                saved.getChatHistoryJson(), report);
    }

    private MatchReport readReport(SavedAnalysis saved) {
        try {
            return objectMapper.readValue(saved.getMatchReportJson(), MatchReport.class);
        } catch (JsonProcessingException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not read the saved analysis.");
        }
    }

    public record SaveAnalysisRequest(
            @NotBlank(message = "Title is required.")
            @Size(min = 2, max = 160, message = "Title must be between 2 and 160 characters.")
            String title,
            @NotBlank(message = "Job description is required.")
            @Size(max = 30_000, message = "Job description must be 30,000 characters or fewer.")
            String jobDescription,
            @Size(max = 20_000, message = "Resume text is too long.")
            String resumeText,
            @Size(max = 255, message = "Resume file name is too long.")
            String resumeFileName,
            String conversationId,
            List<ChatHistoryRequest> chatHistory,
            @NotNull(message = "Match report is required.")
            MatchReport report) {
    }

    public record ChatHistoryRequest(String role, String content) {
    }

    public record RestoreRequest(
            @NotBlank(message = "Conversation ID is required.")
            @Size(max = 64, message = "Conversation ID is too long.")
            String conversationId) {
    }

    public record SavedAnalysisResponse(
            String id,
            String title,
            String jobDescription,
            int matchScore,
            String createdAt,
            String resumeFileName,
            String chatHistoryJson,
            MatchReport report) {
    }
}
