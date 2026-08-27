/* ===========================================================================
 * UI LANGUAGE — the staff Policy Assistant only.
 *
 * WHY THE SERVER OWNS THIS. Two clients render the assistant (the React build
 * and the dependency-free one) and both draw the same chrome. A catalogue kept
 * per client is a catalogue that drifts — the audit filter list and the role
 * ordering both taught that already, and a half-translated screen is worse than
 * an untranslated one because you cannot tell which half is stale.
 *
 * WHAT IS TRANSLATED. The chat chrome: the shell, the composer, the empty
 * state, the source cards, the scope filter, the sign-in card. Roughly forty
 * strings. The admin workspace has its OWN catalogue now — Korean and English,
 * see i18n-admin.js and the note there on why it is not folded into this one.
 *
 * WHAT IS NOT, AND CANNOT BE. The ANSWERS. The default provider is extractive —
 * it quotes clause sentences verbatim out of the source documents, which are
 * English. Nothing here can turn a quoted English clause into Khmer, and it
 * would be wrong to try: a policy answer's value is that it is the bank's own
 * wording, not a paraphrase of it. Answering in the asker's language needs a
 * translating model (LLM_PROVIDER=anthropic) AND a decision about whether a
 * translated clause may still be cited as the source. That is spec territory,
 * not a settings toggle.
 *
 * TRANSLATION PROVENANCE. The Khmer and Korean below were written for this
 * prototype and have NOT been reviewed by a native speaker or by PPCBank. They
 * are good enough to demonstrate the mechanism and should be treated as
 * placeholders for anything the bank puts in front of staff — particularly the
 * Khmer banking terms, where the bank will have house wording of its own.
 * ======================================================================== */

/** Offered in this order; `label` is what the top-bar control shows. */
export const LANGS = [
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'km', label: 'ខ្មែរ', name: 'Khmer' },
  { code: 'ko', label: '한국어', name: 'Korean' },
];

export const DEFAULT_LANG = 'en';

/* English is the key set. A missing key in another language falls back to the
 * English string rather than to the key itself, so an incomplete translation
 * reads as a mixed screen instead of as `chat.composer.placeholder`. */
const EN = {
  'app.name': 'Policy Assistant',
  'app.tagline': 'INTERNAL POLICY & GUIDELINE SEARCH',

  'nav.newChat': '＋ New chat',
  'nav.noChats': 'NO CHATS YET',
  'nav.today': 'TODAY',
  'nav.yesterday': 'YESTERDAY',
  'nav.thisWeek': 'THIS WEEK',
  'nav.earlier': 'EARLIER',
  'nav.admin': 'Open admin workspace →',
  'nav.signOut': 'Sign out',
  'nav.noDepartment': 'no department',

  'hdr.newChat': 'New chat',
  'hdr.oldOn': '⏱ OLD VERSIONS: ON',
  'hdr.oldOff': '⏱ OLD VERSIONS: OFF',

  'scope.title': 'SCOPE',
  'scope.optional': '(OPTIONAL)',
  'scope.all': 'All my departments',
  'scope.clear': '✕ CLEAR',

  'hello.title': 'How can I help with policy today?',
  'hello.subPermitted': 'I answer only from the documents you are permitted to see — and I quote the clause every time.',
  'hello.subAll': 'I answer only from the policy library — and I quote the clause every time.',
  'suggest.limits': 'LIMITS',
  'suggest.deadlines': 'DEADLINES',
  'suggest.entitlements': 'ENTITLEMENTS',
  'suggest.thresholds': 'THRESHOLDS',

  'composer.placeholder': 'Ask about a policy, limit, deadline or procedure…',
  'composer.send': 'Send',
  'composer.foot': 'EVERY ANSWER QUOTES ITS SOURCE CLAUSE · IF NOTHING APPLIES IT SAYS SO · YOUR QUESTIONS ARE LOGGED',

  'turn.error': 'SOMETHING WENT WRONG',
  'turn.refused': 'NO RELEVANT CLAUSE FOUND',
  'turn.refusedHelp': 'Nothing in the policies you can see answers this, so no answer was invented. Try different wording, or ask the owning department.',
  'turn.sources': 'SOURCES',
  'turn.view': 'VIEW',
  'turn.viewFile': 'VIEW ORIGIN ATTACHES',
  'turn.noFile': 'no file',

  'login.lead': 'Ask about any bank policy, guideline or procedure you are permitted to see. Every answer quotes the clause it came from.',
  'login.username': 'USERNAME',
  'login.password': 'PASSWORD',
  'login.signIn': 'Sign in',
  'login.signingIn': 'Signing in…',
  'login.expired': 'Your session has ended. Please sign in again.',

  'menu.account': 'Account',
  'menu.profile': 'My profile',
  'menu.back': '← Back',
  'menu.password': 'Change password',
  'pw.current': 'Current password',
  'pw.new': 'New password',
  'pw.repeat': 'Repeat new password',
  'pw.hint': 'At least 8 characters, with a letter and a digit',
  'pw.why': 'Your current password is required.',
  'pw.mismatch': 'The two new passwords do not match',
  'pw.done': 'Password changed',
  'profile.username': 'USERNAME',
  'profile.email': 'EMAIL',
  'profile.roles': 'ROLES',
  'profile.departments': 'DEPARTMENTS',
  'profile.branch': 'BRANCH',
  'profile.keys': 'PERMISSION KEYS',
  'profile.manages': 'manages',

  'lang.title': 'Interface language',
};

