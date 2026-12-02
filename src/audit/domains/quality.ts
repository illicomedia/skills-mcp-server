import type { AuditCheck } from '../checks.js';
import type { AuditContext } from '../context.types.js';
import type { LanguageAuditRule, RuleOutcome } from '../languages/rule.types.js';
import { resolveAllMatchingRules } from '../languages/rules.js';
import { secondaryPass } from '../languages/secondary.js';
import type { AuditCheckResult } from '../report.types.js';

/** A check result of the quality domain: every one of them blocks. */
function qualityCheck(name: string, { passed, details }: RuleOutcome): AuditCheckResult {
  return { category: 'quality', name, passed, severity: 'blocker', details };
}

/**
 * The primary stack's outcome of `check`, or else the first other stack's that passes, saying
 * which stack declared it: in a polyglot project, any of its stacks may hold the QA, types or tests.
 */
function primaryOrSecondary<T extends RuleOutcome>(
  rules: readonly LanguageAuditRule[],
  check: (rule: LanguageAuditRule) => T,
  what: string,
): T {
  const [primary] = rules;
  const own = check(primary);
  const other = own.passed ? undefined : secondaryPass(rules, check);
  return other === undefined
    ? own
    : {
        ...other.result,
        details: `${other.rule.name} ${what} declared (${other.result.details}) alongside ${primary.name}.`,
      };
}

/** The quality checks, each with its id. */
export function qualityChecks(ctx: AuditContext): AuditCheck[] {
  const rules = resolveAllMatchingRules(ctx);
  const qaScript = primaryOrSecondary(rules, (rule) => rule.getQaScript(ctx), 'quality gates');
  const typeCheck = primaryOrSecondary(rules, (rule) => rule.getTypeCheck(ctx), 'type checking');
  const testSuite = primaryOrSecondary(rules, (rule) => rule.getTestSuite(ctx), 'test framework');
  return [
    { id: 'qa-gates', result: qualityCheck(qaScript.name, qaScript) },
    { id: 'type-check', result: qualityCheck(typeCheck.name, typeCheck) },
    { id: 'test-suite', result: qualityCheck('automated test suite declared', testSuite) },
  ];
}
