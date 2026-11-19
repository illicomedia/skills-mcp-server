import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { ProjectMarker } from '../../dist/audit/project-marker.js';
import {
  CI_WORKFLOWS,
  KEY_FILES,
  MARKERS,
  NODE_SCRIPTS,
  SOURCE_DIRS,
} from '../../dist/audit/project-markers.js';
import { REPO_ROOT } from '../helpers/paths.ts';
import { sortedText } from '../helpers/sort.ts';

/**
 * The SHA3-512 of the audit's markers data. A change to src/audit/project-markers.ts is deliberate:
 * update this value in the same commit, so the diff shows both.
 */
const PINNED_SHA3_512 =
  // biome-ignore lint/security/noSecrets: a public digest of the markers data, not a secret.
  '1a1352f182441bf53018e66e064678fb7d2fc8b4ad21cd6d265ea84f10e71742c099d831871d08ef23080b75453e5eb019a9cd5b3a9506f3c27d47b86b0879d8';

/** Every list of the markers module, named by where it sits. */
function allLists(): [string, readonly string[]][] {
  return [
    ...Object.entries(MARKERS).flatMap(([name, marker]) =>
      (['files', 'parentFiles', 'dirs'] as const)
        .filter((field) => marker[field].length > 0)
        .map((field): [string, readonly string[]] => [`MARKERS.${name}.${field}`, marker[field]]),
    ),
    ['CI_WORKFLOWS.dirs', CI_WORKFLOWS.dirs],
    ['CI_WORKFLOWS.extensions', CI_WORKFLOWS.extensions],
    ['SOURCE_DIRS.php.dirs', SOURCE_DIRS.php.dirs],
    ['SOURCE_DIRS.shell.dirs', SOURCE_DIRS.shell.dirs],
    ...Object.entries(KEY_FILES).map(([name, list]): [string, readonly string[]] => [
      `KEY_FILES.${name}`,
      list,
    ]),
    ...Object.entries(NODE_SCRIPTS).map(([name, list]): [string, readonly string[]] => [
      `NODE_SCRIPTS.${name}`,
      list,
    ]),
  ];
}

describe('audit › project-markers', () => {
  test('its SHA3-512 is the pinned one: every change to the rules is deliberate', () => {
    const serialized = JSON.stringify({
      MARKERS,
      CI_WORKFLOWS,
      SOURCE_DIRS,
      KEY_FILES,
      NODE_SCRIPTS,
    });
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
    const paths = Object.values(MARKERS).flatMap((marker) => Object.values(marker).flat());
    const bad = [...paths, ...CI_WORKFLOWS.dirs].filter(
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
    for (const [name, marker] of Object.entries(MARKERS)) {
      assert.ok(marker instanceof ProjectMarker, name);
      assert.ok(marker.files.length + marker.parentFiles.length + marker.dirs.length > 0, name);
    }
  });

  test('every marker is used by an audit module: no dead rules', () => {
    const auditDir = path.join(REPO_ROOT, 'src', 'audit');
    const code = fs
      .readdirSync(auditDir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && file !== 'project-markers.ts')
      .map((file) => fs.readFileSync(path.join(auditDir, file), 'utf8'))
      .join('\n');
    const unused = Object.keys(MARKERS).filter((name) => !code.includes(`MARKERS.${name}`));
    assert.deepEqual(unused, []);
  });

  test('website markers list no parent-folder files: a website is the project itself', () => {
    const web = Object.entries(MARKERS).filter(([name]) => name.startsWith('web'));
    assert.ok(web.length > 0);
    assert.deepEqual(
      web.filter(([, marker]) => marker.parentFiles.length > 0).map(([name]) => name),
      [],
    );
  });
});