const KM = {
  'app.name': 'ជំនួយការគោលនយោបាយ',
  'app.tagline': 'ការស្វែងរកគោលនយោបាយ និងគោលការណ៍ណែនាំផ្ទៃក្នុង',

  'nav.newChat': '＋ ការសន្ទនាថ្មី',
  'nav.noChats': 'មិនទាន់មានការសន្ទនា',
  'nav.today': 'ថ្ងៃនេះ',
  'nav.yesterday': 'ម្សិលមិញ',
  'nav.thisWeek': 'សប្តាហ៍នេះ',
  'nav.earlier': 'មុននេះ',
  'nav.admin': 'បើកកន្លែងគ្រប់គ្រង →',
  'nav.signOut': 'ចាកចេញ',
  'nav.noDepartment': 'គ្មានផ្នែក',

  'hdr.newChat': 'ការសន្ទនាថ្មី',
  'hdr.oldOn': '⏱ កំណែចាស់៖ បើក',
  'hdr.oldOff': '⏱ កំណែចាស់៖ បិទ',

  'scope.title': 'វិសាលភាព',
  'scope.optional': '(ស្រេចចិត្ត)',
  'scope.all': 'ផ្នែកទាំងអស់របស់ខ្ញុំ',
  'scope.clear': '✕ សម្អាត',

  'hello.title': 'តើខ្ញុំអាចជួយអ្វីអំពីគោលនយោបាយថ្ងៃនេះ?',
  'hello.subPermitted': 'ខ្ញុំឆ្លើយតែពីឯកសារដែលអ្នកមានសិទ្ធិមើលប៉ុណ្ណោះ — ហើយខ្ញុំដកស្រង់មាត្រាជានិច្ច។',
  'hello.subAll': 'ខ្ញុំឆ្លើយតែពីបណ្ណាល័យគោលនយោបាយប៉ុណ្ណោះ — ហើយខ្ញុំដកស្រង់មាត្រាជានិច្ច។',
  'suggest.limits': 'កម្រិតកំណត់',
  'suggest.deadlines': 'កាលបរិច្ឆេទផុតកំណត់',
  'suggest.entitlements': 'សិទ្ធិទទួលបាន',
  'suggest.thresholds': 'កម្រិតចាប់ផ្តើម',

  'composer.placeholder': 'សួរអំពីគោលនយោបាយ កម្រិតកំណត់ ថ្ងៃផុតកំណត់ ឬនីតិវិធី…',
  'composer.send': 'ផ្ញើ',
  'composer.foot': 'រាល់ចម្លើយដកស្រង់មាត្រាប្រភព · បើគ្មានអ្វីត្រូវគ្នា វានឹងប្រាប់ · សំណួររបស់អ្នកត្រូវបានកត់ត្រា',

  'turn.error': 'មានបញ្ហាកើតឡើង',
  'turn.refused': 'រកមិនឃើញមាត្រាពាក់ព័ន្ធ',
  'turn.refusedHelp': 'គ្មានអ្វីនៅក្នុងគោលនយោបាយដែលអ្នកមើលឃើញឆ្លើយសំណួរនេះទេ ដូច្នេះគ្មានចម្លើយត្រូវបានប្រឌិតឡើយ។ សូមសាកល្បងពាក្យផ្សេង ឬសួរផ្នែកដែលជាម្ចាស់ឯកសារ។',
  'turn.sources': 'ប្រភព',
  'turn.view': 'មើល',
  'turn.viewFile': 'មើលឯកសារភ្ជាប់ដើម',
  'turn.noFile': 'គ្មានឯកសារ',

  'login.lead': 'សួរអំពីគោលនយោបាយ គោលការណ៍ណែនាំ ឬនីតិវិធីណាមួយរបស់ធនាគារដែលអ្នកមានសិទ្ធិមើល។ រាល់ចម្លើយដកស្រង់មាត្រាដែលវាបានមកពី។',
  'login.username': 'ឈ្មោះអ្នកប្រើ',
  'login.password': 'ពាក្យសម្ងាត់',
  'login.signIn': 'ចូល',
  'login.signingIn': 'កំពុងចូល…',
  'login.expired': 'វគ្គរបស់អ្នកបានបញ្ចប់។ សូមចូលម្តងទៀត។',

  'menu.account': 'គណនី',
  'menu.profile': 'ប្រវត្តិរូបរបស់ខ្ញុំ',
  'menu.back': '← ត្រឡប់',
  'menu.password': 'ផ្លាស់ប្តូរពាក្យសម្ងាត់',
  'pw.current': 'ពាក្យសម្ងាត់បច្ចុប្បន្ន',
  'pw.new': 'ពាក្យសម្ងាត់ថ្មី',
  'pw.repeat': 'បញ្ជាក់ពាក្យសម្ងាត់ថ្មី',
  'pw.hint': 'យ៉ាងតិច ៨ តួអក្សរ រួមមានអក្សរ និងលេខ',
  'pw.why': 'ត្រូវការពាក្យសម្ងាត់បច្ចុប្បន្នរបស់អ្នក។',
  'pw.mismatch': 'ពាក្យសម្ងាត់ថ្មីទាំងពីរមិនត្រូវគ្នាទេ',
  'pw.done': 'បានផ្លាស់ប្តូរពាក្យសម្ងាត់',
  'profile.username': 'ឈ្មោះអ្នកប្រើ',
  'profile.email': 'អ៊ីមែល',
  'profile.roles': 'តួនាទី',
  'profile.departments': 'ផ្នែក',
  'profile.branch': 'សាខា',
  'profile.keys': 'សិទ្ធិប្រើប្រាស់',
  'profile.manages': 'គ្រប់គ្រង',

  'lang.title': 'ភាសាចំណុចប្រទាក់',
};

