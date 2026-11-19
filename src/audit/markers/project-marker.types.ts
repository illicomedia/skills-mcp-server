/**
 * Contracts for ProjectMarker (implemented in project-marker.ts).
 */

import type { AuditContext } from '../context.types.js';

/** The paths a marker is made of; any list can be left out. */
export interface MarkerPaths {
  /** Files at the project root. */
  readonly files?: readonly string[];
  /** Files looked for in the parent folders, up to the repository root (a monorepo's root). */
  readonly parentFiles?: readonly string[];
  /** Folders at the project root. */
  readonly dirs?: readonly string[];
}

/**
 * How a marker looks at a project: the audit context, or the probes it is built from. The
 * parent-folder probe is needed only by a marker that lists parent-folder files.
 */
export type ProjectProbes = Pick<AuditContext, 'fileExists' | 'hasDir'> &
  Partial<Pick<AuditContext, 'parentFileExists'>>;
