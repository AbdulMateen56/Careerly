package com.example.javastarter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ai/chat")
@ConditionalOnProperty(name = "app.ai-test.enabled", havingValue = "true")
@Tag(name = "AI provider")
public class AiChatController {
    private final ResumeAnalysisService resumeAnalysisService;

    public AiChatController(ResumeAnalysisService resumeAnalysisService) {
        this.resumeAnalysisService = resumeAnalysisService;
    }

    @PostMapping
    @Operation(
            summary = "Ask the configured AI model a question",
            description = "Sends the question to the configured provider. Requests may incur provider charges.")
    public ChatResponse ask(@Valid @RequestBody ChatRequest request) {
        return new ChatResponse(resumeAnalysisService.ask(request.question().strip()));
    }

    public record ChatRequest(
            @NotBlank(message = "Question must not be blank.")
            @Size(max = 4_000, message = "Question must be 4,000 characters or fewer.")
            String question) {
    }

    public record ChatResponse(String answer) {
    }
}
