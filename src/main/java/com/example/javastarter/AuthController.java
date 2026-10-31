package com.example.javastarter;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class AuthController {
    private final UserAccountRepository repository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final ResendEmailService resendEmailService;
    private final SecurityContextRepository securityContextRepository = new HttpSessionSecurityContextRepository();

    public AuthController(
            UserAccountRepository repository,
            PasswordEncoder passwordEncoder,
            AuthenticationManager authenticationManager,
            ResendEmailService resendEmailService) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.resendEmailService = resendEmailService;
    }

    @PostMapping("/auth/signup")
    public AuthResponse signup(
            @Valid @RequestBody SignupRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String email = normalizeEmail(request.email());
        if (repository.existsByEmail(email)) {
            throw new EmailAlreadyExistsException("An account already exists with this email. Sign in or use another email.");
        }

        String displayName = request.displayName().trim();
        UserAccount account = new UserAccount(
                email,
                passwordEncoder.encode(request.password()),
                displayName);
        repository.save(account);
        resendEmailService.sendWelcomeEmail(account.getEmail(), account.getDisplayName());

        Authentication authentication = authenticate(email, request.password());
        saveSession(authentication, httpRequest, httpResponse);
        return new AuthResponse(true, account.getId().toString(), account.getEmail(), account.getDisplayName());
    }

    @PostMapping("/auth/login")
    public AuthResponse login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String email = normalizeEmail(request.email());
        Authentication authentication;
        try {
            authentication = authenticate(email, request.password());
        } catch (BadCredentialsException exception) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email or password is incorrect.");
        }

        UserAccount account = repository.findByEmail(email).orElseThrow();
        saveSession(authentication, httpRequest, httpResponse);
        return new AuthResponse(true, account.getId().toString(), account.getEmail(), account.getDisplayName());
    }

    @PostMapping("/auth/logout")
    public LogoutResponse logout(HttpServletRequest request) {
        request.getSession(false);
        if (request.getSession(false) != null) {
            request.getSession(false).invalidate();
        }
        SecurityContextHolder.clearContext();
        return new LogoutResponse(true);
    }

    @GetMapping("/me")
    public MeResponse me() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || "anonymousUser".equals(authentication.getPrincipal())) {
            return new MeResponse(false, null, null, null);
        }

        UserAccount account = repository.findByEmail(authentication.getName()).orElse(null);
        if (account == null) {
            return new MeResponse(false, null, null, null);
        }
        return new MeResponse(true, account.getId().toString(), account.getEmail(), account.getDisplayName());
    }

    private Authentication authenticate(String email, String password) {
        return authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(email, password));
    }

    private void saveSession(Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, request, response);
        request.changeSessionId();
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(java.util.Locale.ROOT);
    }

    public record SignupRequest(
            @Email(message = "Enter a valid email address.")
            @NotBlank(message = "Email is required.")
            @Size(max = 320, message = "Email must be 320 characters or fewer.")
            String email,
            @NotBlank(message = "Display name is required.")
            @Size(min = 2, max = 100, message = "Display name must be between 2 and 100 characters.")
            String displayName,
            @NotBlank(message = "Password is required.")
            @Size(min = 8, max = 128, message = "Password must be between 8 and 128 characters.")
            String password) {
    }

    public record LoginRequest(
            @Email(message = "Enter a valid email address.")
            @NotBlank(message = "Email is required.")
            @Size(max = 320, message = "Email must be 320 characters or fewer.")
            String email,
            @NotBlank(message = "Password is required.")
            @Size(max = 128, message = "Password must be 128 characters or fewer.")
            String password) {
    }

    public record AuthResponse(boolean authenticated, String id, String email, String displayName) {
    }

    public record MeResponse(boolean authenticated, String id, String email, String displayName) {
    }

    public record LogoutResponse(boolean loggedOut) {
    }
}
