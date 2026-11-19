import { resolveAllMatchingRules } from '../languages/index.js';
import type { LanguageAuditRule } from '../languages/types.js';
import type { AuditCheckResult, AuditContext } from '../types.js';

/** What a language rule's check returns: whether it passed, and why. */
interface CheckOutcome {
  passed: boolean;
  details: string;
}

/** A check result of the quality domain: every one of them blocks. */
function qualityCheck(name: string, { passed, details }: CheckOutcome): AuditCheckResult {
  return { category: 'quality', name, passed, severity: 'blocker', details };
}

/**
 * In a polyglot project, the first other stack whose `check` passes, with its result: the
 * project's tests or QA gates may be declared by a secondary stack.
 */
function secondaryPass<T extends CheckOutcome>(
  rules: readonly LanguageAuditRule[],
  check: (rule: LanguageAuditRule) => T,
): { rule: LanguageAuditRule; result: T } | undefined {
  return rules
    .slice(1)
    .map((rule) => ({ rule, result: check(rule) }))
    .find(({ result }) => result.passed);
}

export function auditQuality(ctx: AuditContext): AuditCheckResult[] {
  const matchedRules = resolveAllMatchingRules(ctx);
  const [primaryRule] = matchedRules;

  let qaScript = primaryRule.getQaScript(ctx);
  const typeCheck = primaryRule.getTypeCheck(ctx);
  let testSuite = primaryRule.getTestSuite(ctx);

  const otherTests = testSuite.passed
    ? undefined
    : secondaryPass(matchedRules, (rule) => rule.getTestSuite(ctx));
  if (otherTests) {
    testSuite = {
      passed: true,
      details: `${otherTests.rule.name} test framework declared (${otherTests.result.details}) alongside ${primaryRule.name}.`,
    };
  }
  const otherQa = qaScript.passed
    ? undefined
    : secondaryPass(matchedRules, (rule) => rule.getQaScript(ctx));
  if (otherQa) {
    qaScript = {
      name: otherQa.result.name,
      passed: true,
      details: `${otherQa.rule.name} quality gates declared (${otherQa.result.details}) alongside ${primaryRule.name}.`,
    };
  }

  return [
    qualityCheck(qaScript.name, qaScript),
    qualityCheck(typeCheck.name, typeCheck),
    qualityCheck('automated test suite declared', testSuite),
  ];
}
