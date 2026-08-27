# PPCBank Banking Operations Copilot — End-to-End System Flow

| | |
|---|---|
| Purpose | The data lifecycle across both views, mapped onto the code that implements it |
| Scope | `PPCBank_Copilot_Workspace.jsx` — the prototype as built, 25 Aug 2026 |
| Companion | `PPCBank_Enterprise_AI_Copilot_PRD.md` §F-01 … §F-14 |

Every node in these diagrams names a real function, component or state field.
Where a step is specified but **not yet built**, it is drawn with a dashed
border and labelled `PLANNED` — this document is a map of the system, not a
wish list.

---

## 0. System context

```
                       ┌──────────────────────────────────────────┐
                       │            PPCBank network               │
                       │                                          │
   Groupware  ────────►│  ┌────────────┐      ┌────────────────┐  │
   Policy server ─────►│  │ Ingestion  │─────►│  Vector index  │  │
   Loan archive ──────►│  │  pipeline  │      │  + ACL per     │  │
                       │  └────────────┘      │    chunk       │  │
                       │         ▲            └───────┬────────┘  │
                       │         │                    │           │
                       │  ┌──────┴───────┐    ┌───────▼────────┐  │
                       │  │ Admin console│    │  Retrieval +   │  │
                       │  │  governance  │    │  orchestration │  │
                       │  └──────────────┘    └───────┬────────┘  │
                       └──────────────────────────────┼───────────┘
                                                      │
                        retrieved context chunks ─────┤ TLS 1.3
                        + the staff question          │ zero-retention
                                                      ▼
                                    ╔═════════════════════════════╗
                                    ║  External AI LLM engine     ║
                                    ║  enterprise cloud endpoint  ║
                                    ║  PHASE 1 — swappable        ║
                                    ╚══════════════╤══════════════╝
                                                   │ structured answer
             ┌─────────────────────────────────────┤
             │                                     │
      ┌──────▼──────┐                       ┌──────▼──────┐  ┌────────────┐
      │   Staff /   │                       │ Supervisor /│  │  Knowledge │
      │   Teller    │                       │  Approver   │  │   Admin    │
      └─────────────┘                       └─────────────┘  └────────────┘
       clearance 2                           clearance 3      clearance 4
```

The boundary is the point of this drawing, and in Phase 1 **something crosses
it.** Generation runs on an external enterprise endpoint, so the honest
statement is not "nothing leaves the bank" — it is that the corpus never
leaves, and that what does leave is a bounded, permission-filtered,
credential-scrubbed extract.

| Never leaves PPCBank | Leaves under contract, per query |
|---|---|
| Source documents and attachments | The retrieved context chunks — ACL-filtered first |
| The vector index and its embeddings | The staff member's question, after the guardrail |
| Document metadata, ownership, classification | Role and language, as prompt context |
| The audit trail and every logged event | *nothing else* |
| Customer account or transaction data — never indexed at all | |

Two controls carry more weight because of this, and both are already built:
the **permission filter** (Flow B, gate ③) decides what is eligible to leave,
and the **credential guardrail** (gate ②) stops a card number or PIN before the
network is touched at all. See the Phase 1 posture below.

---

## 1. Stage 1 — where generation runs (Phase 1)

**Directive, 25 Aug 2026.** Phase 1 uses an **External AI enterprise cloud LLM
endpoint** for prompt synthesis and operational guidance generation. This
resolves PRD decision **D-01**, which had been left open pending Phase 0.

```
        [ PPCB Admin Ingestion ] ──► [ Internal Vector Store ]
                                              │
                                              │  retrieved local chunks
                                              │  ACL-filtered, scrubbed
                                              ▼
                               ┌─────────────────────────────┐
                               │   External AI LLM Engine    │
                               │ (Enterprise Cloud Endpoint) │
                               └──────────────┬──────────────┘
                                              │  structured answer
                                              ▼
                               ┌─────────────────────────────┐
                               │   9-Part Operational Answer │
                               │    & Citation Inspection    │
                               └─────────────────────────────┘
```

