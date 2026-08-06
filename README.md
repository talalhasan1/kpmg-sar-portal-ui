# SAR Frontend

Angular 20 standalone frontend for the Security Assessment Review (SAR) platform.

The frontend is a presentation layer: the Python backend remains authoritative for authentication claims, questionnaire metadata, validation rules, risk calculations, workflow state, AI processing, and report generation.

## First slice

- Workspace shell with search, status filter, refresh, and create action
- Dynamic questionnaire renderer driven by backend metadata
- SAR detail shell with Intake Overview, Inherent Risk, and Report tabs
- Typed API service boundaries ready for backend integration

## Run

```bash
npm install
npm start
```

## Configuration

Copy `src/environments/environment.example.ts` to `src/environments/environment.ts` and provide the backend API base URL and Entra/MSAL settings before wiring authentication.
