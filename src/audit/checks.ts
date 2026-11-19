import type { AuditCheck } from './checks.types.js';
import type { AuditCheckResult } from './report.types.js';

export type { AuditCheck, CheckId } from './checks.types.js';

/** The results alone, in the same order: what the public report shows. */
export function resultsOf(checks: readonly AuditCheck[]): AuditCheckResult[] {
  return checks.map(({ result }) => result);
}
