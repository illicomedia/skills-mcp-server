import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { promote } from '../../../scripts/release/npm-steps.mjs';
import { has, LISTED_PKG, PUBLIC_150, STAGED, withListing } from '../../helpers/release-cases.ts';
import { fakeWorld, NAME, PKG } from '../../helpers/release-world.ts';

describe('scripts › release › npm-steps-promote', () => {
  test('promote: verifies from the registry, asks, then moves latest and clears next', async () => {
    const { ctx, calls, questions } = fakeWorld(STAGED);
    await promote(ctx, PKG, { version: '1.5.0' });
    assert.deepStrictEqual(questions, ['Move `latest` from v1.4.0 to v1.5.0?']);
    const install = calls.findIndex((call) => call.startsWith('npm install'));
    const add = calls.indexOf(`npm dist-tag add ${NAME}@1.5.0 latest`);
    assert.ok(install >= 0 && add > install, 'verified before promoted');
    assert.ok(calls.includes(`npm dist-tag rm ${NAME} next`));
  });

  test('promote: rolls back to an older version without touching next', async () => {
    const { ctx, calls } = fakeWorld({
      versions: ['1.4.0', '1.5.0'],
      distTags: { latest: '1.5.0', next: '1.6.0' },
    });
    await promote(ctx, PKG, { version: '1.4.0', yes: true });
    assert.ok(calls.includes(`npm dist-tag add ${NAME}@1.4.0 latest`));
    assert.ok(!has(calls, 'npm dist-tag rm'));
  });

  test('promote: a first latest, a dry-run, a no, and nothing to do', async () => {
    const first = fakeWorld({ versions: ['1.4.0'], distTags: {} });
    await promote(first.ctx, PKG, { version: '1.4.0', yes: true });
    assert.ok(first.logs.some((line) => line.includes('(was vnone)')));

    const dry = fakeWorld(STAGED);
    await promote(dry.ctx, PKG, { version: '1.5.0', dryRun: true });
    assert.strictEqual(dry.logs.filter((line) => line.startsWith('[dry-run]')).length, 2);
    assert.ok(!(has(dry.calls, 'npm dist-tag') || has(dry.calls, 'npm install')));

    const no = fakeWorld({ ...STAGED, answer: false });
    await promote(no.ctx, PKG, { version: '1.5.0' });
    assert.ok(!has(no.calls, 'npm dist-tag'));

    const already = fakeWorld();
    await promote(already.ctx, PKG, { version: '1.4.0' });
    assert.ok(!has(already.calls, 'npm dist-tag'));
  });

  test('promote: refuses unpublished, deprecated or unauthenticated promotions', async () => {
    await assert.rejects(promote(fakeWorld().ctx, PKG, { version: '9.9.9' }), /not published/u);
    const deprecated = fakeWorld({ ...STAGED, deprecated: { '1.5.0': 'Broken. Use 1.5.1.' } });
    await assert.rejects(promote(deprecated.ctx, PKG, { version: '1.5.0' }), /is deprecated/u);
    const loggedOut = fakeWorld({ ...STAGED, loggedIn: false });
    await assert.rejects(promote(loggedOut.ctx, PKG, { version: '1.5.0' }), /npm login/u);
  });

  test('promote: lists the version in the MCP Registry right after moving latest', async () => {
    const { ctx, calls, questions } = withListing('1.5.0', PUBLIC_150);
    await promote(ctx, LISTED_PKG, { version: '1.5.0', withListing: true });
    const latest = calls.indexOf(`npm dist-tag add ${NAME}@1.5.0 latest`);
    const publish = calls.indexOf('mcp-publisher publish');
    assert.ok(latest >= 0 && publish > latest, 'listed only once latest moved');
    assert.ok(calls.indexOf('mcp-publisher validate') < publish);
    assert.ok(
      questions.includes(
        'Publish io.github.illicomedia/skills-mcp-server 1.5.0 to the MCP Registry?',
      ),
    );
  });

  test('promote: a rollback leaves the listing alone', async () => {
    const { ctx, calls, logs } = withListing('1.5.0', {
      versions: ['1.4.0', '1.5.0'],
      distTags: { latest: '1.5.0' },
    });
    await promote(ctx, LISTED_PKG, { version: '1.4.0', yes: true, withListing: true });
    assert.ok(!has(calls, 'mcp-publisher'));
    assert.ok(logs.some((line) => line.includes('listing not touched')));
  });

  test('promote: the MCP Registry listing is opt-in; a plain promote never touches it', async () => {
    const { ctx, calls, logs } = withListing('1.5.0', PUBLIC_150);
    await promote(ctx, LISTED_PKG, { version: '1.5.0', yes: true });
    assert.ok(calls.includes(`npm dist-tag add ${NAME}@1.5.0 latest`));
    assert.ok(!has(calls, 'mcp-publisher'));
    assert.ok(!calls.some((call) => call.includes('modelcontextprotocol')));
    assert.ok(logs.some((line) => line.includes('listing skipped (opt-in: --with-listing')));
  });
});
