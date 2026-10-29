package com.example.javastarter;

public class ChatRateLimitException extends RuntimeException {
    public ChatRateLimitException(String message) {
        super(message);
    }
}
