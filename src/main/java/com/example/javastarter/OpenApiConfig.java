package com.example.javastarter;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {
    @Bean
    OpenAPI resumeAssistantOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Resume and Job Matching Assistant API")
                        .version("1.0")
                        .description("""
                                APIs for checking service health, testing the configured AI provider,
                                asking the AI model questions, and analyzing a resume against a job description.

                                The AI chat and test endpoints send prompts to the configured provider.
                                The analysis endpoint requires consent before resume and job-description
                                text is sent to that provider.
                                """));
    }
}
