/**
 * The sign-in screen, in Korean and English — Korean by default.
 *
 * A SEPARATE catalogue from i18n.js on purpose. That one serves the chat client
 * in three languages (en / km / ko) and its suite asserts every English key has a
 * Khmer and a Korean value, which is the right rule there. Folding thirty-odd
 * sign-in strings into it would have obliged me to invent Khmer for a screen
 * nobody asked to be in Khmer, and unreviewed Khmer on the page that explains
 * the permission model is worse than no Khmer at all.
 *
 * PPCBank is Korean-owned, so Korean leads: DEFAULT is 'ko' here, where the chat
 * catalogue defaults to English.
 *
 * Keys, not sentences, cross the wire for the data the server owns — role names,
 * summaries, screen labels. The client looks each one up and falls back to the
 * ENGLISH the server already sent, so a role or a screen added later shows up in
 * English rather than as a raw key or an empty gap.
 *
 * The Korean is provisional and marked so in the payload (`reviewed: false`),
 * the same admission the Khmer and Korean chat catalogues carry.
 */

export const SIGNIN_LANGS = [
  { code: 'ko', label: '한국어', name: 'Korean' },
  { code: 'en', label: 'EN', name: 'English' },
];

export const SIGNIN_DEFAULT = 'ko';

const EN = {
  'app.title': 'Policy Search',
  'app.tag': 'PHNOM PENH COMMERCIAL BANK PLC · PROTOTYPE',
  'app.lead': 'Sign in as one of the seeded roles. Each one sees a different menu, a different '
    + 'library and different answers — the permission model is the demo.',

  /* {name} is substituted by the client. A card IS the sign-in now, so it has
     to say so on hover — a clickable panel that reads like a description is a
     panel nobody clicks. */
  'card.signin': 'Sign in as {name}',
  /* The card cannot shortcut: this account's password is no longer the seeded
     one, so clicking it opens the form with the username filled. */
  'card.typepw': 'Type {name}’s password',

  'form.username': 'USERNAME',
  'form.password': 'PASSWORD',
  'form.submit': 'Sign in',
  'form.busy': 'Signing in…',
  /* The escape hatch. The cards send the SEEDED password, so a persona whose
     password was changed through the account menu can only be reached here. */
  'form.reveal': 'Sign in with a username and password',

  'panel.landsIn': 'Signs in to',
  'panel.workspace': 'WORKSPACE',
  'panel.chat': 'CHAT',
  'panel.alsoHolds': 'Also holds',

  'where.workspace': 'Admin workspace',
  'where.chat': 'Policy Assistant (chat)',
  'where.both': 'Admin workspace + Policy Assistant (chat)',

  'role.SUPER_ADMIN': 'Super Admin',
  'role.AUDITOR': 'Auditor / Compliance',
  'role.APPROVAL_MANAGER': 'Approval Manager',
  'role.DOC_MANAGER': 'Document Manager',
  'role.STAFF': 'Staff / Employee',

  'sum.SUPER_ADMIN': 'Everything the other roles can do, plus users, roles, departments and '
    + 'settings. Its own permissions cannot be edited away.',
  'sum.AUDITOR': 'Reads and exports the audit log, and sees every document’s metadata for '
    + 'oversight. Changes nothing.',
  'sum.APPROVAL_MANAGER': 'Approves or rejects a revision before it goes live. Holds no upload or '
    + 'edit key at all, by design.',
  'sum.DOC_MANAGER': 'Uploads, revises and retires documents in their own departments, and sets '
    + 'who may find them. Cannot approve their own submission.',
  'sum.STAFF': 'Asks questions and reads the documents they are permitted to see. No '
    + 'administration at all: uploads nothing, approves nothing.',

  'screen.library': 'Document Library',
  'screen.approvals': 'Approvals',
  'screen.admin': 'Dashboard',
  'screen.audit': 'Audit Logs',
  'screen.settings': 'Settings',
  'screen.profile': 'My Profile',

  'chat.ask': 'Ask',
  'chat.history': 'My conversations',
  'chat.sources': 'Cited sources',
  'chat.files': 'Original files',
  'chat.password': 'Change password',
  'chat.profile': 'My profile',
};

