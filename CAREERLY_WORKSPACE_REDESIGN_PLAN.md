# Careerly Workspace and Dashboard Redesign Plan

## Purpose

Convert Careerly from a single landing page that also acts as an analyzer,
dashboard, and chat into a clear workspace application for signed-in users.

The core recommendation from the product feedback is:

> Do not build another dashboard layer on top of the existing page. Build a
> dedicated workspace and use clear routes for each major user task.

This plan preserves the existing analysis workflow while making saved work,
next actions, and account controls easier to discover.

## Product decisions

### Approved for the first implementation

1. Dedicated signed-in workspace routes.
2. A persistent top navigation and workspace sidebar.
3. A real Dashboard page instead of the account dashboard modal.
4. A compact New Analysis page or panel instead of a large homepage form.
5. A dedicated Analysis Details page for saved analyses.
6. Personal user-menu actions limited to Profile, Settings, and Sign out in the
   first release.
7. A focused information hierarchy: match score first, skill gaps second,
   resume fixes third, career insights fourth.
8. Responsive desktop and mobile navigation with the same task model.

### Defer until existing foundations are extended

- Resume Vault upload/version management
- Job/application tracking
- Interview Prep as a persistent feature
- Skill Gap Tracker with progress and learning-plan data
- Billing
- AI Session counts backed by persisted conversation analytics

The current saved-analysis record already contains enough information for a
Dashboard and Analysis Details page. No database schema change is required for
Phase 1.

## Information architecture

### Anonymous experience

Keep the existing public analysis workflow. The landing hero may remain for users
who are not signed in and before they complete an analysis.

Suggested routes:

```text
/                       Public landing and anonymous analyzer
/sign-in                Account modal or dedicated route
```

A signed-in user should not see the public landing experience as their home page.
After successful authentication, navigate to `/dashboard`.

### Signed-in experience

```text
/dashboard              Personalized overview
/analyses               Saved analysis list
/analyses/:id           Analysis details
/analyze                New analysis workspace
/coach                  Current AI Career Coach conversation
/settings               Profile and account settings
```

Suggested navigation:

```text
Careerly
Dashboard
Analyses
AI Coach
+ New Analysis
Mats ▼
```

The profile menu should contain:

```text
Profile
Settings
Sign out
```

## Route implementation

Add React Router support to the frontend and migrate application state behind a
small route-aware shell.

Initial route split:

- `App.tsx`: application bootstrap, authentication state, saved analyses,
  and route layout.
- `DashboardPage.tsx`: signed-in summary and recent work.
- `AnalysesPage.tsx`: searchable/filterable saved-analysis list.
- `AnalysisDetailsPage.tsx`: restored report and AI coach context.
- `NewAnalysisPage.tsx`: compact resume/JD analysis form.
- `CoachPage.tsx`: dedicated career conversation experience.
- `AccountMenu.tsx`: profile/settings/sign-out controls.

For the MVP, these may be components in fewer files, but route boundaries and
page components should be established before styling is expanded.

## Dashboard page

Route: `/dashboard`

### Header

```text
Welcome back, Mats.
You're closer than you think.
[ Analyze New Opportunity ]
```

### Summary cards

1. Average Match Score
2. Saved Analyses
3. Skill Gaps Requiring Attention
4. Optional AI Sessions card only after conversation persistence exists

Use existing saved-analysis data for all four metrics where possible. Do not show
an AI Session count based on estimates because that would be misleading.

### Recent Analyses

Show the five most recently updated or created analyses with:

- Job/analysis title
- Match score
- Number of skill gaps without evidence
- Saved date
- Open action
- Delete action through confirmation

This section should support search and a link to the complete Analyses page.

### Recommended next action

Derive the primary action from the latest saved report:

- Continue the latest analysis
- Review the strongest skill gap first
- Start a new analysis when no saved work exists

### Empty state

New users should see a clear first-run card explaining what they receive from a
new analysis and a prominent start action.

