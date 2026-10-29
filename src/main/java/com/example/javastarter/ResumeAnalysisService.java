package com.example.javastarter;

import java.util.List;

public interface ResumeAnalysisService {
    MatchReport analyze(String resumeText, String jobDescription);

    String ask(String question);

    default String ask(String question, List<ChatMessage> history) {
        return ask(question);
    }

    default String ask(String question, List<ChatMessage> history, CareerContext context) {
        return ask(question, history);
    }

    String testConnection();
}
