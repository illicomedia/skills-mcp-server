import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  expectRefusal,
  findTarball,
  githubRelease,
  rehearse,
  smoke,
  stage,
} from '../../../scripts/release/ci.mjs';
import { has } from '../../helpers/release-cases.ts';
import { fakeWorld, PKG, type World } from '../../helpers/release-world.ts';

describe('scripts › release › ci', () => {
  test('smoke: packs once and cleans up, or tests the tarball folder it is given', async () => {
    const packed = fakeWorld();
    await smoke(packed.ctx, PKG);
    assert.ok(has(packed.calls, 'pnpm run build') && has(packed.calls, 'pnpm pack'));
    assert.strictEqual(packed.removed.length, 2, 'install folder and pack folder');

    const given = fakeWorld();
    given.dirs.set('/ci', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    await smoke(given.ctx, PKG, { tarballDir: '/ci' });
    assert.ok(!has(given.calls, 'pnpm'));
    assert.ok(
      given.calls.some((call) => call.includes('install') && call.includes('/ci/illicomedia-')),
    );
    assert.strictEqual(given.removed.length, 1, 'the given folder is kept');

    const broken = fakeWorld({ smokeFails: true });
    broken.dirs.set('/ci', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    await assert.rejects(smoke(broken.ctx, PKG, { tarballDir: '/ci' }), /server crashed/u);
    assert.strictEqual(broken.removed.length, 1, 'cleans up after a failure too');
  });

  test('findTarball: exactly this package at this version, by absolute path', () => {
    const { ctx, dirs } = fakeWorld();
    dirs.set('/r', ['illicomedia-skills-mcp-server-1.4.0.tgz', 'NOTES.md']);
    assert.strictEqual(findTarball(ctx, PKG, '/r'), '/r/illicomedia-skills-mcp-server-1.4.0.tgz');
    dirs.set('/two', ['illicomedia-skills-mcp-server-1.4.0.tgz', 'other-1.0.0.tgz']);
    assert.throws(() => findTarball(ctx, PKG, '/two'), /found: illicomedia.*other/u);
    dirs.set('/old', ['illicomedia-skills-mcp-server-1.3.0.tgz']);
    assert.throws(() => findTarball(ctx, PKG, '/old'), /Expected exactly .*1\.4\.0\.tgz/u);
    assert.throws(() => findTarball(ctx, PKG, '/empty'), /found: none/u);
  });

  test('stage: stages the tarball by absolute path under next, with provenance, then explains', () => {
    const { ctx, calls, summaries, dirs } = fakeWorld({ versions: ['1.3.0'] });
    dirs.set('release', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    stage(ctx, PKG, { tarballDir: 'release' });
    assert.ok(
      calls.includes(
        'npm stage publish release/illicomedia-skills-mcp-server-1.4.0.tgz --tag next --access public --provenance',
      ),
    );
    assert.ok(!has(calls, 'npm publish'), 'never publishes directly');
    assert.match(
      summaries[0],
      /staged, not public yet[\s\S]*npm stage approve[\s\S]*--promote 1\.4\.0/u,
    );
  });

  test('stage: a version already on npm is skipped, an old npm is refused', () => {
    const done = fakeWorld();
    stage(done.ctx, PKG, { tarballDir: 'release' });
    assert.ok(!has(done.calls, 'npm stage'));
    assert.ok(done.logs.some((line) => line.includes('already published')));

    const old = fakeWorld({ npmVersion: '10.9.2', versions: ['1.3.0'] });
    assert.throws(
      () => stage(old.ctx, PKG, { tarballDir: 'release' }),
      /npm 10\.9\.2 cannot stage/u,
    );
    assert.ok(!has(old.calls, 'npm stage'));
  });

  test('rehearse: dry-runs the exact staging command on a copy with a version npm can never have', () => {
    const { ctx, calls, files, dirs, removed } = fakeWorld({
      env: { GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2' },
    });
    files.set('/repo/CHANGELOG.md', '## 1.4.0 - 2026-10-26\n\n- Notes.\n');
    dirs.set('packed', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    const source = { ...PKG, scripts: { build: 'tsc' }, devDependencies: { tool: '1.0.0' } };
    rehearse(ctx, source, { tarballDir: 'packed' });
    // what is copied are the paths; npm pack applies the exclusions ("!...") from the manifest
    for (const file of PKG.files as string[]) {
      const copiedFile = calls.some((call) => call.startsWith(`copy /repo/${file} `));
      assert.strictEqual(copiedFile, !file.startsWith('!'), file);
    }
    const copied = [...files.entries()].find(
      ([file]) => file.endsWith('/package.json') && file !== '/repo/package.json',
    );
    const rehearsed = JSON.parse(copied?.[1] as string);
    assert.strictEqual(rehearsed.version, '1.4.0-ci.42.2');
    assert.deepStrictEqual(rehearsed.files, PKG.files);
    // the rehearsal packs the manifest that is published: no scripts, no dev tools
    assert.strictEqual(rehearsed.scripts, undefined);
    assert.strictEqual(rehearsed.devDependencies, undefined);
    assert.ok(
      calls.some((call) =>
        /^npm stage publish \/tmp\/.*\/illicomedia-skills-mcp-server-1\.4\.0-ci\.42\.2\.tgz --tag next --access public --dry-run$/u.test(
          call,
        ),
      ),
      calls.join('\n'),
    );
    assert.strictEqual(removed.length, 2, 'copy and pack folders removed');
  });

  test('rehearse: refuses missing notes, an old npm or a wrong tarball; local runs are labelled', () => {
    const noNotes = fakeWorld();
    noNotes.files.set('/repo/CHANGELOG.md', '## Unreleased\n');
    assert.throws(() => rehearse(noNotes.ctx, PKG, { tarballDir: 'packed' }), /no release notes/u);

    const withNotes = (overrides: Partial<World> = {}) => {
      const world = fakeWorld(overrides);
      world.files.set('/repo/CHANGELOG.md', '## 1.4.0 - 2026-10-26\n\n- Notes.\n');
      return world;
    };
    const oldNpm = withNotes({ npmVersion: '11.5.0' });
    assert.throws(() => rehearse(oldNpm.ctx, PKG, { tarballDir: 'packed' }), /cannot stage/u);
    const noTarball = withNotes();
    assert.throws(() => rehearse(noTarball.ctx, PKG, { tarballDir: 'packed' }), /found: none/u);

    const local = withNotes();
    local.dirs.set('packed', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    rehearse(local.ctx, PKG, { tarballDir: 'packed' });
    assert.ok(local.calls.some((call) => call.includes('1.4.0-ci.local.0.tgz')));
  });

  test('githubRelease: creates the release with notes and tarball; pre-releases are marked', () => {
    const { ctx, calls, files, dirs } = fakeWorld();
    files.set('/repo/CHANGELOG.md', '## 1.4.0 - 2026-10-26\n\n- Notes.\n');
    dirs.set('release', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    githubRelease(ctx, PKG, { tag: 'v1.4.0', tarballDir: 'release' });
    const create = calls.find((call) => call.startsWith('gh release create')) as string;
    assert.match(
      create,
      /^gh release create v1\.4\.0 release\/illicomedia-skills-mcp-server-1\.4\.0\.tgz --verify-tag --title v1\.4\.0 --notes-file \S+NOTES\.md$/u,
    );
    const notes = [...files.entries()].find(([file]) => file.endsWith('NOTES.md'));
    assert.strictEqual(notes?.[1], '- Notes.\n');

    const rc = fakeWorld();
    const rcPkg = { ...PKG, version: '2.0.0-rc.1' };
    rc.files.set('/repo/CHANGELOG.md', '## 2.0.0-rc.1 - 2026-11-03\n\n- RC.\n');
    rc.dirs.set('release', ['illicomedia-skills-mcp-server-2.0.0-rc.1.tgz']);
    githubRelease(rc.ctx, rcPkg, { tag: 'v2.0.0-rc.1', tarballDir: 'release' });
    assert.ok(
      rc.calls.some(
        (call) => call.startsWith('gh release create') && call.endsWith('--prerelease'),
      ),
    );
  });

  test('githubRelease: an existing release is left alone, so re-runs are harmless', () => {
    const { ctx, calls } = fakeWorld({ ghReleaseExists: true });
    githubRelease(ctx, PKG, { tag: 'v1.4.0', tarballDir: 'release' });
    assert.ok(!has(calls, 'gh release create'));
  });

  test('expectRefusal: installs the tarball as a user would and requires a [FATAL] refusal', async () => {
    const ok = fakeWorld();
    ok.dirs.set('packed', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    await expectRefusal(ok.ctx, PKG, { tarballDir: 'packed' });
    assert.ok(
      ok.calls.some(
        (call) =>
          call.startsWith('npm install') &&
          call.includes('packed/illicomedia-skills-mcp-server-1.4.0.tgz'),
      ),
    );
    assert.ok(ok.logs.some((line) => line.includes('refuses this Node.js, as intended')));
    assert.strictEqual(ok.removed.length, 1);

    const starts = fakeWorld({ refuses: false });
    starts.dirs.set('packed', ['illicomedia-skills-mcp-server-1.4.0.tgz']);
    await assert.rejects(expectRefusal(starts.ctx, PKG, { tarballDir: 'packed' }), /got exit 0/u);
    assert.strictEqual(starts.removed.length, 1, 'cleans up after a failure too');
  });
});
