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
npm test                    # 911 acceptance tests + 4 structural suites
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

**Click a persona card to sign in.** The sign-in screen lists all eight — `sokha`,
`rathana`, `dara`, `mealea`, `vichea`, `thida`, `sophea`, `admin` — with what each
role may do, which surface it lands on, and every screen it gets there, one chip
bolded to show what the role exists *for*. Clicking a card signs you in as that
person; the username/password form is folded behind a link for anyone who needs it
(the password is `demo1234`). The screen renders in Korean by default, with an
English switch.

Each role sees a different menu, a different library and different answers; that
is the demonstration.

---

## What is in this repository

| File | What it is |
|---|---|
| **`MVP_Phase_1.md`** | What Phase 1 is, why it exists, what goes in and comes out, the functions it performs, and what happens next. Start here. |
| **`Policy_Search_System_Requirement_Spec.md`** | The specification. Business rules (BR-01…BR-13), acceptance criteria, edge cases, the permission model, and §13 — the single open-question register (Q1–Q19) that every other document refers to. |
| **`PPCBank_Client_Profile.md`** | Every fact this proposal asserts about PPCBank, with its source on the bank's public website. Read this before quoting a number about the client. |
| **`PPCBank_Document_Format_Analysis.md`** | The two real documents PPCBank supplied, analysed: twelve gaps between the spec and the bank’s actual format, what was changed in response, and six new open questions (Q13–Q18). |
| **`Cost_Saving_and_Data_Security_Methodology.md`** | Why cost stays bounded as the corpus grows, and how bank data stays inside the bank. |
| **`Infrastructure_Sizing_Estimate.md`** | On-premise sizing, 1,000 → 10,000 documents, with the demand arithmetic shown rather than asserted. |
| **`Golden_Set_Evaluation_Explained.md`** | The mystery-shopper exam (§8.5) explained: what TOP-1, CLAUSES, HALLUC. and VERDICT each measure, exactly how they are computed, and what to do when one goes the wrong way. |
| **`Project_Story_and_Versioning_Best_Practice.md`** | How the design was reached, the decisions taken (D1–D16), and document-versioning practice. |
| **`policy_search_system_mockup.html`** | The approved UI mockup. **The prototype follows it** — its stylesheet is the prototype's base stylesheet. |
| **`Policy_Search_System_Proposal.pptx`** | The proposal deck. |
| **`prototype/`** | The working implementation. **[Full documentation →](prototype/README.md)** |

## Deploying

```bash
vercel --prod          # first deploy: accept the detected settings, vercel.json has the rest
```

| File | What it does |
|---|---|
| **`vercel.json`** | Builds the React client, seeds the database, and rewrites **every** path to one function. |
| **`api/index.js`** | That function. It sets the writable paths, copies the seeded database into `/tmp`, then hands the request to `prototype/server.js`. |
| **`package.json`** (root) | Pins Node 24 — `node:sqlite` is unflagged there, and behind `--experimental-sqlite` on Node 22. |
| **`.vercelignore`** | Keeps the proposal documents out of the deployment. The deployment root is served as static files, and these are the bank's internal documents. |

If the platform has no Node 24 available, the fallback is Node 22 with
`NODE_OPTIONS=--experimental-sqlite` set as an environment variable — `node:sqlite`
is the same module, just flagged there.

Routing is **not** re-expressed as `vercel.json` rewrites. A single catch-all
sends everything through the same `handleRequest` that `node server.js` uses, so
the SPA fallback, the `/legacy` split and the asset cache rules exist once and
cannot drift between local and deployed. The cost is that static assets are
served by a function invocation instead of the CDN — the wrong trade for a
production site, the right one for a demo whose whole value is being identical
to what runs locally.

### What a serverless deployment cannot do

The prototype keeps its state in a **file-backed SQLite database** and writes
uploads beside it. A Vercel function gets a read-only bundle and a `/tmp` that
belongs to one instance and dies with it, so:

- **Writes do not persist.** Approvals, uploads, edits and audit rows live as
  long as the instance that served them; a cold start returns the demo to its
  seeded state.
- **Sign-out cannot revoke.** Sessions are signed rather than stored (see
  below), so clearing the cookie is all sign-out does — a token copied out of
  the browser stays valid until it expires. Hence the short
  `SESSION_TTL_HOURS` (12).
- **There is no background worker.** The ingestion worker and the §2.4
  effectivity sweep are `setInterval` timers, and a frozen instance runs no
  timers; both are driven by API traffic instead (the UI already polls job
  progress, so each poll is a tick).

### Sessions, and why they are signed

A cookie issued by one instance was unknown to the next, because the session was
a row in that instance's own `/tmp` copy of the database — which is what put
`not authenticated` and `0 DOCS INDEXED` on a screen that had just logged in
successfully. [`prototype/src/session.js`](prototype/src/session.js) removes the
lookup: the token is an HMAC-signed `user id + expiry`, so any instance holding
the same key verifies it with no shared storage.

Set **`SESSION_SECRET`** in the Vercel project settings to own that key. Without
it the seed generates one into the database, which the build bakes into the
bundle — identical across instances, so the demo works, but rotated on every
rebuild, which signs everyone out.

The token carries an id and an expiry and nothing else, so §8.0/EC-09 still
holds: permissions are re-resolved from the database on every request, and a
deactivated account stops working immediately rather than at token expiry.

None of the rest is fixable within the serverless model — it is the model. For a
deployment with real users, run this on a **container host with a persistent
volume** (Render, Railway, Fly, or the bank's own on-premise target per
`Infrastructure_Sizing_Estimate.md`): `npm start` on Node 24 with a mounted
`DATA_DIR` is the whole contract, and every limitation above disappears.

## The three claims the prototype exists to prove

1. **Every answer cites its clause, or refuses.** Citation enforcement is in
   code, not in the prompt: the model's references are validated against the
   clauses actually retrieved, unmatched ones are dropped, and an answer left
   with no citation becomes a refusal (BR-01 / AC-05).
2. **Cost per answer has a ceiling.** Retrieval narrows document → chapter →
   clause and sends **at most five clauses** to the model. Measured over the
   seeded demo history — 680 questions against 176 documents — the average is
   **$0.00307 per question**, with **65%** of model-called answers already at the
   five-clause cap, so adding the remaining documents cannot raise it. A further
   **16%** were served from the semantic cache with no model call at all.
   (`prototype/README.md` §4 reports the same measurement over the 32 golden
   questions alone, where the average is $0.00374 — a smaller, harder population,
   and the figure to quote when comparing against the golden set.)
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
