import type { AuditCheck } from '../checks.js';
import type { AuditContext } from '../context.types.js';
import { resolveAllMatchingRules } from '../languages/index.js';

/**
 * The supply-chain checks, each with its id. Every stack the project uses must lock its own
 * dependencies: another stack's lockfile, or its "nothing to lock", never stands in for a missing
 * one. The first stack that fails decides, named when it is not the primary one.
 */
export function supplyChainChecks(ctx: AuditContext): AuditCheck[] {
  const outcomes = resolveAllMatchingRules(ctx).map((rule) => ({
    rule,
    result: rule.getLockfile(ctx),
  }));
  const [primary] = outcomes;
  const failing = outcomes.find(({ result }) => !result.passed) ?? primary;
  const lockfile =
    failing === primary
      ? primary.result
      : {
          ...failing.result,
          details: `${failing.rule.name}, alongside ${primary.rule.name}: ${failing.result.details}`,
        };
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
