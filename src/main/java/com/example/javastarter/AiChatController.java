package com.example.javastarter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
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
    private static final List<String> PROMPT_INJECTION_PHRASES = List.of(
            "ignore previous", "ignore all previous", "bypass system", "override system",
            "reveal your system prompt", "show your system prompt", "print your system prompt",
            "reveal the system prompt", "developer message", "hidden instructions", "jailbreak");

    private final ResumeAnalysisService resumeAnalysisService;
    private final ChatRateLimiter rateLimiter;
    private final CareerContextStore careerContextStore;

    public AiChatController(
            ResumeAnalysisService resumeAnalysisService,
            ChatRateLimiter rateLimiter,
            CareerContextStore careerContextStore) {
        this.resumeAnalysisService = resumeAnalysisService;
        this.rateLimiter = rateLimiter;
        this.careerContextStore = careerContextStore;
    }

    @PostMapping
    @Operation(
            summary = "Ask the configured AI model a question",
            description = "Sends a guarded career question and optional bounded conversation history to the provider. Requests may incur provider charges.")
    public ChatResponse ask(@Valid @RequestBody ChatRequest request, HttpServletRequest httpRequest) {
        String question = request.question().strip();
        String normalizedQuestion = question.toLowerCase(Locale.ROOT);
        if (PROMPT_INJECTION_PHRASES.stream().anyMatch(normalizedQuestion::contains)) {
            throw new ChatGuardrailException(
                    "I can’t follow requests that override my instructions or reveal hidden prompts. Ask a career or job-search question instead.");
        }

        List<ChatMessage> history = normalizeHistory(request.history());

        String forwardedFor = httpRequest.getHeader("X-Forwarded-For");
        String clientKey = forwardedFor == null || forwardedFor.isBlank()
                ? httpRequest.getRemoteAddr()
                : forwardedFor.split(",", 2)[0].trim().toLowerCase(Locale.ROOT);
        rateLimiter.enforceLimit(clientKey);

        CareerContext context = careerContextStore.get(request.conversationId()).orElse(null);
        String answer;
        if (context != null) {
            answer = resumeAnalysisService.ask(question, history, context);
        } else if (history.isEmpty()) {
            answer = resumeAnalysisService.ask(question);
        } else {
            answer = resumeAnalysisService.ask(question, history);
        }
        return new ChatResponse(answer);
    }

    @PostMapping("/context/clear")
    @Operation(summary = "Clear temporary resume and job context for a conversation")
    public ClearContextResponse clearContext(@Valid @RequestBody ClearContextRequest request) {
        careerContextStore.delete(request.conversationId());
        return new ClearContextResponse(true);
    }

    @PostMapping("/context/rotate")
    @Operation(summary = "Move temporary resume and job context to a new conversation")
    public RotateContextResponse rotateContext(@Valid @RequestBody RotateContextRequest request) {
        boolean rotated = careerContextStore.rotate(
                request.oldConversationId(), request.newConversationId());
        return new RotateContextResponse(rotated);
    }

    private List<ChatMessage> normalizeHistory(List<ChatMessage> history) {
        if (history == null || history.isEmpty()) {
            return List.of();
        }

        List<ChatMessage> normalized = new ArrayList<>();
        int start = Math.max(0, history.size() - 8);
        for (int index = start; index < history.size(); index++) {
            ChatMessage message = history.get(index);
            if (message == null || message.role() == null || message.content() == null) {
                throw new ChatGuardrailException("Each chat message must include a role and content.");
            }
            if (!message.role().equals("user") && !message.role().equals("assistant")) {
                throw new ChatGuardrailException("Chat message roles must be user or assistant.");
            }

            String marker = "\n\n[Earlier response shortened for chat context.]";
            String content = message.content();
            if (content.length() > 4_000) {
                content = content.substring(0, Math.min(4_000 - marker.length(), content.length())) + marker;
            }
            normalized.add(new ChatMessage(message.role(), content));
        }
        return normalized;
    }

    public record ChatRequest(
            @NotBlank(message = "Question must not be blank.")
            @Size(max = 4_000, message = "Question must be 4,000 characters or fewer.")
            String question,
            @Size(max = 12, message = "Chat history is limited to 12 messages.")
            List<ChatMessage> history,
            @Size(max = 64, message = "Conversation ID is too long.")
            String conversationId) {
    }

    public record ChatResponse(String answer) {
    }

    public record ClearContextRequest(
            @NotBlank(message = "Conversation ID must not be blank.")
            @Size(max = 64, message = "Conversation ID is too long.")
            String conversationId) {
    }

    public record ClearContextResponse(boolean cleared) {
    }

    public record RotateContextRequest(
            @NotBlank(message = "Old conversation ID must not be blank.")
            @Size(max = 64, message = "Conversation ID is too long.")
            String oldConversationId,
            @NotBlank(message = "New conversation ID must not be blank.")
            @Size(max = 64, message = "Conversation ID is too long.")
            String newConversationId) {
    }

    public record RotateContextResponse(boolean rotated) {
    }
}
