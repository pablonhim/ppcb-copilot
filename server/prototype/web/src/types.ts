/**
 * Shapes returned by the API in src/api.js.
 *
 * These are hand-written against the server's SQL and route handlers rather
 * than generated, so they are a claim that has to be kept true — the typecheck
 * script is what keeps it honest. They exist because this project has already
 * produced three bugs of exactly the kind a type would have caught:
 *
 *   - `rule_type = 'DEPARTMENT'` where the column holds 'DEPT'  -> silent zero
 *   - reading `r.qaLogId` where the payload field is `r.id`     -> "QA-undefined"
 *   - `config.embedding.dims` where the config key is embedDims -> undefined
 *
 * Field names are snake_case where they come straight out of SQLite and
 * camelCase where a route builds the object, which is faithful to the API as it
 * actually is. Renaming them here would hide the seam rather than remove it.
 */

/* ------------------------------------------------------------------ session */
export type RoleKey = 'STAFF' | 'DOC_MANAGER' | 'APPROVAL_MANAGER' | 'AUDITOR' | 'SUPER_ADMIN';

export interface DeptRef {
  id: number;
  code: string;
  name: string;
  managed: 0 | 1 | boolean;
}

export interface BranchRef {
  id: number;
  code: string;
  name: string;
  kind: BranchKind;
}

export interface Principal {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  active: 0 | 1;
  roles: RoleKey[];
  perms: string[];
  departments: DeptRef[];
  branch: BranchRef | null;
  deptIds: number[];
  managedDeptIds: number[];
  landing: string;
  /** Human names for `roles`, index for index. */
  roleLabels: string[];
  /** Whether the admin workspace has anything for them; see rbac.js ADMIN_KEYS. */
  canAdmin: boolean;
}

export interface MenuChild { label: string }
export interface MenuItem {
  key: string;
  icon: string;
  label: string;
  reduced?: boolean;
  children: MenuChild[];
}

export interface SessionResponse {
  authenticated: boolean;
  user?: Principal;
  menu?: MenuItem[];
  provider?: string;
}

export interface DemoUser {
  username: string;
  full_name: string;
  /** Comma-joined keys, kept as-is for callers that only need to match one. */
  roles: string;
  /** The same keys, most-privileged first. roleKeys[0] decides the group. */
  roleKeys: string[];
  /** Display names for roleKeys, index for index. */
  roleLabels: string[];
  primaryRole: string | null;
  primaryRoleLabel: string;
  /** One sentence on what that role can do; see rbac.js ROLE_SUMMARY. */
  primaryRoleSummary: string;
  /** Where this role lands: the admin workspace, or the chat client. */
  /** The SEEDED password, so a card can sign in without the form it replaced.
   *  Prototype convenience — see the /demo-users comment in src/api.js. */
  password?: string;
  primaryRoleLandsIn: string;
  /** Catalogue key for the landing, so the sign-in can translate it. */
  primaryRoleLandsInKey: string;
  /** The admin workspace menu — empty for a role that never reaches it. */
  primaryRoleMenus: RoleMenuItem[];
  /** The chat surface, which every role gets. */
  primaryRoleChatMenus: RoleMenuItem[];
  departments: string | null;
}

/* --------------------------------------------------------------------- ask
 * Verified field-by-field against live /ask responses on both paths (cache hit
 * and full retrieval). The two paths return DIFFERENT traces, and that is
 * modelled here rather than papered over: a cached answer never ran retrieval,
 * so it has no lv1/lv2/lv3 to report.
 */
export interface Citation {
  chunkId: number;
  revisionId: number;
  documentId: number;
  docCode: string;
  docTitle: string;
  revision: string;
  clauseNo: string;
  heading: string | null;
  /** The clause text. Named `excerpt` by the API — there is no `text` field. */
  excerpt: string;
  score: number;
  isOld: boolean;
  supersededDate: string | null;
  replacedBy: string | null;
}

/** Superseded matches are full citations, listed separately and never answered from. */
export type OlderVersion = Citation;

export interface FileRef {
  name: string;
  kind: string;
  size: string | null;
  missing?: boolean;
}

