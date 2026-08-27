/**
 * The one place this app talks to the server.
 *
 * Everything goes through `api()` so three things are guaranteed rather than
 * remembered at each call site:
 *
 *  1. The server's error message survives. Every guard in the API refuses with
 *     a sentence that explains why ("this would leave the system with no active
 *     Super Admin"). Those sentences are the most useful thing the UI can show,
 *     so ApiError carries the message, the HTTP status and the rule id.
 *  2. Session cookies are sent. The session is an HttpOnly cookie, so
 *     credentials must be included and no token is ever held in JS.
 *  3. The response is typed. `api<T>()` returns T, and the callers name the
 *     interface from types.ts, so a renamed field is a compile error instead of
 *     an `undefined` that renders as empty.
 */
import type { UploadOptions } from './ui/FileDrop';
import type {
  AccessResponse, AccessTargets, AdminBranchesResponse, AdminDepartment, AdminUsersResponse,
  AdminCatalogue,
  ApprovalDiff, ApprovalHistoryRow, ApprovalLine, ApprovalRow, Approver, AskResponse,
  AuditResponse, Catalogue, Conversation, ConversationDetail, CreateRevisionResult, DashboardResponse,
  DecideResult, DemoUser, HistoryItem,
  DeptAssignment, DocumentDetail, DoctypesPane, DraftAccessRule, FileView, HistoryRow, JobRow,
  EvalRunResult, LibraryRow, SigninCatalogue, LlmPane, Principal, ScopeChips, SessionResponse, SetAccessResult,
  SettingsSummary,
} from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly rule: string | null;
  readonly permissionKey: string | null;

  constructor(message: string, status: number, rule?: string | null, permissionKey?: string | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.rule = rule ?? null;
    this.permissionKey = permissionKey ?? null;
  }
}

/* A 401 on any route other than /login means the session ended UNDER the app:
 * the token expired (SESSION_TTL_HOURS), the signing key rotated on a redeploy,
 * or the account was deactivated mid-visit. Boot already sends an unauthenticated
 * visitor to sign-in; without this, one that goes stale later just paints
 * "not authenticated" into whatever panel asked, and the screen looks broken
 * instead of signed out.
 *
 * /login is excluded on purpose — it answers 401 for a wrong password, and
 * treating that as a lost session would bounce the login screen off itself. */
let sessionLost: ((message: string) => void) | null = null;

/** The shell registers here; see useSession. */
export function onSessionLost(fn: ((message: string) => void) | null) { sessionLost = fn; }

export const SESSION_ENDED = 'Your session has ended. Please sign in again.';

type Body = Record<string, unknown> | undefined;
interface Opts { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: Body }

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  let res: Response;
  try {
    // `body` is added only when there is one, rather than set to undefined:
    // exactOptionalPropertyTypes draws that distinction, and so does fetch.
    res = await fetch(`/api${path}`, {
      method: opts.method ?? 'GET',
      credentials: 'same-origin',
      ...(opts.body
        ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(opts.body) }
        : {}),
    });
  } catch {
    // A network failure is not an API refusal, and must not be reported as one.
    throw new ApiError('the server is not responding — is it still running?', 0);
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) { try { data = JSON.parse(text); } catch { data = null; } }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/login')) sessionLost?.(SESSION_ENDED);
    const d = (data ?? {}) as { error?: string; rule?: string; permissionKey?: string };
    throw new ApiError(d.error ?? res.statusText ?? `HTTP ${res.status}`, res.status,
      d.rule, d.permissionKey);
  }
  return data as T;
}

/* ---------------------------------------------------------------- endpoints
 * Named functions rather than raw paths at the call sites: a route that moves
 * is then one edit, and the return type is stated once.
 */
export interface ApprovalQuery { q?: string; status?: string; from?: string; to?: string }

const approvalQs = (p: ApprovalQuery): string => {
  const s = new URLSearchParams();
  if (p.q) s.set('q', p.q);
  if (p.status && p.status !== 'ALL') s.set('status', p.status);
  if (p.from) s.set('from', p.from);
  if (p.to) s.set('to', p.to);
  const qs = s.toString();
  return qs ? `?${qs}` : '';
};

