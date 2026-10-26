package com.example.javastarter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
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

    public ResumeAnalysisController(
            ResumeTextExtractor resumeTextExtractor,
            ResumeAnalysisService resumeAnalysisService) {
        this.resumeTextExtractor = resumeTextExtractor;
        this.resumeAnalysisService = resumeAnalysisService;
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
                    boolean consentToExternalProcessing) {
        String resumeText = resumeTextExtractor.extract(resume);
        return resumeAnalysisService.analyze(resumeText, jobDescription.strip());
    }
}
