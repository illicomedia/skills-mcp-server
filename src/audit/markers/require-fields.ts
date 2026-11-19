/**
 * Defensive checks that a loaded markers catalog declares the fields a caller needs.
 * Kept separate so the failure paths are unit-testable (module top-level throws are not).
 */

import type { MarkersCatalog, ScriptsJson, SourcesJson } from './catalog.types.js';

function requireScripts(catalog: MarkersCatalog, where: string): ScriptsJson {
  if (!catalog.scripts) {
    throw new Error(`${where} must declare scripts`);
  }
  return catalog.scripts;
}

function requireSources(catalog: MarkersCatalog, where: string): SourcesJson {
  if (!catalog.sources) {
    throw new Error(`${where} must declare sources`);
  }
  return catalog.sources;
}

function requireProjectCatalog(catalog: MarkersCatalog): {
  ciWorkflows: NonNullable<MarkersCatalog['ciWorkflows']>;
  keyFiles: NonNullable<MarkersCatalog['keyFiles']>;
} {
  if (!(catalog.ciWorkflows && catalog.keyFiles)) {
    throw new Error('markers/project-markers.json must declare ciWorkflows and keyFiles');
  }
  return { ciWorkflows: catalog.ciWorkflows, keyFiles: catalog.keyFiles };
}

/** @public Test helpers for missing catalog-field failure paths. */
export { requireProjectCatalog, requireScripts, requireSources };