## Analyses page

Route: `/analyses`

Functions in the MVP:

- Search by title, resume filename, or job description
- Sort by newest, highest match, or largest skill-gap count
- Filter by match band if useful and derivable locally
- Restore/open a saved analysis
- Delete a saved analysis with confirmation

The page is a complete list, not a modal.

## New Analysis page

Route: `/analyze`

The existing upload and job-description workflow should become a compact card or
focused two-column workspace rather than a large homepage section.

### Priorities

- Resume file and selected filename are visible first.
- Job description is visible next.
- Provider consent remains explicit.
- Analysis progress and errors stay near the form.
- A successful analysis stays in the application and offers Save and View Details.

### Unsaved state

New analysis should not automatically navigate away from the form before the user
chooses whether to save. Anonymous users may continue; saving prompts login as
before.

## Analysis Details page

Route: `/analyses/:id`

This page should replace the previous pattern of restoring the complete report
back into the analyzer page solely to view it.

### Layout

```text
Analysis title and saved date
Match score and concise explanation

Match overview
Matched skills and evidence
Missing and under-evidenced skills
Resume improvements
Career insights

AI Coach
```

### Visual priority

The information hierarchy must be:

1. Match score
2. Missing or under-evidenced skills
3. Resume fixes
4. Matched skills
5. Career insights

AI Coach should be accessible from the details page and navigable independently.

### Existing backend support

The backend already provides:

- `GET /api/analyses`
- `GET /api/analyses/{id}`
- `POST /api/analyses/{id}/restore`
- `DELETE /api/analyses/{id}`

For a details page, prefer `GET /api/analyses/{id}` for the report, then use the
restore endpoint only when the user explicitly chooses to continue the saved
analysis in the AI Coach or existing analyzer context.

No backend schema change is required for this page.

## AI Coach

Route: `/coach`

The coach should be removed from the bottom of the public/analyzer page and
become a dedicated workspace, with the current saved analysis available as
context in the header or sidebar.

For the first release:

- Keep the latest active conversation in session storage.
- Show the selected analysis context.
- Keep suggested prompts based on the active report.
- Provide a clear Select Analysis / New Conversation action.
- Do not present an AI Session count until sessions are persisted.

A persistent coaching history and cross-device coach archive are later phases.

## Profile menu

The user-name control should open a small account menu instead of the career
workspace modal.

MVP menu items:

- Profile: display name, email, account status
- Settings: privacy or account preference placeholders only if data-backed
- Sign out

Do not display Billing until billing exists. Do not display Resume Vault or
Application Tracking until those product capabilities exist.

## Removal plan for the existing modal

Remove the current `accountPanelOpen` dashboard modal and its account-panel CSS.
The modal should not remain as a hidden fallback for dashboard behavior.

Replace it with route navigation:

```text
Mats -> Account menu
Dashboard -> /dashboard
Analyses -> /analyses
AI Coach -> /coach
New Analysis -> /analyze
```

The existing saved-analysis restore behavior can remain behind `Open` and
`Continue latest analysis` actions, with restoration leading to Analysis Details
or Coach context.

## Public landing and authenticated dashboard behavior

Decide at the application route level rather than conditionally placing the same
large homepage beneath a signed-in menu.

### Signed-in first visit or refresh

- `/` should redirect authenticated users to `/dashboard`.
- `/dashboard` and `/analyses/:id` should reload authentication state first.
- Direct route refresh should work because the Vite deployment serves `index.html`.

### Public behavior

- Anonymous users keep access to `/` and the analysis workflow.
- Authenticated users can still navigate to `/analyze` intentionally.
- Signing in from an action such as Save Analysis should return to the requested
  route or analysis state where practical.

## Implementation phases

### Phase 1 — Route and shell foundation

- Add React Router.
- Introduce authenticated workspace layout and route guard behavior.
- Add persistent Dashboard, Analyses, AI Coach, and New Analysis navigation.
- Replace the name button with a small account menu.
- Redirect signed-in users from `/` to `/dashboard`.

