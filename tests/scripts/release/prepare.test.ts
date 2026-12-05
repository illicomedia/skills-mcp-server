import assert from 'node:assert/strict';
import path from 'node:path';
import test, { describe } from 'node:test';
import { prepare } from '../../../scripts/release/prepare.mjs';
import { has, LISTED_PKG, withListing } from '../../helpers/release-cases.ts';
import { CHANGELOG, fakeWorld, NAME, PKG, PKG_DIR } from '../../helpers/release-world.ts';

describe('scripts › release › prepare', () => {
  test('prepare: gates, stamps the changelog, commits, tags and pushes atomically', async () => {
    const { ctx, files, calls } = fakeWorld();
    const result = await prepare(ctx, PKG, { bump: 'minor' });
    assert.deepStrictEqual(result, { version: '1.5.0', pushed: true });
    assert.strictEqual(
      JSON.parse(files.get('/repo/package.json') as string).version,
      '1.5.0',
      'package.json carries the new version',
    );
    assert.match(
      files.get('/repo/CHANGELOG.md') as string,
      /## Unreleased\n\n## 1\.5\.0 - 2026-11-03/u,
    );
    const order = [
      'pnpm run lint',
      'pnpm run build',
      'pnpm run test:coverage',
      'pnpm pack',
      'npm install',
      'git add package.json CHANGELOG.md src/license/trust.ts',
      'git commit',
      'git tag -a v1.5.0',
      'git push --atomic origin main refs/tags/v1.5.0',
    ].map((prefix) => calls.findIndex((call) => call.startsWith(prefix)));
    assert.ok(
      order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])),
      `${order}`,
    );
    assert.ok(!has(calls, 'npm publish'), 'CI publishes, never the laptop');
  });

  test('prepare: without a bump it releases the version already in package.json', async () => {
    const { ctx } = fakeWorld({ versions: ['1.3.0'], distTags: { latest: '1.3.0' } });
    assert.deepStrictEqual(await prepare(ctx, PKG, { yes: true }), {
      version: '1.4.0',
      pushed: true,
    });
  });

  test('prepare: refuses an unsafe repository and lists every reason', async () => {
    const { ctx, calls } = fakeWorld({
      branch: 'feature',
      status: ' M src/index.ts',
      originHead: 'def',
      tags: ['v1.4.1'],
      versions: ['1.4.0', '1.4.1'],
      ci: 'red',
    });
    await assert.rejects(prepare(ctx, PKG, { bump: 'patch' }), (error: Error) => {
      for (const reason of [
        'not feature',
        'src/index.ts',
        'not origin/main',
        'v1.4.1 already',
        'already on npm',
        'CI is not green: quality (failure)',
      ]) {
        assert.ok(error.message.includes(reason), `missing: ${reason}`);
      }
      return true;
    });
    assert.ok(!has(calls, 'git commit'));
  });

  test('prepare: dry-run reports preflight problems and changes nothing', async () => {
    const { ctx, calls, files, logs } = fakeWorld({ branch: 'feature' });
    assert.deepStrictEqual(await prepare(ctx, PKG, { bump: 'patch', dryRun: true }), {
      version: '1.4.1',
      pushed: false,
    });
    assert.ok(logs.some((line) => line.includes('Preflight would fail')));
    assert.strictEqual(files.get('/repo/CHANGELOG.md'), CHANGELOG);
    // The one pnpm command a dry-run may run: the dependency check, on a throwaway copy.
    const pnpm = calls.filter((call) => call.startsWith('pnpm'));
    assert.deepEqual(
      pnpm.filter((call) => !/^pnpm update --latest --lockfile-only @\/tmp\//u.test(call)),
      [],
    );
    assert.ok(!has(calls, 'git commit'));
  });

  test('prepare: a clean dry-run only prints the plan', async () => {
    const { ctx, logs } = fakeWorld();
    await prepare(ctx, PKG, { bump: 'patch', dryRun: true });
    assert.ok(!logs.some((line) => line.includes('Preflight would fail')));
  });

  test('prepare: needs changelog notes before anything else', async () => {
    const { ctx, files, calls } = fakeWorld();
    files.set('/repo/CHANGELOG.md', '# Changelog\n');
    await assert.rejects(prepare(ctx, PKG, { bump: 'patch' }), /no notes under "## Unreleased"/u);
    assert.strictEqual(calls.length, 0);
  });

  test('prepare: a failing gate restores package.json and CHANGELOG.md', async () => {
    const { ctx, calls } = fakeWorld({ failScript: 'test:coverage' });
    await assert.rejects(prepare(ctx, PKG, { bump: 'patch' }), /test:coverage failed/u);
    assert.ok(has(calls, 'git checkout -- package.json CHANGELOG.md'));
    assert.ok(!has(calls, 'git commit'));
  });

  test('prepare: pushing waits for a yes, and fails closed without a terminal', async () => {
    const declined = fakeWorld({ answer: false });
    assert.deepStrictEqual(await prepare(declined.ctx, PKG, { bump: 'patch' }), {
      version: '1.4.1',
      pushed: false,
    });
    assert.ok(!has(declined.calls, 'git push'));
    assert.ok(declined.logs.some((line) => line.includes('git push --atomic origin main v1.4.1')));

    const unattended = fakeWorld({ interactive: false });
    await assert.rejects(prepare(unattended.ctx, PKG, { bump: 'patch' }), /pass --yes/u);
    assert.ok(!has(unattended.calls, 'git push'));

    const yes = fakeWorld({ interactive: false });
    assert.strictEqual((await prepare(yes.ctx, PKG, { bump: 'patch', yes: true })).pushed, true);
    assert.strictEqual(yes.questions.length, 0);
  });

  test('prepare: asks GitHub about the CI of the exact commit being released', async () => {
    const { ctx, calls } = fakeWorld();
    await prepare(ctx, PKG, { bump: 'patch' });
    assert.ok(
      calls.includes(
        'fetch https://api.github.com/repos/illicomedia/skills-mcp-server/commits/abc/check-runs?per_page=100',
      ),
    );
  });

  test('prepare: refuses when CI status cannot be read or the repository is not on GitHub', async () => {
    await assert.rejects(
      prepare(fakeWorld({ ci: 'unreachable' }).ctx, PKG, { bump: 'patch' }),
      /Could not read CI status from GitHub: 403 rate limit exceeded/u,
    );
    await assert.rejects(
      prepare(fakeWorld().ctx, { name: NAME, version: '1.4.0' }, { bump: 'patch' }),
      /not a GitHub URL/u,
    );
  });

  test('prepare: a release candidate keeps the notes under Unreleased and is tagged as such', async () => {
    const { ctx, files, calls } = fakeWorld();
    const result = await prepare(ctx, PKG, { bump: 'major', preid: 'rc', yes: true });
    assert.deepStrictEqual(result, { version: '2.0.0-rc.0', pushed: true });
    const changelog = files.get('/repo/CHANGELOG.md') as string;
    assert.match(
      changelog,
      /## Unreleased\n\n- Fix\.\n\n## 2\.0\.0-rc\.0 - 2026-11-03\n\n- Fix\./u,
    );
    assert.ok(calls.includes('git push --atomic origin main refs/tags/v2.0.0-rc.0'));
  });

  test('prepare: the MCP Registry listing follows the new version and is committed with it', async () => {
    const { ctx, files, calls } = withListing('1.4.0');
    await prepare(ctx, LISTED_PKG, { bump: 'minor', yes: true });
    const listing = JSON.parse(files.get('/repo/server.json') as string);
    assert.strictEqual(listing.version, '1.5.0');
    assert.strictEqual(listing.packages[0].version, '1.5.0');
    assert.ok(calls.includes('git add package.json CHANGELOG.md src/license/trust.ts server.json'));
  });

  test('prepare: stamps the release date in src/license/trust.ts and commits it', async () => {
    const world = fakeWorld();
    const trustPath = path.join(PKG_DIR, 'src', 'license', 'trust.ts');
    await prepare(world.ctx, PKG, { bump: 'minor', yes: true });
    assert.strictEqual(
      world.files.get(trustPath),
      "export const RELEASE_DATE = '2026-11-03T00:00:00Z';\n" +
        "export const STATUS_PUBLIC_KEYS = Object.freeze({ 'status-1': 'PEM' });\n",
    );
    assert.ok(world.calls.includes('git add package.json CHANGELOG.md src/license/trust.ts'));
  });

  test('prepare: a repository without trust.ts cannot release (no build without its date)', async () => {
    const world = fakeWorld();
    world.files.delete(path.join(PKG_DIR, 'src', 'license', 'trust.ts'));
    await assert.rejects(prepare(world.ctx, PKG, { bump: 'minor', yes: true }));
    assert.ok(!world.calls.some((call) => call.startsWith('git commit')));
  });

  test('prepare: a build without a status key cannot release (paid tiers would never unlock)', async () => {
    const world = fakeWorld();
    const trust = path.join(PKG_DIR, 'src', 'license', 'trust.ts');
    world.files.set(
      trust,
      "export const RELEASE_DATE = '2026-10-23T00:00:00Z';\n" +
        'export const STATUS_PUBLIC_KEYS: Readonly<Record<string, string>> = Object.freeze({});\n',
    );
    await assert.rejects(
      prepare(world.ctx, PKG, { bump: 'minor', yes: true }),
      /lists no STATUS_PUBLIC_KEYS/u,
    );
    assert.ok(!world.calls.some((call) => call.startsWith('git commit')));
  });

  test('prepare: a broken listing stops the release and restores it', async () => {
    const { ctx, calls } = withListing('1.4.0');
    await assert.rejects(
      prepare(ctx, PKG, { bump: 'minor', yes: true }),
      /server\.json is not ready/u,
    );
    assert.ok(
      calls.includes('git checkout -- package.json CHANGELOG.md src/license/trust.ts server.json'),
    );
    assert.ok(!has(calls, 'git commit'));
  });

  test('prepare: dependencies that are due, or a check that cannot run, refuse the release', async () => {
    const cases = [
      ['direct', /knip 6\.48\.0 -> 6\.49\.0/u],
      ['offline', /Could not check the dependencies/u],
    ] as const;
    await Promise.all(
      cases.map(async ([dependencies, reason]) => {
        const world = fakeWorld({ dependencies });
        await assert.rejects(prepare(world.ctx, PKG, { bump: 'minor', yes: true }), reason);
        assert.ok(!world.calls.some((call) => call.startsWith('git commit')), dependencies);
      }),
    );
  });
});