export interface ReferenceDoc {
  documentId: number;
  revisionId: number;
  docCode: string;
  title: string;
  revision: string;
  status: RevisionStatus;
  deptName: string;
  docTypeName: string;
  effectiveDate: string | null;
  clauseCount: number;
  file: FileRef | null;
  canDownload: boolean;
  downloadNote: string | null;
  /** Present on `references` (documents the answer actually cited). */
  citedClauses?: string[];
  /** Present on `related` (documents that mention it but were not cited). */
  matchedClause?: string | null;
  matchedHeading?: string | null;
  score?: number;
  isOld?: boolean;
}

export interface AskTrace {
  permittedDocuments?: number;
  afterScopeFilter?: number;
  lv1?: { in: number; out: number; picked: { docCode: string; score: number }[] };
  lv2?: { in: number; out: number; picked: { heading: string; score: number }[] };
  lv3?: { candidates: number; afterRerank: number; sent: number };
  olderVersions?: number;
  promptTokens?: number;
  ms?: number;
  topScore?: number;
  refusalThreshold?: number;
  cache: { hit: boolean; reason?: string; similarity: number | null };
  followUp: string | null;
}

/**
 * Everything an answer carries, whether it was just generated or replayed from
 * the log. The three routes that return an answer share this and differ only in
 * their envelope, which is why the optional fields are marked as such rather
 * than pretended into existence:
 *
 *   POST /ask               adds qaLogId, olderVersions, cacheSimilarity
 *   GET  /history/:id       adds id, createdAt, provider, banner, revisedSince
 *   GET  /conversations/:id adds qaLogId, question, createdAt, revisedSince
 */
export interface AnswerPayload {
  answer: string;
  refused: boolean;
  citations: Citation[];
  references: ReferenceDoc[];
  related: ReferenceDoc[];
  tokensIn: number;
  tokensOut: number;
  cost: number;
  latencyMs: number;
  cacheHit: boolean;
  trace: AskTrace;
  /** POST /ask only — a replayed answer does not re-run the old-version search. */
  olderVersions?: OlderVersion[];
  cacheSimilarity?: number | null;
  /** Replay only — EC-16: cited revisions superseded since the answer was given. */
  revisedSince?: RevisedSince[];
  /**
   * The scope filter this question was asked under, resolved to names. Null when
   * nothing was narrowed. Present on a refusal and on any replayed answer, so a
   * screen can say what was searched instead of leaving the reader to assume it
   * was everything.
   */
  scope?: ScopeSummary | null;
}

export interface ScopeSummary {
  deptNames: string[];
  typeNames: string[];
  effectiveFrom: string | null;
  label: string;
}

export interface AskResponse extends AnswerPayload {
  qaLogId: number;
  conversationId?: number;
  /** Set when a follow-up was rewritten against the previous turn. */
  originalQuestion?: string | null;
  followUp?: boolean;
}

/** GET /history/:id — re-reading an answer is itself an audited event. */
export interface HistoryItem extends AnswerPayload {
  id: number;
  question: string;
  createdAt: string;
  provider: string;
  /** Set when something about the answer is no longer true (EC-16). */
  banner: string | null;
}

/** One turn inside GET /conversations/:id. */
export interface ConversationMessage extends AnswerPayload {
  qaLogId: number;
  question: string;
  createdAt: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  messages: ConversationMessage[];
}

/** UI language. The catalogue is served by /api/i18n; see src/i18n.js. */
export interface LangOption { code: string; label: string; name: string }
export interface Catalogue {
  lang: string;
  langs: LangOption[];
  /** false for a language whose strings have not been reviewed by the bank. */
  reviewed: boolean;
  strings: Record<string, string>;
}

/** Scope chips carry `n`, the document count behind the chip. */
export interface ScopeChip { id: number; code: string; name: string; n: number }
/** One chip on the sign-in panel. `signature` marks THE screen the role is for
 *  — derived server-side from the rarest permission it holds (markSignature). */
export interface RoleMenuItem {
  key: string;
  label: string;
  signature?: boolean;
}

/** GET /i18n/admin — the workspace chrome, keyed by its ENGLISH source text.
 *  `strings` is empty for English, because the source text IS English. */
export interface AdminCatalogue {
  lang: string;
  default: string;
  reviewed: boolean;
  langs: { code: string; label: string; name: string }[];
  strings: Record<string, string>;
}

/** GET /i18n/signin — the sign-in screen in Korean or English. */
export interface SigninCatalogue {
  lang: string;
  default: string;
  reviewed: boolean;
  langs: { code: string; label: string; name: string }[];
  strings: Record<string, string>;
}

export interface ScopeChips { departments: ScopeChip[]; docTypes: ScopeChip[] }

