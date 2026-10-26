package com.example.javastarter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ai/test")
@ConditionalOnProperty(name = "app.ai-test.enabled", havingValue = "true")
@Tag(name = "AI provider")
public class AiConnectionTestController {
    private final ResumeAnalysisService resumeAnalysisService;

    public AiConnectionTestController(ResumeAnalysisService resumeAnalysisService) {
        this.resumeAnalysisService = resumeAnalysisService;
    }

    @PostMapping
    @Operation(
            summary = "Test the configured AI provider",
            description = "Sends a fixed, short prompt to the configured model. May incur a provider charge.")
    public ConnectionTestResponse testConnection() {
        return new ConnectionTestResponse("connected", resumeAnalysisService.testConnection());
    }

    public record ConnectionTestResponse(String status, String message) {
    }
}
