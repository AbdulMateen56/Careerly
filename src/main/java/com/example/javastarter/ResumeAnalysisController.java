package com.example.javastarter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.AssertTrue;
import java.util.UUID;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE;

@RestController
@RequestMapping("/api/analyze")
@Validated
@Tag(name = "Resume analysis")
public class ResumeAnalysisController {
    private final ResumeTextExtractor resumeTextExtractor;
    private final ResumeAnalysisService resumeAnalysisService;
    private final CareerContextStore careerContextStore;
    private final ResumeVaultRepository resumeVaultRepository;
    private final UserAccountRepository userRepository;

    public ResumeAnalysisController(
            ResumeTextExtractor resumeTextExtractor,
            ResumeAnalysisService resumeAnalysisService,
            CareerContextStore careerContextStore,
            ResumeVaultRepository resumeVaultRepository,
            UserAccountRepository userRepository) {
        this.resumeTextExtractor = resumeTextExtractor;
        this.resumeAnalysisService = resumeAnalysisService;
        this.careerContextStore = careerContextStore;
        this.resumeVaultRepository = resumeVaultRepository;
        this.userRepository = userRepository;
    }

    @PostMapping(consumes = MULTIPART_FORM_DATA_VALUE)
    @Operation(
            summary = "Analyze a resume against a job description",
            description = """
                    Accepts a PDF or DOCX resume, a job description, and explicit consent
                    for sending the supplied text to the configured AI provider.
                    """)
    public MatchReport analyze(
            @RequestParam(value = "resume", required = false) MultipartFile resume,
            @RequestParam(value = "resumeId", required = false) String resumeId,
            @RequestParam("jobDescription") @NotBlank @Size(max = 30_000) String jobDescription,
            @RequestParam("consentToExternalProcessing")
                    @AssertTrue(message = "Consent to send resume content to OpenAI is required.")
                    boolean consentToExternalProcessing,
            @RequestParam(value = "conversationId", required = false)
                    @Size(max = 64, message = "Conversation ID is too long.")
                    String conversationId,
            Authentication authentication,
            HttpServletResponse httpResponse) {
        String resumeText;
        if (resumeId != null && !resumeId.isBlank()) {
            if (authentication == null || !authentication.isAuthenticated()) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to use a saved resume.");
            }
            UserAccount user = userRepository.findByEmail(authentication.getName())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to use a saved resume."));
            UUID id;
            try {
                id = UUID.fromString(resumeId);
            } catch (IllegalArgumentException error) {
                throw new IllegalArgumentException("Saved resume is invalid.");
            }
            ResumeVaultItem savedResume = resumeVaultRepository.findByIdAndUserId(id, user.getId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved resume was not found."));
            resumeText = savedResume.getResumeText();
        } else {
            if (resume == null || resume.isEmpty()) {
                throw new IllegalArgumentException("Choose a PDF or DOCX resume or a saved resume.");
            }
            resumeText = resumeTextExtractor.extract(resume);
        }
        MatchReport report = resumeAnalysisService.analyze(resumeText, jobDescription.strip());
        if (conversationId != null && !conversationId.isBlank()) {
            careerContextStore.store(conversationId, resumeText, jobDescription.strip(), report);
            httpResponse.setHeader("X-Careerly-Context-Id", conversationId);
        }
        return report;
    }
}