/* --------------------------------------------------------------- documents */
export type RevisionStatus =
  | 'DRAFT' | 'PENDING_APPROVAL' | 'SCHEDULED' | 'ACTIVE' | 'SUPERSEDED' | 'RETIRED';

export type JobState =
  | 'QUEUED' | 'PROCESSING' | 'VERIFYING' | 'INDEXED' | 'NEEDS_REVIEW' | 'FAILED';

export interface IndexBadge { badge: string; label: string }

export interface QualityFlag {
  type: 'OCR_LOW' | 'CLAUSE_COVERAGE_LOW' | 'ANOMALOUS_CHUNKS' | 'LANGUAGE_MISMATCH';
  coverage?: number;
  floor?: number;
  count?: number;
  conf?: number;
  pages?: number[];
  declared?: string[];
  detected?: string[];
  detail?: unknown;
}

export interface IngestionJob {
  id: number;
  state: JobState;
  stage: string | null;
  scope: 'FULL' | 'DIFF';
  progress: number;
  qualityFlags: QualityFlag[] | null;
  changedClauses: number | null;
  totalClauses: number | null;
  errorCode: string | null;
  errorDetail: string | null;
}

export interface LibraryRow {
  id: number;
  doc_code: string;
  title: string;
  dept_id: number;
  dept_name: string;
  doc_type_name: string;
  forces_approval: 0 | 1;
  downloadable: 0 | 1;
  access: string;
  accessShort: string;
  current: {
    revisionId: number;
    revision: string;
    status: RevisionStatus;
    effectiveDate: string | null;
    clauseCount: number;
    changeSummary: string | null;
    /** Who filed this revision; null if that user row has gone. */
    uploadedBy: string | null;
    uploadedById: number | null;
  } | null;
  pending: { revisionId: number; revision: string; status: RevisionStatus }[];
  revisionCount: number;
  indexStatus: IndexBadge;
  job: IngestionJob | null;
  canManage: boolean;
}

export interface Revision {
  id: number;
  revision: string;
  status: RevisionStatus;
  effective_date: string | null;
  published_date: string | null;
  superseded_date: string | null;
  replaced_by: number | null;
  replaced_by_revision: string | null;
  change_summary: string | null;
  approval_required: 0 | 1;
  clause_count: number;
  job_state: JobState | null;
  hasFile: boolean;
  fileKind: string | null;
  specimen: boolean;
  indexStatus: IndexBadge;
  job: IngestionJob | null;
  approval: {
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    submittedBy: number;
    decidedBy: number | null;
    decidedAt: string | null;
    comment: string | null;
  } | null;
}

export interface Clause {
  id: number;
  clause_no: string;
  heading: string | null;
  token_count: number;
  excerpt: string;
  index_kind: 'ACTIVE' | 'ARCHIVE' | 'STAGING';
}

export interface AccessRule {
  id: number;
  rule_type: 'ALL_STAFF' | 'DEPT' | 'ROLE' | 'USER';
  target_id: number | null;
  label?: string;
}

/** What lifecycle.nextRevision() returns — the string AND its parts. */
export interface RevisionNumber { revision: string; major: number; minor: number }

export interface DocumentDetail {
  /** Answers this document produced, and how staff rated them. */
  usage: { answers: number; up: number; down: number };
  document: {
    id: number;
    doc_code: string;
    title: string;
    dept_id: number;
    dept_name: string;
    doc_type_name: string;
    downloadable: 0 | 1;
    forces_approval: 0 | 1;
    bank_doc_no: string | null;
    language: string;
  };
  revisions: Revision[];
  clauses: Clause[];
  access: { summary: string; short: string; rules: AccessRule[] } | null;
  accessHistory: unknown[] | null;
  canManage: boolean;
  /** Each side is the FULL nextRevision() result — `.major.revision` is the string. */
  nextRevision: { major: RevisionNumber; minor: RevisionNumber };
}

/* ------------------------------------------------------------- file viewer */
export interface FileView {
  documentId: number;
  revisionId: number;
  docCode: string;
  title: string;
  revision: string;
  status: RevisionStatus;
  effectiveDate: string | null;
  deptName: string;
  docTypeName: string;
  kind: string | null;
  fileName: string | null;
  bytes: number | null;
  inlineRenderable: boolean;
  downloadable: boolean;
  canDownload: boolean;
  specimen: boolean;
  text: string | null;
}

