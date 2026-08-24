# PPCBank Document Format — Analysis of the Supplied Samples

**Rev 1.0 · 2026-08 · Companion to `Policy_Search_System_Requirement_Spec.md`**

PPCBank supplied two real documents:

| | |
|---|---|
| `Groupware Sample.pdf` | Internal circular **POU-019/0826**, Payment Operation Unit → *"Branches and Departments"*, dated 11.08.2026, effective 17-August-2026. Two pages, five signatures. |
| `Groupware Sample_attachment.pdf` | Its attachment — *Operation Request Application Registration and Approval Process (User Guide)*, **152 slides**, almost entirely CBS screenshots with numbered step callouts. |

These are the first evidence of what the system must actually ingest, and they
differ from what the specification assumed in ways that would have surfaced
during migration rather than design. This document records the gap, what was
changed in response, and what is still open.

> ### Handling note — the samples contain personal data
>
> Both PDFs contain **real customer and staff data**: full names, national ID
> numbers, dates of birth, mobile numbers, an email address, a home address,
> account numbers, card numbers and balances, plus staff names with employee
> numbers and branch codes.
>
> None of it has been copied into this repository. The demonstration fixture
> `prototype/samples/CIR-POU-0019_*.md` reproduces the document's **structure
> only** — paraphrased wording, no personal data of any kind. The PDFs
> themselves are not committed.
>
> When PPCBank supplies migration material, this is the class of content the
> system will hold, which makes BR-04 access scoping and BR-05 audit not
> features but requirements.

---

## 1. The gap, item by item

| # | The spec assumed | The real document does | Consequence if unaddressed |
|---|---|---|---|
| 1 | Clauses are `Article N` (plus `មាត្រា`, `제N조`) | Sections are **Roman numerals** — `I. Purpose`, `II. Process Change` … `VI. Attachment` | **The circular chunked to 0 clauses at 0.00 coverage.** Every circular PPCBank issues would fail ingestion or land in the review queue |
| 2 | Korean `제N조` is supported | — | The pattern used **第** (U+7B2C, CJK) where Korean uses **제** (U+C81C, Hangul). Korean clause openers matched nothing. The trilingual claim was not implemented for Korean |
| 3 | Documents are Policy / Guideline / SOP / Manual | It is a **Groupware circular** (internal official letter) — a fifth type with its own lifecycle | No home for the most common document the bank actually circulates |
| 4 | Codes are `POL-CMP-0001` (ours) | The bank's number is **`POU-019/0826`** — issuing unit, sequence, MM/YY | Staff search for "POU-019" and find nothing. **This is the answer to open question Q9** |
| 5 | One approver, four-eyes (BR-13) | **Five sequential signatures**: Officer → Unit Manager → Unit Manager → Senior Manager → Senior Manager. The bank's CBS runs the same shape (Teller → Chief Teller → Branch Manager) | The approval model was wrong in kind, not degree. This is the largest single finding |
| 6 | Approve or Reject | Approval codes **03:Approve, 04:Reject, 05:Cancel to modify** — and the bank's guide states the difference explicitly | No way to return a document for amendment without discarding it |
| 7 | Header text is document body | `Document Number`, `Receive`, `Reference`, `Subject`, `Date` are **structured fields** | Metadata counted as unstructured text, depressing coverage on a well-formed document |
| 8 | Access is set per document in our UI | **`Receive: Branches and Departments`** is the distribution list, written on the document | The access rule is already stated in the source; not reading it means re-entering it by hand |
| 9 | One file per revision | A circular **carries attachments** — here a 152-page guide | The attachment is where the operational detail lives, and it was unrepresentable |
| 10 | `Reference:` — not modelled | A field for citing another circular | Document-to-document supersession and cross-reference is invisible |
| 11 | Content is prose | Section II is a **table** (No / Type of Request / As Is / To Be) | Tabular rules are the ones staff ask about most ("did X move to CBS?") |
| 12 | Upload limits are ours | The bank's CBS states: **≤50 MB, no special characters, ≤100-character file name, not from a network drive** | Two systems with different limits, and staff already trained on the bank's |

## 2. What was changed, with measurements

All figures measured on the supplied sample's structure.

| Change | Before | After |
|---|---|---|
| Roman-numeral sections chunked (`src/chunk.js`) | 0 clauses, coverage 0.00 | **8 sections, coverage 0.71**, cited as `Section I` … `Section VIII` |
| Korean `제N조` recognised | 0 clauses | **2 clauses** — and CJK `第N条` still works |
| Header block read as metadata (`circularHeader()`) | counted as unstructured body | `documentNumber POU-019/0826`, `unitCode POU`, `sequence 19`, `issueMonth 2026-08`, `receive`, `reference`, `subject` |
| Coverage floor | one global 0.80 | **per document type** — `CIR` floor 0.60, because a circular's salutation, preamble and sign-off are legitimately outside any section |
| Short-section anomaly | `III. Effective Date` (11 tokens) and `VI. Attachment` (14 tokens) flagged `TOO_SMALL` → NEEDS_REVIEW | exempt by heading for circulars; the circular now reaches **INDEXED with no flags** |
| Approval model | 1 approver | **`approval_steps`** — ordered line, one CURRENT step, only that step may act |
| Return for amendment | did not exist | **`RETURN`** = PPCBank's 05:Cancel to modify — back to DRAFT, index and signatures kept, resubmits to the *same* step |
| Reject | back to DRAFT, index discarded | unchanged, and now correctly distinguished from RETURN, exactly as the bank's guide distinguishes them |
| Upload limits | 64 MB body cap, name sanitised silently | **50 MB, ≤100 chars, special characters refused** with the bank's own wording |
| Document type | 4 types | 5 — `CIR` Circular, which forces the approval gate |
| The bank's own number | not stored | `documents.bank_doc_no` alongside our `doc_code`, so both are searchable |

