import type { ProjectMarker } from './project-marker.js';

/** Optional package-script name lists (Node). */
export type ScriptsJson = Readonly<Record<string, readonly string[]>>;

/** Directories scanned for a language extension. */
export interface SourcesJson {
  readonly dirs: readonly string[];
  readonly extension: string;
}

/** CI workflow folders and extensions. */
export interface CiWorkflowsJson {
  readonly dirs: readonly string[];
  readonly extensions: readonly string[];
}

/** Private-key / certificate patterns. */
export interface KeyFilesJson {
  readonly extensions: readonly string[];
  readonly sshKeyNames: readonly string[];
  readonly gitignoreSamples: readonly string[];
}

/** Parsed markers catalog after schema-equivalent validation. */
export interface MarkersCatalog {
  readonly markers: Readonly<Record<string, ProjectMarker>>;
  readonly scripts?: ScriptsJson;
  readonly sources?: SourcesJson;
  readonly ciWorkflows?: CiWorkflowsJson;
  readonly keyFiles?: KeyFilesJson;
}