const KO = {
  'app.title': '정책 검색',
  'app.tag': '프놈펜 상업은행 · 프로토타입',
  'app.lead': '시드된 역할 중 하나로 로그인하세요. 역할마다 메뉴가 다르고, 열람할 수 있는 '
    + '문서가 다르고, 답변도 다릅니다 — 권한 모델 자체가 이 데모입니다.',

  'card.signin': '{name} 계정으로 로그인',
  'card.typepw': '{name} 계정의 비밀번호 입력',

  'form.username': '아이디',
  'form.password': '비밀번호',
  'form.submit': '로그인',
  'form.busy': '로그인 중…',
  'form.reveal': '아이디와 비밀번호로 로그인',

  'panel.landsIn': '로그인 위치',
  'panel.workspace': '관리 화면',
  'panel.chat': '채팅',
  'panel.alsoHolds': '추가 보유 역할',

  'where.workspace': '관리 워크스페이스',
  'where.chat': '정책 도우미(채팅)',
  'where.both': '관리 워크스페이스 + 정책 도우미(채팅)',

  'role.SUPER_ADMIN': '슈퍼 관리자',
  'role.AUDITOR': '감사 / 준법',
  'role.APPROVAL_MANAGER': '승인 담당자',
  'role.DOC_MANAGER': '문서 관리자',
  'role.STAFF': '직원',

  'sum.SUPER_ADMIN': '다른 모든 역할의 권한에 더해 사용자, 역할, 부서, 설정까지 관리합니다. '
    + '자신의 권한은 삭제할 수 없습니다.',
  'sum.AUDITOR': '감사 로그를 열람하고 내보내며, 감독을 위해 모든 문서의 메타데이터를 볼 수 '
    + '있습니다. 아무것도 변경하지 않습니다.',
  'sum.APPROVAL_MANAGER': '개정본이 게시되기 전에 승인 또는 반려합니다. 업로드 및 편집 권한은 '
    + '설계상 전혀 없습니다.',
  'sum.DOC_MANAGER': '담당 부서의 문서를 업로드, 개정, 폐기하고 열람 대상을 지정합니다. 본인이 '
    + '올린 개정본은 승인할 수 없습니다.',
  'sum.STAFF': '질문하고, 열람 권한이 있는 문서를 읽습니다. 관리 기능은 전혀 없습니다: 업로드도 '
    + '승인도 하지 않습니다.',

  'screen.library': '문서 라이브러리',
  'screen.approvals': '승인',
  'screen.admin': '대시보드',
  'screen.audit': '감사 로그',
  'screen.settings': '설정',
  'screen.profile': '내 프로필',

  'chat.ask': '질문하기',
  'chat.history': '내 대화',
  'chat.sources': '인용된 출처',
  'chat.files': '원본 파일',
  'chat.password': '비밀번호 변경',
  'chat.profile': '내 프로필',
};

const CATALOGUES = { en: EN, ko: KO };

/**
 * One catalogue, English-filled. An unknown code falls back to the DEFAULT
 * (Korean) rather than to English, because the default is the product decision;
 * a missing key inside a catalogue falls back to English, because that is the
 * key set.
 */
export function signinCatalogue(code) {
  const lang = CATALOGUES[code] ? code : SIGNIN_DEFAULT;
  return {
    lang,
    langs: SIGNIN_LANGS,
    default: SIGNIN_DEFAULT,
    reviewed: lang === 'en',
    strings: { ...EN, ...CATALOGUES[lang] },
  };
}

/** Every key the English catalogue defines — the contract the others must meet. */
export const SIGNIN_KEYS = Object.keys(EN);
