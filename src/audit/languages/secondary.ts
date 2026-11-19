import type { LanguageAuditRule, RuleOutcome } from './rule.types.js';

/**
 * In a polyglot project, the first other stack whose `check` passes: QA, tests, or a lockfile
 * may be declared by a secondary stack.
 */
export function secondaryPass<T extends RuleOutcome>(
  rules: readonly LanguageAuditRule[],
  check: (rule: LanguageAuditRule) => T,
): { rule: LanguageAuditRule; result: T } | undefined {
  return rules
    .slice(1)
    .map((rule) => ({ rule, result: check(rule) }))
    .find(({ result }) => result.passed);
}
