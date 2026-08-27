/* Server-side sensitive-credential interceptor.
 *
 * WHY THIS EXISTS SERVER-SIDE. The React client already scans the composer on
 * every keystroke and refuses to send. That stops an honest teller, which is
 * the real threat model, but it is not a control: a modified client, a stale
 * bundle or a direct curl reaches /api/ask with the credential intact, and
 * from there it would go to an EXTERNAL model provider in Phase 1. This module
 * is the boundary that actually holds.
 *
 * The pattern set is kept deliberately identical to SENSITIVE_PATTERNS in
 * PPCBank_Copilot_Workspace.jsx so the two layers agree on what is sensitive.
 * If you change one, change the other — a divergence shows up as the client
 * happily sending something the server then rejects, which reads to a teller
 * as a broken product rather than as a policy.
 */

export const SENSITIVE_PATTERNS = [
  { id: 'card', label: 'Card number', re: /(?:\d[ -]?){13,19}/ },
  { id: 'cvv', label: 'CVV / CVC', re: /(?:\bcvv\b|\bcvc\b|\bcard ?verification\b|보안 ?코드)\D{0,12}\d{3,4}/i },
  { id: 'otp', label: 'OTP code', re: /(?:\botp\b|\bone[ -]?time (?:password|code|pin)\b|인증번호|일회용 ?비밀번호)\D{0,12}\d{4,8}/i },
  { id: 'pin', label: 'Card PIN', re: /(?:\bpin\b|핀번호)\D{0,12}\d{4,6}/i },
  { id: 'password', label: 'Password', re: /(?:\bpassword\b|\bpasswd\b|\bpwd\b|비밀번호|패스워드)\s*(?:is|:|=|은|는|이|가)?\s*(?=\S*\d)\S{4,}/i },
  /* Not in the client set: an explicitly labelled account number. Bare digit
     runs are already caught by `card`, so this only adds the labelled form. */
  { id: 'account', label: 'Account number', re: /(?:\baccount\s*(?:no\.?|number|#)?|\bacct\.?\b|계좌\s?번호)\D{0,12}\d{6,20}/i },
];

/** @returns {Array<{id:string,label:string}>} every class the text trips. */
export function scanSensitive(text) {
  const s = String(text ?? '');
  return SENSITIVE_PATTERNS.filter((p) => p.re.test(s)).map((p) => ({ id: p.id, label: p.label }));
}

/* What is allowed to reach the audit trail. Every digit is destroyed here, so
   the log records THAT an attempt happened without recording what was typed —
   storing the raw prompt would recreate the exact exposure being prevented. */
export function maskSensitive(text) {
  return String(text ?? '').replace(/\d/g, '•').slice(0, 90);
}

export const BLOCK_MESSAGE =
  'This request was blocked before it reached the retrieval engine. '
  + 'It appears to contain customer credentials or authentication data. '
  + 'Never enter a PIN, password, OTP, CVV, card or account number into the Copilot — '
  + 'PPCBank staff do not need it to answer a policy question, and it must not leave the bank. '
  + 'Remove the sensitive values and ask the procedural question instead.';

/**
 * The whole control, in one call. Returns null when the text is clean, or the
 * 400 body to send back when it is not.
 * @returns {null | {error:string, blocked:true, classes:Array, message:string, masked:string}}
 */
export function inspectPrompt(text) {
  const classes = scanSensitive(text);
  if (!classes.length) return null;
  return {
    error: 'SENSITIVE_DATA_BLOCKED',
    blocked: true,
    classes,
    message: BLOCK_MESSAGE,
    masked: maskSensitive(text),
  };
}
