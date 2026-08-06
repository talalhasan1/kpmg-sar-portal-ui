# SAR frontend knowledge base

## Product boundary

The Angular app is a thin, accessible enterprise presentation layer over an existing Python REST API. It must never calculate risk, perform AI analysis, generate reports, determine workflow transitions, calculate confidence, or implement backend business rules.

## Required user flow

Login with Microsoft Entra ID → Workspace → Create New SAR → metadata-driven Intake Assessment → submit → Workspace status refresh → SAR Detail → Intake Overview / Inherent Risk / Report → download PDF.

## Enterprise experience model

The product must make the next responsible action and current lifecycle state explicit. The workspace therefore presents an action queue, target dates, ownership, and a four-stage lifecycle: Intake → Evidence review → Risk decision → Report & closure. SAR Detail presents the same lifecycle as an auditable timeline, including completed activity, active owner, pending decisions, and readiness gates.

Creation is a guided three-stage journey: Scope → Questionnaire → Review & submit. The first stage explains what happens next, supports saving a draft, and distinguishes an unsubmitted draft from a live assessment. Later stages must preserve progress, show validation at the right level, and make submission an explicit commitment.

The frontend only visualizes workflow state and backend results. It must not infer due dates, calculate risk, decide readiness, or transition workflow stages locally.

## Navigation

Keep primary navigation intentionally small: Workspace, Settings, and User Profile. SAR-specific content belongs inside SAR Detail.

## Core screens

- **Workspace:** searchable, filterable, sortable, paginated SAR table; refresh; Create New SAR; backend-provided status and risk badges; open row action.
- **Dynamic Intake:** fetch questionnaire metadata; render sections/questions without hardcoding; support textbox, textarea, dropdown, radio, checkbox, multi-select, date, number, yes/no, and file upload; required/pattern/min/max/conditional/read-only rules; dynamic validation messages; save draft and submit.
- **SAR Detail:** summary header and three tabs. Intake Overview is read-only and preserves sections/files. Inherent Risk only renders backend results and optional charts. Report embeds/links the backend-generated PDF and provides download.

## Cross-cutting requirements

- Angular 20, standalone components, signals where useful, reactive forms, functional guards/interceptors, Angular Material, strong TypeScript, lazy feature routes, responsive and accessible UI.
- MSAL Angular is the only authentication mechanism. Support login, logout, silent refresh, protected routes, and access-token injection.
- Every API interaction exposes loading, success, empty, error, and retry states as applicable. Handle auth failure, network failure, API validation errors, unauthorized access, and expired sessions.
- Semantic risk colors: low green, medium amber, high red.

## API contracts extracted from `JSON API KPMG.txt`

The supplied OpenAPI 3.1 contract currently exposes:

- `GET /api/v1/questionnaires/intake/active` for intake and triage metadata, including questionnaire version IDs, sections, response types, options, required flags, and risk domains.
- `POST /api/v1/assessments` for assessment creation. Required fields are `intakeQuestionnaireVersionId`, `triageQuestionnaireVersionId`, and `technologyName`; optional vendor/product names and response inputs are supported. The response returns `assessmentId`, `workflowId`, and `INTAKE_SAVED` status.
- `GET /api/v1/assessments/{id}/intake` and `PATCH /api/v1/assessments/{id}/questions/{questionId}` for the intake overview and optimistic-concurrency question updates.
- Inherent risk, report preview/download, document checklist, document upload/classification, AI analysis, and vendor reputation job endpoints under the assessment/report paths.

The client now has typed models and an Angular `SarApiService` for active-questionnaire retrieval and assessment creation. Workspace listing/pagination is not present in the supplied contract, so the workspace remains demo-backed until that endpoint is added.

## Decisions / open questions

- Backend pagination/filter/sort contract and status refresh strategy are not specified.
- Exact Entra tenant/client ID/API scopes are not specified.
- Exact questionnaire metadata schema and report viewer approach are not specified.
- Exact Entra tenant/client ID/API scopes remain deployment configuration. No risk or AI calculations are introduced in the client.

## Latest API contract — vendor reputation

\`KPMG Swagger.txt\` is the current API contract for vendor reputation. The report flow is:

1. \`GET /api/v1/assessments/{assessment_id}/vendor-reputation/current\` resolves the current status and \`job_id\`.
2. \`GET /api/v1/vendor-reputation/jobs/{job_id}/view\` returns the primary report: overall risk assessment, categorized reputation rows, report evidence, job state, and HITL review state.
3. \`GET /api/v1/vendor-reputation/jobs/{job_id}/evidence\` provides the live web/news/structured evidence used by the report.

The available follow-up operations are \`POST /api/v1/assessments/{assessment_id}/vendor-reputation/run\`, \`POST /api/v1/vendor-reputation/jobs/{job_id}/trust-center/verify\`, and \`POST /api/v1/vendor-reputation/jobs/{job_id}/hitl-review\`. The current vendor-report page is read-only; mutation controls should be wired only when the review submission experience is requested.
