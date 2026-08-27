# Evaluation — Golden Set Accuracy

*What the four numbers on the Admin Dashboard mean, how each one is computed, and what to do when one goes the wrong way.*

---

## 1. What it is

A **golden set** is a fixed list of questions whose correct answer is already known — each item names the document and the clause that *should* be cited. Running the set means asking the system every one of those questions and scoring what came back.

The requirement spec calls it the **mystery-shopper exam** (§8.5):

> Each department writes questions with known correct clauses; the system re-takes the exam after every release/model change. Adding harder questions may lower the score — that's a better exam, not a bug. **Score below the agreed threshold = don't ship. The exam is the go/no-go, not opinions.**

That last sentence is the whole point. "The answers feel better since we changed the model" is not evidence. A score on a fixed set of questions, taken the same way every time, is.

**Why a policy search system needs one specifically.** A general chatbot that is 80% right is useful. A system that tells a teller the wrong cash-advance limit is worse than no system at all, because the teller believes it. The exam exists to measure the one thing that matters here: *did it cite the right clause, or did it confidently cite something else?*

---

## 2. Who can see it and who can run it

| | Permission key | Roles that hold it |
|---|---|---|
| **See** the dashboard card and past runs | `DASH.VIEW` | Auditor / Compliance, Super Admin |
| **Run** the set | `DASH.EVAL.RUN` | Super Admin only |

Staff, Document Managers and Approval Managers see neither — the Admin Dashboard is not in their menu, and the API refuses the call regardless (§8.0(4): hiding a menu is convenience, the API check is the security boundary).

The card degrades honestly for an Auditor: they see every number and the button is replaced by the line *"Running the exam requires DASH.EVAL.RUN"*, so a compliance reviewer can read the evidence without being able to alter it.

---

## 3. How one run works

`runEvalSet()` in [`prototype/src/eval.js`](prototype/src/eval.js) does this, once per item:

1. **Sign in as the item's user.** Each golden item may name an `as_user`. Item 8 is asked *as* `rathana` (Card Business), item 15 *as* `admin`. This puts permission-sensitive expectations inside the same exam (AC-06, EC-10) instead of in a separate test nobody runs.
2. **Ask the real question through the real path** — `ask()`, the same function the Ask screen calls. Two flags are forced:
   - `bypassCache: true` — a run must measure retrieval, not the semantic cache. A cached run would score the cache and tell you nothing about the change you just made.
   - `includeOld: false` — the exam is taken against currently active clauses only.
3. **Re-verify every citation** against the `chunks` table (see HALLUC. below).
4. **Score the item** as pass or fail (see TOP-1 below).
5. **Store the row** in `eval_results` — the question, what was expected, what came back, and a one-line `detail` explaining the verdict for that item.

Then the run is totalled, written to `eval_runs`, and an append-only audit row is written (`EVAL` / `RUN_COMPLETED`) carrying the totals and the verdict. Past runs are never rewritten, so accuracy across releases is a real trend line rather than a snapshot.

There is also a CLI, which exits non-zero on NO-GO so it can gate a pipeline:

```bash
cd prototype && npm run eval
```

---

## 4. The four numbers

### TOP-1 — *"correct clause cited first"*

**What it counts.** The share of golden items that passed. Target **≥ 90%** (AC-01).

**Exactly how.** For a normal item, the item passes only if the **first** citation matches:

- `top.docCode === item.expected_doc_code`, and
- `top.clauseNo` contains `item.expected_clause`, whitespace-stripped and case-insensitive (so `Article 5` matches `Article 5.2`)

An expected field left blank is not checked — items 15–32 name a document but no clause, so those are scored on the document alone.

For an item marked `expect_refusal`, it inverts: the item passes only if the system **refused**. Three of the seeded items are of this kind, and they are the most important three in the set.

`accuracy = passed / total`.

**Why "TOP-1" and not "was it anywhere in the results".** A person reads the first citation. A correct clause ranked fourth is a clause nobody read. Scoring the top result is the only measure that matches how the screen is actually used.

**When it drops.** Read the per-item `detail` lines — each failure names what it cited instead:

```
top citation SOP-DIG-0003 Article 4 (expected POL-CMP-0001 Article 5)
```

That is a *retrieval* failure — the narrowing put the wrong document first. Compare against the retrieval widths and the hybrid blend in Settings → LLM & Embedding. A drop right after an embedding-model change is the expected reason and is exactly why that change schedules a re-run.

---

### CLAUSES — *"average per answer"*

**What it counts.** The average number of clauses handed to the answer model. Target **≤ 5** (AC-03).

**Exactly how.** Total citations across all items ÷ the number of items that produced an answer. **Refusals are excluded from both sides** — a refusal cites nothing, and averaging zeros in would make the number look good for the wrong reason.

**Why it is on the card.** It is the cost and precision dial in one number. The three-level narrowing (LV1 documents → LV2 chapters → LV3 clauses) exists so the model reads a handful of clauses instead of a corpus. If this climbs, the narrowing has stopped narrowing: every answer costs more tokens, and the model has more irrelevant text to be misled by. If it collapses toward 1, the system may be over-narrowing and cutting off the clause that qualifies the one it found.

**Note — this number does not change the verdict.** It is reported in the run's `acceptance` block against its AC-03 target, but GO/NO-GO is decided by TOP-1 and HALLUC. alone. A run can be over 5 clauses per answer and still read GO. That is a deliberate split: AC-03 is a cost and design target, not a safety gate.