```mermaid
flowchart TD
    ING["PPCB Admin ingestion<br/><i>upload · tag · maker-checker</i>"] --> VEC[("Internal vector store<br/><i>inside PPCBank · ACL per chunk</i>")]

    Q["Staff question"] --> GR{"Credential guardrail<br/><i>browser-side</i>"}
    GR -->|"credential detected"| STOP["Stopped — nothing sent"]
    GR -->|clean| RET["Retrieval<br/><i>ACL-filtered by clearance</i>"]

    VEC --> RET
    RET --> SCRUB["Egress scrub<br/><i>PII / PAN masking · prompt assembly</i>"]

    SCRUB -->|"retrieved local chunks<br/>TLS 1.3 · zero retention"| EXT

    subgraph CLOUD["Outside PPCBank — Phase 1"]
        EXT["<b>External AI LLM engine</b><br/>enterprise cloud endpoint<br/><i>synthesis only</i>"]
    end

    EXT -->|"structured answer"| BIND["Citation binding<br/><i>every claim mapped to a chunk</i>"]
    BIND --> NINE["9-part operational answer<br/>+ citation inspection panel"]

    ADP["Provider adapter<br/><i>one interface, many backends</i>"] -.->|"Phase 2+ swap"| EXT
    LOCAL["Local / on-premise LLM<br/><i>future stage option</i>"] -.->|"same adapter"| ADP

    style CLOUD fill:#f7f7f7,stroke:#333,stroke-dasharray: 6 4
    style STOP fill:#eeeeee,stroke:#333
    style LOCAL stroke-dasharray: 5 5
```

### 1.1 Internal RAG data boundary

PPCB documents, Groupware HTML notices, policies and **all vector embeddings
remain hosted and searched inside PPCBank's secure vector store.** Nothing is
uploaded to the provider, nothing is indexed outside the bank, and no corpus is
mirrored. The only payload that crosses the boundary is the set of context
chunks a specific query retrieved, plus that query.

Three gates run in order, all inside the bank, before anything is sent:

| Gate | What it does | Consequence for egress |
|---|---|---|
| ② Credential guardrail | Stops card numbers, CVVs, OTPs, PINs and passwords in the browser | A credential can never reach the provider |
| ③ Permission filter | Applies the caller's clearance to candidate chunks | A document above the caller's tier is never in the payload |
| Egress scrub | PII/PAN masking on the assembled prompt (PRD F-06.10) | Identifiers are masked even in an authorised chunk |

### 1.2 Pluggable on-premise switchability

The orchestration wrapper sits behind a **provider adapter interface**. The
adapter owns authentication, request shaping, streaming, token accounting and
retry; everything above it — retrieval, ACL filtering, citation binding, the
nine-part contract, the frontend — is written against the interface and not
against any vendor.

The consequence PPCB should hear plainly: **moving to a local or on-premise
model in a later phase is a configuration change and an adapter, not a
rebuild.** No frontend component changes, no vector pipeline changes, no
re-ingestion, no re-embedding — the corpus never moved in the first place.

| Phase | Generation | Retrieval and corpus | Change required |
|---|---|---|---|
| **1 — PoC** | External AI enterprise cloud endpoint | Inside PPCBank | — |
| 2+ *(option)* | Local / on-premise open-weight model | Inside PPCBank, unchanged | New adapter + config |
| 2+ *(option)* | Hybrid — local for classification, external for synthesis | Inside PPCBank, unchanged | Adapter routing rule |

**What PPCB must still confirm for Phase 1** — carried from PRD §6.4: a
zero-retention and no-training contractual term, an approved region for the
endpoint, and NBC comfort with the egress described above.

---

## 2. The three flows at a glance

```mermaid
flowchart LR
    subgraph A["Flow A · Admin ingestion and governance"]
        A1["Upload"] --> A2["Tag"] --> A3["Index"] --> A4["Approve"] --> A5["Live"]
    end
    subgraph B["Flow B · Teller query"]
        B1["Ask"] --> B2["Guardrail"] --> B3["Permission filter"] --> B4["9-part answer"]
    end
    subgraph C["Flow C · Supervisor escalation"]
        C1["Exception"] --> C2["Review"] --> C3["Decision + rationale"]
    end
    A5 -.->|"knowledge base"| B3
    B4 -.->|"exception or refusal"| C1
    C3 -.->|"reported answer"| A2
```

The dotted edges are the ones that make it a system rather than three
screens: what an admin publishes is what a teller retrieves, what a teller
cannot resolve becomes a supervisor's case, and what a supervisor or teller
reports becomes an admin's correction task.

---

## 3. Flow A — Admin ingestion and governance

