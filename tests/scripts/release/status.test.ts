import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { parseReleaseArgs } from '../../../scripts/release/args.mjs';
import { unreleasedSummary } from '../../../scripts/release/changelog.mjs';
import type { ReleaseContext } from '../../../scripts/release/context.mjs';
import { status } from '../../../scripts/release/status.mjs';

describe('scripts › release › status', () => {
  const PKG = { name: '@illicomedia/skills-mcp-server', version: '3.2.0' };
  // `pnpm update --lockfile-only` runs on a throwaway copy of the files pnpm reads (deps.mjs).
  const READ_ONLY =
    /^(?:git (?:rev-parse|status --porcelain|tag --list|rev-list --count|log)(?: |$)|npm view |pnpm update --latest --lockfile-only$)/u;

  interface World {
    changelog: string;
    tags: string[];
    npm: string | Error;
    dirty: string;
    branch: string;
    sinceTag: string[];
    unpushed: number;
    /** What the dependency check meets: nothing due, or a registry it cannot reach. */
    deps: 'current' | 'offline';
  }

  function world(overrides: Partial<World> = {}) {
    const w: World = {
      changelog: '# Changelog\n\n## Unreleased\n\n## 3.2.0 - 2026-11-11\n\n- Done.\n',
      tags: ['v3.2.0'],
      npm: JSON.stringify({ versions: ['3.1.0', '3.2.0'], 'dist-tags': { latest: '3.2.0' } }),
      dirty: '',
      branch: 'main',
      sinceTag: [],
      unpushed: 0,
      deps: 'current',
      ...overrides,
    };
    const calls: string[] = [];
    const logs: string[] = [];
    const writes: string[] = [];
    const say = (message: string) => logs.push(message);
    const npmAnswer = (): string => {
      if (w.npm instanceof Error) {
        throw w.npm;
      }
      return w.npm;
    };
    const ctx = {
      pkgDir: '/pkg',
      join: path.posix.join,
      readFile: () => w.changelog,
      writeFile: (file: string) => writes.push(file),
      confirm: () => Promise.reject(new Error('status must never ask')),
      log: say,
      ok: say,
      warn: say,
      listDir: () => ['package.json', 'pnpm-lock.yaml'],
      copy: () => undefined,
      makeTempDir: () => '/tmp/fqa-deps',
      removeDir: () => undefined,
      sh(command: string, args: string[]) {
        const line = `${command} ${args.join(' ')}`;
        calls.push(line);
        if (command === 'npm') {
          return npmAnswer();
        }
        if (command === 'pnpm') {
          if (w.deps === 'offline') {
            throw new Error('getaddrinfo ENOTFOUND registry.npmjs.org');
          }
          return '';
        }
        const answers: Record<string, string> = {
          'rev-parse': w.branch,
          status: w.dirty,
          tag: w.tags.includes(args[2]) ? args[2] : '',
          'rev-list': String(w.unpushed),
          log: w.sinceTag.join('\n'),
        };
        return answers[args[0]];
      },
    } as unknown as ReleaseContext;
    return { ctx, calls, logs, writes, text: () => logs.join('\n') };
  }

  test('args: nothing, or only --dry-run / --yes, is the read-only status; a release needs --bump', () => {
    for (const argv of [[], ['--'], ['--dry-run'], ['-y'], ['--yes', '--dry-run']]) {
      assert.equal(parseReleaseArgs(argv).action, 'status', argv.join(' '));
    }
    assert.equal(parseReleaseArgs(['--bump', 'patch']).action, 'prepare');
    assert.equal(parseReleaseArgs(['--bump', 'minor', '--dry-run']).action, 'prepare');
    assert.throws(() => parseReleaseArgs(['--preid', 'rc']), /--preid only applies with --bump/u);
    assert.deepEqual(parseReleaseArgs(['--undeprecate', '3.1.0', '--dry-run']), {
      action: 'undeprecate',
      dryRun: true,
      yes: false,
      version: '3.1.0',
    });
    for (const bad of [['--undeprecate'], ['--undeprecate', 'latest'], ['--undeprecate', '3.1']]) {
      assert.throws(() => parseReleaseArgs(bad), /--undeprecate/u, bad.join(' '));
    }
    assert.throws(
      () => parseReleaseArgs(['--undeprecate', '3.1.0', '--message', 'x']),
      /--message/u,
    );
    // A word without dashes, a switch given a value, a value option given last: clear errors.
    assert.throws(() => parseReleaseArgs(['patch']), /^Error: Unknown option: patch$/u);
    assert.throws(() => parseReleaseArgs(['-z']), /^Error: Unknown option: -z$/u);
    assert.throws(
      () => parseReleaseArgs(['--bump', 'minor', 'now']),
      /^Error: Unknown option: now$/u,
    );
    assert.throws(() => parseReleaseArgs(['--yes=no']), /^Error: --yes takes no value$/u);
    assert.throws(() => parseReleaseArgs(['--dry-run=1']), /^Error: --dry-run takes no value$/u);
    assert.throws(() => parseReleaseArgs(['--bump']), /^Error: --bump expects one of patch/u);
    assert.throws(
      () => parseReleaseArgs(['--bump', '--dry-run']),
      /^Error: --bump expects one of/u,
    );
    assert.throws(
      () => parseReleaseArgs(['--promote=']),
      /^Error: --promote expects an exact version/u,
    );
    assert.equal(parseReleaseArgs(['--bump=minor']).bump, 'minor');
  });

  test('unreleasedSummary: headings, entries and the bump they call for', () => {
    const notes = (body: string) =>
      unreleasedSummary(`# Changelog\n\n## Unreleased\n${body}\n## 1.0.0 - 2026-01-01\n\n- Old.\n`);
    assert.deepEqual(notes('\n'), { headings: [], entries: 0, bump: null });
    assert.deepEqual(notes('\n### Fixed\n\n- a\n- b\n'), {
      headings: ['Fixed'],
      entries: 2,
      bump: 'patch',
    });
    assert.deepEqual(notes('\n- loose note\n'), { headings: [], entries: 1, bump: 'patch' });
    assert.deepEqual(notes('\n### Changed\n\n- a\n'), {
      headings: ['Changed'],
      entries: 1,
      bump: 'minor',
    });
    assert.deepEqual(notes('\n### Added\n\n- a\n\n### Fixed\n\n- b\n'), {
      headings: ['Added', 'Fixed'],
      entries: 2,
      bump: 'minor',
    });
    assert.deepEqual(notes('\n### Fixed\n\n- a\n\n### Breaking\n\n- b\n  continued\n'), {
      headings: ['Fixed', 'Breaking'],
      entries: 2,
      bump: 'major',
    });
    assert.deepEqual(unreleasedSummary('# Changelog\n\n## 1.0.0 - 2026-01-01\n\n- Old.\n'), {
      headings: [],
      entries: 0,
      bump: null,
    });
    assert.deepEqual(unreleasedSummary(''), { headings: [], entries: 0, bump: null });
  });

  test('status: everything released and pushed: says so, suggests nothing', () => {
    const { ctx, text } = world();
    const result = status(ctx, PKG);
    assert.deepEqual(result, {
      version: '3.2.0',
      latest: '3.2.0',
      next: null,
      tagged: true,
      commitsSinceTag: 0,
      unpushed: 0,
      dirty: 0,
      bump: null,
    });
    assert.match(text(), /npm latest: v3\.2\.0/u);
    assert.match(text(), /Nothing to release/u);
    assert.doesNotMatch(text(), /pnpm release --/u);
  });

  test('status: pending commits and changelog notes: lists them and the next command', () => {
    const { ctx, text } = world({
      changelog:
        '# Changelog\n\n## Unreleased\n\n### Added\n\n- help\n\n### Fixed\n\n- colour\n\n## 3.2.0 - 2026-11-11\n',
      sinceTag: Array.from({ length: 14 }, (_, i) => `fix: change ${i + 1}`),
      unpushed: 4,
      dirty: ' M package.json\n?? notes.txt\n',
    });
    const result = status(ctx, PKG);
    assert.equal(result.commitsSinceTag, 14);
    assert.equal(result.unpushed, 4);
    assert.equal(result.dirty, 2);
    assert.equal(result.bump, 'minor');
    const out = text();
    assert.match(out, /14 commits since v3\.2\.0/u);
    assert.match(out, /fix: change 1\b/u);
    assert.match(out, /fix: change 10\b/u);
    assert.doesNotMatch(out, /fix: change 11\b/u);
    assert.match(out, /and 4 more/u);
    assert.match(out, /4 commits not pushed/u);
    assert.match(out, /2 uncommitted files/u);
    assert.match(out, /Unreleased notes: 2 \(Added, Fixed\)/u);
    assert.match(out, /pnpm release --bump minor --dry-run/u);
  });

  test('status: commits without changelog notes: asks for notes, suggests no bump', () => {
    const { ctx, text } = world({ sinceTag: ['docs: typo'] });
    const result = status(ctx, PKG);
    assert.equal(result.bump, null);
    assert.match(text(), /1 commit since v3\.2\.0/u);
    assert.match(text(), /no notes under "## Unreleased"/u);
  });

  test('status: a version waiting under "next" points to --promote', () => {
    const { ctx, text } = world({
      npm: JSON.stringify({
        versions: ['3.1.0', '3.2.0'],
        'dist-tags': { latest: '3.1.0', next: '3.2.0' },
      }),
    });
    const result = status(ctx, PKG);
    assert.equal(result.next, '3.2.0');
    assert.match(text(), /npm next: +v3\.2\.0/u);
    assert.match(text(), /pnpm release --promote 3\.2\.0/u);
  });

  test('status: version of package.json not tagged or not on npm yet', () => {
    const { ctx, text } = world({
      tags: [],
      npm: JSON.stringify({ versions: ['3.1.0'], 'dist-tags': { latest: '3.1.0' } }),
    });
    const result = status(ctx, PKG);
    assert.equal(result.tagged, false);
    assert.equal(result.commitsSinceTag, null);
    assert.match(text(), /v3\.2\.0 is not tagged/u);
    assert.match(text(), /not on npm/u);
  });

  test('status: npm unreachable or package unknown: reported, never thrown', () => {
    const offline = world({ npm: new Error('ENOTFOUND registry.npmjs.org') });
    assert.equal(status(offline.ctx, PKG).latest, null);
    assert.match(offline.text(), /npm registry not reachable/u);

    const unknown = world({ npm: new Error('npm error code E404') });
    assert.equal(status(unknown.ctx, PKG).latest, null);
    assert.match(unknown.text(), /never published/u);
  });

  test('status: notes without any heading still count, as a patch', () => {
    const { ctx, text } = world({
      changelog: '# Changelog\n\n## Unreleased\n\n- loose\n\n## 3.2.0 - x\n',
    });
    assert.equal(status(ctx, PKG).bump, 'patch');
    assert.match(text(), /Unreleased notes: 1 in CHANGELOG\.md/u);
    assert.match(text(), /pnpm release --bump patch --dry-run/u);
  });

  test('status: published versions without a "latest" tag show none', () => {
    const { ctx, text } = world({ npm: JSON.stringify({ versions: ['3.2.0'], 'dist-tags': {} }) });
    const result = status(ctx, PKG);
    assert.equal(result.latest, null);
    assert.equal(result.next, null);
    assert.match(text(), /npm latest: none/u);
  });

  test('status: another branch is named', () => {
    const { ctx, text } = world({ branch: 'feature/x' });
    status(ctx, PKG);
    assert.match(text(), /On branch feature\/x \(releases are cut from main\)/u);
  });

  test('status: runs read-only commands only, writes nothing, asks nothing', () => {
    for (const overrides of [{}, { sinceTag: ['a'], unpushed: 1, dirty: ' M x\n' }, { tags: [] }]) {
      const { ctx, calls, writes } = world(overrides);
      status(ctx, PKG);
      assert.deepEqual(writes, []);
      assert.ok(calls.length > 0);
      for (const call of calls) {
        assert.match(call, READ_ONLY, call);
      }
    }
  });

  test('status: dependencies it cannot check are a warning there, never a failure', () => {
    const { ctx, text } = world({ deps: 'offline' });
    assert.equal(status(ctx, PKG).version, '3.2.0');
    assert.match(text(), /Could not check the dependencies with pnpm: getaddrinfo ENOTFOUND/u);
  });
});
