import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import test, { describe } from 'node:test';
import { REPO_ROOT } from '../helpers/paths.ts';

// The published package.json holds what users and the registries read, nothing else: no build
// scripts, dev tools or package manager pin (the pnpm hook beforePacking, .pnpmfile.cjs).
type Manifest = Record<string, unknown>;
const pnpmfile = createRequire(import.meta.url)('../../.pnpmfile.cjs') as {
  hooks: { beforePacking: (pkg: Manifest) => Manifest };
  publishedManifest: (pkg: Manifest) => Manifest;
  PUBLISHED_FIELDS: string[];
  REPOSITORY_FIELDS: string[];
};
const { hooks, publishedManifest, PUBLISHED_FIELDS, REPOSITORY_FIELDS } = pnpmfile;

describe('release › published-manifest', () => {
  test('publishedManifest keeps the published fields in their order and drops the rest', () => {
    const source = {
      name: 'x',
      scripts: { build: 'tsc', postinstall: 'node evil.js' },
      version: '1.0.0',
      devDependencies: { tool: '1.0.0' },
      dependencies: { needed: '^1.0.0' },
      packageManager: 'pnpm@12.18.0',
      somethingNew: true,
    };
    const published = publishedManifest(source);
    assert.deepStrictEqual(published, {
      name: 'x',
      version: '1.0.0',
      dependencies: { needed: '^1.0.0' },
    });
    assert.deepStrictEqual(Object.keys(published), ['name', 'version', 'dependencies']);
    assert.ok('scripts' in source, 'the source object is not changed');
  });

  test('pnpm runs it before packing', () => {
    assert.strictEqual(hooks.beforePacking, publishedManifest);
  });

  test('every field of package.json is classified: published, or kept in the repository', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
    ) as Manifest;
    const classified = new Set([...PUBLISHED_FIELDS, ...REPOSITORY_FIELDS]);
    assert.deepStrictEqual(
      Object.keys(pkg).filter((key) => !classified.has(key)),
      [],
      'a new package.json field: add it to PUBLISHED_FIELDS or REPOSITORY_FIELDS in .pnpmfile.cjs',
    );
    assert.deepStrictEqual(
      PUBLISHED_FIELDS.filter((key) => REPOSITORY_FIELDS.includes(key)),
      [],
    );
    for (const field of ['scripts', 'devDependencies', 'packageManager']) {
      assert.ok(REPOSITORY_FIELDS.includes(field), field);
    }
    for (const field of [
      'dependencies',
      'mcpName',
      'repository',
      'publishConfig',
      'bin',
      'engines',
    ]) {
      assert.ok(PUBLISHED_FIELDS.includes(field), field);
    }
  });
});
