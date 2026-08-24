# Vendor Reputation V1 - Frontend Test Cases

## Scope and test setup

Test on branch `deat/vendor-reputation-v1-ui` with a SaaS assessment that has Vendor Reputation data. Use an assessment owned by the signed-in user and in one of these workflow states when testing editable HITL controls:

- `PARALLEL_ENRICHMENT_IN_PROGRESS`
- `CHECKLIST_GENERATION_IN_PROGRESS`
- `AWAITING_CHECKLIST_REVIEW`

Use browser DevTools Network to verify the API requests and payloads. The backend remains responsible for risk calculation, certification precedence, verification aggregation, and AI-summary generation.

## What changed and where to test it

| Area | Frontend location | What changed |
| --- | --- | --- |
| Inherent Risk | Assessment detail -> **Inherent Risk** tab | Vendor Reputation uses the lightweight summary projection and displays final risk, rationale, signal counts, effective SOC 2 / ISO statuses, other-source risk, and policy version. |
| Vendor Reputation report | Inherent Risk -> **Vendor Reputation Breakdown - Review & Add Sources** | The detailed report continues using the full report and evidence projections; its risk card now includes effective certification tags. |
| Trust Center verification | Vendor Reputation -> **Human-in-the-loop review** | One or more HTTPS evidence URLs can be added, removed, and verified in a single request. |
| Certification review | Vendor Reputation -> **Human-in-the-loop review** | SOC 2 Type II and ISO 27001 show only the effective status and a separate human override; the underlying verification and recalculation behavior remains unchanged. |
| Save review | Vendor Reputation -> **Save review** | `Use detected value` sends `null`; saving request-scopes polling and refreshes report/evidence after targeted recalculation. |
| Access controls | Vendor Reputation -> **Human-in-the-loop review** | Existing ownership and editable-workflow-state gating remains in effect. |

## Manual test cases

| ID | Scenario | Steps | Expected result |
| --- | --- | --- | --- |
| VR-01 | Inherent Risk summary, completed job | Open a SaaS assessment with completed Vendor Reputation; select **Inherent Risk**. | Network calls `/current`, then `/jobs/{jobId}/summary`; it does not call `/view` from this screen. Risk band, rationale, counts, SOC 2, ISO, other-source risk, and policy reflect the summary response. |
| VR-02 | Inherent Risk pending | Use an assessment whose current VR status is `requested`, `queued`, `running`, `retry`, or `review_submitted`. | The banner says Vendor Reputation Assessment Pending / In Progress. It does not display certification `Unknown` as a loading value and does not request `/summary` until a readable job exists. |
| VR-03 | Summary has unknown certification | Return a valid summary where one `effectiveStatus` is `Unknown`. | That certification displays `Unknown`; the other summary content remains visible. |
| VR-04 | Summary has no certifications | Return `certifications: null` from `/summary`. | The banner keeps risk content working and omits certification tags; it does not invent `Unknown`. |
| VR-05 | Summary failure | Make `/summary` return an error. | The Inherent Risk page remains usable, displays a non-blocking unavailable/pending message, and does not fall back to `/view`. |
| VR-06 | Report data sources | Open **Vendor Reputation Breakdown - Review & Add Sources**. | Network calls `/current`, then `/jobs/{jobId}/view` and `/jobs/{jobId}/evidence`; this page does not use `/summary`. |
| VR-07 | Effective certification tags | Return a view where auto and effective statuses differ. | The report risk card shows `certifications.soc2TypeIi.effectiveStatus` and `certifications.iso27001.effectiveStatus`, not auto or reviewer values. |
| VR-08 | Certification detail layers | Open a report with resolved certification objects. | Each certification shows only its effective status and resolution source, plus its reviewer-decision dropdown. Initial and verified-machine detail rows are intentionally not displayed. |
| VR-09 | Reviewer dropdown semantics | Load a review with `reviewerStatus: null`; then select an explicit value. | Initial selection is **Use detected value**. Options are Available, Under NDA, Not Available, Unknown; `Missing` is absent. Selecting detected value maps to `null`. |
| VR-10 | Multiple Trust Center URLs | Add two URL rows, fill three valid `https://` URLs, then remove one. | Add/remove works. Verify sends all remaining trimmed URLs as `trustCenterUrls`; no certification-type selector is present. |
| VR-11 | URL validation and disabled state | Enter an `http://` URL and click Verify; then start a valid verification. | Non-HTTPS input shows a local actionable error. During a valid verify, URL fields, Add, Remove, and Verify are disabled. |
| VR-12 | Verify request contract | Verify two HTTPS URLs and inspect Network. | One POST goes to `/trust-center/verify`, includes a non-empty `Idempotency-Key`, and has `{ "trustCenterUrls": [...] }`; it sends neither `trust_center_url` nor `evidenceUrls`. |
| VR-13 | Verify request-scoped polling | After a successful Verify POST, inspect subsequent requests. | Polling uses `/current?requestId={response.request_id}`. It does not repeat the POST. On `awaiting_hitl_review`, `completed`, or `completed_with_limitations`, `/view` and `/evidence` reload. |
| VR-14 | Save request contract | Choose SOC 2 **Use detected value**, ISO **Available**, add remarks, and save. | Save body sends `soc2_reviewer_status: null`, `iso27001_reviewer_status: "Available"`, and nullable remarks only. It sends no user or role identity fields. |
| VR-15 | Save refresh | Complete the Save Review polling flow. | Polling uses the Save response `request_id`; `/view` and `/evidence` reload. Updated risk, rationale, effective tags, and backend AI summary replace the previous data. |
| VR-16 | Mutation errors | Cause Verify/Save to return 422, then 404 or 409. | 422 retains form data and explains the invalid request. 404/409 stop the mutation and reload the normal Vendor Reputation lifecycle state; no mutation POST is automatically retried. |
| VR-17 | Read-only access | Open the report as a non-owner or in a terminal workflow state. | HITL controls are disabled. The page remains readable and no controls become editable through the UI. |
| VR-18 | Legacy URL compatibility | Load a report containing only `hitl_review.trust_center_url`. | The multi-URL input starts blank. The legacy first-URL snapshot is not presented as complete URL history. |

## API field checklist

- Inherent Risk: `overallAssessment.riskBand`, `riskRationale`, `signalCounts`, `otherSourcesRiskBand`, `overallRiskPolicyVersion`, and certification `effectiveStatus` values come from `/summary`.
- Vendor Reputation: final risk, rationale, signal counts, AI summary, and certification tags come from `/view`.
- Verify: request field is `trustCenterUrls`; response field for polling is `request_id`; query parameter is `requestId`.
- Save: reviewer status fields are snake_case; `null` means use the detected value.

## Automated verification status

`npm run build` passes. This repository does not currently define an Angular test target, so `npm test` cannot execute the existing or new test specifications until that project configuration is added.
