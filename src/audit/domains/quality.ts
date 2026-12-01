import type { AuditCheck } from '../checks.js';
import type { AuditContext } from '../context.types.js';
import type { RuleOutcome } from '../languages/rule.types.js';
import { resolveAllMatchingRules } from '../languages/rules.js';
import { secondaryPass } from '../languages/secondary.js';
import type { AuditCheckResult } from '../report.types.js';

/** A check result of the quality domain: every one of them blocks. */
function qualityCheck(name: string, { passed, details }: RuleOutcome): AuditCheckResult {
  return { category: 'quality', name, passed, severity: 'blocker', details };
}

/** The quality checks, each with its id. */
export function qualityChecks(ctx: AuditContext): AuditCheck[] {
  const matchedRules = resolveAllMatchingRules(ctx);
  const [primaryRule] = matchedRules;

  let qaScript = primaryRule.getQaScript(ctx);
  let typeCheck = primaryRule.getTypeCheck(ctx);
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
  const otherTypes = typeCheck.passed
    ? undefined
    : secondaryPass(matchedRules, (rule) => rule.getTypeCheck(ctx));
  if (otherTypes) {
    typeCheck = {
      name: otherTypes.result.name,
      passed: true,
      details: `${otherTypes.rule.name} type checking declared (${otherTypes.result.details}) alongside ${primaryRule.name}.`,
    };
  }

  return [
    { id: 'qa-gates', result: qualityCheck(qaScript.name, qaScript) },
    { id: 'type-check', result: qualityCheck(typeCheck.name, typeCheck) },
    { id: 'test-suite', result: qualityCheck('automated test suite declared', testSuite) },
  ];
}
