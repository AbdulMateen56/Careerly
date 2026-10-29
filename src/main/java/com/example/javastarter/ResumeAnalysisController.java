package com.example.javastarter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import static org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE;

@RestController
@RequestMapping("/api/analyze")
@Validated
@Tag(name = "Resume analysis")
public class ResumeAnalysisController {
    private final ResumeTextExtractor resumeTextExtractor;
    private final ResumeAnalysisService resumeAnalysisService;
    private final CareerContextStore careerContextStore;

    public ResumeAnalysisController(
            ResumeTextExtractor resumeTextExtractor,
            ResumeAnalysisService resumeAnalysisService,
            CareerContextStore careerContextStore) {
        this.resumeTextExtractor = resumeTextExtractor;
        this.resumeAnalysisService = resumeAnalysisService;
        this.careerContextStore = careerContextStore;
    }

    @PostMapping(consumes = MULTIPART_FORM_DATA_VALUE)
    @Operation(
            summary = "Analyze a resume against a job description",
            description = """
                    Accepts a PDF or DOCX resume, a job description, and explicit consent
                    for sending the supplied text to the configured AI provider.
                    """)
    public MatchReport analyze(
            @RequestParam("resume") MultipartFile resume,
            @RequestParam("jobDescription") @NotBlank @Size(max = 30_000) String jobDescription,
            @RequestParam("consentToExternalProcessing")
                    @AssertTrue(message = "Consent to send resume content to OpenAI is required.")
                    boolean consentToExternalProcessing,
            @RequestParam(value = "conversationId", required = false)
                    @Size(max = 64, message = "Conversation ID is too long.")
                    String conversationId,
            HttpServletResponse httpResponse) {
        String resumeText = resumeTextExtractor.extract(resume);
        MatchReport report = resumeAnalysisService.analyze(resumeText, jobDescription.strip());
        if (conversationId != null && !conversationId.isBlank()) {
            careerContextStore.store(conversationId, resumeText, jobDescription.strip(), report);
            httpResponse.setHeader("X-Careerly-Context-Id", conversationId);
        }
        return report;
    }
}
