// Evaluation framework — D2, AC-01, AC-03, AC-05, and the §8.5 "mystery shopper
// exam". Each golden item names the clause that SHOULD be cited; the run scores
// whether it was cited, whether refusals happened where they should, and whether
// any citation was fabricated.
//
// Per §8.5: "Score below the agreed threshold = don't ship. The exam is the
// go/no-go, not opinions." runEvalSet() returns that verdict explicitly.
import { all, one, run } from './db.js';
import { loadPrincipal } from './rbac.js';
import { ask } from './answer.js';
import { audit } from './audit.js';

const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

export const ACCURACY_TARGET = 0.90;   // AC-01

export function listSets() {
  return all(`SELECT s.*, (SELECT COUNT(*) FROM eval_items i WHERE i.set_id = s.id) items
                FROM eval_sets s ORDER BY s.id`);
}

export const listRuns = (limit = 20) => all(
  `SELECT r.*, s.name AS set_name FROM eval_runs r JOIN eval_sets s ON s.id = r.set_id
    ORDER BY r.id DESC LIMIT ?`, limit);

export const runDetail = (runId) => ({
  run: one(`SELECT r.*, s.name AS set_name FROM eval_runs r JOIN eval_sets s ON s.id = r.set_id WHERE r.id = ?`, runId),
  results: all(
    `SELECT er.*, i.question, i.expected_doc_code, i.expected_clause, i.expect_refusal, i.as_user
       FROM eval_results er JOIN eval_items i ON i.id = er.item_id
      WHERE er.run_id = ? ORDER BY er.id`, runId),
});

/**
 * Run one golden set. Each item may name `as_user` so permission-sensitive
 * expectations (EC-10, AC-06) are testable inside the same framework.
 */
export async function runEvalSet(setId, actor) {
  const set = one('SELECT * FROM eval_sets WHERE id = ?', setId);
  if (!set) throw Object.assign(new Error('eval set not found'), { status: 404 });
  const items = all('SELECT * FROM eval_items WHERE set_id = ? ORDER BY id', setId);
  if (!items.length) throw Object.assign(new Error('eval set has no items'), { status: 400 });

  const runId = Number(run(
    'INSERT INTO eval_runs (set_id, started_at, total) VALUES (?,?,?)',
    setId, nowIso(), items.length).lastInsertRowid);

  let passed = 0;
  let chunkTotal = 0;
  let chunkAnswers = 0;
  let fabricated = 0;

  for (const item of items) {
    const username = item.as_user || 'sokha';
    const u = one('SELECT id FROM users WHERE username = ?', username);
    const principal = u ? loadPrincipal(u.id) : null;
    if (!principal) {
      run(`INSERT INTO eval_results (run_id, item_id, passed, detail) VALUES (?,?,0,?)`,
        runId, item.id, `eval user "${username}" not found`);
      continue;
    }

    let res;
    try {
      res = await ask(principal, item.question, { includeOld: false, bypassCache: true });
    } catch (e) {
      run(`INSERT INTO eval_results (run_id, item_id, passed, detail) VALUES (?,?,0,?)`,
        runId, item.id, `error: ${e.message}`);
      continue;
    }

    // AC-05: any citation not backed by a real, currently-active clause is a
    // fabrication. Enforcement in answer.js should make this impossible; the
    // eval verifies it independently rather than trusting it.
    for (const c of res.citations) {
      const real = one(
        `SELECT c.id FROM chunks c JOIN revisions r ON r.id = c.revision_id
          WHERE c.id = ? AND c.clause_no = ? AND c.index_kind IN ('ACTIVE','ARCHIVE')`,
        c.chunkId, c.clauseNo);
      if (!real) fabricated++;
    }

    let ok;
    let detail;
    if (item.expect_refusal) {
      ok = !!res.refused;
      detail = ok ? 'refused as expected' : `expected refusal, got ${res.citations.length} citation(s)`;
    } else {
      // AC-01: correct document + clause in the TOP result.
      const top = res.citations[0];
      const docOk = top && (!item.expected_doc_code || top.docCode === item.expected_doc_code);
      const clauseOk = top && (!item.expected_clause ||
        (top.clauseNo || '').replace(/\s+/g, '').toLowerCase()
          .includes(item.expected_clause.replace(/\s+/g, '').toLowerCase()));
      ok = !!(docOk && clauseOk);
      detail = top
        ? `top citation ${top.docCode} ${top.clauseNo} (expected ${item.expected_doc_code} ${item.expected_clause})`
        : (res.refused ? 'refused, but an answer was expected' : 'no citation returned');
    }

    if (ok) passed++;
    if (!res.refused) { chunkTotal += res.citations.length; chunkAnswers++; }

    run(`INSERT INTO eval_results (run_id, item_id, passed, got_doc_code, got_clause, chunk_count, refused, detail)
         VALUES (?,?,?,?,?,?,?,?)`,
      runId, item.id, ok ? 1 : 0,
      res.citations[0]?.docCode ?? null, res.citations[0]?.clauseNo ?? null,
      res.citations.length, res.refused ? 1 : 0, detail);
  }

  const accuracy = items.length ? passed / items.length : 0;
  const avgChunks = chunkAnswers ? chunkTotal / chunkAnswers : 0;
  run(`UPDATE eval_runs SET finished_at=?, passed=?, accuracy=?, avg_chunks=?, fabricated=? WHERE id=?`,
    nowIso(), passed, accuracy, avgChunks, fabricated, runId);

  const verdict = accuracy >= ACCURACY_TARGET && fabricated === 0 ? 'GO' : 'NO-GO';
  audit(actor, 'EVAL', 'RUN_COMPLETED', `run:${runId}`,
    { set: set.name, total: items.length, passed, accuracy, avgChunks, fabricated, verdict });

  return {
    runId, set: set.name, total: items.length, passed,
    accuracy: Number(accuracy.toFixed(4)),
    avgChunksPerAnswer: Number(avgChunks.toFixed(2)),
    fabricatedCitations: fabricated,
    target: ACCURACY_TARGET,
    verdict,
    acceptance: {
      'AC-01 correct clause in top result >= 90%': accuracy >= ACCURACY_TARGET,
      'AC-03 average <= 5 chunks per answer': avgChunks <= 5,
      'AC-05 zero fabricated citations': fabricated === 0,
    },
  };
}

// CLI: node src/eval.js --run
if (process.argv[1] && process.argv[1].endsWith('eval.js') && process.argv.includes('--run')) {
  const set = one('SELECT id FROM eval_sets ORDER BY id LIMIT 1');
  if (!set) { console.error('No eval set found. Run: npm run seed'); process.exit(1); }
  const admin = one("SELECT id FROM users WHERE username = 'admin'");
  const out = await runEvalSet(set.id, admin ? loadPrincipal(admin.id) : null);
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.verdict === 'GO' ? 0 : 1);
}