/* --------------------------------------------------------------- approvals */
export type StepStatus = 'WAITING' | 'CURRENT' | 'APPROVED' | 'REJECTED' | 'RETURNED';

export interface ApprovalStep {
  id: number;
  seq: number;
  role_label: string;
  assignee_id: number | null;
  assignee_name: string | null;
  status: StepStatus;
  decided_by: number | null;
  decided_name: string | null;
  decided_at: string | null;
  comment: string | null;
}

export interface ApprovalLine {
  approvalId: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submittedBy: number;
  current: ApprovalStep | null;
  steps: ApprovalStep[];
}

/**
 * A row of the pending-approval queue. These names are snake_case because
 * lifecycle.pendingApprovals() spreads the SQL row and adds four camelCase
 * fields on top — writing it any other way here would be a lie the compiler
 * could not catch.
 */
export interface ApprovalRow {
  approval_id: number;
  status: 'PENDING';
  submitted_by: number;
  created_at: string;
  assigned_to: string | null;
  revision_id: number;
  revision: string;
  effective_date: string | null;
  change_summary: string | null;
  document_id: number;
  doc_code: string;
  title: string;
  dept_id: number;
  uploader: string | null;
  dept_name: string;
  job_state: JobState | null;
  quality_flags: string | null;
  assignedTo: number[] | null;
  routing: string;
  canDecide: boolean;
  blockedReason: string | null;
}

export interface ApprovalHistoryRow {
  id: number;
  revision_id: number;
  status: 'APPROVED' | 'REJECTED';
  submitted_by: number;
  decided_by: number | null;
  decided_at: string | null;
  comment: string | null;
  revision: string;
  doc_code: string;
  title: string;
  dept_id: number;
  submitted_by_name: string | null;
  decided_by_name: string | null;
}

export interface ClauseDiff { clauseNo: string; before?: string; after?: string }

export interface ApprovalDiff {
  revision: {
    id: number; revision: string; docCode: string; title: string;
    effectiveDate: string | null; changeSummary: string | null;
  };
  previous: { id: number; revision: string } | null;
  added: ClauseDiff[];
  removed: ClauseDiff[];
  changed: ClauseDiff[];
  unchangedCount: number;
  accessRules: { summary: string; short: string; rules: AccessRule[] };
}

export interface DecideResult {
  decision: string;
  status?: string;
  superseded?: string | null;
  cacheInvalidated?: number;
  step?: number;
  nextStep?: number | null;
  published?: boolean;
}

/* ------------------------------------------------------------------ history */
/** One entry of EC-16's "the clause you were shown has since changed". */
export interface RevisedSince {
  docCode: string;
  title: string;
  citedRevision: string;
  currentRevision: string | null;
  citedStatus: 'SUPERSEDED' | 'RETIRED';
}

/**
 * GET /history — answerSvc.history() builds this, it is not the qa_logs row.
 * It deliberately carries no answer text and no citation list: the list is an
 * index, and re-reading an answer goes through GET /history/:id so the read is
 * itself logged.
 */
export interface HistoryRow {
  id: number;
  question: string;
  createdAt: string;
  /** 'Today' | 'Yesterday' | 'This week' | 'Earlier' — the server buckets it. */
  group: string;
  /** NO_CLAUSE | CACHED | ANSWERED, plus SOURCE_REVISED_SINCE when EC-16 bites. */
  badges: string[];
  citationCount: number;
  cost: number;
  latencyMs: number;
  /** Cited revisions superseded since the answer was given (EC-16). */
  revisedSince: RevisedSince[];
}

/** A conversation row. `turns` is a COUNT on the list route. */
export interface Conversation {
  id: number;
  user_id?: number;
  title: string;
  created_at: string;
  updated_at?: string;
  turns?: number;
}

/* ------------------------------------------------------------------- audit */
/**
 * A row of audit_log, exactly as SELECT * returns it. The asked question is NOT
 * a column — it lives inside detail_json for QA rows, which is why the client
 * parses that rather than reading a field that does not exist.
 */
export interface AuditRow {
  id: number;
  created_at: string;
  actor_id: number | null;
  actor_name: string | null;
  category: string;
  action: string;
  target: string | null;
  detail_json: string | null;
}

/** What a QA row's detail_json carries once parsed. */
export interface AuditQaDetail {
  question?: string;
  refused?: boolean;
  citations?: string[];
  cacheHit?: boolean;
  cost?: number;
  tokensIn?: number;
  tokensOut?: number;
  comment?: string;
}