```mermaid
flowchart TD
    A0["Knowledge Admin opens the console"] --> A1["Ingestion dialog<br/><code>IngestDialog</code>"]

    A1 --> A2["Drag and drop, or browse<br/>.pdf .html .xlsx .docx .jpg"]
    A2 --> A3["Governance metadata<br/><code>IngestZone</code>"]

    A3 --> M1["Owning department"]
    A3 --> M2["Classification tier<br/>PUBLIC_INTERNAL · DEPARTMENT<br/>RESTRICTED · CONFIDENTIAL"]
    A3 --> M3["Version, effective date, expiry"]
    A3 --> M4["Access groups<br/><code>ACCESS_GROUPS</code>"]

    M1 --> A4
    M2 --> A4
    M3 --> A4
    M4 --> A4["<code>addUploads names, meta</code>"]

    A4 --> S1["status: parsing<br/><i>extract text, tables, clause numbers</i>"]
    S1 --> S2["status: vectorizing<br/><i>chunk, embed, write to the vector DB<br/>with the ACL from the tier above</i>"]
    S2 --> S3["status: live<br/><i>retrievable, subject to clearance</i>"]

    A4 --> P0["publish: draft<br/>never live on indexing alone"]

    S3 --> Q["Knowledge Library table<br/>Version + Publishing columns"]
    P0 --> Q

    Q --> T["Test before publishing<br/><code>TestBeforePublish</code>"]
    T --> MC{"Maker-Checker<br/><code>PublishQueue</code>"}

    MC -->|"maker is the signed-in admin"| MCB["Blocked — self-approval<br/>control cannot be bypassed"]
    MC -->|"maker is a colleague"| MCA["publish: published"]

    MCA --> LIVE[("Live knowledge base<br/>ACL per chunk")]

    LIVE --> SUP{"Superseded by a<br/>newer version?"}
    SUP -->|yes| SUPX["status: superseded<br/>retained, excluded from answers<br/><code>SUPERSEDED_NOTE</code>"]
    SUP -->|no| LIVE

    EXP["Expiry enforcement"] -.->|PLANNED F-13.7| LIVE

    style MCB fill:#f5f5f5,stroke:#999
    style EXP stroke-dasharray: 5 5
```

**The two controls that matter here**

| Control | What it prevents | Where |
|---|---|---|
| Indexing status is separate from publishing state | A fully vectorised document going live without a second person approving it | `StatusPill` vs `PublishPill` |
| An author cannot approve their own submission | The maker-checker requirement collapsing into one person | `PublishQueue`, `own = p.maker === ADMIN_ID` |

---

## 4. Flow B — Teller query and security guardrails

This is the critical path. Read the gate numbers in order — each one can
terminate the flow, and **the first two terminate it before the network.**

