import type {
  CiWorkflowsJson,
  KeyFilesJson,
  MarkersCatalog,
  ScriptsJson,
  SourcesJson,
} from './catalog.types.js';
import {
  catalogFail,
  isFileExtension,
  readExtensionList,
  readNameList,
  readPathList,
} from './paths.js';
import { ProjectMarker } from './project-marker.js';

const MAX_MARKER_ENTRIES = 64;
const MAX_SCRIPT_ENTRIES = 16;
const CAMEL_CASE_KEY = /^[a-z][a-zA-Z0-9]*$/u;

/** A path list on a marker: at least one of these is present in the JSON. */
interface MarkerPathsJson {
  readonly files?: readonly string[];
  readonly parentFiles?: readonly string[];
  readonly dirs?: readonly string[];
}

interface RawCatalog {
  readonly $schema?: unknown;
  readonly markers?: unknown;
  readonly scripts?: unknown;
  readonly sources?: unknown;
  readonly ciWorkflows?: unknown;
  readonly keyFiles?: unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readMarkerPaths(relPath: string, key: string, value: unknown): MarkerPathsJson {
  if (!isPlainObject(value)) {
    catalogFail(relPath, `markers.${key} must be an object`);
  }
  const allowed = new Set(['files', 'parentFiles', 'dirs']);
  for (const field of Object.keys(value)) {
    if (!allowed.has(field)) {
      catalogFail(relPath, `markers.${key} has unknown field "${field}"`);
    }
  }
  const paths: MarkerPathsJson = {
    ...(value.files === undefined
      ? {}
      : { files: readPathList(relPath, `markers.${key}.files`, value.files, false) }),
    ...(value.parentFiles === undefined
      ? {}
      : {
          parentFiles: readPathList(
            relPath,
            `markers.${key}.parentFiles`,
            value.parentFiles,
            false,
          ),
        }),
    ...(value.dirs === undefined
      ? {}
      : { dirs: readPathList(relPath, `markers.${key}.dirs`, value.dirs, false) }),
  };
  if (!(paths.files || paths.parentFiles || paths.dirs)) {
    catalogFail(relPath, `markers.${key} must list files, parentFiles, or dirs`);
  }
  return paths;
}

function readMarkers(relPath: string, value: unknown): Readonly<Record<string, ProjectMarker>> {
  if (!isPlainObject(value)) {
    catalogFail(relPath, 'markers must be an object');
  }
  const keys = Object.keys(value);
  if (keys.length === 0 || keys.length > MAX_MARKER_ENTRIES) {
    catalogFail(relPath, `markers must hold between 1 and ${MAX_MARKER_ENTRIES} entries`);
  }
  const markers: Record<string, ProjectMarker> = {};
  for (const key of keys) {
    if (!CAMEL_CASE_KEY.test(key)) {
      catalogFail(relPath, `markers key "${key}" must be camelCase`);
    }
    markers[key] = new ProjectMarker(readMarkerPaths(relPath, key, value[key]));
  }
  return markers;
}

function readScripts(relPath: string, value: unknown): ScriptsJson {
  if (!isPlainObject(value)) {
    catalogFail(relPath, 'scripts must be an object');
  }
  const keys = Object.keys(value);
  if (keys.length === 0 || keys.length > MAX_SCRIPT_ENTRIES) {
    catalogFail(relPath, `scripts must hold between 1 and ${MAX_SCRIPT_ENTRIES} entries`);
  }
  const scripts: Record<string, readonly string[]> = {};
  for (const key of keys) {
    if (!CAMEL_CASE_KEY.test(key)) {
      catalogFail(relPath, `scripts key "${key}" must be camelCase`);
    }
    scripts[key] = readNameList(relPath, `scripts.${key}`, value[key]);
  }
  return scripts;
}

function readSources(relPath: string, value: unknown): SourcesJson {
  if (!isPlainObject(value)) {
    catalogFail(relPath, 'sources must be an object');
  }
  for (const field of Object.keys(value)) {
    if (field !== 'dirs' && field !== 'extension') {
      catalogFail(relPath, `sources has unknown field "${field}"`);
    }
  }
  if (typeof value.extension !== 'string' || !isFileExtension(value.extension)) {
    catalogFail(relPath, 'sources.extension must look like ".ext"');
  }
  return {
    dirs: readPathList(relPath, 'sources.dirs', value.dirs, true),
    extension: value.extension,
  };
}

function readCiWorkflows(relPath: string, value: unknown): CiWorkflowsJson {
  if (!isPlainObject(value)) {
    catalogFail(relPath, 'ciWorkflows must be an object');
  }
  for (const field of Object.keys(value)) {
    if (field !== 'dirs' && field !== 'extensions') {
      catalogFail(relPath, `ciWorkflows has unknown field "${field}"`);
    }
  }
  return {
    dirs: readPathList(relPath, 'ciWorkflows.dirs', value.dirs, false),
    extensions: readExtensionList(relPath, 'ciWorkflows.extensions', value.extensions),
  };
}

function readKeyFiles(relPath: string, value: unknown): KeyFilesJson {
  if (!isPlainObject(value)) {
    catalogFail(relPath, 'keyFiles must be an object');
  }
  for (const field of Object.keys(value)) {
    if (field !== 'extensions' && field !== 'sshKeyNames' && field !== 'gitignoreSamples') {
      catalogFail(relPath, `keyFiles has unknown field "${field}"`);
    }
  }
  return {
    extensions: readExtensionList(relPath, 'keyFiles.extensions', value.extensions),
    sshKeyNames: readNameList(relPath, 'keyFiles.sshKeyNames', value.sshKeyNames),
    gitignoreSamples: readPathList(
      relPath,
      'keyFiles.gitignoreSamples',
      value.gitignoreSamples,
      false,
    ),
  };
}

/** Parses and validates one markers catalog document (already integrity-checked). */
export function parseMarkersCatalog(relPath: string, raw: string): MarkersCatalog {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    catalogFail(
      relPath,
      `JSON parse failed (${error instanceof Error ? error.message : 'unknown'})`,
    );
  }
  if (!isPlainObject(parsed)) {
    catalogFail(relPath, 'root value must be an object');
  }
  const catalog = parsed as RawCatalog;
  for (const field of Object.keys(catalog)) {
    if (
      field !== '$schema' &&
      field !== 'markers' &&
      field !== 'scripts' &&
      field !== 'sources' &&
      field !== 'ciWorkflows' &&
      field !== 'keyFiles'
    ) {
      catalogFail(relPath, `unknown field "${field}"`);
    }
  }
  if (catalog.$schema !== undefined && typeof catalog.$schema !== 'string') {
    catalogFail(relPath, '$schema must be a string when present');
  }
  if (catalog.markers === undefined) {
    catalogFail(relPath, 'markers is required');
  }
  return {
    markers: readMarkers(relPath, catalog.markers),
    ...(catalog.scripts === undefined ? {} : { scripts: readScripts(relPath, catalog.scripts) }),
    ...(catalog.sources === undefined ? {} : { sources: readSources(relPath, catalog.sources) }),
    ...(catalog.ciWorkflows === undefined
      ? {}
      : { ciWorkflows: readCiWorkflows(relPath, catalog.ciWorkflows) }),
    ...(catalog.keyFiles === undefined
      ? {}
      : { keyFiles: readKeyFiles(relPath, catalog.keyFiles) }),
  };
}