export const Api = {
  // session
  session: () => api<SessionResponse>('/session'),
  demoUsers: () => api<DemoUser[]>('/demo-users'),
  i18n: (lang: string) => api<Catalogue>(`/i18n?lang=${encodeURIComponent(lang)}`),
  login: (username: string, password: string) =>
    api<{ token: string; user: Principal }>('/login', { method: 'POST', body: { username, password } }),
  logout: () => api<{ ok: boolean }>('/logout', { method: 'POST' }),

  // ask
  chips: () => api<ScopeChips>('/scope-chips'),
  ask: (body: {
    question: string; includeOld?: boolean; deptIds?: number[] | null;
    docTypeIds?: number[] | null; conversationId?: number | null; newConversation?: boolean;
  }) => api<AskResponse>('/ask', { method: 'POST', body }),
  history: (q?: string) => api<HistoryRow[]>(`/history${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  historyItem: (id: number) => api<HistoryItem>(`/history/${id}`),
  conversations: () => api<Conversation[]>('/conversations'),
  conversation: (id: number) => api<ConversationDetail>(`/conversations/${id}`),
  feedback: (qaLogId: number, vote: 'UP' | 'DOWN', comment?: string | null) =>
    api<{ escalated: unknown[] }>('/feedback', { method: 'POST', body: { qaLogId, vote, comment } }),

  // library
  library: (p: { q?: string; deptId?: number | null; status?: string | null;
    from?: string | null; to?: string | null } = {}) => {
    const s = new URLSearchParams();
    if (p.q) s.set('q', p.q);
    if (p.deptId) s.set('deptId', String(p.deptId));
    if (p.status) s.set('status', p.status);
    if (p.from) s.set('from', p.from);
    if (p.to) s.set('to', p.to);
    const qs = s.toString();
    return api<LibraryRow[]>(`/documents${qs ? `?${qs}` : ''}`);
  },
  document: (id: number) => api<DocumentDetail>(`/documents/${id}`),
  fileView: (documentId: number, revisionId?: number) =>
    api<FileView>(`/documents/${documentId}/text${revisionId ? `?revisionId=${revisionId}` : ''}`),
  fileHref: (documentId: number, revisionId: number) =>
    `/api/documents/${documentId}/file?revisionId=${revisionId}`,

  access: (documentId: number) => api<AccessResponse>(`/documents/${documentId}/access`),
  setAccess: (documentId: number, rules: DraftAccessRule[]) =>
    api<SetAccessResult>(`/documents/${documentId}/access`, { method: 'PUT', body: { rules } }),
  accessTargets: () => api<AccessTargets>('/access-targets'),
  publish: (revisionId: number) =>
    api<Record<string, unknown>>(`/revisions/${revisionId}/publish`, { method: 'POST' }),
  retire: (documentId: number, reason: string) =>
    api<Record<string, unknown>>(`/documents/${documentId}/retire`, { method: 'POST', body: { reason } }),
  reviewJob: (jobId: number, body: {
    action: 'confirm' | 'correct'; flagType?: string; clauseNo?: string; correctedText?: string;
  }) => api<Record<string, unknown>>(`/jobs/${jobId}/review`, { method: 'POST', body }),

  // upload
  approvers: (deptId: number) => api<Approver[]>(`/approvers?deptId=${deptId}`),
  createDocument: (body: Record<string, unknown>) =>
    api<CreateRevisionResult>('/documents', { method: 'POST', body }),
  createRevision: (documentId: number, body: Record<string, unknown>) =>
    api<CreateRevisionResult>(`/documents/${documentId}/revisions`, { method: 'POST', body }),

  // upload
  /* The limits and the sample corpus, served rather than copied into each
     client — the copies had already drifted from the server and from disk. */
  /* The sign-in catalogue: Korean and English, Korean by default, and
     unauthenticated because the sign-in screen renders before anyone is in. */
  signinI18n: (lang: string) => api<SigninCatalogue>(`/i18n/signin?lang=${encodeURIComponent(lang)}`),
  /* The workspace chrome. Unauthenticated like the other two: the shell draws
     it before /me has resolved. */
  adminI18n: (lang: string) => api<AdminCatalogue>(`/i18n/admin?lang=${encodeURIComponent(lang)}`),
  uploadOptions: () => api<UploadOptions>('/upload/options'),

  // approvals
  /* The filter goes to the SERVER for both lists. The history is capped at 100
   * rows, so a text or date filter applied to the fetched page would only ever
   * search the newest hundred and would report nothing where there was
   * something — the library can filter text in the browser because it holds
   * every row it is allowed to see; this cannot. */
  approvalFilters: () => api<{ statuses: { key: string; label: string }[] }>('/approvals/filters'),
  approvals: (p: ApprovalQuery = {}) => api<ApprovalRow[]>(`/approvals${approvalQs(p)}`),
  approvalLine: (revisionId: number) =>
    api<{ line: ApprovalLine | null; canDecide: { ok: boolean; why?: string } | null }>(`/approvals/${revisionId}/line`),
  decide: (revisionId: number, decision: 'APPROVE' | 'REJECT' | 'RETURN', comment?: string) =>
    api<DecideResult>(`/approvals/${revisionId}/decide`, { method: 'POST', body: { decision, comment } }),
  approvalHistory: (p: ApprovalQuery = {}) =>
    api<ApprovalHistoryRow[]>(`/approvals/history${approvalQs(p)}`),
  approvalDiff: (revisionId: number) => api<ApprovalDiff>(`/approvals/${revisionId}/diff`),
  setApprovalLine: (revisionId: number, steps: { roleLabel: string; assigneeId: number | null }[]) =>
    api<Record<string, unknown>>(`/approvals/${revisionId}/line`, { method: 'PUT', body: { steps } }),
  resubmitToLine: (revisionId: number) =>
    api<Record<string, unknown>>(`/approvals/${revisionId}/resubmit`, { method: 'POST' }),

  // dashboard / audit / settings
  dashboard: () => api<DashboardResponse>('/dashboard'),
  jobs: () => api<JobRow[]>('/jobs'),
  runEval: (setId?: number) =>
    api<EvalRunResult>('/eval/run', { method: 'POST', body: setId ? { setId } : {} }),
  clearCache: (reason: string) =>
    api<{ invalidated: number }>('/cache/clear', { method: 'POST', body: { reason } }),
  audit: (p: { category?: string; action?: string; limit?: number;
    from?: string | null; to?: string | null } = {}) => {
    const s = new URLSearchParams();
    if (p.category) s.set('category', p.category);
    if (p.action) s.set('action', p.action);
    if (p.from) s.set('from', p.from);
    if (p.to) s.set('to', p.to);
    if (p.limit) s.set('limit', String(p.limit));
    const qs = s.toString();
    return api<AuditResponse>(`/audit${qs ? `?${qs}` : ''}`);
  },
  settings: () => api<SettingsSummary>('/settings'),
  settingsPane: {
    doctypes: () => api<DoctypesPane>('/settings/doctypes'),
    llm: () => api<LlmPane>('/settings/llm'),
  },

  // administration
  adminUsers: () => api<AdminUsersResponse>('/admin/users'),
  adminBranches: () => api<AdminBranchesResponse>('/admin/branches'),
  adminDepartments: () => api<{ departments: AdminDepartment[] }>('/admin/departments'),
  // No branchId on either: BRANCH > DEPARTMENT > EMPLOYEE means a person's
  // branch follows their department, and the API refuses one if sent.
  createUser: (body: {
    username: string; fullName: string; email?: string; password: string;
    roles: string[]; departments: DeptAssignment[];
  }) => api<{ id: number; username: string }>('/admin/users', { method: 'POST', body }),
  updateUser: (id: number, body: {
    fullName?: string; email?: string | null; active?: boolean;
  }) => api<Record<string, unknown>>(`/admin/users/${id}`, { method: 'PUT', body }),
  setUserRoles: (id: number, roles: string[]) =>
    api<{ roles: string[] }>(`/admin/users/${id}/roles`, { method: 'PUT', body: { roles } }),
  setUserDepartments: (id: number, departments: DeptAssignment[]) =>
    api<Record<string, unknown>>(`/admin/users/${id}/departments`, { method: 'PUT', body: { departments } }),
  setUserPassword: (id: number, password: string) =>
    api<{ reset: boolean }>(`/admin/users/${id}/password`, { method: 'POST', body: { password } }),
  setRolePermissions: (key: string, perms: string[]) =>
    api<{ perms: string[] }>(`/admin/roles/${key}/permissions`, { method: 'PUT', body: { perms } }),
  createDepartment: (body: { code: string; name: string; branchId: number }) =>
    api<{ id: number; code: string; name: string; branchId: number }>(
      '/admin/departments', { method: 'POST', body }),
  updateDepartment: (id: number, body: {
    code?: string; name?: string; active?: boolean; branchId?: number;
  }) => api<{ warning: string | null }>(`/admin/departments/${id}`, { method: 'PUT', body }),
  deleteDepartment: (id: number) =>
    api<{ deleted: boolean }>(`/admin/departments/${id}`, { method: 'DELETE' }),
  createBranch: (body: { code: string; name: string; kind: string }) =>
    api<{ id: number; code: string }>('/admin/branches', { method: 'POST', body }),
  updateBranch: (id: number, body: { code?: string; name?: string; kind?: string; active?: boolean }) =>
    api<Record<string, unknown>>(`/admin/branches/${id}`, { method: 'PUT', body }),
  deleteBranch: (id: number) =>
    api<{ deleted: boolean }>(`/admin/branches/${id}`, { method: 'DELETE' }),
  createDocType: (body: { code: string; name: string; prefix: string; forcesApproval: boolean }) =>
    api<{ id: number; code: string }>('/admin/doctypes', { method: 'POST', body }),
  updateDocType: (id: number, body: {
    code?: string; name?: string; prefix?: string; forcesApproval?: boolean;
  }) => api<{ warning: string | null }>(`/admin/doctypes/${id}`, { method: 'PUT', body }),
  deleteDocType: (id: number) =>
    api<{ deleted: boolean }>(`/admin/doctypes/${id}`, { method: 'DELETE' }),

  /* Your OWN password. Not /admin/users/:id/password, which needs ADMIN.USERS:
     everybody may change their own, and the current password is the check. */
  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    api<{ changed: boolean }>('/me/password', { method: 'POST', body: { currentPassword, newPassword } }),
} as const;
