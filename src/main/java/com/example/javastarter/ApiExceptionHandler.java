package com.example.javastarter;

import java.util.List;

import jakarta.validation.ConstraintViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(EmailAlreadyExistsException.class)
    public ResponseEntity<ApiError> handleEmailAlreadyExists(EmailAlreadyExistsException exception) {
        return error(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", exception.getMessage());
    }

    @ExceptionHandler(InvalidResumeException.class)
    public ResponseEntity<ApiError> handleInvalidResume(InvalidResumeException exception) {
        return error(HttpStatus.BAD_REQUEST, "INVALID_RESUME", exception.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiError> handleIllegalArgument(IllegalArgumentException exception) {
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", exception.getMessage());
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiError> handleConstraintViolation(ConstraintViolationException exception) {
        List<String> messages = exception.getConstraintViolations().stream()
                .map(violation -> violation.getMessage())
                .sorted()
                .toList();
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", String.join(" ", messages));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleInvalidRequestBody(MethodArgumentNotValidException exception) {
        List<String> messages = exception.getBindingResult().getFieldErrors().stream()
                .map(fieldError -> fieldError.getDefaultMessage())
                .filter(message -> message != null)
                .distinct()
                .sorted()
                .toList();
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", String.join(" ", messages));
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiError> handleMissingParameter(MissingServletRequestParameterException exception) {
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                "Required request field is missing: " + exception.getParameterName() + ".");
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ApiError> handleMissingPart(MissingServletRequestPartException exception) {
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                "Required upload field is missing: " + exception.getRequestPartName() + ".");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiError> handleUploadTooLarge(MaxUploadSizeExceededException exception) {
        return error(HttpStatus.BAD_REQUEST, "RESUME_TOO_LARGE", "Resume must be 10 MB or smaller.");
    }

    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ApiError> handleMultipartError(MultipartException exception) {
        return error(HttpStatus.BAD_REQUEST, "INVALID_MULTIPART_REQUEST",
                "Could not read the upload. Send a multipart form with a PDF or DOCX resume.");
    }

    @ExceptionHandler(ChatGuardrailException.class)
    public ResponseEntity<ApiError> handleChatGuardrail(ChatGuardrailException exception) {
        return error(HttpStatus.BAD_REQUEST, "CHAT_GUARDRAIL", exception.getMessage());
    }

    @ExceptionHandler(ChatRateLimitException.class)
    public ResponseEntity<ApiError> handleChatRateLimit(ChatRateLimitException exception) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", "60")
                .body(new ApiError("CHAT_RATE_LIMITED", exception.getMessage()));
    }

    @ExceptionHandler(AnalysisProviderUnavailableException.class)
    public ResponseEntity<ApiError> handleProviderUnavailable(AnalysisProviderUnavailableException exception) {
        return error(HttpStatus.SERVICE_UNAVAILABLE, "AI_PROVIDER_NOT_CONFIGURED", exception.getMessage());
    }

    @ExceptionHandler(AnalysisProviderException.class)
    public ResponseEntity<ApiError> handleProviderFailure(AnalysisProviderException exception) {
        return error(HttpStatus.BAD_GATEWAY, "AI_ANALYSIS_FAILED",
                "The AI provider could not return a valid analysis. Please try again.");
    }

    private ResponseEntity<ApiError> error(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).body(new ApiError(code, message));
    }

    public record ApiError(String code, String message) {
    }
}
