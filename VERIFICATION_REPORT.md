# CEO Review Checklist — Automated Verification Report

| | |
|---|---|
| Subject | `PPCBank_Copilot_Workspace.jsx` |
| Method | jsdom + react-dom/client, driving the real component |
| Checklist items | 8 / 8 PASS |
| Individual assertions | 94 / 94 PASS |

## Summary

| # | Checklist item | Result | Assertions |
|---|---|---|---|
| 1 | Role Switcher — Staff / Supervisor / Knowledge Admin | **PASS** | 11/11 |
| 2 | Credential Interception — sensitive input is blocked | **PASS** | 10/10 |
| 3 | 9-Part Operational Response Structure | **PASS** | 13/13 |
| 4 | Citation badge opens the split-view source panel | **PASS** | 13/13 |
| 5 | Conflict and supersession warnings | **PASS** | 9/9 |
| 6 | Admin ingestion, indexing queue and maker-checker | **PASS** | 18/18 |
| 7 | Interactive Audit Checklist — the sequential demo controller | **PASS** | 12/12 |
| 8 | Bilingual interface and source-language indicators | **PASS** | 8/8 |

## Detail

### 1. Role Switcher — Staff / Supervisor / Knowledge Admin — PASS

- PASS — the switcher is present in the sidebar as three dedicated controls
- PASS — all three personas are offered
- PASS — exactly one persona is selected
- PASS — Staff sees the permission badge at Level 1
- PASS — Staff sees the Copilot workspace
- PASS — Supervisor raises the permission badge to Level 3
- PASS — Supervisor layout adds the escalation queue
- PASS — Knowledge Admin swaps in the governance console
- PASS — Knowledge Admin badge shows the widest scope
- PASS — the console rail is present, not the chat composer
- PASS — switching back restores the Copilot

### 2. Credential Interception — sensitive input is blocked — PASS

- PASS — a warning appears while typing, before send
- PASS — the detected class is named
- PASS — the security alert banner renders in the thread
- PASS — the query was blocked — no retrieval, no citations, no answer
- PASS — it states nothing reached the model or a server
- PASS — the digits are destroyed, not merely hidden
- PASS — the attempt is recorded in the audit trail
- PASS — a safe rewrite is offered
- PASS — a full card number is intercepted too
- PASS — a legitimate procedure question is NOT intercepted

> **Note.** The alert renders in the approved grayscale treatment, not amber. Colour was removed from the response layer on explicit instruction (see PRD F-12.7); the block, the masking and the audit entry are unaffected.

### 3. 9-Part Operational Response Structure — PASS

- PASS — 1 Short Answer
- PASS — 2 Customer Eligibility
- PASS — 3 Required Documents
- PASS — 4 Additional KYC / Compliance
- PASS — 5 Operational Procedure
- PASS — 6 Exceptions / Approvals
- PASS — 7 Applicable Sources
- PASS — 8 Recommended Next Action
- PASS — 9 Confidence / Evidence Status
- PASS — sections are numbered in the rendered answer
- PASS — AI inference is labelled separately from policy
- PASS — actions are tagged required vs suggested
- PASS — the evidence verdict names the version relied on

### 4. Citation badge opens the split-view source panel — PASS

- PASS — citation badges render inline in the answer
- PASS — the inspection panel opens
- PASS — the badge reports the panel is open
- PASS — the same badge again puts the panel away
- PASS — a further click brings it back
- PASS — the cited clause text is shown
- PASS — version information is present
- PASS — effective date and owning department are present
- PASS — the classification tier is shown
- PASS — a link to the original document is offered
- PASS — an attachments tab is offered
- PASS — attachments list real files
- PASS — attachment metadata carries owner and date

### 5. Conflict and supersession warnings — PASS

- PASS — a superseded version is declared on the answer above
- PASS — the banner names the replaced and current versions
- PASS — a conflict between two live documents is surfaced
- PASS — both conflicting figures are shown
- PASS — the Copilot refuses to choose between them
- PASS — it names the owner who must decide
- PASS — the evidence badge itself reports the conflict
- PASS — a report-to-admin action is offered
- PASS — no-approved-source is refused rather than guessed

### 6. Admin ingestion, indexing queue and maker-checker — PASS

- PASS — the knowledge library renders its table
- PASS — a Version column is present
- PASS — a Publishing column is present
- PASS — indexing states are shown
- PASS — maker-checker states are shown
- PASS — superseded material is visibly marked
- PASS — pre-publish testing is available
- PASS — a maker-checker approval queue exists
- PASS — an author cannot approve their own submission
- PASS — the ingestion dialog opens
- PASS — multi-format upload is declared
- PASS — drag-and-drop is wired, not decorative
- PASS — department metadata is collected
- PASS — classification is collected
- PASS — version and effective date are collected
- PASS — expiry is collected
- PASS — permission tagging is collected
- PASS — an upload starts as a draft, untagged and unpublished

### 7. Interactive Audit Checklist — the sequential demo controller — PASS

- PASS — a persistent progress tracker is present
- PASS — it counts the tasks
- PASS — all seven audit tasks are listed
- PASS — the floating widget lists the same seven
- PASS — nothing is pre-ticked
- PASS — tasks beyond the current one are locked
- PASS — a task cannot be ticked from the controller
- PASS — each task states what to do and offers one control
- PASS — performing a task out of order still runs the real control
- PASS — but it does not tick out of order
- PASS — performing the tasks in order completes them
- PASS — each completed task is marked on its own row

> **Note.** The demo flow was expanded from five tasks to the CEO's seven, adding metadata tagging and maker-checker publishing as their own gated steps. Completion is strictly sequential: a task performed out of order records its evidence but does not tick until every task before it has.

### 8. Bilingual interface and source-language indicators — PASS

- PASS — three languages are offered
- PASS — Khmer renders the interface
- PASS — Khmer keeps the composer and cards
- PASS — a Korean question returns a Korean answer
- PASS — the nine sections survive translation
- PASS — no English leaks into the Korean answer
- PASS — the source-language badge appears on a non-English UI
- PASS — the cited source itself stays in its original language

> **Note.** Source documents are deliberately never translated — a citation must reproduce the approved text verbatim. The badge tells the reader why the panel is in another language.