/**
 * GET /audit.
 *
 * Both filter lists arrive ORDERED AND LABELLED from the server, so the two
 * front ends cannot show the same filters in two different orders or under two
 * different names — which is exactly what happened when each client kept its own
 * copy. `outcomes` also carries the audit `action` each choice filters on, so
 * the NO CLAUSE chip works without any client hard-coding action names.
 */
export interface AuditResponse {
  rows: AuditRow[];
  total: number;
  grandTotal: number;
  categories: { key: string; label: string }[];
  outcomes: { key: string; label: string; action: string | null }[];
}

/* --------------------------------------------------------------- dashboard */
/**
 * GET /dashboard.
 *
 * Written against the route's actual JSON, verified against a live response —
 * an earlier hand-written version of this interface invented `queue`,
 * `costByDept`, `activeChunks` and `archiveChunks`, and the screen built on it
 * crashed on first render. A type is only a guarantee if it is true.
 *
 * The indexing queue is NOT part of this payload: it comes from GET /jobs.
 */
export interface UsageStats {
  questions: number;
  cost: number;
  tokensIn: number;
  tokensOut: number;
  cacheHits: number;
  cacheHitRate: number;
  refusals: number;
  avgLatencyMs: number;
  avgChunksPerAnswer: number;
  costPerAnswer: number;
  byDept: { dept: string; questions: number; cost: number }[];
  /* By MONTH, not by day: a bank reads cost per month, and a two-week window
   * cannot show whether the hierarchical index is keeping cost flat as the
   * corpus grows. Newest first — reverse for display. */
  byMonth: {
    month: string; questions: number; cost: number; hits: number;
    tokensIn: number; tokensOut: number;
  }[];
}

export interface CacheStats {
  liveEntries: number;
  totalEntries: number;
  invalidatedEntries: number;
  servedFromCache: number;
  totalQuestions: number;
  hitRate: number;
  ttlDays: number;
  similarityThreshold: number;
  approxTokensAvoided: number;
}

export interface EvalRun {
  id: number;
  set_id: number;
  set_name: string;
  started_at: string;
  finished_at: string | null;
  total: number;
  passed: number;
  accuracy: number;
  avg_chunks: number;
  fabricated: number;
  notes: string | null;
}

/** POST /eval/run — what runEvalSet() returns. */
export interface EvalRunResult {
  runId: number;
  set: string;
  total: number;
  passed: number;
  accuracy: number;
  avgChunksPerAnswer: number;
  fabricatedCitations: number;
  target: number;
  verdict: string;
  acceptance: Record<string, boolean>;
}

export interface Escalation {
  target: string | null;
  detail_json: string | null;
  created_at: string;
}

export interface DashboardResponse {
  reduced: boolean;
  documents: number;
  activeRevisions: number;
  /** Reduced (Doc Manager) payload stops here and carries `note` instead. */
  note?: string;
  activeIndexClauses?: number;
  archiveIndexClauses?: number;
  usage?: UsageStats;
  cache?: CacheStats;
  evalRuns?: EvalRun[];
  escalations?: Escalation[];
  provider?: string;
}

/** GET /jobs — the indexing queue, its own route. */
export interface JobRow {
  id: number;
  docCode: string;
  title: string;
  revision: string;
  state: JobState;
  stage: string | null;
  scope: 'FULL' | 'DIFF';
  progress: number;
  qualityFlags: QualityFlag[] | null;
  changedClauses: number | null;
  totalClauses: number | null;
  errorCode: string | null;
  errorDetail: string | null;
  finishedAt: string | null;
}

/* ---------------------------------------------------------------- settings */
export interface DocType {
  id: number;
  code: string;
  name: string;
  prefix: string;
  forces_approval: 0 | 1;
}

export interface SettingsSummary {
  users: { id: number; username: string; full_name: string; roles: string | null }[];
  roles: { key: RoleKey; name: string; permCount: number; perms: string[] }[];
  permissionKeys: string[];
  departments: { id: number; code: string; name: string }[];
  docTypes: DocType[];
  llm: {
    provider: string; model: string; effort: string;
    fallbacks: boolean; priceIn: number; priceOut: number;
  };
  cache: { enabled: boolean; ttlDays: number; similarity: number; note: string };
  retrieval: {
    lv1TopDocs: number; lv2TopChapters: number; finalChunks: number;
    vectorWeight: number; bm25Weight: number; refusalThreshold: number;
  };
}

