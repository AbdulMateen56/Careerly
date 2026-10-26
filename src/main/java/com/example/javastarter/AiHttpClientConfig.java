package com.example.javastarter;

import java.net.http.HttpClient;
import java.time.Duration;

import org.springframework.boot.web.client.RestClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;

@Configuration
public class AiHttpClientConfig {
    @Bean
    RestClientCustomizer aiHttpTimeouts() {
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder()
                        .connectTimeout(Duration.ofSeconds(15))
                        .build());
        requestFactory.setReadTimeout(Duration.ofSeconds(90));
        return builder -> builder.requestFactory(requestFactory);
    }
}