```mermaid
flowchart TD
    T0["Teller types in the composer"] --> G1{"① Live scan<br/><code>scanSensitive value</code><br/>on every keystroke"}

    G1 -->|"pattern present"| W1["Warning strip in the composer<br/>names the class detected"]
    G1 -->|clean| T1["Composer is quiet"]
    W1 --> T1

    T1 --> SUB["Teller presses send<br/><code>send text</code>"]

    SUB --> G2{"② Credential guardrail<br/><code>scanSensitive text</code>"}

    G2 -->|"card · CVV · OTP · PIN · password"| BLOCK["<b>STOP — nothing leaves the browser</b>"]
    BLOCK --> BL1["Mask every digit<br/><code>maskSensitive</code>"]
    BL1 --> BL2["Masked bubble, labelled<br/><code>MaskedNote</code>"]
    BL1 --> BL3["Interception card<br/><code>SecurityIntercept</code>"]
    BL1 --> BL4["Audit event kind=credential<br/><code>logAudit</code>"]
    BL3 --> BL5["Offer a safe rewrite<br/>one click, no digits"]
    BL5 --> T0

    G2 -->|clean| R1["Route the question<br/><code>routeQuery</code>"]

    R1 --> G3{"③ Permission filter<br/>role clearance vs<br/><code>answer.minClearance</code>"}

    G3 -->|"clearance too low"| DENY["Refusal — names no document,<br/>confirms no document<br/><code>RestrictedView</code>"]
    DENY --> DA["Audit event kind=access"]
    DENY --> DR["Route to the owning department"]

    G3 -->|authorised| RAG["Retrieve from the live index<br/>ACL-filtered chunks<br/><i>inside PPCBank</i>"]

    RAG --> GEN["Synthesis — External AI endpoint<br/><i>Phase 1 · chunks + question only</i><br/><code>provider adapter</code>"]
    GEN --> G4{"④ Evidence state"}

    G4 -->|"no approved source"| NS["<code>NoSource</code> — refuses to guess"]
    G4 -->|"context missing"| CL["<code>ClarifyView</code> — asks, does not assume"]
    G4 -->|"two documents disagree"| CF["<code>ConflictView</code> — shows both,<br/>chooses neither, names the owner"]
    G4 -->|sufficient| NINE["9-part response<br/><code>Answer</code>"]

    NINE --> N1["1 Short answer"]
    N1 --> N2["2 Customer eligibility"]
    N2 --> N3["3 Required documents"]
    N3 --> N4["4 KYC / compliance checks"]
    N4 --> N5["5 Operational procedure"]
    N5 --> N6["6 Exceptions and approval"]
    N6 --> N7["7 Applicable sources"]
    N7 --> N8["8 Recommended next action"]
    N8 --> N9["9 Evidence status"]

    NINE -.->|"a cited version was replaced"| SB["Superseded banner<br/><code>SupersededBanner</code>"]

    N7 --> CITE["Citation badge<br/><code>Citation</code>"]
    CITE --> DRAWER["Split-view inspection panel<br/><code>Drawer</code>"]
    DRAWER --> D1["Document tab — clause highlighted,<br/>version, effective date, owner"]
    DRAWER --> D2["Checklist tab"]
    DRAWER --> D3["Sources tab"]
    DRAWER --> D4["Attachments tab<br/>.pdf .xlsx .docx .jpg"]

    N8 --> ACT{"Action tag"}
    ACT -->|"Required by policy"| AR["Carries the clause it derives from"]
    ACT -->|"AI suggestion"| AS["Marked as inference, not policy"]

    N9 --> FB["Helpful / Not helpful / Report"]
    FB -->|Report| RPT["Governance queue<br/><code>reportAnswer</code>"]

    SRV["Server-side re-validation<br/>of the same patterns"] -.->|PLANNED F-11.9| G2

    style BLOCK fill:#eeeeee,stroke:#333,stroke-width:2px
    style DENY fill:#f5f5f5,stroke:#666
    style SRV stroke-dasharray: 5 5
```

### Gate ② in sequence — what actually happens on a blocked send

```mermaid
sequenceDiagram
    autonumber
    participant U as Teller
    participant C as Composer
    participant S as send handler
    participant A as Audit trail
    participant M as Model / server

    U->>C: types "card 4821 5566 9012 3344 declined"
    C->>C: scanSensitive on keystroke
    C-->>U: warning strip — "Card number"
    U->>S: submit
    S->>S: scanSensitive returns ["card"]
    Note over S,M: return happens here —<br/>routing, history and retrieval are never reached
    S->>S: maskSensitive — every digit destroyed
    S->>A: logAudit kind=credential, masked excerpt only
    S-->>U: masked bubble + interception card + safe rewrite
    S--xM: no call is made
```

The `Note` is the requirement. Everything after it in a normal send —
`routeQuery`, history, retrieval, the model — sits below the early return.

---

## 5. Flow C — Supervisor escalation

```mermaid
flowchart TD
    E0["Teller hits an exception<br/>or an answer it cannot act on"] --> E1{"What kind?"}

    E1 -->|"policy exception<br/>needs a named approver"| E2["Prepare approval request<br/>action kind=approval"]
    E1 -->|"outside clearance"| E3["Refusal offers<br/>ask a Supervisor"]
    E1 -->|"conflict"| E4["Route to document owner"]

    E2 --> Q["Escalation queue<br/><code>ESCALATIONS</code>"]
    E3 --> Q

    Q --> SW["Switch to Supervisor<br/><code>setPersona supervisor</code>"]
    SW --> SB["Sidebar opens on the queue<br/>— the role arrives at its work"]

    SB --> RV["Case view<br/><code>SupervisorReview</code>"]

    RV --> V1["Original question, verbatim"]
    RV --> V2["The Copilot's finding<br/>+ every citation"]
    RV --> V3["Why it was escalated<br/>— what the Copilot may not decide"]
    RV --> V4["Staff member's note"]
    RV --> V5["Audit timeline<br/>asked → answered → drafted → escalated"]

    V1 --> DEC{"Decision"}
    V2 --> DEC
    V3 --> DEC
    V4 --> DEC
    V5 --> DEC

    DEC --> WHY["Written rationale<br/><b>required</b> — buttons stay disabled until present"]
    WHY --> D1["Approve the exception"]
    WHY --> D2["Decline"]

    D1 --> TRAIL["Decision + rationale + identity<br/>appended to the case trail"]
    D2 --> TRAIL

    TRAIL --> BACK["Teller sees the outcome<br/>on the original answer"]

    NOTIF["Notification to the teller"] -.->|PLANNED| BACK

    style WHY fill:#eeeeee,stroke:#333,stroke-width:2px
    style NOTIF stroke-dasharray: 5 5
```

