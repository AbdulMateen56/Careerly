package com.example.javastarter;

public record CareerContext(
        String resumeText,
        String jobDescription,
        String resumeSummary,
        String jobDescriptionSummary,
        String matchSummary) {

    public CareerContext(String resumeText, String jobDescription) {
        this(resumeText, jobDescription, null, null, null);
    }
}