Exit criteria:

- Signed-in users land in the workspace rather than the public analyzer hero.
- Browser refresh/deep links preserve the selected route.
- Account actions no longer open the dashboard modal.
- Existing sign-in, sign-up, logout, and password-reset flows remain intact.

### Phase 2 — Dashboard page

- Move dashboard summary cards out of the modal.
- Add personalized welcome content.
- Add average match, saved analyses, skill-gap, and activity summary cards.
- Add recent analyses and recommended next action.
- Add the empty state and response layout for mobile.

Exit criteria:

- Dashboard metrics reflect saved-analysis data.
- Recent analyses are actionable.
- A new user has a clear first-analysis path.
- There are no misleading session or resume counts.

### Phase 3 — Analyses list page

- Add `/analyses` route and complete saved-analysis list.
- Add search and sorting.
- Connect Open, Continue, and Delete actions.
- Move analytics-card interactions out of the dashboard if duplicate content is
  unnecessary.

Exit criteria:

- Users can find, open, and delete saved analyses without a modal.
- Empty, loading, error, and no-search-results states are clear.
- Actions remain protected by authentication and existing ownership checks.

### Phase 4 — New Analysis page

- Extract the existing analyzer form into `/analyze`.
- Keep a compact card layout with resume and job description.
- Preserve validation, consent, provider error handling, and save behavior.
- Add a success state with View Details and Save actions.

Exit criteria:

- Users can start a fresh analysis without losing navigation context.
- The public workflow continues to work.
- Saved analyses are restored into the new workspace model correctly.

### Phase 5 — Analysis Details page

- Add `/analyses/:id`.
- Fetch by saved-analysis ID using the existing backend endpoint.
- Create the score-first report layout.
- Add Continue in AI Coach and Re-run analysis actions.
- Keep the report accessible from refresh or direct link.

Exit criteria:

- Every saved analysis has a durable, share-free application page.
- Match score and missing skills are more prominent than secondary insights.
- Loading, not-found, unauthorized, and deleted-item states are handled.

### Phase 6 — AI Coach workspace and polish

- Extract AI chat into `/coach`.
- Show selected analysis context in a persistent header/sidebar.
- Improve suggested prompt selection and conversation controls.
- Add keyboard, mobile, loading, and empty-state polish.
- Defer chat persistence until the backend model supports it explicitly.

Exit criteria:

- AI Coach is reachable from navigation and an analysis details page.
- It no longer appears as buried content at the bottom of the public homepage.
- Active context and chat history remain consistent in the browser tab.

## Backend changes

The MVP should require no new database entities for the dashboard redesign.

Potential follow-up API improvements after the route foundation is stable:

- Stable dashboard summary endpoint for efficient aggregates
- Pagination for saved analyses
- Sort/filter parameters for large analysis lists
- Persisted AI coach conversation entities and session counts
- Resume profile/version entities
- Skill-gap tracking and status entities
- Application/job tracking entities

The existing list and detail endpoints are sufficient for the first UI release.
Pagination should be added before dashboard performance depends on returning a
large complete list.

## Testing plan

### Frontend tests

- Signed-in refresh opens the workspace route.
- Signing in redirects to `/dashboard`.
- Anonymous user behavior remains on `/`.
- Dashboard metrics render correctly.
- Empty dashboard state renders correctly.
- Recent analyses sort newest first.
- Search and sorting have correct empty/no-results states.
- Account menu contains only implemented actions.
- Analysis Details fetches and displays a saved analysis by ID.
- Restore and Delete actions update the UI correctly.
- New Analysis validation, consent, loading, and provider-error states remain.
- Unauthorized and missing-analysis detail routes show actionable states.
- Mobile navigation and account menu are keyboard and screen-reader friendly.

### Backend tests

Existing saved-analysis ownership tests should remain intact. Add coverage for:

