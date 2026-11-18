import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../helpers/paths.ts';

/**
 * Every module of the published 3.2.1 package and the names it exported at run time (with
 * `export *` expanded), recorded from its npm tarball. The package declares no "exports", so any of
 * them could be imported by path: 3.x keeps each one where it was. 4.0.0 narrows the package to
 * its command (an "exports" field) and drops this test.
 */
const SURFACE = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'tests', 'fixtures', 'dist-surface-3.2.1.json'), 'utf8'),
) as Record<string, string[]>;

describe('ci › dist-surface', () => {
  test('the recorded surface is 3.2.1 as published: 40 modules, 93 names', () => {
    assert.equal(Object.keys(SURFACE).length, 40);
    assert.equal(Object.values(SURFACE).flat().length, 93);
  });

  for (const [file, names] of Object.entries(SURFACE)) {
    test(`dist/${file} still exports everything it exported in 3.2.1`, async () => {
      const exported = await import(pathToFileURL(path.join(REPO_ROOT, 'dist', file)).href);
      assert.deepEqual(
        names.filter((name) => !(name in exported)),
        [],
      );
    });
  }
});
