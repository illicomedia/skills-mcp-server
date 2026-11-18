import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  approveStaged,
  deprecate,
  ship,
  undeprecate,
  verifyFromRegistry,
} from '../../../scripts/release/npm-steps.mjs';
import { REGISTRY_ATTEMPTS, registryState } from '../../../scripts/release/registry.mjs';
import { has, RUN, STAGE_ENTRY, STAGED } from '../../helpers/release-cases.ts';
import { fakeWorld, NAME, PKG } from '../../helpers/release-world.ts';

describe('scripts › release › npm-steps', () => {
  test('registryState: an unknown package has no versions; other registry errors surface', () => {
    assert.deepStrictEqual(registryState(fakeWorld({ registryMissing: true }).ctx, NAME), {
      versions: [],
      distTags: {},
    });
    assert.throws(() => registryState(fakeWorld({ registryBroken: true }).ctx, NAME), /ETIMEDOUT/u);
  });

  test('approveStaged: waits for staging, checks the tarball, approves with npm, waits until public', async () => {
    const { ctx, calls, logs, questions } = fakeWorld({
      stage: STAGE_ENTRY,
      run: RUN,
      releaseSha1: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });
    await approveStaged(ctx, PKG, { version: '1.5.0' });
    assert.strictEqual(logs.filter((line) => line.includes('https://github.com/run/1')).length, 1);
    assert.ok(logs.some((line) => line.includes('approve the "npm-publish" deployment')));
    assert.ok(
      calls.includes(
        'download https://github.com/illicomedia/skills-mcp-server/releases/download/v1.5.0/illicomedia-skills-mcp-server-1.5.0.tgz',
      ),
    );
    assert.deepStrictEqual(questions, [
      `Approve ${NAME}@1.5.0 on npm (2FA)? It becomes public under \`next\`.`,
    ]);
    assert.ok(calls.includes('npm stage approve stage-1'));
    assert.ok(
      logs.some(
        (line) => line.includes('is public under `next`') && line.includes('--promote 1.5.0'),
      ),
    );
  });

  test('approveStaged: refuses a staged tarball that is not the GitHub Release one', async () => {
    const { ctx, calls } = fakeWorld({
      stage: STAGE_ENTRY,
      run: RUN,
      releaseSha1: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    });
    await assert.rejects(
      approveStaged(ctx, PKG, { version: '1.5.0' }),
      /Do not approve; reject it: npm stage reject stage-1/u,
    );
    assert.ok(!has(calls, 'npm stage approve'));
  });

  test('approveStaged: stops on a failed workflow, a missing tarball, a timeout, or a no', async () => {
    const failed = fakeWorld({
      run: { status: 'completed', conclusion: 'failure', html_url: 'https://github.com/run/2' },
    });
    await assert.rejects(
      approveStaged(failed.ctx, PKG, { version: '1.5.0' }),
      /ended "failure": https:\/\/github\.com\/run\/2/u,
    );

    const noTarball = fakeWorld({ stage: STAGE_ENTRY, run: RUN });
    await assert.rejects(
      approveStaged(noTarball.ctx, PKG, { version: '1.5.0' }),
      /tarball is not available/u,
    );

    await Promise.all(
      (['unreachable', 'empty'] as const).map((run) =>
        assert.rejects(
          approveStaged(fakeWorld({ run }).ctx, PKG, { version: '1.5.0' }),
          /not staged within the hour/u,
        ),
      ),
    );

    const declined = fakeWorld({
      stage: STAGE_ENTRY,
      run: RUN,
      releaseSha1: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      answer: false,
    });
    await approveStaged(declined.ctx, PKG, { version: '1.5.0' });
    assert.ok(!has(declined.calls, 'npm stage approve'));
    assert.ok(declined.logs.some((line) => line.includes('Later: pnpm release --approve 1.5.0')));
  });

  test('approveStaged: an already public version needs nothing; an approval that never lands fails', async () => {
    const done = fakeWorld();
    await approveStaged(done.ctx, PKG, { version: '1.4.0' });
    assert.ok(!has(done.calls, 'npm stage'));

    const stuck = fakeWorld({
      stage: STAGE_ENTRY,
      run: RUN,
      releaseSha1: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      approvedPublic: false,
    });
    await assert.rejects(
      approveStaged(stuck.ctx, PKG, { version: '1.5.0', yes: true }),
      /approved but is not public yet/u,
    );
  });

  test('verifyFromRegistry: retries while the registry catches up, then fails loudly', async () => {
    const slow = fakeWorld({ installFailures: 2 });
    await verifyFromRegistry(slow.ctx, PKG, '1.4.0');
    assert.strictEqual(slow.calls.filter((call) => call.startsWith('npm install')).length, 3);

    const missing = fakeWorld({ installFailures: REGISTRY_ATTEMPTS });
    await assert.rejects(verifyFromRegistry(missing.ctx, PKG, '1.4.0'), /failed verification/u);
  });

  test('deprecate: one version, never latest, a D21 message, after a yes', async () => {
    const message = `Broken install. Upgrade to ${NAME}@^1.5.1 (no other change).`;
    const live = fakeWorld(STAGED);
    await deprecate(live.ctx, PKG, { version: '1.5.0', message });
    assert.ok(live.calls.includes(`npm deprecate ${NAME}@1.5.0 ${message}`));

    const no = fakeWorld({ ...STAGED, answer: false });
    await deprecate(no.ctx, PKG, { version: '1.5.0', message });
    assert.ok(!has(no.calls, 'npm deprecate'));

    const dry = fakeWorld(STAGED);
    await deprecate(dry.ctx, PKG, { version: '1.5.0', message, dryRun: true });
    assert.ok(!has(dry.calls, 'npm deprecate'));

    const vague = fakeWorld(STAGED);
    await assert.rejects(
      deprecate(vague.ctx, PKG, { version: '1.5.0', message: 'Broken. Use 1.5.1.' }),
      /does not follow D21/u,
    );
    assert.ok(!has(vague.calls, 'npm'), 'a bad message is refused before any registry call');

    await assert.rejects(
      deprecate(fakeWorld().ctx, PKG, { version: '1.4.0', message }),
      /is `latest`/u,
    );
    await assert.rejects(
      deprecate(fakeWorld().ctx, PKG, { version: '9.9.9', message }),
      /not published/u,
    );
  });

  test('undeprecate: only a deprecated, published version, after a yes; the rollback path', async () => {
    const DEPRECATED = { ...STAGED, deprecated: { '1.4.0': 'Out of support. Upgrade.' } };
    const live = fakeWorld(DEPRECATED);
    await undeprecate(live.ctx, PKG, { version: '1.4.0' });
    assert.ok(live.calls.includes(`npm deprecate ${NAME}@1.4.0 `), live.calls.join('\n'));
    assert.ok(has(live.calls, 'npm whoami'), 'needs an npm login');
    assert.ok(live.questions.some((q) => /Un-deprecate v1\.4\.0/u.test(q)));

    const no = fakeWorld({ ...DEPRECATED, answer: false });
    await undeprecate(no.ctx, PKG, { version: '1.4.0' });
    assert.ok(!has(no.calls, 'npm deprecate'));

    const dry = fakeWorld(DEPRECATED);
    await undeprecate(dry.ctx, PKG, { version: '1.4.0', dryRun: true });
    assert.ok(!has(dry.calls, 'npm deprecate'));
    assert.ok(dry.logs.some((line) => line.includes(`npm deprecate ${NAME}@1.4.0 ""`)));

    const headless = fakeWorld({ ...DEPRECATED, interactive: false });
    await assert.rejects(undeprecate(headless.ctx, PKG, { version: '1.4.0' }), /--yes/u);
    assert.ok(!has(headless.calls, 'npm deprecate'));

    await assert.rejects(
      undeprecate(fakeWorld(STAGED).ctx, PKG, { version: '1.4.0' }),
      /is not deprecated/u,
    );
    await assert.rejects(
      undeprecate(fakeWorld(DEPRECATED).ctx, PKG, { version: '9.9.9' }),
      /not published/u,
    );
    const loggedOut = fakeWorld({ ...DEPRECATED, loggedIn: false });
    await assert.rejects(undeprecate(loggedOut.ctx, PKG, { version: '1.4.0' }), /npm login/u);
  });

  test('ship: prepare, wait for CI, verify, promote; never deprecates anything', async () => {
    const { ctx, calls } = fakeWorld({
      distTags: { latest: '1.4.0', next: '1.4.1' },
      stage: { ...STAGE_ENTRY, version: '1.4.1' },
      run: RUN,
      releaseSha1: STAGE_ENTRY.shasum,
    });
    await ship(ctx, PKG, { bump: 'patch', yes: true });
    assert.ok(
      calls.indexOf('npm stage approve stage-1') <
        calls.indexOf(`npm dist-tag add ${NAME}@1.4.1 latest`),
    );
    assert.ok(!has(calls, 'npm deprecate'));

    const declined = fakeWorld({
      stage: { ...STAGE_ENTRY, version: '1.4.1' },
      run: RUN,
      releaseSha1: STAGE_ENTRY.shasum,
    });
    declined.ctx.interactive = true;
    let asked = 0;
    declined.ctx.confirm = () => {
      asked += 1;
      return Promise.resolve(asked === 1);
    };
    await ship(declined.ctx, PKG, { bump: 'patch' });
    assert.ok(!has(declined.calls, 'npm dist-tag'), 'no promotion without the npm approval');
  });

  test('ship: stops after a dry-run or when nothing was pushed', async () => {
    const dry = fakeWorld();
    await ship(dry.ctx, PKG, { bump: 'patch', dryRun: true });
    assert.ok(!(has(dry.calls, 'git push') || has(dry.calls, 'npm dist-tag')));

    const unpushed = fakeWorld({ answer: false });
    await ship(unpushed.ctx, PKG, { bump: 'patch' });
    assert.ok(unpushed.logs.some((line) => line.includes('nothing was pushed')));
    assert.ok(!has(unpushed.calls, 'npm dist-tag'));
  });
});
