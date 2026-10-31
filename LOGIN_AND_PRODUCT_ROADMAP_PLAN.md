# Login, Account, and Product Roadmap Plan

## Goal

Add login only where it creates clear user value: saving resume analyses, keeping career history private, returning to unfinished work, and enabling richer personalized recommendations without making the first analysis experience unnecessarily difficult.

The existing anonymous analysis flow should remain available for low-friction discovery. Users should only be required to authenticate when choosing a persistent account feature, such as saving a report.

## Recommended authentication approach

### MVP choice: Google or GitHub OAuth

Use Spring Security OpenID Connect for **Google Login** as the primary option, with GitHub Login as an optional second provider.

Recommended MVP behavior:

- Users can analyze a resume before logging in.
- A successful analysis is displayed immediately and is temporary while anonymous.
- Before saving, users see a clear "Sign in to save" action.
- OAuth begins through the Spring backend.
- The backend creates an HTTP-only, Secure session cookie after login.
- React never stores tokens or credentials in local storage.
- Backend endpoints derive the user ID from the authenticated server session.
- Logout invalidates the server session and clears the cookie.
- Account deletion is available through the account settings page.

This approach is preferred over implementing email/password registration in the MVP. It avoids password storage, reset flows, duplicate identity handling, and MFA setup while providing familiar login behavior.

### Authentication and session model

After OAuth succeeds:

1. Spring Security creates or updates an application `User` record.
2. The provider identity is mapped to the local user ID.
3. The backend establishes an HTTP-only session cookie.
4. The frontend calls `GET /api/me` to determine login state.
5. Protected endpoints require authentication and verify ownership by user ID.

For deployment on separate frontend and backend origins:

- Use HTTPS and `Secure` cookies.
- Configure `SameSite=None` if the sites remain on separate cross-site origins.
- Prefer one custom domain with `/` frontend and `/api` backend routing in the future to simplify cookies and CORS.
- Do not use bearer tokens in `localStorage` for persistent authentication.

## Data model

Recommended initial entities:

```text
User
- id
- email
- displayName
- avatarUrl
- authProvider
- authProviderSubject
- createdAt
- updatedAt

ResumeProfile
- id
- userId
- resumeText or objectStorageReference
- fileName
- parsedMetadata
- createdAt

Analysis
- id
- userId
- resumeId
- jobDescriptionText
- matchReportJson
- matchScore
- createdAt
- providerModel

ChatConversation
- id
- userId
- analysisId
- title
- createdAt
- updatedAt

ChatMessage
- id
- conversationId
- role
- content
- createdAt
```

Store personal documents in encrypted object storage when file persistence is introduced. Do not store resume text in application logs. Store the minimum required fields and document retention policies before launch.

## Backend plan

### Dependencies and configuration

- Add Spring Security and Spring Boot OAuth2 client dependencies.
- Add PostgreSQL persistence with Spring Data JPA.
- Configure Google OAuth client ID and secret using environment variables.
- Configure session timeout, secure cookies, CORS, and CSRF protection.
- Add Flyway migrations for schema evolution.

### API endpoints

```text
GET  /api/me                     Return current anonymous/authenticated state
GET  /oauth2/authorization/google Start Google login
POST /api/auth/logout             Invalidate session and clear cookie
GET  /api/account                 Return account profile
DELETE /api/account               Delete account data

POST   /api/analyses              Save an analysis for the current user
GET    /api/analyses              List saved analyses
GET    /api/analyses/{id}         Get one owned analysis
DELETE /api/analyses/{id}         Delete an owned analysis
PATCH  /api/analyses/{id}         Update title or notes

GET    /api/conversations         List saved conversations
GET    /api/conversations/{id}    Get owned conversation history
DELETE /api/conversations/{id}    Delete a conversation
```

Protect every user-owned endpoint with authentication and server-side ownership checks. Add pagination, field filtering, rate limits, audit timestamps, and deletion support before exposing public account features.

## Frontend plan

### Navigation and account states

Add:

