package com.example.javastarter;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(PasswordResetController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class PasswordResetControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private PasswordResetService passwordResetService;

    @Test
    void forgotPasswordAlwaysReturnsTheSameMessage() throws Exception {
        mockMvc.perform(post("/api/auth/password/forgot")
                        .contentType("application/json")
                        .content("{\"email\":\"person@example.com\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message")
                        .value("If an account exists for this email, a password reset link has been sent."));

        verify(passwordResetService).requestReset("person@example.com");
    }

    @Test
    void resetPasswordReportsInvalidToken() throws Exception {
        doThrow(new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST,
                "This reset link is invalid or has already been used."))
                .when(passwordResetService).resetPassword("bad-token", "NewPassword123");

        mockMvc.perform(post("/api/auth/password/reset")
                        .contentType("application/json")
                        .content("{\"token\":\"bad-token\",\"password\":\"NewPassword123\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void resetPasswordRejectsShortPasswords() throws Exception {
        mockMvc.perform(post("/api/auth/password/reset")
                        .contentType("application/json")
                        .content("{\"token\":\"valid-token\",\"password\":\"short\"}"))
                .andExpect(status().isBadRequest());
    }
}
