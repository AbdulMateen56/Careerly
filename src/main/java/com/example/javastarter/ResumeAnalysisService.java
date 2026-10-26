package com.example.javastarter;

public interface ResumeAnalysisService {
    MatchReport analyze(String resumeText, String jobDescription);

    String ask(String question);

    String testConnection();
}
