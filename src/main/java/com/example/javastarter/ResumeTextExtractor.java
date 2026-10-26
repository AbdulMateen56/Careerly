package com.example.javastarter;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;

import org.apache.tika.Tika;
import org.apache.tika.exception.TikaException;
import org.apache.tika.metadata.Metadata;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
public class ResumeTextExtractor {
    public static final long MAX_FILE_SIZE = 10 * 1024 * 1024;
    public static final int MAX_TEXT_LENGTH = 80_000;

    private static final String PDF_MEDIA_TYPE = "application/pdf";
    private static final String DOCX_MEDIA_TYPE =
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    private final Tika tika = new Tika();

    public String extract(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidResumeException("Upload a non-empty PDF or DOCX resume.");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new InvalidResumeException("Resume must be 10 MB or smaller.");
        }

        String filename = file.getOriginalFilename();
        String extension = getExtension(filename);
        if (!extension.equals("pdf") && !extension.equals("docx")) {
            throw new InvalidResumeException("Resume must be a PDF or DOCX file.");
        }

        try {
            byte[] content = file.getBytes();
            String mediaType = tika.detect(content, filename);
            boolean supportedContent = extension.equals("pdf")
                    ? mediaType.equals(PDF_MEDIA_TYPE)
                    : mediaType.equals(DOCX_MEDIA_TYPE);
            if (!supportedContent) {
                throw new InvalidResumeException(
                        "The uploaded file content does not match its PDF or DOCX extension.");
            }

            String text = tika.parseToString(
                    new ByteArrayInputStream(content), new Metadata(), MAX_TEXT_LENGTH + 1);
            if (text.length() > MAX_TEXT_LENGTH) {
                throw new InvalidResumeException(
                        "Resume text is too long to analyze. Keep extracted text under 80,000 characters.");
            }
            if (text.isBlank()) {
                throw new InvalidResumeException(
                        "No readable text was found. Use a text-based PDF or DOCX resume.");
            }
            return text.strip();
        } catch (IOException | TikaException exception) {
            throw new InvalidResumeException(
                    "Could not read the resume. Check that it is a valid, unencrypted PDF or DOCX file.",
                    exception);
        }
    }

    private String getExtension(String filename) {
        if (filename == null) {
            return "";
        }
        int extensionIndex = filename.lastIndexOf('.');
        if (extensionIndex < 0 || extensionIndex == filename.length() - 1) {
            return "";
        }
        return filename.substring(extensionIndex + 1).toLowerCase(Locale.ROOT);
    }
}
