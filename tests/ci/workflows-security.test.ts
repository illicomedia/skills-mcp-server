import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { parse } from 'yaml';
import { REPO_ROOT } from '../helpers/paths.ts';
import {
  allJobs,
  allSteps,
  ci,
  FILES,
  read,
  WORKFLOW_FILES,
  workflows,
} from '../helpers/workflows.ts';

describe('ci › workflows-security', () => {
  /**
   * Policy tests: the CI decisions of the maintainers' decision record (D-numbers), checked on the workflow files.
   * A change that breaks one fails CI here, instead of being noticed during a release.
   */

  test('D9: every third-party action is pinned to a full commit SHA, with its version noted', () => {
    for (const file of WORKFLOW_FILES) {
      const uses = [...read(file).matchAll(/uses:\s*(?<ref>\S+)(?<rest>.*)$/gmu)];
      for (const [, ref, rest] of uses.filter(([, used]) => !used.startsWith('./'))) {
        assert.match(ref, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/u, `${file}: ${ref}`);
        assert.match(rest, /#\s*v\d+\.\d+\.\d+/u, `${file}: ${ref} needs a "# vX.Y.Z" comment`);
      }
    }
  });

  test('D9: every CI tool image is pinned by digest, and Dependabot updates it', () => {
    const dependabot = parse(read('.github/dependabot.yml')) as {
      updates: Array<{ 'package-ecosystem': string; directory: string }>;
    };
    const dockerDirs = dependabot.updates
      .filter((update) => update['package-ecosystem'] === 'docker')
      .map((update) => update.directory);
    const images = fs
      .readdirSync(path.join(REPO_ROOT, '.github'), { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() &&
          fs.existsSync(path.join(REPO_ROOT, '.github', entry.name, 'Dockerfile')),
      )
      .map((entry) => entry.name);
    assert.deepStrictEqual(images.sort(), ['actionlint', 'zizmor']);
    for (const image of images) {
      const from =
        read(`.github/${image}/Dockerfile`).match(/^FROM\s+(?<image>\S+)/mu)?.groups?.image ?? '';
      assert.match(from, /:[\w.-]+@sha256:[0-9a-f]{64}$/u, `${image}: ${from}`);
      assert.ok(dockerDirs.includes(`/.github/${image}`), `Dependabot does not watch ${image}`);
    }
    const ecosystems = dependabot.updates.map((update) => update['package-ecosystem']);
    assert.ok(ecosystems.includes('github-actions') && ecosystems.includes('npm'));
  });

  test('D8: pnpm is pinned by version and hash (Corepack verifies the download)', () => {
    const { packageManager } = JSON.parse(read('package.json')) as { packageManager: string };
    assert.match(packageManager, /^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/u);
  });

  test('D10: third-party tools run sealed', () => {
    const dockerRuns = allSteps()
      .map(([, , step]) => step.run ?? '')
      .filter((run) => run.startsWith('docker run'));
    assert.strictEqual(dockerRuns.length, 2, 'actionlint and zizmor');
    for (const run of dockerRuns) {
      for (const flag of [
        '--network none',
        '--read-only',
        '--cap-drop ALL',
        '--security-opt no-new-privileges',
        '--user "$(id -u):$(id -g)"',
        ':/repo:ro',
      ]) {
        assert.ok(run.includes(flag), `${run}\nmissing ${flag}`);
      }
    }
    assert.ok(dockerRuns.some((run) => /zizmor-pinned --offline/u.test(run)));
  });

  test('D11: least privilege: read-only defaults, write only where a job needs it', () => {
    assert.deepStrictEqual(ci.permissions, { contents: 'read' });
    for (const [file, wf] of workflows.filter(([name]) => name !== FILES.ci)) {
      assert.deepStrictEqual(wf.permissions, {}, `${file}: no workflow-level permissions`);
    }
    assert.deepStrictEqual(
      WORKFLOW_FILES,
      Object.values(FILES).sort(),
      'a new workflow needs review',
    );
    const grants = allJobs().flatMap(([file, name, job]) =>
      Object.entries(job.permissions ?? {})
        .filter(([, level]) => level === 'write')
        .map(([scope]) => `${file}:${name}:${scope}`),
    );
    assert.deepStrictEqual(grants.sort(), [
      `${FILES.release}:github-release:contents`,
      `${FILES.release}:publish:id-token`,
      `${FILES.scorecard}:analysis:id-token`,
      `${FILES.scorecard}:analysis:security-events`,
    ]);
  });

  // biome-ignore lint/suspicious/noTemplateCurlyInString: ${{ }} is GitHub Actions syntax the test looks for, not a template.
  test('D11: no saved Git credentials, no package caches, no ${{ }} inside shell', () => {
    for (const [file, job, step] of allSteps()) {
      const where = `${file}:${job}: ${step.uses ?? step.run}`;
      if (step.uses?.startsWith('actions/checkout@')) {
        assert.strictEqual(step.with?.['persist-credentials'], false, where);
      }
      if (step.uses?.startsWith('actions/setup-node@')) {
        assert.strictEqual(step.with?.['package-manager-cache'], false, where);
        assert.strictEqual(step.with?.cache, undefined, where);
      }
      if (step.run) {
        assert.ok(!step.run.includes('${{'), `${where}: pass values through env, not \${{ }}`);
      }
    }
  });

  test('dependencies: none at runtime, and no WebAssembly fallback tree in the lockfile', () => {
    const pkg = JSON.parse(read('package.json')) as Record<string, Record<string, string>>;
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      assert.deepEqual(pkg[field] ?? {}, {}, field);
    }
    const lock = read('pnpm-lock.yaml');
    for (const name of ['tslib', '@emnapi/core', '@napi-rs/wasm-runtime', 'binding-wasm32-wasi']) {
      assert.equal(lock.includes(`${name}@`), false, `${name} is back in pnpm-lock.yaml`);
    }
    assert.match(read('pnpm-workspace.yaml'), /ignoredOptionalDependencies:/u);
  });
});
