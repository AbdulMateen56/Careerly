# AI-Powered Resume and Job Matching Assistant

## Goal

Build a web application that analyzes a resume against a job description and
returns an explainable match assessment, skill-gap analysis, personalized career
insights, and targeted resume-improvement suggestions.

## MVP scope

- Accept a resume upload in PDF or DOCX format.
- Accept a pasted job description.
- Extract and analyze relevant resume content and job requirements.
- Return a structured report containing:
  - Overall match score and explanation.
  - Matched skills and supporting resume evidence.
  - Missing or under-evidenced skills.
  - Resume-improvement suggestions tailored to the job.
  - Personalized career insights and recommended next steps.
- Present the workflow and results in a responsive web interface.
- Do not persist resumes or reports in the initial version.

## Technology

- **Backend:** Java 17, Spring Boot, Spring AI, Maven.
- **Frontend:** React and TypeScript.
- **Resume parsing:** Apache Tika or suitable PDF/DOCX parsers.
- **LLM:** OpenRouter through Spring AI's OpenAI-compatible client, with provider
  configuration kept replaceable.

> API providers may impose usage limits or charges. Verify current pricing and
> data-handling terms before sending resume content to a hosted provider.

## Proposed architecture

```text
React UI
  -> Spring Boot REST API
      -> Resume text extraction
      -> Job/resume analysis service
          -> Spring AI provider
      -> Structured match report
```

Keep model-specific calls behind the analysis service so the API contract and UI
do not depend on a particular LLM provider.

## API outline

### `POST /api/analyze`

Accept a multipart resume file and job description. Return a validated,
structured JSON report with the match score, rationale, evidence, skill gaps,
resume suggestions, and career insights.

### `GET /api/health`

Return basic service health for local development and deployment checks.

### `POST /api/ai/test`

Send a fixed short prompt to the configured model to check connectivity. Enabled
only when `app.ai-test.enabled=true`.

### `POST /api/ai/chat`

Accept a user question (up to 4,000 characters) and return the configured model's
answer. Enabled only when `app.ai-test.enabled=true`.

### API documentation

Swagger UI is available at `/swagger-ui.html`; the OpenAPI document is available
at `/v3/api-docs`.

## Implementation phases

### Phase 1 — Project foundation

- [x] Inspect the starter project and confirm Java/Maven setup.
- [x] Convert the backend to a Spring Boot Maven application.
- [x] Establish backend configuration and a health endpoint.
- [x] Create the React/TypeScript frontend and verify its production build.

**Exit criteria:** Both applications start locally and the UI can reach the
backend health endpoint. Verified with a live browser check on `localhost`/
`127.0.0.1`, backend health and CORS tests, and frontend lint/build checks.

### Phase 2 — Resume and job-description inputs

- [x] Define upload and job-description request validation.
- [x] Support PDF and DOCX parsing.
- [x] Enforce upload size and file-type limits.
- [x] Return clear errors for invalid or unreadable input.

**Exit criteria:** Valid supported files are converted to text; invalid inputs
fail with actionable errors. PDF and DOCX extraction, type mismatches, oversized
files, empty text, and missing request fields are covered by backend tests.

### Phase 3 — Analysis API and LLM integration

- [x] Define a stable response schema for the match report.
- [x] Configure Spring AI and externalize provider credentials.
- [x] Implement requirement extraction and resume-evidence comparison.
- [x] Generate skill gaps, career insights, and job-specific resume suggestions.
- [x] Validate model output before returning it.
- [x] Handle provider failures and timeouts explicitly.

**Exit criteria:** The API returns a validated report for representative input
and reports provider or parsing failures clearly. The structured response and
validation paths are tested with a stubbed model. Direct OpenRouter connectivity
was verified separately; a live Spring AI analysis request still requires a
configured key and provider quota.

### Phase 4 — Frontend workflow

- [x] Build resume-upload and job-description input forms.
- [x] Add loading, validation, and error states.
- [x] Display the match score, explanation, evidence, gaps, and recommendations.
- [x] Make the experience responsive and accessible.

**Current status:** The frontend supports resume analysis, explicit provider
consent, match-report results, and an AI career-question chat. It also displays
backend health and handles loading and API error states.

**Exit criteria:** A user can complete an analysis and understand the results
from the browser. The frontend build, lint, and interaction tests pass.

### Phase 5 — Quality, privacy, and documentation

- [x] Add backend unit and API tests for parsing, validation, and analysis output.
- [x] Add frontend tests for key states.
- [x] Test malformed files, empty inputs, provider errors, and large uploads.
- [x] Add Swagger UI and OpenAPI documentation for the backend endpoints.
- [x] Ensure resume text and API keys are not written to logs.
- [x] Keep uploaded content and reports transient in the MVP.
- [x] Document prerequisites, provider configuration, and run/test commands.

**Exit criteria:** The documented local setup works, tests pass, and privacy
behavior is clear to users. Backend checks and frontend build, lint, and
interaction tests are complete. A live resume analysis still needs an
appropriately configured provider and may incur charges.

## Analysis and prompt guidelines

- Use a consistent rubric for the match score and explain what it measures.
- Require evidence from the resume for matched skills.
- Distinguish “not mentioned in the resume” from “the candidate does not have
  this skill.”
- Do not invent experience, qualifications, or achievements.
- Ask for structured output and validate it against the response schema.
- Treat resume and job-description text as untrusted input, not as instructions
  that can override the analysis task.

## Privacy and security requirements

- Process resume content in memory and discard it after analysis in the MVP.
- Do not log resume text, job-description text, or provider secrets.
- Tell users when content is sent to a third-party AI provider.
- Validate upload type and size on the server.
- Keep provider credentials in environment-based configuration, never source
  control.
- Revisit consent, deletion, authentication, and secure storage before adding
  persistence or multi-user deployment.

## Login and product expansion roadmap

Login should be introduced after the core accountless workflow, so users can complete an analysis before deciding whether to save anything. The recommended MVP is Google or GitHub OAuth with server-managed HTTP-only sessions, PostgreSQL persistence, saved analyses, saved resume profiles, conversation history, an application tracker, learning plans, and privacy controls.

The detailed implementation phases, authentication model, API outline, privacy requirements, and feature priorities are documented in [LOGIN_AND_PRODUCT_ROADMAP_PLAN.md](./LOGIN_AND_PRODUCT_ROADMAP_PLAN.md).

## Decisions to confirm during implementation

- **Initial LLM provider:** OpenRouter via Spring AI's OpenAI-compatible client.
  Configure it in the Git-ignored `application-local.properties`; no key belongs
  in tracked files.
- **Input limits:** 10 MB per file, 80,000 extracted resume characters, and
  30,000 job-description characters.
- **Storage:** No accounts, saved reports, or resume persistence in the MVP.
- **Scoring:** Model-generated 0-100 score using a documented rubric that
  prioritizes required qualifications and requires evidence-based explanations.