- Sign in button in the top navigation.
- Account menu for signed-in users.
- Sign out action.
- Optional profile avatar and display name.
- Loading state while `/api/me` is resolved.
- Friendly authentication error screen.
- Clear anonymous-versus-saved status near results.

Suggested routes:

```text
/                Analyze resume and job description
/dashboard       Saved analyses and resume profiles
/analyses/:id    Saved analysis details and chat history
/account         Privacy, storage, and account deletion controls
```

Keep the current landing and analysis experience as the first screen. Do not place a mandatory login gate before analysis.

### Save flow

When a user selects "Save analysis":

1. If anonymous, redirect to login with a safe return URL to the current report.
2. After login, return to the report with a success indication.
3. Create the saved analysis through the authenticated API.
4. Change the UI status from "Temporary analysis" to "Saved analysis".
5. Never silently save a resume before consent.

A user must be able to cancel login without losing the current analysis state.

## New product functionality

Recommended in priority order:

### 1. Saved resumes and job searches

- Store resume versions with a recognizable name.
- Store target job descriptions and role titles.
- Let users reuse a previous resume without re-uploading.
- Compare different jobs against the same resume.

### 2. Analysis history and comparison

- Show saved match reports sorted by date or match score.
- Support a side-by-side comparison of resume versions or job descriptions.
- Track score and skill-gap changes over time.
- Let users add notes to analyses.

### 3. Job target and application tracker

- Add job title, employer, location, job URL, status, deadlines, and notes.
- Track stages such as saved, applied, interview, offer, and rejected.
- Link chat guidance and resume improvements to a selected job.
- Add calendar reminders for application and interview dates.

### 4. Resume profile and structured editing

- Extract education, experience, certifications, and skills into editable fields.
- Enable verified resume evidence for match explanations.
- Generate stronger bullets from user-approved achievements.
- Provide resume version export such as PDF or DOCX.

### 5. Learning and skill-gap plans

- Turn missing skills into a prioritized learning plan.
- Estimate effort by skill and experience level.
- Add courses, projects, certifications, and portfolio evidence.
- Track completed learning items and refresh the match report afterward.

### 6. Interview preparation workspace

- Generate role-specific questions from the resume and job description.
- Provide STAR-method answer prompts.
- Save question and answer practice notes.
- Add mock-interview feedback with separate factual, behavioral, and clarity scores.

### 7. Persistent career-chat memory

- Save conversations by analysis and job target.
- Generate user-approved conversation summaries.
- Allow users to view, edit, or delete stored memory.
- Separate temporary session context from explicit, persistent profile facts.

### 8. Account privacy controls

- Export account data.
- Delete individual analyses and conversations.
- Delete the entire account and associated content.
- Configure automatic deletion after a chosen period.
- Show provider sharing status before each AI request.

## Privacy, security, and abuse controls

Authentication must not weaken the existing privacy protections.

- Require provider consent for every new document submission.
- Do not log resume text, job descriptions, prompts, or model responses.
- Encrypt database backups and use encrypted object storage.
- Use signed, time-limited URLs for uploaded files.
- Add server-side ownership validation on every personal-data endpoint.
- Add CSRF protection for cookie-authenticated mutations.
- Add stricter rate limiting by authenticated user and IP address.
- Add provider usage budgets per user and per environment.
- Display provider processing and retention information before saving.
- Prevent account enumeration through login and support flows.
- Record security-relevant events without storing sensitive document content.
- Add automated deletion based on the chosen retention policy.

Before persistence is enabled, define whether account data may be processed by the AI provider and whether provider logging is disabled or retained by the provider.

## Recommended database

For the MVP, use managed PostgreSQL on the same provider or a dedicated managed PostgreSQL service.

Recommended:

- Flyway for migrations.
- Spring Data JPA for initial CRUD.
- UUID primary keys for externally visible IDs.
- Database timestamps in UTC.
- Soft deletion only when legal or recovery requirements justify it.

