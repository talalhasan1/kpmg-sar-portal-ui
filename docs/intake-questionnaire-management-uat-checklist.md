# Intake Questionnaire Management UAT Checklist

Use this checklist to test Intake questionnaire management, conditional child questions, and multi-select responses. Mark each test **Pass**, **Fail**, **Blocked**, or **Not Applicable**. Record evidence and defects so failed cases can be reproduced and fixed before Customer acceptance.

## Test information

| Field | Value |
| --- | --- |
| Build or branch tested | |
| Frontend URL | |
| Backend API URL and branch | |
| Test environment | |
| Test date | |
| Tester | |
| Browser and version | |
| Intake active version before test | |
| Intake draft version used for test | |

## Rules and test data

- Use a dedicated UAT draft and test assessments. Do not publish or alter a customer-approved questionnaire without change approval.
- Capture a screenshot, network request, or assessment ID for each failure.
- A failed test needs a defect ID and reproduction note. A blocked test needs a blocker owner.
- Run all critical cases before regression and usability cases.

| Item | Needed state |
| --- | --- |
| Administrator account | Has the `sar.admin` role and can open Settings. |
| Standard user account | Can create/edit an owned SAR but is not an administrator. |
| Intake draft | A disposable draft cloned from the active Intake version. |
| Parent question | A single-select question with at least two options. |
| Multi-select parent | A multi-select question with at least three options. |
| Child questions | Optional Intake questions triggered by individual parent options. |
| Test assessment | A new, owned assessment created from the published test questionnaire. |

## Critical administrator scenarios

| ID | Scenario and steps | Expected result | Status | Actual result and evidence | Defect ID |
| --- | --- | --- | --- | --- | --- |
| C01 | Sign in as an administrator and open **Settings > Questionnaire management**. | Settings link is visible and Intake questionnaire management loads. | | | |
| C02 | Sign in as a standard user and inspect navigation and the Settings route. | Settings is hidden and direct access is denied safely. | | | |
| C03 | Create a new Intake draft from the active version. | A new editable draft is created; active version stays read-only. | | | |
| C04 | Add a root **Dropdown** Intake question with two options. Save it and inspect the request in browser Network tools. | Save succeeds. Options contain only `optionLabel`, `displayOrder`, and an existing `optionId` where applicable. They do not contain `riskWeight`, `riskBand`, or `riskSignal`. | | | |
| C05 | Add a root **Multi-select** Intake question with three options. Save and reload Settings. | Save succeeds; response type and all options persist. | | | |
| C06 | Create an optional child question using a saved option from the single-select parent as its conditional trigger. Save and reload. | Child is identified as conditional and retains the selected trigger option. | | | |
| C07 | Create two children, each triggered by a different multi-select parent option. | Both relationships save. Selecting both parent options can make both children applicable. | | | |
| C08 | Attempt to remove a trigger option that has child questions; cancel confirmation. | No data changes occur. | | | |
| C09 | Repeat C08 and confirm the cascade. | Prompt explains affected child questions will be deleted. Save removes the option and all dependent descendants. | | | |
| C10 | Attempt to delete an optional parent question that has conditional descendants; cancel, then confirm. | Cancel preserves all questions. Confirm deletes parent and every dependent descendant only. | | | |
| C11 | Attempt to delete a required Intake question. | UI prevents direct deletion and explains the required-question rule. | | | |
| C12 | Open the same draft in two admin sessions. Save in session A, then attempt to save in B. | Session B receives a clear conflict message and reloads current draft data without silent overwrite. | | | |
| C13 | Validate the draft, correct validation errors if needed, then publish the approved test version. | Validation feedback is clear. Publishing makes the new version active/read-only and retains version history. | | | |

## Critical requester and assessment scenarios

| ID | Scenario and steps | Expected result | Status | Actual result and evidence | Defect ID |
| --- | --- | --- | --- | --- | --- |
| C14 | Start a new assessment using the published test questionnaire. Do not select a conditional parent option. | Root questions appear. Conditional child questions do not appear and are not required. | | | |
| C15 | Select the triggering option on a single-select parent. | Matching child appears directly after its parent and is required only when configured as required. | | | |
| C16 | Change the single-select parent to a non-triggering option after entering a child response. | Child hides. Its local value is cleared and it is not submitted or retained as an applicable response. | | | |
| C17 | Select two triggering options on a multi-select parent. | Both child branches appear. Deselecting one hides only its matching branch. | | | |
| C18 | Submit the assessment and inspect the create request. | Only applicable responses are sent. Multi-select uses `selectedOptionIds`; single-select uses `selectedOptionId`; text uses `answerValue`. | | | |
| C19 | Open the created assessment’s editable Intake Overview and change a multi-select response. | Checkboxes show saved selections. Update sends only `selectedOptionIds` with the expected workflow version. | | | |
| C20 | Change a parent answer that makes answered children inapplicable. | Hidden descendant responses are cleared. Overview reloads when the API returns deleted inactive response IDs. | | | |
| C21 | Make rapid edits to two answers, including text and selection. | Saves are serialized; no avoidable workflow-version conflict occurs. | | | |
| C22 | Complete every required applicable Intake answer and calculate inherent risk. | Action enables only when applicable required answers are complete and no unsaved changes exist. | | | |
| C23 | Open the same assessment without edit rights or after Intake is no longer editable. | Responses are read-only; answer controls and write actions are unavailable. | | | |

## Regression and user experience scenarios

| ID | Scenario and steps | Expected result | Status | Actual result and evidence | Defect ID |
| --- | --- | --- | --- | --- | --- |
| R01 | Review Triage/scoring configuration and create/save a Triage option. | Triage behavior is unchanged. Triage options continue to send `riskWeight`. | | | |
| R02 | Complete a pre-existing assessment with no conditional or multi-select questions. | Existing single-select and text responses render and save normally. | | | |
| R03 | Check Settings and Intake screens in light and dark themes. | Cards, spacing, radii, controls, contrast, and focus states match existing Portal patterns. | | | |
| R04 | Check Settings and Intake screens at desktop and narrow mobile widths. | Forms, option controls, action buttons, and confirmations remain usable without clipped content. | | | |
| R05 | Trigger safe validation, permission, API, and network errors. | Errors are specific, actionable, and do not expose sensitive server details. | | | |
| R06 | Refresh after saved Settings and Intake changes. | Persisted state reloads correctly; stale local values are not displayed. | | | |

## Defect log

| Defect ID | Test ID | Severity | Summary | Reproduction steps | Owner | Status | Retest result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | Critical / High / Medium / Low | | | | Open / Fixed / Deferred | |

## Customer acceptance criteria

Customer acceptance is appropriate only when:

- Every applicable critical scenario C01-C23 passes.
- Regression scenarios R01-R06 pass, or approved exceptions are recorded.
- No Critical or High defect remains unresolved.
- Every Medium/Low exception has an agreed owner and target date.
- Evidence exists for authentication, conditional visibility, multi-select payloads, cascade confirmation, publish/immutability, and read-only behavior.

| Decision | Name | Date | Notes |
| --- | --- | --- | --- |
| UAT tester recommendation: Accept / Reject / Conditional accept | | | |
| Product owner approval | | | |
| Customer acceptance | | | |