- Saved-analysis detail returns only to its authenticated owner.
- Details remain valid after page refresh.
- Restore creates context without replacing ownership protections.
- Deleted analyses no longer resolve through detail or restore routes.

## Design principles

- Preserve the existing premium visual language, spacing, and typography.
- Every page should represent one primary user task.
- Match score and missing skills should lead the visual hierarchy.
- Information that is not backed by data should not be presented as a product
  metric.
- The navbar should serve navigation, not account modal access.
- Account controls belong in a compact menu, not a career workspace modal.
- Analysis content should become a reusable asset through routes and persistence.
- Preserve anonymous access; login should unlock saved work, not block basic value.

## Recommended implementation order

1. Route foundation and workspace navigation
2. Dashboard page
3. Saved Analyses page
4. Compact New Analysis page
5. Analysis Details page
6. AI Coach workspace

This sequence fixes the biggest structural problem first: signed-in users receive
clear destinations and workspaces instead of another modal or a public landing
page with a personalized heading.

## Additional feedback and design direction

The current dashboard modal should not be polished further. Its statistics,
search, skill priorities, and recent-analysis actions are already core product
features, not profile information. Keeping them in the modal will make future
features such as Resume Vault, Interview Prep, Skill Progress, Job Applications,
saved chats, and Billing increasingly difficult to navigate.

### Approved account menu behavior

`Mats` should be a small account menu containing:

```text
Mats ▼
├── Dashboard
├── Settings
└── Sign out
```

Dashboard and Settings are routes; they should not open product-content modals.
Billing should be omitted until billing functionality exists.

### Signed-in dashboard direction

For authenticated users, replace the public marketing hero with a focused
workspace welcome:

```text
Welcome back, Mats.
You're making strong progress.

Average Match Score: 90%
Saved Analyses: 3
Improvements Found: 9

[ Analyze New Opportunity ]
```

Below the summary, the dashboard should prioritize:

1. Recent Analyses
2. Top or recurring Skill Gaps
3. The primary next action, such as continuing the latest analysis

Example recent-analysis cards:

```text
AI Engineer          90%
OpenAI Engineer      88%
Full Stack Developer 72%
```

Each card should expose the saved match score, gap count, and an Open action.

### Skill intelligence as a long-term differentiator

Skill gaps should not remain isolated to individual reports. They are the start
of Careerly's career-intelligence moat. Future analysis summaries can aggregate
recurring gaps across all saved reports, for example:

```text
Recurring skill gaps:
1. Docker
2. Spring Boot
3. AWS
```

For Phase 1, aggregate only documented gaps from saved reports and clearly label
them as gaps. Do not infer job applications, learning progress, or skill mastery
without persisted evidence.

### Long-term workspace navigation

As capabilities become real, the authenticated navigation can grow into:

```text
Dashboard
Analyses
Resume Vault
Skill Tracker
AI Coach
Settings
```

These items should be implemented only when their underlying features and data
exist. The first navigation release should include only Dashboard, Analyses,
AI Coach, New Analysis, and Settings/account actions.

### Preserve the existing analysis workflow

The public and signed-in Resume + Job Description + Analysis + Chat workflow is
visually mature and should remain the primary analysis experience. It should be
implemented as a focused `/analyze` page rather than repeated as a homepage hero
for authenticated users.

The analysis page should retain:

- Resume upload and selected-file state
- Job description input
- Explicit provider consent
- Match report and evidence
- Resume fixes and career insights
- Context-aware AI chat

Analysis should create durable saved assets, while the chat remains attached to
its conversation context until cross-device chat persistence is implemented.

### Modal decision

The modal is considered a completed experiment, not a future foundation. Remove
`accountPanelOpen` dashboard behavior and convert its useful data views into
routes. Profile/account controls should remain the only content appropriate for
a compact menu.

This addition reinforces the implementation sequence: route and shell first,
dashboard second, then dedicated Analyses and Analysis Details pages, followed
by Coach workspace extraction and future skill/resume capabilities.