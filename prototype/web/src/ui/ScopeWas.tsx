/**
 * One line naming the scope filter a question was asked under.
 *
 * It exists because of a real confusion. Asked with only Compliance selected,
 * "visa" refused; the same question asked with no scope cited an all-staff Card
 * Business guideline. Both were correct, but the screen said "NO RELEVANT CLAUSE
 * FOUND" without ever saying it had been looking in one department — and
 * reopening the refusal from history made it worse, because the chip bar still
 * showed whatever is selected NOW rather than what produced the answer.
 *
 * The chips are deliberately NOT rewritten when history is reopened: history is
 * never re-run (BR-12), and silently changing the live selection would change
 * what the next question searches.
 */
import type { ScopeSummary } from '../types';

const TITLE = 'The scope filter in force when this question was asked. Reopening a logged answer does not '
  + 'change your current selection — history is never re-run (BR-12).';

export function ScopeWas({ scope }: { scope?: ScopeSummary | null | undefined }) {
  if (!scope?.label) return null;
  return <div className="scopewas" title={TITLE}>SEARCHED WITHIN {scope.label}</div>;
}
