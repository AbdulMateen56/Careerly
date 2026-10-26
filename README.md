# AI-Powered Resume and Job Matching Assistant

The project contains a Java 17 Spring Boot API and a React/TypeScript frontend.
See [PLAN.md](./PLAN.md) for the product scope and implementation phases.

## Prerequisites

- Java 17 or newer.
- Node.js 20.9 or newer and npm.
- Internet access on the first Maven run so the Maven wrapper can download Maven
  and dependencies.

Maven does not need to be installed globally; use the included `mvnw.cmd`.

## Run locally

Start the backend in PowerShell:

```powershell
.\mvnw.cmd spring-boot:run
```

The API health endpoint is available at `http://localhost:8080/api/health`.
For a custom frontend origin, set `FRONTEND_ORIGINS` before starting the
backend; the default allows both `localhost:5173` and `127.0.0.1:5173`.

Start the frontend in another PowerShell terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
The frontend checks the backend health endpoint when it loads. To use a
different backend URL, set `VITE_API_BASE_URL` in `frontend/.env.local`.
The page lets you upload a PDF or DOCX resume, paste a job description, and
review the resulting match score, evidence, skill gaps, and recommendations.
Resume analysis requires explicit consent because the resume and job
description are sent to the configured AI provider. The career-question chat
uses `POST /api/ai/chat` and requires `app.ai-test.enabled=true`.

## Demo deployment on Render

Render can host the React frontend as a free static site and the Spring Boot
API as a Docker web service. Each receives a free `onrender.com` URL; a custom
domain is optional. Free backend services sleep after 15 minutes without
traffic and may take about a minute to wake. These free services are intended
for demos, not production.

Deploy the backend first from the GitHub repository:

- Create a **Web Service**, select the repository and `main` branch, and choose
  **Docker** as the runtime.
- Leave the Dockerfile path as `./Dockerfile`; set the health check path to
  `/api/health`; choose the **Free** plan.
- Set `SPRING_AI_MODEL_CHAT` to `openai`, `OPENAI_API_KEY` to a replacement
  OpenRouter key, and `SPRING_AI_OPENAI_CHAT_OPTIONS_MODEL` to a model available
  to your account (for example, `google/gemma-4-26b-a4b-it`).
- Keep `AI_TEST_ENABLED` set to `false` unless you intentionally want to expose
  the AI chat/test endpoints. The app has no authentication or application-
  level rate limit, so public endpoints can cause provider usage.

After the backend deploys, copy its `https://...onrender.com` URL. Create a
**Static Site** from the same repository and `main` branch, with root directory
`frontend`, build command `npm ci && npm run build`, and publish directory
`dist`. Set the build-time environment variable `VITE_API_BASE_URL` to the
backend URL (no trailing slash).

Finally, set the backend's `FRONTEND_ORIGINS` environment variable to the exact
frontend `https://...onrender.com` origin, then redeploy the backend. Verify
`<backend-url>/api/health` returns `{"status":"UP"}` before testing the website.
Keep provider keys only in the hosting dashboard's secret environment
variables, never in GitHub. Hosted AI requests may incur charges and transmit
resume content to the configured provider; enforce provider usage limits and
only test with resumes you have permission to submit.

## Configure AI analysis

The backend uses OpenAI-compatible chat providers through Spring AI. The
application starts without an API key so you can run the health endpoint and
frontend, but analysis requests return `503 AI_PROVIDER_NOT_CONFIGURED` until
credentials are configured.

For OpenRouter, make a private config file in the project root by copying the
example:

```powershell
Copy-Item application-local.properties.example application-local.properties
notepad application-local.properties
```

Replace `PASTE_YOUR_OPENROUTER_KEY_HERE` with your key, save the file, and start
the backend from the project root:

```powershell
.\mvnw.cmd spring-boot:run
```

If you already have `application-local.properties`, do not overwrite it; add
`app.ai-test.enabled=true` to that file to turn on the local connection-test
endpoint. `application-local.properties` is ignored by Git and must never be
committed or shared. If you previously set `OPENAI_API_KEY` in this terminal,
remove it so it does not override the local file:

```powershell
Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
```

The example selects OpenRouter's `google/gemma-4-26b-a4b-it` model and enables
the optional AI connection-test endpoint for local development. You may change
the model to any model enabled for your OpenRouter account. Provider requests
may incur charges and send resume and job-description content to OpenRouter; the
analysis endpoint requires explicit consent on every request. The connection-
test endpoint sends a fixed, short prompt, can incur a small charge, and is
disabled by default unless `app.ai-test.enabled=true`.

## Backend API

### Swagger UI

Start the backend, then open `http://localhost:8080/swagger-ui.html` to explore
and try the documented API endpoints. The AI connection-test endpoint appears
only when `app.ai-test.enabled=true`.

The OpenAPI JSON document is available at `http://localhost:8080/v3/api-docs`.

### `GET /api/health`

Returns `{"status":"UP"}`.

### `POST /api/ai/chat`

When `app.ai-test.enabled=true`, accepts a JSON question and returns the model's
answer. Questions must be non-blank and no longer than 4,000 characters. Each
request is sent to the configured AI provider and may incur a charge.

```powershell
$body = @{ question = "How do I prepare for a Java interview?" } |
  ConvertTo-Json

Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:8080/api/ai/chat" `
  -ContentType "application/json" `
  -Body $body
```

### `POST /api/ai/test`

When `app.ai-test.enabled=true`, sends a fixed, short greeting prompt to the
configured AI provider and returns its reply. The request takes no body and
does not send any resume or job-description data. It may incur a small provider
charge.

With the local OpenRouter settings enabled, run:

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8080/api/ai/test"
```

### `POST /api/analyze`

Send a multipart form containing:

- `resume`: a text-readable PDF or DOCX file, at most 10 MB.
- `jobDescription`: non-blank text, at most 30,000 characters.
- `consentToExternalProcessing`: `true`, confirming the resume and job
  description may be sent to OpenAI for analysis.

Example from PowerShell:

```powershell
curl.exe -X POST http://localhost:8080/api/analyze `
  -F "resume=@C:\path\to\resume.pdf" `
  -F "jobDescription=Java backend engineer with Spring experience" `
  -F "consentToExternalProcessing=true"
```

The JSON response contains a match score and explanation, summary, matched
skills with resume evidence, skill gaps with `NOT_MENTIONED` or
`UNDER_EVIDENCED` status, resume improvements, and career insights. Invalid
uploads return `400`; an unavailable AI provider returns `503`; provider or
invalid-model-response failures return `502`. OpenAI requests use bounded
connection/read timeouts and limited retries. Resume text is processed in memory
and is not persisted or logged by the application.

## Verify

Run backend tests:

```powershell
.\mvnw.cmd test
```

Check frontend types and production build:

```powershell
cd frontend
npm run build
npm run lint
npm test
```