The temporary `ConcurrentHashMap` context store should remain only for short-lived anonymous context or be replaced by Redis when horizontally scaled. It must not become the user account or transcript database.

## Implementation phases

### Phase A — Authentication foundation

- [ ] Add Spring Security OAuth2 login.
- [ ] Configure Google OAuth and optional GitHub provider.
- [ ] Add secure session configuration and CSRF protection.
- [ ] Add `GET /api/me` and logout endpoint.
- [ ] Add authenticated navigation states and login return flow.
- [ ] Add tests for anonymous, authenticated, logout, and unauthorized access.

**Exit criteria:** A user can sign in and sign out securely, and the frontend accurately shows account state.

### Phase B — Account data model

- [ ] Add PostgreSQL and Flyway.
- [ ] Add `User` and provider identity mapping.
- [ ] Add account deletion and privacy settings.
- [ ] Add basic user auditing fields.
- [ ] Add migration and persistence tests.

**Exit criteria:** A user exists once per provider identity, and account records are owned and isolated correctly.

### Phase C — Saved analyses

- [ ] Add save-analysis API and database entities.
- [ ] Add analysis list/detail/delete endpoints.
- [ ] Add dashboard route and analysis cards.
- [ ] Let signed-in users open saved reports from history.
- [ ] Preserve anonymous temporary analysis until the user chooses to save.

**Exit criteria:** A user can analyze anonymously, login, save a report, and reopen it later.

### Phase D — Saved resumes and conversations

- [ ] Add resume-profile records.
- [ ] Support selecting a previous resume.
- [ ] Persist chat conversations by analysis.
- [ ] Add conversation list, rename, and delete controls.
- [ ] Separate current CV/JD context from older conversation history.

**Exit criteria:** Returning users can continue from an owned analysis without losing their previous context.

### Phase E — Career tracking

- [ ] Add job applications.
- [ ] Add status pipeline and notes.
- [ ] Add target deadlines and reminders.
- [ ] Add job-specific resume and chat views.
- [ ] Add export and data deletion controls.

**Exit criteria:** Careerly becomes a recurring career-workspace rather than a one-time analyzer.

### Phase F — Security and production hardening

- [ ] Add provider usage budgets and abuse controls.
- [ ] Add encrypted storage and retention automation.
- [ ] Add security headers and dependency scanning.
- [ ] Add backup and disaster-recovery procedures.
- [ ] Run privacy, access-control, and deletion tests.

**Exit criteria:** User data is protected, deletions work, and account endpoints resist unauthorized access.

## Feature recommendations for user experience

### High-value, low-risk additions

- Save analysis
- Resume and job-description version history
- Application tracker with status pipeline
- Conversation history
- Interview-question practice
- Skill-learning checklist
- Shareable non-personal report summary link

### Add only after core account behavior is stable

- PDF/DOCX resume export
- Resume document editor
- LinkedIn import
- Email notifications
- Employer/job board integrations
- Team or mentor sharing
- Recruiter-facing portals

## Success metrics

- Percentage of first-time anonymous analyses that become saved accounts or saved reports.
- Time from landing to first match result.
- Seven-day and thirty-day returning-user rate.
- Percentage of saved resumes reused for another job.
- Percentage of analyses that lead to chat follow-up.
- Job applications tracked per active user.
- Account deletion success rate.
- Provider cost per completed analysis.
- Authentication error and abandonment rate.
- Unauthorized endpoint access attempts.

## Decisions to make before implementation

1. OAuth provider: Google first, GitHub second, or both from launch?
2. Is account data allowed to persist resume text and chat messages?
3. Required data retention period for reports and resumes.
4. Is file persistence required, or is saving parsed text sufficient initially?
5. Is PostgreSQL available on the deployment provider?
6. Will frontend and backend share a custom domain later?
7. Should saving require login, or should login be optional through a guest account?

## Recommended implementation order

Build authentication foundation first, then saving reports, then conversation persistence, then the application tracker and learning plan. Login should be introduced as a value unlock rather than a mandatory barrier.
