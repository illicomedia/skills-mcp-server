/**
 * Contracts for stack audit rules (implemented as rule objects under languages/<stack>/rule.ts).
 */

import type { AuditContext } from '../context.types.js';
import type { AuditSeverity } from '../report.types.js';

/** An outcome that also names its check: the name differs from one stack to another. */
interface NamedRuleOutcome extends RuleOutcome {
  name: string;
}

/** A lockfile outcome: the stack decides how much a missing lockfile matters. */
interface LockfileOutcome extends RuleOutcome {
  severity: AuditSeverity;
}

/** What one check of a language rule found: whether it passed, and why. */
export interface RuleOutcome {
  passed: boolean;
  details: string;
}

/** The checks of one stack; the default rule applies when no stack rule matches. */
export interface LanguageAuditRule {
  id: string;
  name: string;
  getQaScript: (ctx: AuditContext) => NamedRuleOutcome;
  getTypeCheck: (ctx: AuditContext) => NamedRuleOutcome;
  getTestSuite: (ctx: AuditContext) => RuleOutcome;
  getLockfile: (ctx: AuditContext) => LockfileOutcome;
}

/** A rule for a recognised stack: it says whether a project uses that stack. */
export interface StackAuditRule extends LanguageAuditRule {
  match: (ctx: AuditContext) => boolean;
}