/* ----------------------------------------------------------- administration */
export type BranchKind = 'HEAD_OFFICE' | 'BRANCH' | 'PROVINCIAL' | 'SUB_BRANCH';

/**
 * A user row. `branch_*` is DERIVED through the department — the org chart is
 * BRANCH > DEPARTMENT > EMPLOYEE and a person's branch is not stored on them,
 * so these three fields are read-only wherever they appear.
 */
export interface AdminUser {
  /** Ranked most-privileged-first by the server; see rbac.js rankRoles. */
  roleKeys: string[];
  roleLabels: string[];
  primaryRole: string | null;
  primaryRoleLabel: string | null;
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  active: 0 | 1;
  branch_id: number | null;
  branch_code: string | null;
  branch_name: string | null;
  role_keys: string | null;
  dept_codes: string | null;
  questions: number;
  audit_rows: number;
  last_login: string | null;
}

export interface AdminRole {
  key: RoleKey;
  name: string;
  perms: string[];
  permCount: number;
  immutable: boolean;
  defaultPerms: string[];
  members: number;
}

/** A department, and the branch it sits under. */
export interface AdminDepartment {
  id: number;
  code: string;
  name: string;
  active: 0 | 1;
  branch_id: number | null;
  branch_code: string | null;
  branch_name: string | null;
  branch_kind: BranchKind | null;
  documents: number;
  active_revisions: number;
  members: number;
  managers: string | null;
  granted_by_rule: number;
}

/**
 * A branch, with what hangs off it. `members` is counted THROUGH its
 * departments, so a branch with no departments has no staff by construction.
 */
export interface AdminBranch {
  id: number;
  code: string;
  name: string;
  kind: BranchKind;
  active: 0 | 1;
  departments: number;
  active_departments: number;
  members: number;
  active_members: number;
}

export interface AdminUsersResponse {
  users: AdminUser[];
  roles: AdminRole[];
  departments: AdminDepartment[];
  branches: AdminBranch[];
  permissionKeys: string[];
  passwordPolicy: { minLength: number; needsLetterAndDigit: boolean };
}

export interface AdminBranchesResponse {
  branches: AdminBranch[];
  kinds: BranchKind[];
}

export interface DeptAssignment { deptId: number; managed: boolean }

/* -------------------------------------------------- settings detail panes */
export interface DoctypesPane {
  pane: 'doctypes';
  rows: (DocType & {
    documents: number; active_revisions: number; pending: number;
    first_code: string | null; last_code: string | null;
  })[];
  coverageFloors: Record<string, number>;
}

export interface LlmPane {
  pane: 'llm';
  groups: { group: string; rebuilds: boolean; rows: [string, string, string, string][] }[];
}

/* ------------------------------------------------------- access & targets */
export interface AccessTargets {
  departments: { id: number; code: string; name: string }[];
  roles: { id: number; key: string; name: string }[];
  users: { id: number; username: string; full_name: string; departments: string | null }[];
}

export interface AccessHistoryRow {
  id: number;
  document_id: number;
  actor_id: number | null;
  actor_name: string | null;
  changed_at: string;
  change_json: string;
}

export interface AccessResponse {
  summary: string;
  short: string;
  rules: AccessRule[];
  history: AccessHistoryRow[];
}

/** A rule as the client holds it before Save — `id` is absent for a new one. */
export interface DraftRule {
  rule_type: AccessRule['rule_type'];
  target_id: number | null;
  label: string;
  id?: number;
}

export interface SetAccessResult {
  summary: string;
  short: string;
  rules: AccessRule[];
  narrowed: boolean;
  cacheInvalidated: number;
  changed: boolean;
}

/* --------------------------------------------------------------- upload */
export interface Approver {
  id: number;
  username: string;
  full_name: string;
  roles: string | null;
  in_dept: 0 | 1;
  isSelf: boolean;
  inDept: boolean;
}

export interface CreateRevisionResult {
  revisionId: number;
  revision: string;
  jobId: number;
  scope: 'FULL' | 'DIFF';
  approvalRequired: boolean;
  docCode: string;
  access: string | null;
  /** Present only on POST /documents (a brand-new document). */
  documentId?: number;
}

export interface DraftAccessRule { rule_type: string; target_id?: number }
