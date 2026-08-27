/* ===========================================================================
 * UI LANGUAGE — the ADMIN WORKSPACE.
 *
 * The third catalogue, and the reasons for a third are worth stating.
 *
 * WHY NOT FOLDED INTO i18n.js. That one serves the chat client in en/km/ko and
 * its suite requires a Khmer value for every English key — correct there. The
 * workspace is reached through a sign-in that offers Korean and English only, so
 * folding it in would have obliged me to invent Khmer for two hundred strings on
 * a surface nobody can select Khmer on.
 *
 * WHY NOT FOLDED INTO i18n-signin.js. That one is thirty-five strings that must
 * render before anybody is authenticated. This is the signed-in workspace. They
 * share a LANGUAGE CHOICE — one localStorage key, so picking EN at sign-in lands
 * you in an English workspace — but not a key set.
 *
 * KEYED BY THE ENGLISH SOURCE TEXT, not by invented keys. Two hundred keys would
 * be two hundred names to invent, thread through two clients and keep in step,
 * and a mistyped key renders as `screen.libary`. Keyed by the English, a missing
 * translation renders as the ENGLISH — which is the correct fallback and the
 * reason partial coverage is safe here. `T('Document Library')` reads as what it
 * will show.
 *
 * WHAT IS TRANSLATED. The chrome and the structure: rail, topbar, screen titles
 * and breadcrumbs, table headers, panel headings, buttons, form labels, filter
 * chips, empty states, toasts. Everything you navigate by.
 *
 * WHAT IS NOT, DELIBERATELY. Two things.
 *
 *   The long explanatory tooltips. This interface teaches as it goes — most
 *   controls carry a paragraph explaining the rule behind them, often naming a
 *   business rule (BR-04, AC-03). Machine-drafted Korean for a paragraph that
 *   explains a compliance guarantee is worse than English a reader can look up.
 *   They stay English until a native speaker writes them.
 *
 *   The DATA. Document titles, clause text, department names, audit detail,
 *   permission keys. That is the bank's own content and its own vocabulary; the
 *   value of a policy answer is that it is the bank's wording, not a paraphrase.
 *
 * TRANSLATION PROVENANCE. The Korean below was written for this prototype and
 * has NOT been reviewed by a native speaker or by PPCBank. It is served with
 * `reviewed: false` and the interface says so. Banking terms in particular —
 * 개정본, 폐기, 감사 로그 — are the bank's house wording to decide, not mine.
 * ======================================================================== */

/** Offered in this order. Deliberately the same set as the sign-in screen: the
 *  workspace is what you land in from it, so a third list would be a third
 *  answer to the same question. */
export const ADMIN_LANGS = [
  { code: 'ko', label: '한국어', name: 'Korean' },
  { code: 'en', label: 'EN', name: 'English' },
];

/** Korean leads, as on the sign-in screen — PPCBank is Korean-owned. */
export const ADMIN_DEFAULT = 'ko';

/**
 * English is the source text, so there is no English table: `T(s)` returns `s`.
 * That is not a shortcut — it is what makes an untranslated string render
 * correctly instead of rendering as a key.
 */
