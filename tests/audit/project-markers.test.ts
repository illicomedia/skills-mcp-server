import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ProjectMarker } from '../../dist/audit/project-marker.js';
import { REPO_ROOT } from '../helpers/paths.ts';
import { sortedText } from '../helpers/sort.ts';

/**
 * The SHA3-512 of the audit's markers data: src/audit/project-markers.ts and every stack's
 * src/audit/languages/<stack>/markers.ts. A change to that data is deliberate: update this value in
 * the same commit, so the diff shows both.
 */
const PINNED_SHA3_512 =
  // biome-ignore lint/security/noSecrets: a public digest of the markers data, not a secret.
  'a5113811635d3b0e1bc603309222d3736e604450e70d3cd394c667c52905ff5e6318032e3b74bb78f7338b989b19d91154fa3a9fb069fe2362ce57e63a3737ea';

const AUDIT_DIST = path.join(REPO_ROOT, 'dist', 'audit');
const AUDIT_SRC = path.join(REPO_ROOT, 'src', 'audit');

/** Every markers module, by its path under audit/: the project-wide one, then each stack's. */
const MODULE_PATHS = [
  'project-markers.js',
  ...sortedText(
    fs
      .readdirSync(path.join(AUDIT_DIST, 'languages'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `languages/${entry.name}/markers.js`)
      .filter((rel) => fs.existsSync(path.join(AUDIT_DIST, rel))),
  ),
];

const MODULES: [string, Record<string, unknown>][] = await Promise.all(
  MODULE_PATHS.map(async (rel): Promise<[string, Record<string, unknown>]> => {
    const exported: Record<string, unknown> = await import(
      pathToFileURL(path.join(AUDIT_DIST, rel)).href
    );
    return [rel, Object.fromEntries(Object.entries(exported))];
  }),
);

/** Every marker, named after its export and key (PROJECT_MARKERS.agentsMd, NODE_MARKERS.tests). */
function allMarkers(): [string, unknown][] {
  return MODULES.flatMap(([, exported]) =>
    Object.entries(exported)
      .filter(([name]) => name.endsWith('_MARKERS'))
      .flatMap(([name, record]) =>
        Object.entries(record as Record<string, unknown>).map(
          ([key, marker]): [string, unknown] => [`${name}.${key}`, marker],
        ),
      ),
  );
}

/** A marker's non-empty lists. */
function markerLists(name: string, marker: ProjectMarker): [string, readonly string[]][] {
  return (['files', 'parentFiles', 'dirs'] as const)
    .filter((field) => marker[field].length > 0)
    .map((field): [string, readonly string[]] => [`${name}.${field}`, marker[field]]);
}

/** The lists inside an exported value, named by where they sit. */
function listsIn(name: string, value: unknown): [string, readonly string[]][] {
  if (value instanceof ProjectMarker) {
    return markerLists(name, value);
  }
  if (Array.isArray(value)) {
    return [[name, value]];
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, child]) => listsIn(`${name}.${key}`, child));
  }
  return [];
}

/** Every list of the markers modules, named by where it sits; a marker gives its non-empty ones. */
function allLists(): [string, readonly string[]][] {
  return MODULES.flatMap(([, exported]) =>
    Object.entries(exported).flatMap(([name, value]) => listsIn(name, value)),
  );
}

/** The audit's source files, by path under src/audit/, with their text. */
function auditSources(): [string, string][] {
  return fs
    .readdirSync(AUDIT_SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file): [string, string] => [
      file.split(path.sep).join('/'),
      fs.readFileSync(path.join(AUDIT_SRC, file), 'utf8'),
    ]);
}

const isMarkersModule = (file: string): boolean =>
  file === 'project-markers.ts' || /^languages\/[^/]+\/markers\.ts$/u.test(file);

describe('audit › project-markers', () => {
  test('the project-wide module and every stack folder with markers are read', () => {
    assert.deepEqual(MODULE_PATHS, [
      'project-markers.js',
      'languages/cpp/markers.js',
      'languages/go/markers.js',
      'languages/java/markers.js',
      'languages/makefile/markers.js',
      'languages/node/markers.js',
      'languages/php/markers.js',
      'languages/python/markers.js',
      'languages/rust/markers.js',
      'languages/shared/markers.js',
      'languages/shell/markers.js',
    ]);
  });

  test('its SHA3-512 is the pinned one: every change to the rules is deliberate', () => {
    const serialized = JSON.stringify(Object.fromEntries(MODULES));
    assert.equal(crypto.createHash('sha3-512').update(serialized).digest('hex'), PINNED_SHA3_512);
  });

  test('every list is sorted and holds no duplicate', () => {
    const wrong = allLists().filter(
      ([, list]) =>
        list.length === 0 ||
        new Set(list).size !== list.length ||
        sortedText(list).join('\n') !== list.join('\n'),
    );
    assert.deepEqual(
      wrong.map(([name]) => name),
      [],
    );
  });

  test('every path is relative, with forward slashes, inside the project', () => {
    const paths = allLists()
      .filter(
        ([name]) =>
          name.endsWith('.files') || name.endsWith('.parentFiles') || name.endsWith('.dirs'),
      )
      .flatMap(([, list]) => list);
    assert.ok(paths.length > 0);
    const bad = paths.filter(
      (rel) =>
        rel.startsWith('/') ||
        rel.endsWith('/') ||
        rel.includes('\\') ||
        rel.split('/').includes('..') ||
        path.posix.normalize(rel) !== rel,
    );
    assert.deepEqual(bad, []);
  });

  test('every marker is a ProjectMarker that lists at least one path', () => {
    const markers = allMarkers();
    assert.ok(markers.length > 0);
    for (const [name, marker] of markers) {
      assert.ok(marker instanceof ProjectMarker, name);
      assert.ok(marker.files.length + marker.parentFiles.length + marker.dirs.length > 0, name);
    }
  });

  test('markers are built in the markers modules only: the checks spell no path out', () => {
    const elsewhere = auditSources()
      .filter(([file, text]) => !isMarkersModule(file) && text.includes('new ProjectMarker('))
      .map(([file]) => file);
    assert.deepEqual(elsewhere, []);
  });

  test('every marker is used by an audit module: no dead rules', () => {
    const code = auditSources()
      .filter(([file]) => !isMarkersModule(file))
      .map(([, text]) => text)
      .join('\n');
    const unused = allMarkers()
      .map(([name]) => name)
      .filter((name) => !new RegExp(`\\b${name.replace('.', '\\.')}\\b`, 'u').test(code));
    assert.deepEqual(unused, []);
  });

  test('website markers list no parent-folder files: a website is the project itself', () => {
    const web = allMarkers().filter(([name]) => name.startsWith('PROJECT_MARKERS.web'));
    assert.ok(web.length > 0);
    assert.deepEqual(
      web
        .filter(([, marker]) => marker instanceof ProjectMarker && marker.parentFiles.length > 0)
        .map(([name]) => name),
      [],
    );
  });
});
