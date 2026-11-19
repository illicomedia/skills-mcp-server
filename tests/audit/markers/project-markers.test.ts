import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { pathToFileURL } from 'node:url';
import { clearMarkersCatalogCache, loadMarkersCatalog } from '../../../dist/audit/markers/load.js';
import { ProjectMarker } from '../../../dist/audit/markers/project-marker.js';
import { REPO_ROOT } from '../../helpers/paths.ts';
import { sortedText } from '../../helpers/sort.ts';

/**
 * The SHA3-512 of markers/integrity.json. A change to any markers catalog is deliberate: run
 * `node scripts/pin-markers-integrity.mjs`, then update this value in the same commit.
 */
const PINNED_INTEGRITY_SHA3_512 =
  // biome-ignore lint/security/noSecrets: a public digest of the integrity manifest, not a secret.
  '92678ad2467e5f74bba0c73b3d945faf2d6328c3efd6c96720e5d17b6acfe3c01c8484283eba9c3dd9997addd30a23b88b0cd6893610d1785e57a635347373c7';

const AUDIT_DIST = path.join(REPO_ROOT, 'dist', 'audit');
const AUDIT_SRC = path.join(REPO_ROOT, 'src', 'audit');

const MODULE_PATHS = [
  'markers/project-markers.js',
  ...sortedText(
    fs
      .readdirSync(path.join(AUDIT_DIST, 'languages'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `languages/${entry.name}/markers.js`)
      .filter((rel) => fs.existsSync(path.join(AUDIT_DIST, rel))),
  ),
];

const CATALOG_PATHS = sortedText([
  'markers/project-markers.json',
  ...fs
    .readdirSync(path.join(AUDIT_SRC, 'languages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `languages/${entry.name}/markers.json`)
    .filter((rel) => fs.existsSync(path.join(AUDIT_SRC, rel))),
]);

const MODULES: [string, Record<string, unknown>][] = await Promise.all(
  MODULE_PATHS.map(async (rel): Promise<[string, Record<string, unknown>]> => {
    const exported: Record<string, unknown> = await import(
      pathToFileURL(path.join(AUDIT_DIST, rel)).href
    );
    return [rel, Object.fromEntries(Object.entries(exported))];
  }),
);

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

function markerLists(name: string, marker: ProjectMarker): [string, readonly string[]][] {
  return (['files', 'parentFiles', 'dirs'] as const)
    .filter((field) => marker[field].length > 0)
    .map((field): [string, readonly string[]] => [`${name}.${field}`, marker[field]]);
}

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

function allLists(): [string, readonly string[]][] {
  return MODULES.flatMap(([, exported]) =>
    Object.entries(exported).flatMap(([name, value]) => listsIn(name, value)),
  );
}

function auditSources(): [string, string][] {
  return fs
    .readdirSync(AUDIT_SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') || file.endsWith('.json'))
    .map((file): [string, string] => [
      file.split(path.sep).join('/'),
      fs.readFileSync(path.join(AUDIT_SRC, file), 'utf8'),
    ]);
}

const isMarkersData = (file: string): boolean =>
  file === 'markers/project-markers.json' ||
  file === 'markers/schema.json' ||
  file === 'markers/integrity.json' ||
  /^languages\/[^/]+\/markers\.json$/u.test(file);

const isMarkersLoader = (file: string): boolean =>
  file.startsWith('markers/') || /^languages\/[^/]+\/markers\.ts$/u.test(file);

describe('audit › markers › project-markers', () => {
  test('the project-wide module and every stack folder with markers are read', () => {
    assert.deepEqual(MODULE_PATHS, [
      'markers/project-markers.js',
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
    assert.deepEqual(CATALOG_PATHS, [
      'languages/cpp/markers.json',
      'languages/go/markers.json',
      'languages/java/markers.json',
      'languages/makefile/markers.json',
      'languages/node/markers.json',
      'languages/php/markers.json',
      'languages/python/markers.json',
      'languages/rust/markers.json',
      'languages/shared/markers.json',
      'languages/shell/markers.json',
      'markers/project-markers.json',
    ]);
  });

  test('markers/integrity.json SHA3-512 is pinned: every catalog change is deliberate', () => {
    const integrity = fs.readFileSync(path.join(AUDIT_SRC, 'markers/integrity.json'));
    assert.equal(
      crypto.createHash('sha3-512').update(integrity).digest('hex'),
      PINNED_INTEGRITY_SHA3_512,
    );
  });

  test('every catalog digest matches markers/integrity.json and loads cleanly', () => {
    clearMarkersCatalogCache();
    const integrity = JSON.parse(
      fs.readFileSync(path.join(AUDIT_SRC, 'markers/integrity.json'), 'utf8'),
    ) as { algorithm: string; files: Record<string, string> };
    assert.equal(integrity.algorithm, 'sha3-512');
    assert.deepEqual(sortedText(Object.keys(integrity.files)), CATALOG_PATHS);
    for (const rel of CATALOG_PATHS) {
      const bytes = fs.readFileSync(path.join(AUDIT_SRC, rel));
      assert.equal(
        crypto.createHash('sha3-512').update(bytes).digest('hex'),
        integrity.files[rel],
        rel,
      );
      assert.ok(Object.keys(loadMarkersCatalog(rel).markers).length > 0, rel);
    }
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
          name.endsWith('.files') ||
          name.endsWith('.parentFiles') ||
          name.endsWith('.dirs') ||
          name.endsWith('.gitignoreSamples'),
      )
      .flatMap(([, list]) => list)
      .filter((rel) => rel !== '.');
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

  test('markers are built from JSON catalogs only: the checks spell no path out', () => {
    const elsewhere = auditSources()
      .filter(
        ([file, text]) =>
          !(isMarkersData(file) || isMarkersLoader(file)) && text.includes('new ProjectMarker('),
      )
      .map(([file]) => file);
    assert.deepEqual(elsewhere, []);
  });

  test('every marker is used by an audit module: no dead rules', () => {
    const code = auditSources()
      .filter(([file]) => !(isMarkersData(file) || isMarkersLoader(file)))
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
