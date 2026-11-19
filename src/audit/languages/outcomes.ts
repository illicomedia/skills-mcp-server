import type { AuditSeverity } from '../report.types.js';
import type { RuleOutcome } from './rule.types.js';

/** Named quality outcome (QA / type-check). */
export function namedOutcome(
  name: string,
  passed: boolean,
  whenPassed: string,
  whenFailed: string,
): RuleOutcome & { name: string } {
  return { name, passed, details: passed ? whenPassed : whenFailed };
}

/** Unnamed quality outcome (test suite). */
export function outcome(passed: boolean, whenPassed: string, whenFailed: string): RuleOutcome {
  return { passed, details: passed ? whenPassed : whenFailed };
}

/** Lockfile outcome with severity. */
export function lockfileOutcome(
  passed: boolean,
  whenPassed: string,
  whenFailed: string,
  severity: AuditSeverity = 'warning',
): RuleOutcome & { severity: AuditSeverity } {
  return { passed, severity, details: passed ? whenPassed : whenFailed };
}

/** Always-passing named check (compiler-enforced stacks). */
export function alwaysNamed(name: string, details: string): RuleOutcome & { name: string } {
  return { name, passed: true, details };
}

/** Lockfile not applicable for this stack. */
export function lockfileNotApplicable(): RuleOutcome & { severity: AuditSeverity } {
  return {
    passed: true,
    severity: 'info',
    details: 'No dependency manifest detected; lockfile requirement not applicable.',
  };
}
