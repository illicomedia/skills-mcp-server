import type { AuditCheck } from '../checks.js';
import type { AuditContext } from '../context.types.js';
import { resolveAllMatchingRules } from '../languages/index.js';
import { secondaryPass } from '../languages/secondary.js';

/** The supply-chain checks, each with its id. */
export function supplyChainChecks(ctx: AuditContext): AuditCheck[] {
  const matchedRules = resolveAllMatchingRules(ctx);
  const [primaryRule] = matchedRules;
  let lockfile = primaryRule.getLockfile(ctx);
  if (!lockfile.passed) {
    const other = secondaryPass(matchedRules, (rule) => rule.getLockfile(ctx));
    if (other) {
      lockfile = {
        ...other.result,
        details: `${other.rule.name} lockfile declared (${other.result.details}) alongside ${primaryRule.name}.`,
      };
    }
  }
  return [
    {
      id: 'lockfile',
      result: {
        category: 'supply-chain',
        name: 'dependency lockfile present',
        passed: lockfile.passed,
        severity: lockfile.severity,
        details: lockfile.details,
      },
    },
  ];
}
