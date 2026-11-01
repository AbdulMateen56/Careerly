package com.example.javastarter;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth/password")
public class PasswordResetController {
    private final PasswordResetService passwordResetService;

    public PasswordResetController(PasswordResetService passwordResetService) {
        this.passwordResetService = passwordResetService;
    }

    @PostMapping("/forgot")
    public PasswordResetMessage forgot(@Valid @RequestBody ForgotRequest request) {
        passwordResetService.requestReset(request.email());
        return new PasswordResetMessage("If an account exists for this email, a password reset link has been sent.");
    }

    @PostMapping("/reset")
    public PasswordResetMessage reset(@Valid @RequestBody ResetRequest request) {
        passwordResetService.resetPassword(request.token(), request.password());
        return new PasswordResetMessage("Your password has been reset. You can now sign in.");
    }

    public record ForgotRequest(
            @Email(message = "Enter a valid email address.")
            @NotBlank(message = "Email is required.")
            @Size(max = 320, message = "Email must be 320 characters or fewer.")
            String email) {
    }

    public record ResetRequest(
            @NotBlank(message = "Reset token is required.")
            @Size(max = 128, message = "Reset token is too long.")
            String token,
            @NotBlank(message = "New password is required.")
            @Size(min = 8, max = 128, message = "Password must be between 8 and 128 characters.")
            String password) {
    }

    public record PasswordResetMessage(String message) {
    }
}
