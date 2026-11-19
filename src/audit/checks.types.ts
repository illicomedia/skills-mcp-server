/**
 * Internal check identity (ids stay out of the public report).
 */

import type { AuditCheckResult } from './report.types.js';

/**
 * The stable id of an audit check, for the code only. The recommendations find a check by it,
 * never by its display name, which follows its wording, its result (the disclosure policy) or the
 * project's stack (the QA gates).
 */
export type CheckId =
  | 'agents-md'
  | 'qa-exceptions'
  | 'license'
  | 'disclosure-policy'
  | 'env-ignored'
  | 'key-hygiene'
  | 'license-file-ignored'
  | 'qa-gates'
  | 'type-check'
  | 'test-suite'
  | 'lockfile'
  | 'ci-workflow';

/** A check's result, with the id of the check that produced it. */
export interface AuditCheck {
  readonly id: CheckId;
  readonly result: AuditCheckResult;
}
