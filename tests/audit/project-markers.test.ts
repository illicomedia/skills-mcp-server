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
 * The SHA3-512 of all marker data (`markerData()` as JSON). A rule change is deliberate: update
 * this value in the same commit as the data.
 */
const PINNED_MARKERS_SHA3_512 =
  // biome-ignore lint/security/noSecrets: a public digest of the marker data, not a secret.
  '6fe0bf708f1ee5aef07ae54e4963092830f31fa61dc191d1113b99bd0d451392b0657178bcecc4f517b1e1de5ff13fdbefc6555326660d2e60936e28370a0972';

const SRC = path.join(REPO_ROOT, 'src');
const AUDIT_DIST = path.join(REPO_ROOT, 'dist', 'audit');

/** The modules that hold marker data: the project-wide one, then each stack's. */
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
  MODULE_PATHS.map(
    async (rel): Promise<[string, Record<string, unknown>]> => [
      rel,
      { ...(await import(pathToFileURL(path.join(AUDIT_DIST, rel)).href)) },
    ],
  ),
);

/** Every exported value of the marker modules, by "<module> <export>". */
function markerData(): Record<string, unknown> {
  return Object.fromEntries(
    MODULES.flatMap(([rel, exported]) =>
      Object.entries(exported).map(([name, value]) => [`${rel} ${name}`, value]),
    ),
  );
}

function allMarkers(): [string, ProjectMarker][] {
  return MODULES.flatMap(([, exported]) =>
    Object.entries(exported)
      .filter(([name]) => name.endsWith('_MARKERS'))
      .flatMap(([name, record]) =>
        Object.entries(record as Record<string, ProjectMarker>).map(
          ([key, marker]): [string, ProjectMarker] => [`${name}.${key}`, marker],
        ),
      ),
  );
}

/** Every list in `value`, by its path: any array, and the lists a marker declares. */
function listsIn(name: string, value: unknown): [string, readonly string[]][] {
  if (value instanceof ProjectMarker) {
    const lists = (['files', 'parentFiles', 'dirs'] as const)
      .filter((field) => value[field].length > 0)
      .map((field): [string, readonly string[]] => [`${name}.${field}`, value[field]]);
    return value.sources === undefined
      ? lists
      : [...lists, [`${name}.sources.dirs`, value.sources.dirs]];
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
  return Object.entries(markerData()).flatMap(([name, value]) => listsIn(name, value));
}

function sources(): [string, string][] {
  return fs
    .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file): [string, string] => [
      file.split(path.sep).join('/'),
      fs.readFileSync(path.join(SRC, file), 'utf8'),
    ]);
}

/** The modules allowed to build markers: the marker modules and the skills' own paths. */
const isMarkerModule = (file: string): boolean =>
  file === 'audit/project-markers.ts' ||
  file === 'skills/stack-skills.ts' ||
  /^audit\/languages\/[^/]+\/markers\.ts$/u.test(file);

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

  test('the SHA3-512 of all marker data is pinned: every rule change is deliberate', () => {
    const digest = crypto.createHash('sha3-512').update(JSON.stringify(markerData())).digest('hex');
    assert.equal(digest, PINNED_MARKERS_SHA3_512);
  });

  test('every list is non-empty, sorted (UTF-16), holds no duplicate, and is frozen', () => {
    const lists = allLists();
    assert.ok(lists.length > 0);
    const wrong = lists.filter(
      ([, list]) =>
        list.length === 0 ||
        new Set(list).size !== list.length ||
        sortedText(list).join('\n') !== list.join('\n') ||
        !Object.isFrozen(list),
    );
    assert.deepEqual(
      wrong.map(([name]) => name),
      [],
    );
  });

  test('every path is relative, with forward slashes, inside the project', () => {
    const paths = allLists()
      .filter(([name]) => !(name.endsWith('extensions') || /_SCRIPTS\./u.test(name)))
      .flatMap(([, list]) => list)
      .filter((rel) => rel !== '.');
    assert.ok(paths.length > 0);
    const bad = paths.filter(
      (rel) =>
        rel === '' ||
        rel.startsWith('/') ||
        rel.endsWith('/') ||
        rel.includes('\\') ||
        rel.split('/').includes('..') ||
        path.posix.normalize(rel) !== rel,
    );
    assert.deepEqual(bad, []);
  });

  test('every marker is a frozen ProjectMarker that lists at least one path', () => {
    const markers = allMarkers();
    assert.ok(markers.length > 0);
    for (const [name, marker] of markers) {
      assert.ok(marker instanceof ProjectMarker, name);
      assert.ok(Object.isFrozen(marker), name);
      const paths = marker.files.length + marker.parentFiles.length + marker.dirs.length;
      assert.ok(paths > 0 || marker.sources !== undefined, name);
      assert.ok(marker.sources === undefined || /^\.[a-z]+$/u.test(marker.sources.extension), name);
    }
  });

  test('markers are built in the marker modules only: the checks spell no path out', () => {
    const elsewhere = sources()
      .filter(
        ([file, text]) =>
          !(isMarkerModule(file) || file === 'audit/project-marker.ts') &&
          /\b(?:new ProjectMarker|defineMarkers)\(/u.test(text),
      )
      .map(([file]) => file);
    assert.deepEqual(elsewhere, []);
  });

  test('every marker is used outside its module: no dead rules', () => {
    const code = sources()
      .filter(([file]) => !isMarkerModule(file))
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
      web.filter(([, marker]) => marker.parentFiles.length > 0).map(([name]) => name),
      [],
    );
  });
});