---

### HALLUC. — *"fabricated citations"*

**What it counts.** Citations pointing at something that is not a real, indexed clause. Target **0** (AC-05). Not "few". Zero.

**Exactly how.** After each answer, every citation is looked up again:

```sql
SELECT c.id FROM chunks c JOIN revisions r ON r.id = c.revision_id
 WHERE c.id = ? AND c.clause_no = ? AND c.index_kind IN ('ACTIVE','ARCHIVE')
```

Both the chunk id **and** the clause number must match a row that is really in the index. Anything else increments the counter.

**Why check it at all, when the answer path already enforces it.** BR-01 makes citation mandatory and `answer.js` refuses to emit an uncited claim, so in principle this can never be non-zero. That is precisely why it is checked here — **independently, from the database side, after the fact.** A guarantee that is only ever asserted by the code that implements it is not a guarantee. If this ever reads 1, the enforcement itself is broken, and that is a far more serious finding than a low TOP-1.

**One is enough to fail.** A single fabricated citation means the system invented a policy reference, and a bank cannot ship that at any accuracy.

---

### VERDICT — *GO or NO-GO*

**Exactly how.**

```js
verdict = accuracy >= 0.90 && fabricated === 0 ? 'GO' : 'NO-GO'
```

Both conditions, no partial credit, no override in the UI. The card renders it teal for GO and red for NO-GO, with the same sentence the spec uses: *"the exam is the go/no-go, not opinions."*

**What it is for.** It answers one question — *may this build be released to staff?* — before anyone has to argue about it in a meeting. It is not a quality score to be admired; it is a gate.

**On a NO-GO, in order:**

1. `fabricated > 0` → stop. This is a correctness bug in citation enforcement, not a tuning problem.
2. `accuracy < 0.90` → read the failing `detail` lines. If they cluster on one department's documents, it is usually an ingestion or clause-coverage problem with those documents. If they are scattered, it is retrieval tuning or the embedding model.
3. If the score fell because someone *added harder questions*, the correct response is to fix the system or agree the questions are unfair — not to remove them. §8.5 is explicit: a lower score on a better exam is a better exam.

---

## 5. Reading the numbers in this prototype

The demo runs with `LLM_PROVIDER=offline`. The embedder in [`prototype/src/embed.js`](prototype/src/embed.js) carries an honest label at the top of the file: it is a local, deterministic, zero-dependency **stand-in** for a real multilingual embedding model — a concept-token bag hashed into a vector. It cannot do genuine paraphrase understanding beyond its lexicon.

So the current demo run reads:

```
TOP-1     62.5%  correct clause cited first (target ≥ 90%)
CLAUSES    2.80  average per answer (AC-03 target ≤ 5)
HALLUC.       0  fabricated citations (target: 0)
VERDICT   NO-GO
```

That NO-GO is the exam working, not the exam failing. It is measuring a stub embedder against a 90% bar and correctly reporting that the stub does not clear it. Two things are worth noticing in those numbers:

- **HALLUC. is 0 and CLAUSES is 2.80.** The parts that are real code — citation enforcement and the three-level narrowing — hold up under the full 32-question set.
- **TOP-1 is what the stub costs.** The failures are almost all *"cited the wrong document first"*, which is exactly the capability a real embedding model provides and this one does not.

Swapping `embed()` for a real embedding service is the single change that moves this number, and nothing else in the codebase changes — everything goes through that one function.

---

## 6. Writing golden items

Items live in `eval_items`. Four fields decide what an item tests:

| Field | Meaning |
|---|---|
| `question` | Asked verbatim, exactly as a person would type it |
| `expected_doc_code` | The document that must be cited first. Blank = not checked |
| `expected_clause` | The clause within it. Blank = document-level check only |
| `expect_refusal` | `1` = the correct behaviour is to **refuse**. The expected fields are then ignored |
| `as_user` | Who asks. Defaults to `sokha` (Staff, Credit) |

Three rules worth following:

1. **Departments own their own questions.** The people who know which clause is correct are the people who wrote the clause. A golden set assembled by engineers tests what engineers assumed.
2. **Always include refusal items.** The seeded set has three, and they are the ones that catch the worst failure mode: confidently answering a question the corpus cannot answer. A set of only answerable questions rewards a system that never refuses.
3. **Use `as_user` for permission expectations.** Item 14 asks about *Project Meridian* as `sokha`, who cannot see that document. The correct answer is a refusal that never hints the document exists (BR-04, EC-10) — and it is scored in the same run as everything else rather than in a test suite that gets skipped.

---

## 7. Where it all lives

| | |
|---|---|
| Runner | [`prototype/src/eval.js`](prototype/src/eval.js) — `runEvalSet()` |
| Tables | `eval_sets`, `eval_items`, `eval_runs`, `eval_results` |
| API | `GET /api/eval/sets`, `GET /api/eval/runs`, `GET /api/eval/runs/:id`, `POST /api/eval/run` |
| Dashboard card | `prototype/web/src/admin/screens/Dashboard.tsx` · `prototype/public/app.js` |
| CLI | `npm run eval` — exits non-zero on NO-GO |
| Audit | `EVAL` / `RUN_COMPLETED`, append-only (BR-05) |
| Spec | §8.5, D2, AC-01, AC-03, AC-05, AC-06, EC-10 |
