import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { sortedText } from '../helpers/sort.ts';
import { allJobs, allSteps, ci, engineLines, needs, read, release } from '../helpers/workflows.ts';

describe('ci › workflows-pipeline', () => {
  /**
   * Policy tests: the CI decisions of the maintainers' decision record (D-numbers), checked on the workflow files.
   * A change that breaks one fails CI here, instead of being noticed during a release.
   */

  test('D1, D2, D4: npm only through staging, after the full CI of the tag', () => {
    for (const [file, job, step] of allSteps()) {
      assert.ok(
        !/\bnpm publish\b/u.test(step.run ?? ''),
        `${file}:${job} must not publish directly`,
      );
    }
    const { jobs } = release;
    assert.strictEqual(jobs.ci.uses, './.github/workflows/ci.yml');
    assert.ok('workflow_call' in ci.on, 'ci.yml must be callable by release.yml');
    assert.ok(needs(jobs.build).includes('ci') && needs(jobs.build).includes('tag'));
    assert.ok(needs(jobs.publish).includes('build'));
    assert.ok(needs(jobs['github-release']).includes('publish'));
    assert.strictEqual(jobs.publish.environment, 'npm-publish');
    assert.ok(
      (jobs.publish.steps ?? []).some((step) => step.run?.includes('--stage --tarball-dir')),
    );
    const triggers = (release.on.push as { tags: string[] }).tags;
    assert.deepStrictEqual(triggers, ['v[0-9]+.[0-9]+.[0-9]+', 'v[0-9]+.[0-9]+.[0-9]+-*']);
  });

  test('D5: CI rehearses the release on every push', () => {
    const runs = (ci.jobs.package.steps ?? []).map((step) => step.run ?? '');
    assert.ok(runs.includes('node scripts/release.mjs --rehearse --tarball-dir packed'));
    assert.ok(runs.some((run) => run.startsWith('pnpm pack --pack-destination packed')));
  });

  test('D7: Node.js matrices follow package.json "engines"; 18 and 20 must be refused', () => {
    const lines = engineLines();
    assert.deepStrictEqual(lines, [22, 24, 26]);
    assert.deepStrictEqual(
      ci.jobs.quality.strategy?.matrix?.['node-version'],
      lines.map((line) => `${line}.x`),
    );
    assert.deepStrictEqual(
      ci.jobs.runtime.strategy?.matrix?.['node-version'],
      lines.flatMap((line) => [`${line}.0.0`, `${line}.x`]),
    );
    assert.deepStrictEqual(ci.jobs.refused.strategy?.matrix?.['node-version'], ['18.x', '20.x']);
    assert.ok(
      (ci.jobs.refused.steps ?? []).some((step) =>
        step.run?.startsWith('node scripts/release.mjs --expect-refusal'),
      ),
    );
  });

  test('D16: every platform is required, and every job has a time limit', () => {
    const include = ci.jobs.runtime.strategy?.matrix?.include as Array<{ os: string }>;
    assert.deepStrictEqual(sortedText(include.map((entry) => entry.os)), [
      'macos-latest',
      'windows-latest',
    ]);
    for (const [file, name, job] of allJobs()) {
      assert.ok(!('continue-on-error' in job), `${file}:${name}`);
      for (const step of job.steps ?? []) {
        assert.ok(!('continue-on-error' in step), `${file}:${name}`);
      }
      if (!job.uses) {
        const limit = job['timeout-minutes'];
        assert.ok(typeof limit === 'number' && limit > 0 && limit <= 30, `${file}:${name}`);
      }
    }
  });

  test('D18: workflows stay thin: every run calls a tested command or a pinned tool', () => {
    const allowed = [
      /^node scripts\/release\.mjs --[a-z-]+(?: |$)/u,
      /^pnpm (?:install --frozen-lockfile|run [a-z:]+|pack --pack-destination \w+)$/u,
      /^docker (?:build --quiet --tag [a-z-]+ \.github\/[a-z]+|run --rm )/u,
    ];
    for (const [file, job, step] of allSteps()) {
      if (step.run) {
        const command = step.run.trim();
        assert.ok(
          allowed.some((pattern) => pattern.test(command)),
          `${file}:${job} runs logic in shell; move it to scripts/release.mjs: ${command}`,
        );
      }
    }
  });

  test('D18: CI runs every quality gate: lint, test types, dead code, duplicates, coverage, package metadata', () => {
    const runs = (ci.jobs.quality.steps ?? []).map((step) => step.run);
    for (const gate of [
      'lint',
      'lint:types',
      'lint:dead',
      'lint:duplicates',
      'test:coverage',
      'lint:package',
    ]) {
      assert.ok(runs.includes(`pnpm run ${gate}`), `quality job must run pnpm run ${gate}`);
    }
  });

  test('D21 / License Retention: the build release date matches the version date in CHANGELOG.md', async () => {
    const { version } = JSON.parse(read('package.json')) as { version: string };
    const changelog = read('CHANGELOG.md');
    const match = new RegExp(
      `^## \\[?${version.replace(/\./gu, '\\.')}\\]?\\s*-\\s*(\\d{4}-\\d{2}-\\d{2})`,
      'mu',
    ).exec(changelog);
    assert.ok(
      match,
      `CHANGELOG.md must contain a section for version ${version} with its release date`,
    );
    const [, changelogDate] = match;
    const { TRUST_ANCHORS } = await import('../../dist/license/keys.js');
    const { releaseDate } = TRUST_ANCHORS;
    assert.strictEqual(
      releaseDate,
      `${changelogDate}T00:00:00Z`,
      `trust.json releaseDate (${releaseDate}) must equal CHANGELOG release date (${changelogDate}T00:00:00Z)`,
    );
  });
});
