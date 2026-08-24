# PPCBank — Internal Policy & Guideline Search System (RAG)

Vendor proposal and **runnable prototype** for an internal policy search system
for **Phnom Penh Commercial Bank Plc (PPCBank)**: staff ask a question in natural
language and get an answer that **quotes the exact clause it came from**, or an
explicit refusal — never a guess.

Prepared by **KOSIGN — Development Team**.

```bash
cd prototype
node src/seed.js --reset     # build the demo bank — 176 documents (~40s)
node server.js              # http://localhost:4000
node test/smoke.js          # 324 acceptance tests
```

The server needs no Docker, no database server, no GPU and no API key. Requires
**Node 22.5+** for the built-in `node:sqlite`.

| URL | UI | For |
|---|---|---|
| `/` | **Admin workspace** — library, upload, approvals, dashboard, audit, settings | Doc Managers, Approval Managers, Auditors, Super Admin |
| `/chat` | **Policy Assistant** — a chat client: ask, cite, read the source | Staff |

Those two front ends have **two implementations**, both kept and both driven by
the regression suites:

```bash
cd prototype/web && npm install && npm run build   # Vite + React 19 + TypeScript
```

The React build is served at `/` and `/chat`. The **dependency-free** client — one
plain `.js` file per front end, no build step, no `npm install` at all — is served
at `/legacy` and `/legacy/chat`, and takes over `/` and `/chat` when `web/dist/` is
absent, so `node server.js` works on a machine with nothing installed but Node.
Both render the same approved mockup from the same stylesheets in
`prototype/public/`, so they cannot drift. See `prototype/README.md`.

Sign in as `sokha`, `rathana`, `dara`, `mealea`, `vichea`, `thida`, `sophea` or
`admin` — password `demo1234` for all. Each role sees a different menu, a
different library and different answers; that is the demonstration.

---

## What is in this repository

| File | What it is |
|---|---|
| **`Policy_Search_System_Requirement_Spec.md`** | The specification. Business rules (BR-01…BR-13), acceptance criteria, edge cases, the permission model, and §13 — the single open-question register (Q1–Q19) that every other document refers to. |
| **`PPCBank_Client_Profile.md`** | Every fact this proposal asserts about PPCBank, with its source on the bank's public website. Read this before quoting a number about the client. |
| **`PPCBank_Document_Format_Analysis.md`** | The two real documents PPCBank supplied, analysed: twelve gaps between the spec and the bank’s actual format, what was changed in response, and six new open questions (Q13–Q18). |
| **`Cost_Saving_and_Data_Security_Methodology.md`** | Why cost stays bounded as the corpus grows, and how bank data stays inside the bank. |
| **`Infrastructure_Sizing_Estimate.md`** | On-premise sizing, 1,000 → 10,000 documents, with the demand arithmetic shown rather than asserted. |
| **`Project_Story_and_Versioning_Best_Practice.md`** | How the design was reached, the decisions taken (D1–D16), and document-versioning practice. |
| **`policy_search_system_mockup.html`** | The approved UI mockup. **The prototype follows it** — its stylesheet is the prototype's base stylesheet. |
| **`Policy_Search_System_Proposal.pptx`** | The proposal deck. |
| **`prototype/`** | The working implementation. **[Full documentation →](prototype/README.md)** |

## The three claims the prototype exists to prove

1. **Every answer cites its clause, or refuses.** Citation enforcement is in
   code, not in the prompt: the model's references are validated against the
   clauses actually retrieved, unmatched ones are dropped, and an answer left
   with no citation becomes a refusal (BR-01 / AC-05).
2. **Cost per answer has a ceiling.** Retrieval narrows document → chapter →
   clause and sends **at most five clauses** to the model. Measured average
   **$0.00374** per answer over 176 documents, with 59% of questions already at
   the cap — so adding the remaining documents cannot raise it.
3. **Permissions are enforced before retrieval, not after.** A document you may
   not see is never retrieved, never cited, and returns *not found* rather than
   *access denied* — so its existence is not disclosed (BR-04 / EC-10).

`prototype/test/smoke.js` proves each of these; every assertion is named after
the rule it verifies.

## Honest status

The prototype scores **62.5%** on its golden set against a 90% target, so its
own evaluation reports **NO-GO** — and that is the point of having one. The
retrieval architecture is real; the *embedding model* is a dependency-free stub,
and it is the stub that caps accuracy. Questions phrased in PPCBank's own product
vocabulary score **91.7%**; generic wording scores 45%.

`prototype/README.md` §4 sets out every limitation in full, including which
numbers are measured, which are assumed, and one case where an earlier revision
of this repository stated a claim that turned out to be wrong.

> ### The demonstration corpus is not PPCBank policy
>
> The library uses PPCBank's **real product names** — Heng Heng, Piggy Bank,
> SME 700, PPCBank KHQR, Visa Prestige Plus and the rest — because that is what
> makes the demonstration meaningful. **The clause text under those names is
> generated specimen material.** Every generated document says so in its own
> text and carries a `SPECIMEN · NOT PPCBANK POLICY` badge in both front ends.
>
> Nothing in this library states what PPCBank requires. The live system is loaded
> from PPCBank's own approved documents.
