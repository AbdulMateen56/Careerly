package com.example.javastarter;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.Test;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.mock.web.MockMultipartFile;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ResumeTextExtractorTest {
    private final ResumeTextExtractor extractor = new ResumeTextExtractor();

    @Test
    void extractsTextFromDocx() throws IOException {
        MockMultipartFile file = docxFile("A resume with Java and Spring experience.");

        String text = extractor.extract(file);

        assertTrue(text.contains("Java and Spring experience"));
    }

    @Test
    void extractsTextFromPdf() throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (PDDocument document = new PDDocument()) {
            PDPage page = new PDPage();
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(50, 700);
                content.showText("A resume with Java and Spring experience.");
                content.endText();
            }
            document.save(output);
        }
        MockMultipartFile file = new MockMultipartFile(
                "resume", "resume.pdf", "application/pdf", output.toByteArray());

        String text = extractor.extract(file);

        assertTrue(text.contains("Java and Spring experience"));
    }

    @Test
    void rejectsUnsupportedFileExtension() {
        MockMultipartFile file = new MockMultipartFile(
                "resume", "resume.txt", "text/plain", "resume".getBytes(StandardCharsets.UTF_8));

        InvalidResumeException exception = assertThrows(
                InvalidResumeException.class, () -> extractor.extract(file));

        assertEquals("Resume must be a PDF or DOCX file.", exception.getMessage());
    }

    @Test
    void rejectsContentThatDoesNotMatchItsExtension() {
        MockMultipartFile file = new MockMultipartFile(
                "resume", "resume.pdf", "application/pdf", "not a PDF".getBytes(StandardCharsets.UTF_8));

        assertThrows(InvalidResumeException.class, () -> extractor.extract(file));
    }

    @Test
    void rejectsFilesOverTheUploadLimit() {
        MockMultipartFile file = new MockMultipartFile(
                "resume",
                "resume.pdf",
                "application/pdf",
                new byte[(int) ResumeTextExtractor.MAX_FILE_SIZE + 1]);

        InvalidResumeException exception = assertThrows(
                InvalidResumeException.class, () -> extractor.extract(file));

        assertEquals("Resume must be 10 MB or smaller.", exception.getMessage());
    }

    @Test
    void rejectsDocxFilesWithoutReadableText() throws IOException {
        MockMultipartFile file = docxFile("");

        InvalidResumeException exception = assertThrows(
                InvalidResumeException.class, () -> extractor.extract(file));

        assertEquals("No readable text was found. Use a text-based PDF or DOCX resume.", exception.getMessage());
    }

    @Test
    void rejectsResumesWithTooMuchExtractedText() throws IOException {
        MockMultipartFile file = docxFile("a".repeat(ResumeTextExtractor.MAX_TEXT_LENGTH + 1));

        InvalidResumeException exception = assertThrows(
                InvalidResumeException.class, () -> extractor.extract(file));

        assertTrue(exception.getMessage().contains("80,000 characters"));
    }

    static MockMultipartFile docxFile(String text) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8)) {
            addEntry(zip, "[Content_Types].xml", """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                      <Default Extension="xml" ContentType="application/xml"/>
                      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
                    </Types>
                    """);
            addEntry(zip, "_rels/.rels", """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
                    </Relationships>
                    """);
            addEntry(zip, "word/document.xml", """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                      <w:body><w:p><w:r><w:t>%s</w:t></w:r></w:p></w:body>
                    </w:document>
                    """.formatted(escapeXml(text)));
        }
        return new MockMultipartFile(
                "resume",
                "resume.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                output.toByteArray());
    }

    private static void addEntry(ZipOutputStream zip, String name, String content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private static String escapeXml(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
