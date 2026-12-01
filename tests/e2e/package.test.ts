import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test, { describe } from 'node:test';
import { smokeTestServer } from '../../scripts/release/smoke-client.mjs';
import { sortedText } from '../helpers/sort.ts';

describe('e2e › package', () => {
  /**
   * The artifact users download: packs the built package exactly as CI does, checks what ships,
   * installs it into an empty project and runs a full MCP session against the installed bin.
   */

  const ROOT = path.resolve(import.meta.dirname, '..', '..');
  const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const SHELL = process.platform === 'win32';

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-package-e2e-'));
  test.after(() => fs.rmSync(work, { recursive: true, force: true }));

  function pack(): { filename: string; files: string[] } {
    const raw = execFileSync('pnpm', ['pack', '--pack-destination', work, '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      shell: SHELL,
    });
    const result = JSON.parse(raw);
    return { filename: result.filename, files: result.files.map((f: { path: string }) => f.path) };
  }

  const packed = pack();

  test('Package: ships the build, the docs and the license, and nothing else', () => {
    const tops = new Set(packed.files.map((file) => file.split('/')[0]));
    assert.deepStrictEqual(
      sortedText(tops),
      sortedText(['CHANGELOG.md', 'LICENSE', 'README.md', 'dist', 'package.json']),
    );
    assert.ok(packed.files.includes('dist/index.js'));
    assert.ok(!packed.files.some((file) => file.endsWith('.d.ts')), 'no type declarations');
    assert.ok(!packed.files.some((file) => /\.test\.|^src\/|^tests\/|^scripts\//u.test(file)));
  });

  test('Package: every shipped dist file comes from a current source file (no stale build output)', () => {
    const orphans = packed.files
      .filter((file) => file.startsWith('dist/'))
      .map((file) => {
        const underSrc = file.replace(/^dist\//u, 'src/');
        if (underSrc.endsWith('.json')) {
          return underSrc;
        }
        return underSrc.replace(/(?:\.d\.ts|\.js)$/u, '.ts');
      })
      .filter((source) => !fs.existsSync(path.join(ROOT, source)));
    assert.deepStrictEqual(orphans, []);
  });

  test('Package: the manifest users install is complete and pnpm-free', () => {
    const dir = path.join(work, 'unpacked');
    fs.mkdirSync(dir);
    execFileSync('tar', ['-xzf', packed.filename, '-C', dir]);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package', 'package.json'), 'utf8'));
    for (const field of [
      'name',
      'version',
      'description',
      'license',
      'repository',
      'engines',
      'bin',
    ]) {
      assert.ok(manifest[field], `package.json lacks ${field}`);
    }
    assert.strictEqual(manifest.devEngines, undefined, 'devEngines broke npx before (1.4.3)');
    assert.strictEqual(
      manifest.mcpName,
      'io.github.illicomedia/skills-mcp-server',
      'the MCP Registry checks mcpName in the published package',
    );
    assert.deepStrictEqual(manifest.dependencies ?? {}, {}, 'zero runtime dependencies');
    assert.deepStrictEqual(
      [manifest.exports, manifest.main, manifest.types],
      [{ './package.json': './package.json' }, undefined, undefined],
      'a command, not a library: no module can be imported from the package',
    );
    const entry = fs.readFileSync(path.join(dir, 'package', 'dist', 'index.js'), 'utf8');
    assert.ok(entry.startsWith('#!/usr/bin/env node\n'), 'bin entry keeps its shebang');
  });

  test('Package: the published package.json is exactly what users and registries read', () => {
    const manifest = JSON.parse(
      execFileSync('tar', ['-xzOf', packed.filename, 'package/package.json'], { encoding: 'utf8' }),
    );
    const { publishedManifest } = createRequire(import.meta.url)('../../.pnpmfile.cjs') as {
      publishedManifest: (pkg: Record<string, unknown>) => Record<string, unknown>;
    };
    assert.deepStrictEqual(manifest, publishedManifest(PKG));
    for (const field of ['scripts', 'devDependencies', 'packageManager']) {
      assert.strictEqual(manifest[field], undefined, field);
    }
  });

  test('Package: installing it runs nothing, and the manifest carries no repository admin', () => {
    const manifest = JSON.parse(
      execFileSync('tar', ['-xzOf', packed.filename, 'package/package.json'], { encoding: 'utf8' }),
    );
    const scripts = Object.keys(manifest.scripts ?? {});
    // npm runs these for whoever installs the package; prepare also runs for a git install
    const consumerHooks = [
      'preinstall',
      'install',
      'postinstall',
      'preuninstall',
      'uninstall',
      'postuninstall',
      'prepare',
    ];
    assert.deepStrictEqual(
      scripts.filter((name) => consumerHooks.includes(name)),
      [],
    );
    // the GitHub settings tooling manages the repository, not the package (run it with node)
    assert.deepStrictEqual(
      scripts.filter((name) => name.startsWith('github:')),
      [],
    );
  });

  test('Package: installs into an empty project and answers a full MCP session', async () => {
    const project = path.join(work, 'project');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 'package.json'), '{"private":true}\n');
    execFileSync(
      'npm',
      ['install', '--no-audit', '--no-fund', '--ignore-scripts', packed.filename],
      {
        cwd: project,
        stdio: 'pipe',
        shell: SHELL,
      },
    );
    const installed = path.join(project, 'node_modules', ...PKG.name.split('/'));
    const entry = path.join(installed, PKG.bin['fredo-qa-mcp-server']);
    const { tools } = await smokeTestServer(process.execPath, PKG.version, 15_000, [entry]);
    assert.ok(tools > 0);
    if (!SHELL) {
      const shim = path.join(project, 'node_modules', '.bin', 'fredo-qa-mcp-server');
      assert.deepStrictEqual(await smokeTestServer(shim, PKG.version, 15_000), { tools });
    }
  });
});
