import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../helpers/paths.ts';

/**
 * Public modules the package ships without an "exports" map, and the names each one must keep
 * exporting. 3.3.0: license/skills no longer re-export unrelated symbols from catalog/license.js.
 */
const SURFACE = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'tests', 'fixtures', 'dist-surface-3.3.0.json'), 'utf8'),
) as Record<string, string[]>;

describe('ci › dist-surface', () => {
  test('the recorded surface lists every required public export', () => {
    assert.equal(Object.keys(SURFACE).length, 33);
    assert.equal(Object.values(SURFACE).flat().length, 80);
  });

  for (const [file, names] of Object.entries(SURFACE)) {
    test(`dist/${file} exports the recorded names`, async () => {
      const exported = await import(pathToFileURL(path.join(REPO_ROOT, 'dist', file)).href);
      assert.deepEqual(
        names.filter((name) => !(name in exported)),
        [],
      );
    });
  }
});
