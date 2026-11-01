package com.example.javastarter;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;

import jakarta.transaction.Transactional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PasswordResetService {
    private static final Duration RESET_DURATION = Duration.ofMinutes(30);

    private final UserAccountRepository users;
    private final PasswordResetTokenRepository tokens;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom random = new SecureRandom();
    private final HttpClient httpClient = HttpClient.newHttpClient();

    @Value("${RESEND_API_KEY:}")
    private String resendApiKey;

    @Value("${RESEND_FROM_EMAIL:onboarding@resend.dev}")
    private String fromEmail;

    @Value("${CAREERLY_APP_URL:http://localhost:5173}")
    private String appUrl;

    public PasswordResetService(
            UserAccountRepository users,
            PasswordResetTokenRepository tokens,
            PasswordEncoder passwordEncoder) {
        this.users = users;
        this.tokens = tokens;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public void requestReset(String email) {
        String normalizedEmail = email.trim().toLowerCase(java.util.Locale.ROOT);
        users.findByEmail(normalizedEmail).ifPresent(user -> {
            tokens.deleteByUserId(user.getId());

            byte[] bytes = new byte[32];
            random.nextBytes(bytes);
            String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            String tokenHash = hash(rawToken);
            tokens.save(new PasswordResetToken(user.getId(), tokenHash, Instant.now().plus(RESET_DURATION)));

            if (!resendApiKey.isBlank()) {
                try {
                    sendResetEmail(user.getEmail(), user.getDisplayName(), rawToken);
                } catch (RuntimeException exception) {
                    org.slf4j.LoggerFactory.getLogger(PasswordResetService.class)
                            .warn("Password reset email could not be delivered for account {}", user.getId(), exception);
                }
            } else {
                org.slf4j.LoggerFactory.getLogger(PasswordResetService.class)
                        .warn("Password reset requested but RESEND_API_KEY is not configured; no email sent.");
            }
        });
    }

    @Transactional
    public void resetPassword(String token, String newPassword) {
        String tokenHash = hash(token);
        PasswordResetToken reset = tokens.findByTokenHashAndUsedFalse(tokenHash)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "This reset link is invalid or has already been used."));
        if (reset.getExpiresAt().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This reset link has expired. Request a new one.");
        }

        UserAccount user = users.findById(reset.getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "This reset link is invalid."));

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        users.save(user);
        reset.markUsed();
        tokens.save(reset);
    }

    private void sendResetEmail(String email, String displayName, String rawToken) {
        String resetUrl = appUrl.replaceAll("/$", "") + "/?resetToken=" + rawToken;
        String escapedName = displayName.replace("\\", "\\\\").replace("\"", "\\\"");
        String escapedUrl = resetUrl.replace("\\", "\\\\").replace("\"", "\\\"");
        String json = "{\"from\":\"Careerly <" + escapeJson(fromEmail) + ">\","
                + "\"to\":[\"" + escapeJson(email) + "\"],"
                + "\"subject\":\"Reset your Careerly password\","
                + "\"html\":\"<p>Hello " + escapeJson(escapedName) + ",</p><p>Use this link within 30 minutes to reset your password:</p><p><a href=\\\"" + escapeJson(escapedUrl) + "\\\">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>\"}";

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
            throw new IllegalStateException("Could not send password reset email.", exception);
        }
    }

    private String escapeJson(String value) {
        return value.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }

    private String hash(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] result = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(result.length * 2);
            for (byte value : result) {
                hex.append(String.format("%02x", value));
            }
            return hex.toString();
        } catch (Exception exception) {
            throw new IllegalStateException("Could not hash password reset token.", exception);
        }
    }
}