Four-eyes was **re-derived, not dropped**. In the real document the drafting
Officer is also the first signature, so the rule cannot be "the author may not
sign". It is now: *no one person may occupy two steps of the same line* —
enforced, and the refusal names the step they already signed.

## 3. A defect this work exposed

Driving the five-step line surfaced a fault that had nothing to do with
circulars.

`publishRevision()` guarded on the **ingestion job state** only. Any path that
cleared a revision's `STAGING` chunks while the job stayed `INDEXED` would
publish an **ACTIVE document containing nothing at all** — listed in the
library, carrying an effective date, answering no question ever. My first
version of return-for-amendment was such a path.

Both ends are fixed: `RETURN` no longer discards the staged index, and
`publishRevision()` now refuses outright when a revision has no clauses to
publish. The guard is general, so it protects every publish path, not the one
that revealed it. Publishing nothing is worse than failing to publish.

## 4. What the attachment tells us about scale

The 152-slide guide is the more demanding artefact of the two, and it is
**typical, not exceptional** — a process change ships with a screenshot walkthrough.

- Its content is **in the images**. Text extraction yields the numbered captions
  ("5. Click on New", "12. Click on Submit") and the CBS screen names, but the
  substance — which field, which dropdown value — is pixels.
- Extraction gives roughly **8–15 useful words per slide**, so a 152-slide deck
  produces less indexable text than a two-page circular.
- A question like *"how do I increase a debit card limit?"* is answered by the
  **circular** (which types moved to CBS, effective when, approval line) and
  only demonstrated by the attachment.

**Recommendation.** Index the circular as the authoritative document and treat
the attachment as a linked artefact retrieved *with* it, rather than competing
against it in the same ranking. Attempting to make a screenshot deck rank
clause-by-clause will produce confident citations of caption text. This needs
confirming with the bank — see Q13.

## 5. Useful structure the samples revealed

Worth recording because it will shape the real access model and taxonomy.

- **CBS screen numbering**: `[041143]` Register, `[041144]` Upload Document,
  `[041145]` Application Approval, `[041146]` Inquiry, `[804019]` To-Do Approval Line.
- **Business category codes**: `04:Card` → `0420:Amendment Card Limit` →
  `042010:Amendment Card Limit — Branch Manager Authorization`. A three-level
  code hierarchy the approval line is configured against.
- **Authorization statuses**: `01:Requested` → `02:Approving` → `03:Approve`.
- **Purpose-of-change codes**: `01` Debit limit, `02` Phone number, `03` Main
  account/settlement, `04` Add/remove account, `05` Instruction payment.
- **Document-type vocabulary for uploads**: Cardholder Form, ID/Passport,
  Supporting Document, CCI.
- **Units and departments named**: Payment Department / Payment Operation Unit,
  Treasury, Sales Planning, Human Resources.
- **Branch codes**: four-digit (`0133` Chroy Changvar, `0126` Kandal Provincial),
  distinct from the branch names on the public site.

## 6. New open questions

These go into the single register in `Policy_Search_System_Requirement_Spec.md` §13.

| # | Question | Why it matters |
|---|---|---|
| **Q13** | Should a circular's **attachment** be indexed as its own searchable document, retrieved only alongside its parent, or held as a downloadable artefact? Screenshot decks yield 8–15 words per page | Retrieval quality. Indexing them independently risks confident citations of caption text |
| **Q14** | Is the **approval line fixed per document type / issuing unit**, or set per document? Our implementation allows both; the bank's CBS configures it per business category via screen `[804019]` | Whether the line is master data or per-document workflow |
| **Q15** | Are **`POU-019/0826` and our `doc_code` both needed**, or should the bank's number be the only identifier? Note the bank's format is not unique across years without the `/MMYY` part | Q9 is now partly answered; this is what remains |
| **Q16** | How is the **`Reference:`** field used in practice — supersession, related-reading, or free text? | Determines whether it drives the version chain or is metadata |
| **Q17** | Is the **distribution list** (`Receive:`) the authoritative access rule, and is its vocabulary controlled? "Branches and Departments" is broad; is there a narrower form? | Whether BR-04 rules can be derived from the document instead of re-entered |
| **Q18** | Do circulars **expire or get superseded** by a later circular on the same subject, and is that recorded anywhere today? | Whether BR-08's archive model applies to circulars as it does to policies |

## 7. Honest limits of this analysis

- **Two documents is not a corpus.** Everything above generalises from one
  circular and one attachment. The Roman-numeral section pattern, the five-step
  line and the header field names may vary by issuing unit. The parser is
  written to fail visibly rather than guess.
- **The fixture is not the sample.** Coverage of 0.71 and eight sections are
  measured on the paraphrased fixture, which follows the sample's structure but
  is not its text. The header parser was additionally tested against the raw
  PDF text-layer form — no colon after `Document Number`, spaced date, a phone
  extension mid-line.
- **The attachment is not implemented, only measured.** Attachments are stored
  as references (`revisions.attachment_refs`) and shown, but a 152-page
  screenshot deck is not ingested. That waits on Q13.
- **Tables survive but are not understood.** Section II's table stays intact
  inside its clause, so a question about it retrieves the right text. The system
  does not parse it into rows, so it cannot answer "which types moved to CBS"
  by enumeration — only by quoting the section.