const KO = {
  /* ---- shell: rail, topbar, account ---------------------------------- */
  'Policy Search': '정책 검색',
  'PHNOM PENH COMMERCIAL BANK · RAG': '프놈펜 상업은행 · RAG',
  WORKSPACE: '워크스페이스',
  ADMINISTRATION: '관리',
  Dashboard: '대시보드',
  'Document Library': '문서 라이브러리',
  Approvals: '승인',
  'Audit Logs': '감사 로그',
  Settings: '설정',
  'My Profile': '내 프로필',
  'Policy Assistant (chat) →': '정책 도우미(채팅) →',
  'My profile': '내 프로필',
  'Change password': '비밀번호 변경',
  'Sign out': '로그아웃',
  Email: '이메일',
  Department: '부서',
  Branch: '지점',
  none: '없음',
  CONFIDENTIAL: '대외비',
  'DOCS INDEXED': '색인된 문서',
  'INCLUDE OLD VERSIONS: ON': '이전 버전 포함: 켬',
  'INCLUDE OLD VERSIONS: OFF': '이전 버전 포함: 끔',

  /* ---- breadcrumbs and screen titles --------------------------------- */
  'WORKSPACE / ASK': '워크스페이스 / 질문하기',
  'WORKSPACE / DOCUMENT LIBRARY': '워크스페이스 / 문서 라이브러리',
  'WORKSPACE / MY PROFILE': '워크스페이스 / 내 프로필',
  'DOCUMENT LIBRARY / ACCESS CONTROL': '문서 라이브러리 / 접근 제어',
  'DOCUMENT LIBRARY / DETAIL': '문서 라이브러리 / 상세',
  'DOCUMENT LIBRARY / UPLOAD': '문서 라이브러리 / 업로드',
  'ADMINISTRATION / APPROVALS': '관리 / 승인',
  'ADMINISTRATION / AUDIT LOGS': '관리 / 감사 로그',
  'ADMINISTRATION / DASHBOARD': '관리 / 대시보드',
  'ADMINISTRATION / SETTINGS': '관리 / 설정',
  'Ask about internal policies': '내부 규정에 대해 질문하기',
  'Approvals — Pending Revisions': '승인 — 대기 중인 개정본',
  'Audit Logs — Append-Only Record': '감사 로그 — 추가 전용 기록',
  'Document Detail': '문서 상세',
  'Search Access': '검색 접근 권한',
  'Upload Document': '문서 업로드',

  /* ---- table headers -------------------------------------------------- */
  'ACCESS RULE': '접근 규칙',
  ACTIVE: '유효',
  ACTOR: '수행자',
  'APPROVAL GATE': '승인 게이트',
  ASKED: '질문 시각',
  AUTHOR: '작성자',
  CACHED: '캐시',
  CLAUSE: '조항',
  CODE: '코드',
  'CODE RANGE': '코드 범위',
  COST: '비용',
  DEPARTMENT: '부서',
  'DEPARTMENT (OWNER)': '소관 부서',
  'DEPARTMENT · BRANCH': '부서 · 지점',
  DEPARTMENTS: '부서',
  DETAIL: '내용',
  DOCS: '문서',
  DOCUMENT: '문서',
  'DOCUMENT TYPE': '문서 유형',
  'DOCUMENT TYPES': '문서 유형',
  DOCUMENTS: '문서',
  EFFECTIVE: '시행일',
  'EFFECTIVE DATE': '시행일',
  'ENV VAR': '환경 변수',
  EVENT: '이벤트',
  EXCERPT: '발췌',
  FLOOR: '최소 기준',
  HEADING: '제목',
  'INDEX STATUS': '색인 상태',
  KEYS: '키',
  KIND: '종류',
  'LAST LOGIN': '최근 로그인',
  LOGIN: '아이디',
  MANAGE: '관리',
  MANAGERS: '관리자',
  MEMBERS: '구성원',
  MONTH: '월',
  NAME: '이름',
  PENDING: '대기',
  'PERMISSION KEYS': '권한 키',
  PREFIX: '접두사',
  REF: '대상',
  REV: '개정',
  REVISION: '개정본',
  ROLE: '역할',
  ROLES: '역할',
  'SEARCH ACCESS': '검색 접근 권한',
  SETTING: '설정 항목',
  'SOURCE FILE': '원본 파일',
  STAFF: '직원',
  STATE: '상태',
  TIME: '시각',
  TITLE: '제목',
  TOKENS: '토큰',
  TYPE: '유형',
  USER: '사용자',
  USERS: '사용자',
  VALUE: '값',
  'WHAT IT DOES': '역할',
  'WHY IT DIFFERS': '차이 사유',
  'CLAUSE TO CORRECT': '수정할 조항',
  'CORRECTED TEXT': '수정된 본문',
  'CHANGE SUMMARY (REQUIRED FOR MAJOR)': '변경 요약 (주요 개정 시 필수)',
  'COMMENT (MANDATORY WHEN REJECTING)': '의견 (반려 시 필수)',

  /* ---- panel headings -------------------------------------------------- */
  'CLAUSES IN THE ACTIVE REVISION': '유효 개정본의 조항',
  'MONTHLY USAGE & COST': '월별 사용량 및 비용',
  'EVALUATION — GOLDEN SET ACCURACY': '평가 — 골든 세트 정확도',
  'TOKEN COST PER DEPARTMENT': '부서별 토큰 비용',
  'SEMANTIC CACHE': '의미 기반 캐시',
  'CLAUSE ESCALATIONS FROM 👎 FEEDBACK': '👎 피드백에 따른 조항 에스컬레이션',
  'INDEXING QUEUE': '색인 대기열',
  'ROLES → PERMISSION KEYS': '역할 → 권한 키',
  BRANCHES: '지점',
  'CLAUSE-COVERAGE FLOOR BY TYPE': '유형별 조항 커버리지 최소 기준',

  /* ---- buttons and actions -------------------------------------------- */
  ORIGINAL: '원본',
  TEXT: '텍스트',
  'CLAUSES →': '조항 →',
  Ask: '질문하기',
  '＋ New question': '＋ 새 질문',
  '⬇ View origin attaches': '⬇ 원본 첨부 보기',
  'Open document': '문서 열기',
  '⬆ Upload document': '⬆ 문서 업로드',
  '✓ Text is correct': '✓ 본문이 정확함',
  '✎ Correct the text': '✎ 본문 수정',
  Publish: '게시',
  '⬆ New revision': '⬆ 새 개정본',
  'Search access': '검색 접근 권한',
  'Retire document': '문서 폐기',
  'Save access rules': '접근 규칙 저장',
  Cancel: '취소',
  Replace: '교체',
  Remove: '제거',
  'Submit — parse & verify in staging': '제출 — 스테이징에서 파싱 및 검증',
  'Clear filters': '필터 해제',
  'Open clause diff & decide': '조항 비교 열기 및 결정',
  '✔ Approve — atomic publish': '✔ 승인 — 원자적 게시',
  '✕ Reject (comment required)': '✕ 반려 (의견 필수)',
  '← Queue': '← 대기열',
  'Run evaluation set': '평가 세트 실행',
  'Clear cache': '캐시 비우기',
  '← Back to Settings': '← 설정으로',
  '+ Add user': '+ 사용자 추가',
  '+ Add branch': '+ 지점 추가',
  '+ Add department': '+ 부서 추가',
  '+ Add type': '+ 유형 추가',
  Edit: '편집',
  Roles: '역할',
  Depts: '부서',
  Password: '비밀번호',
  Permissions: '권한',
  Delete: '삭제',
  Details: '상세',
  History: '이력',
  Review: '검토',
  '⚙ Manage': '⚙ 관리',
  ENTRIES: '항목',
  Save: '저장',

  /* ---- empty states ---------------------------------------------------- */
  'No questions yet.': '아직 질문이 없습니다.',
  'No access changes recorded yet.': '기록된 접근 권한 변경이 없습니다.',
  'No questions logged yet.': '기록된 질문이 없습니다.',
  'No evaluation run yet.': '아직 평가를 실행하지 않았습니다.',
  'No ingestion jobs.': '수집 작업이 없습니다.',
  'No entries match this filter.': '이 필터에 해당하는 항목이 없습니다.',
};

/**
 * @param {string} lang
 * @returns the catalogue for `lang`, falling back to the DEFAULT (Korean) for
 *   anything unrecognised — not to English, which would quietly ignore a typo in
 *   a stored preference and look like the feature failing.
 */
export function adminCatalogue(lang) {
  const code = ADMIN_LANGS.some((l) => l.code === lang) ? lang : ADMIN_DEFAULT;
  return {
    lang: code,
    default: ADMIN_DEFAULT,
    /* English is the source text and needs no review; the Korean does, and the
       payload says so rather than the claim living only in a comment. */
    reviewed: code === 'en',
    langs: ADMIN_LANGS,
    strings: code === 'en' ? {} : KO,
  };
}

/** For the suite: the Korean table, so a test can assert coverage of the
 *  strings the clients actually pass to T(). */
export const ADMIN_KO = KO;
