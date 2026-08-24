# Infrastructure Sizing Estimate — On-Prem AI + File Storage
## PPCBank · for 1,000 → 10,000 documents (files up to 100 MB each)
**Rev 1.1 · 2026-08 · Planning estimate — final numbers to be measured in the PoC (open point Q3 — open-question register: `Policy_Search_System_Requirement_Spec.md` §13)**

> **How to read this document:** these are honest planning ranges, not vendor quotes. Two things decide almost everything: (1) how many documents you store — drives **storage & memory**, and (2) how many questions per day — drives **GPU**. They scale independently, which is exactly why our token-efficient design keeps the machines small.

### 0. Where the demand figure comes from

Earlier revisions of this estimate asserted "400–800 questions/day" without
showing why. Grounding it in PPCBank's actual size (source:
`PPCBank_Client_Profile.md`):

| | |
|---|---|
| PPCBank staff | **567** (bank's own figure, Nov 2024) |
| Assumed share who use the system in a given day | 40–70% → 230–400 people |
| Assumed questions per active user per day | 1.5–2.0 |
| **Resulting load** | **≈ 350–800 questions/day** |

The two middle rows are **our assumptions, not PPCBank data** — the site does not
publish system usage, and it could not. They are the numbers to replace with
measurement in the PoC (Q3). What matters for procurement is that the arithmetic
is visible and the conclusion is not sensitive to it: even at **3× the top of
this range** (2,400 questions/day) the recommended GPU tier below does not
change, because peak concurrency — not daily volume — sets the VRAM, and the
semantic cache absorbs 40–50% of requests before they reach the model.

A useful sanity check on the low side: at 567 staff and a US$1.06 bn loan book,
even 350 questions/day is under one question per employee per day. If the real
figure came in *below* this range, the system would be under-used rather than
under-provisioned — a training and rollout problem, not a hardware one.

---

## 1. What we are sizing (the 4 workloads)

| Workload | What it does | Hungry for |
|---|---|---|
| **File store** | Original Word/PDF files, encrypted, all revisions kept forever | Disk |
| **Database + vector index** | Metadata, clauses, embeddings, logs (PostgreSQL + pgvector) | RAM + fast disk (NVMe) |
| **AI answer model** | Writes answers from 3–5 clauses per question | GPU VRAM |
| **Ingestion pipeline** | Parse/chunk/summarize/embed on upload (bursty, not constant) | GPU time (shared) |

## 2. Storage math (the predictable part)

Assumption: average policy document ≈ 60–150 pages → ~300 LV3 clauses + ~20 LV2 + 1 LV1 ≈ **320 chunks/document**.

| Component | 1,000 docs | 10,000 docs | Note |
|---|---|---|---|
| Original files (worst case 100 MB each) | 100 GB | 1.0 TB | Real policy files are usually 1–10 MB; 100 MB is the scanned-PDF worst case |
| + old revisions kept (est. ×1.5 over 3 yrs) | 150 GB | 1.5 TB | Never deleted — audit requirement |
| Extracted text + chunks | ~5 GB | ~50 GB | Text is tiny vs. scanned files |
| Embeddings (320k / 3.2M chunks × 1024-dim) | ~1.3 GB raw → **~3 GB in RAM** with index | ~13 GB raw → **~25–35 GB in RAM** | This is the number that sets your RAM tier |
| Database (metadata, qa_logs, audit, cache) | ~20 GB/yr | ~50 GB/yr | 400 q/day ≈ 2 MB/day of logs — trivial |
| **Usable storage to provision (with backup ×2)** | **~0.5 TB** | **~4 TB** | Encrypted at rest, separate backup keys |

**Plain meaning:** storage is cheap and boring — even the worst case fits on a few NVMe/SAS disks. The interesting number is the ~25–35 GB of vector index RAM at 10,000 docs: that's what pushes the database server into the 128–256 GB RAM class.

## 3. GPU math (the part people over-buy)

Thanks to the design, each fresh answer processes only ~2,000 tokens in + ~400 out, and **~40–50% of questions never touch the GPU** (cache). At 400–800 questions/day, peak load is roughly **2–5 concurrent generations** — small.

| Choice | Model class | VRAM needed | Quality expectation |
|---|---|---|---|
| Economy | 7–14B multilingual (quantized) | 1× 24 GB GPU (L4 / A10 / RTX 4090-class) | Good for clear-cut clause answers; test Khmer/Korean quality in PoC |
| **Recommended** | 30–70B multilingual (4-bit / FP8) | **1× 48–80 GB GPU (L40S / A100 80G)** | Reliable reasoning + citation discipline in mixed languages |
| Comfort / HA | same + headroom | 2× 48–80 GB GPUs | Redundancy + fast bulk re-indexing + room for growth |

The **embedding model** (small, 0.5–1.5B) and **reranker** (small cross-encoder) share the same GPU comfortably; queries even run on CPU if needed. Bulk ingestion (the one-time 10,000-doc migration ≈ 3.2M chunks) is a batch job: hours-to-a-few-days on one GPU, run overnight — it does not size the machine.

## 4. Recommended configurations

### Tier A — PoC / up to ~1,500 docs (one box)
| | Spec |
|---|---|
| Server | 16 vCPU · 64–128 GB RAM · 2 TB NVMe |
| GPU | 1× 24–48 GB (L4 / L40S class) |
| Storage | 1 TB usable, encrypted, RAID |
| Purpose | Prove accuracy + measure real GPU concurrency & latency (the Q3 numbers) |

### Tier B — Production / up to 10,000 docs
| | Spec |
|---|---|
| App + DB server | 32 vCPU · **128–256 GB RAM** · 4 TB NVMe (vector index lives in RAM) |
| GPU server | **1× 48–80 GB GPU** (L40S / A100 80G); add a 2nd for HA/headroom |
| File storage | 4–6 TB usable, encrypted object storage or NAS, off-site encrypted backup |
| Network | Internal only · egress blocked at firewall (Wall 1) · 10 GbE between nodes |
| Optional HA | 2× app nodes + PostgreSQL streaming replica |

**Ballpark hardware budget (indicative only, excl. local taxes/vendor margins):** Tier A ≈ USD 15–25k; Tier B ≈ USD 40–80k (single GPU) or 60–110k (dual GPU + HA). Amortized over 4 years, Tier B ≈ USD 1–2.5k/month — compare with the ~$70–90/month API alternative: **on-prem is the security choice, not the cheap choice** (see Methodology §1.4), and token-efficient design is what keeps this premium at one GPU instead of four.

## 5. What changes the numbers (sizing drivers)

| If this grows… | …buy more of | NOT affected |
|---|---|---|
| Documents (1k → 10k) | Disk + DB RAM (vector index) | GPU — per-answer cost is constant by design |
| Questions/day (400 → 2,000) | GPU (concurrency) — but cache hit rate rises with users, softening it | Storage |
| Bigger answer model (14B → 70B) | GPU VRAM | Disk, RAM |
| Longer retention (5 → 10 yrs) | Disk only | Everything else |

## 6. Honest caveats — measure, don't trust

1. **The PoC is the real sizing tool** (ties to open point Q3): measure tokens/answer, cache hit rate, concurrent generations at target latency on the bank's actual documents and question patterns — then buy hardware once, correctly.
2. **Model choice drives VRAM more than anything** — decide the Khmer/Korean quality bar first (Q2), then the GPU.
3. Scanned-PDF-heavy libraries increase OCR time in ingestion (CPU/GPU batch) but not answer-time cost.
4. If the bank chooses an approved API instead of on-prem (Q1), delete section 3–4: only Tier-A-class servers for app/DB/storage are needed, no GPU at all.

---
**One-line summary:** *disk for 10,000 files is trivial (~4 TB); the vector index sets your RAM (~256 GB class); and thanks to 5-index-cards-per-trip + cache, one 48–80 GB GPU serves the whole bank — the PoC confirms the exact numbers before you buy.*