const KO = {
  'app.name': '정책 어시스턴트',
  'app.tagline': '사내 정책 및 지침 검색',

  'nav.newChat': '＋ 새 대화',
  'nav.noChats': '대화 없음',
  'nav.today': '오늘',
  'nav.yesterday': '어제',
  'nav.thisWeek': '이번 주',
  'nav.earlier': '이전',
  'nav.admin': '관리 화면 열기 →',
  'nav.signOut': '로그아웃',
  'nav.noDepartment': '부서 없음',

  'hdr.newChat': '새 대화',
  'hdr.oldOn': '⏱ 이전 버전: 켬',
  'hdr.oldOff': '⏱ 이전 버전: 끔',

  'scope.title': '범위',
  'scope.optional': '(선택)',
  'scope.all': '내 모든 부서',
  'scope.clear': '✕ 지우기',

  'hello.title': '오늘 어떤 정책을 도와드릴까요?',
  'hello.subPermitted': '열람 권한이 있는 문서에서만 답변하며, 항상 해당 조항을 인용합니다.',
  'hello.subAll': '정책 문서에서만 답변하며, 항상 해당 조항을 인용합니다.',
  'suggest.limits': '한도',
  'suggest.deadlines': '기한',
  'suggest.entitlements': '수당·휴가',
  'suggest.thresholds': '기준 금액',

  'composer.placeholder': '정책, 한도, 기한 또는 절차에 대해 질문하세요…',
  'composer.send': '보내기',
  'composer.foot': '모든 답변은 근거 조항을 인용합니다 · 해당 사항이 없으면 그렇게 답합니다 · 질문은 기록됩니다',

  'turn.error': '문제가 발생했습니다',
  'turn.refused': '관련 조항을 찾을 수 없습니다',
  'turn.refusedHelp': '열람 가능한 정책 중에 이 질문에 답할 내용이 없어 답변을 지어내지 않았습니다. 다른 표현으로 질문하시거나 담당 부서에 문의하세요.',
  'turn.sources': '출처',
  'turn.view': '보기',
  'turn.viewFile': '원본 첨부 보기',
  'turn.noFile': '파일 없음',

  'login.lead': '열람 권한이 있는 은행 정책, 지침 또는 절차에 대해 질문하세요. 모든 답변은 출처 조항을 인용합니다.',
  'login.username': '사용자 이름',
  'login.password': '비밀번호',
  'login.signIn': '로그인',
  'login.signingIn': '로그인 중…',
  'login.expired': '세션이 만료되었습니다. 다시 로그인해 주세요.',

  'menu.account': '계정',
  'menu.profile': '내 프로필',
  'menu.back': '← 뒤로',
  'menu.password': '비밀번호 변경',
  'pw.current': '현재 비밀번호',
  'pw.new': '새 비밀번호',
  'pw.repeat': '새 비밀번호 확인',
  'pw.hint': '문자와 숫자를 포함해 8자 이상',
  'pw.why': '현재 비밀번호가 필요합니다.',
  'pw.mismatch': '새 비밀번호가 서로 일치하지 않습니다',
  'pw.done': '비밀번호가 변경되었습니다',
  'profile.username': '사용자 이름',
  'profile.email': '이메일',
  'profile.roles': '역할',
  'profile.departments': '부서',
  'profile.branch': '지점',
  'profile.keys': '권한 키',
  'profile.manages': '관리',

  'lang.title': '인터페이스 언어',
};

const STRINGS = { en: EN, km: KM, ko: KO };

/** A language code the catalogue actually has, or the default. */
export function normalise(code) {
  const c = String(code || '').toLowerCase().slice(0, 2);
  return STRINGS[c] ? c : DEFAULT_LANG;
}

/**
 * The catalogue a client renders from. Spread over English so a key missing in
 * one language shows the English sentence rather than a dotted key — a mixed
 * screen is legible, `chat.composer.placeholder` is not.
 */
export function catalogue(code) {
  const lang = normalise(code);
  return {
    lang,
    langs: LANGS,
    /* So a reader can be told which parts are provisional rather than finding
     * out from a colleague. The clients surface it on the language control. */
    reviewed: lang === 'en',
    strings: { ...EN, ...STRINGS[lang] },
  };
}