**Why the rationale is mandatory:** an approval with no reason is worthless at
audit. The two decision buttons are disabled until the field has content —
the control is in the UI, not in a policy document nobody reads.

---

## 6. The audit trail both flows write to

```mermaid
flowchart LR
    subgraph W["Writers"]
        C1["Guardrail block<br/>kind=credential"]
        C2["Clearance refusal<br/>kind=access"]
    end
    W --> TR[("Security audit trail<br/><code>audit</code> state")]
    TR --> G["Admin → Governance<br/><code>GovernanceView</code>"]
    G --> G1["Event id, time, type, identity, branch"]
    G --> G2["Masked excerpt only"]
    G --> G3["Stated masking rule,<br/>shown even when the trail is empty"]

    subgraph R["Reported answers"]
        R1["Teller reports an answer"]
        R2["Seeded reports"]
    end
    R --> RQ["Report queue"]
    RQ --> RO["Assign a policy owner"]
    RO --> RES["Resolve — disabled until an owner exists"]
```

Two properties worth stating explicitly:

1. **The trail records that an attempt happened, never what was typed.** Digits
   are destroyed at the point of capture, so there is nothing sensitive in the
   log to leak later.
2. **A report cannot be closed without an owner.** An unassigned report is the
   same as no report, so the resolve control stays disabled until one is named.

---

## 7. Legend — diagram node to code

| Diagram node | Identifier | File |
|---|---|---|
| Live scan / guardrail | `scanSensitive`, `SENSITIVE_PATTERNS` | `PPCBank_Copilot_Workspace.jsx` |
| Digit destruction | `maskSensitive` | ” |
| Interception card | `SecurityIntercept`, `MaskedNote` | ” |
| Permission filter | `SENSITIVITY_RANK`, `ROLES[role].clearance`, `answer.minClearance` | ” |
| Clearance refusal | `RestrictedView` | ” |
| Routing | `routeQuery` | ” |
| 9-part answer | `Answer`, `SectionHead`, `Checks`, `SourcesSection`, `EvidenceFooter` | ” |
| Superseded banner | `SupersededBanner`, `SUPERSEDED_NOTE` | ” |
| Conflict | `ConflictView` | ” |
| Inspection panel | `Drawer`, `DocumentView`, `ChecklistView`, `SourcesView`, `AttachmentsView` | ” |
| Ingestion | `IngestZone`, `IngestDialog`, `addUploads` | ” |
| Indexing status | `StatusPill` | ” |
| Publishing state | `PublishPill`, `PublishQueue` | ” |
| Pre-publish test | `TestBeforePublish` | ” |
| Escalation | `ESCALATIONS`, `SupervisorReview` | ” |
| Audit trail | `audit`, `logAudit`, `GovernanceView` | ” |
| Review checklist | `ComplianceDrawer`, `complianceState` | ” |

---

## 8. Verification

Every path drawn above is asserted by an automated check. Run `npm run verify`.

| Suite | Command | Covers |
|---|---|---|
| Component resolution | `npm run check:components` | Every JSX component and icon resolves |
| Grayscale guard | `npm run check:hue` | No semantic hue in the response layer |
| Translation coverage | `npm run check:i18n` | Korean coverage of every content string |
| Headless render | `npm run check:ssr` | Structure across 8 render permutations |
| Live interaction | `npm run check:interact` | The flows above, driven in a real DOM |
| CEO checklist | `npm run check:ceo` | The 8 review criteria, as a report |

The guided demo overlay walks a presenter through Flow A step 1, Flow B gates ② and ④, and the citation inspection at the end of Flow B — in that order, placing the app on the right screen at each step. Its checklist reads the same state the diagrams describe, so a step that was skipped stays unticked.
