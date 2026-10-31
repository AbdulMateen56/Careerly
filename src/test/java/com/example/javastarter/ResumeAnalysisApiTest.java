package com.example.javastarter;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import static com.example.javastarter.ResumeTextExtractorTest.docxFile;
import static org.springframework.http.MediaType.MULTIPART_FORM_DATA;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "app.ai-test.enabled=true")
@AutoConfigureMockMvc
class ResumeAnalysisApiTest {
    @Autowired
    private MockMvc mockMvc;

    @Test
    void reportsWhenTheProviderIsNotConfiguredForConnectionTest() throws Exception {
        mockMvc.perform(post("/api/ai/test"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("AI_PROVIDER_NOT_CONFIGURED"));
    }

    @Test
    void reportsWhenTheProviderIsNotConfiguredForChat() throws Exception {
        mockMvc.perform(post("/api/ai/chat")
                        .contentType("application/json")
                        .content("""
                                {"question":"Hi"}
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("AI_PROVIDER_NOT_CONFIGURED"));
    }

    @Test
    void requiresConsentBeforeProcessingResume() throws Exception {
        mockMvc.perform(multipart("/api/analyze")
                        .file(docxFile("Java experience"))
                        .param("jobDescription", "Java engineer role")
                        .param("consentToExternalProcessing", "false"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value(
                        "Consent to send resume content to OpenAI is required."));
    }

    @Test
    void reportsWhenOpenAiIsNotConfigured() throws Exception {
        mockMvc.perform(multipart("/api/analyze")
                        .file(docxFile("Java experience"))
                        .param("jobDescription", "Java engineer role")
                        .param("consentToExternalProcessing", "true"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("AI_PROVIDER_NOT_CONFIGURED"));
    }

    @Test
    void rejectsAJobDescriptionThatIsOnlyWhitespace() throws Exception {
        mockMvc.perform(multipart("/api/analyze")
                        .file(docxFile("Java experience"))
                        .param("jobDescription", "   ")
                        .param("consentToExternalProcessing", "true")
                        .contentType(MULTIPART_FORM_DATA))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void rejectsResumeContentThatDoesNotMatchItsExtension() throws Exception {
        MockMultipartFile fakePdf = new MockMultipartFile(
                "resume", "resume.pdf", "application/pdf", "not a PDF".getBytes());

        mockMvc.perform(multipart("/api/analyze")
                        .file(fakePdf)
                        .param("jobDescription", "Java engineer role")
                        .param("consentToExternalProcessing", "true"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_RESUME"));
    }

    @Test
    void returnsAnActionableErrorWhenResumeIsMissing() throws Exception {
        mockMvc.perform(multipart("/api/analyze")
                        .param("jobDescription", "Java engineer role")
                        .param("consentToExternalProcessing", "true"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value("Choose a PDF or DOCX resume or a saved resume."));
    }
}
