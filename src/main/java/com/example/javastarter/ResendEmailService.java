package com.example.javastarter;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class ResendEmailService {
    private final HttpClient httpClient = HttpClient.newHttpClient();

    @Value("${RESEND_API_KEY:}")
    private String resendApiKey;

    @Value("${RESEND_FROM_EMAIL:onboarding@resend.dev}")
    private String fromEmail;

    @Value("${CAREERLY_APP_URL:http://localhost:5173}")
    private String appUrl;

    public void sendWelcomeEmail(String email, String displayName) {
        if (resendApiKey.isBlank()) {
            org.slf4j.LoggerFactory.getLogger(ResendEmailService.class)
                    .warn("New account created but RESEND_API_KEY is not configured; welcome email not sent.");
            return;
        }

        String safeName = escapeHtml(displayName);
        String loginUrl = appUrl.replaceAll("/$", "") + "/";
        String json = "{\"from\":\"Careerly <" + escapeJson(fromEmail) + ">\","
                + "\"to\":[\"" + escapeJson(email) + "\"],"
                + "\"subject\":\"Welcome to Careerly\","
                + "\"html\":\"<p>Hello " + escapeJson(safeName) + ",</p>"
                + "<p>Your Careerly account has been created.</p>"
                + "<p>You can sign in and start analyzing your resume against job descriptions.</p>"
                + "<p><a href=\\\"" + escapeJson(loginUrl) + "\\\">Open Careerly</a></p>\"}";

        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.resend.com/emails"))
                    .header("Authorization", "Bearer " + resendApiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .timeout(java.time.Duration.ofSeconds(15))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new IllegalStateException("Resend returned HTTP " + response.statusCode());
            }
        } catch (Exception exception) {
            org.slf4j.LoggerFactory.getLogger(ResendEmailService.class)
                    .warn("Welcome email could not be delivered to {}", email, exception);
        }
    }

    private String escapeHtml(String value) {
        return value.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }

    private String escapeJson(String value) {
        return value.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }
}
