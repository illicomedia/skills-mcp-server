import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { describe, test } from 'node:test';
import {
  CHECK_CLEAN_HELP,
  COVERAGE_HELP,
  IMPORT_CATALOG_HELP,
  RELEASE_HELP,
  SETTINGS_HELP,
  wantsHelp,
} from '../../../scripts/lib/cli-help.mjs';
import { REPO_ROOT } from '../../helpers/paths.ts';

describe('scripts › lib › cli-help', () => {
  const script = (name: string): string => path.join(REPO_ROOT, 'scripts', name);

  /** Runs a script from an empty folder with no token and no network use expected. */
  function run(command: string, args: string[]) {
    const started = Date.now();
    const result = spawnSync(command, args, {
      cwd: '/',
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: '/nonexistent-home', NO_COLOR: '1' },
      timeout: 20_000,
    });
    return { ...result, ms: Date.now() - started };
  }

  test('wantsHelp: --help or -h anywhere on the command line, nothing else', () => {
    for (const argv of [
      ['--help'],
      ['-h'],
      ['--promote', '3.2.0', '--help'],
      ['-h', '--yes'],
      ['--', '-h'],
    ]) {
      assert.equal(wantsHelp(argv), true, argv.join(' '));
    }
    for (const argv of [
      [],
      ['--helpx'],
      ['help'],
      ['-help'],
      ['--message', 'see --help'],
      ['-H'],
      ['--h'],
    ]) {
      assert.equal(wantsHelp(argv), false, argv.join(' '));
    }
  });

  test('release help: every action and option, the process in order, and what needs 2FA', () => {
    for (const flag of [
      '--bump',
      '--preid',
      '--ship',
      '--approve',
      '--promote',
      '--with-listing',
      '--publish-listing',
      '--deprecate',
      '--undeprecate',
      '--message',
      '--smoke-only',
      '--tarball-dir',
      '--rehearse',
      '--expect-refusal',
      '--check-tag',
      '--stage',
      '--github-release',
      '--release-notes',
      '--dry-run',
      '--yes',
      '--help',
    ]) {
      assert.ok(RELEASE_HELP.includes(flag), flag);
    }
    assert.match(RELEASE_HELP, /^Usage: pnpm release/u);
    assert.match(RELEASE_HELP, /patch\|minor\|major/u);
    assert.match(RELEASE_HELP, /2FA/u);
    assert.match(RELEASE_HELP, /never publishes/u);
    assert.match(RELEASE_HELP, /docs\/operations\/release-runbook\.md/u);
    assert.match(RELEASE_HELP, /Emergency rollback/u);
    const order = ['1.', '2.', '3.', '4.', '5.'].map((step) => RELEASE_HELP.indexOf(`\n  ${step}`));
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );
    assert.ok(order.every((at) => at > 0));
  });

  test('settings help: both actions, the token file and its permissions', () => {
    for (const text of [
      '--check',
      '--apply',
      '--yes',
      '--token-file',
      '~/.config/gh-setup/token',
      '--help',
    ]) {
      assert.ok(SETTINGS_HELP.includes(text), text);
    }
    assert.match(SETTINGS_HELP, /^Usage: node scripts\/github-settings\.mjs --check/u);
  });

  test('every help text fits a terminal and holds no secret-looking value', () => {
    for (const help of [
      RELEASE_HELP,
      SETTINGS_HELP,
      CHECK_CLEAN_HELP,
      COVERAGE_HELP,
      IMPORT_CATALOG_HELP,
    ]) {
      assert.ok(help.endsWith('\n'));
      for (const line of help.split('\n')) {
        assert.ok(line.length <= 100, `${line.length}: ${line}`);
      }
      assert.doesNotMatch(help, /gh[pousr]_[A-Za-z0-9]{20,}|npm_[A-Za-z0-9]{20,}/u);
    }
  });

  for (const [name, args, usage] of [
    ['release.mjs', ['--help'], /^Usage: pnpm release/u],
    ['release.mjs', ['-h'], /^Usage: pnpm release/u],
    ['release.mjs', ['--promote', '9.9.9', '--yes', '--help'], /^Usage: pnpm release/u],
    ['release.mjs', ['--deprecate', '1.0.0', '--message', 'x', '-h'], /^Usage: pnpm release/u],
    ['release.mjs', ['--no-such-flag', '--help'], /^Usage: pnpm release/u],
    ['github-settings.mjs', ['--help'], /^Usage: node scripts\/github-settings\.mjs --check/u],
    [
      'github-settings.mjs',
      ['--apply', '--yes', '-h'],
      /^Usage: node scripts\/github-settings\.mjs --check/u,
    ],
    ['check-clean.mjs', ['--help'], /^Usage: pnpm run check:clean/u],
    ['check-clean.mjs', ['-h'], /^Usage: pnpm run check:clean/u],
    ['run-coverage.mjs', ['--help'], /^Usage: pnpm run test:coverage/u],
    ['run-coverage.mjs', ['-h'], /^Usage: pnpm run test:coverage/u],
    ['import-skills-catalog.mjs', ['--help'], /^Usage: node scripts\/import-skills-catalog\.mjs/u],
    ['import-skills-catalog.mjs', ['-h'], /^Usage: node scripts\/import-skills-catalog\.mjs/u],
  ] as const) {
    test(`${name} ${args.join(' ')}: prints its help, exits 0, does nothing else`, () => {
      const result = run(process.execPath, [script(name), ...args]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, usage);
      assert.equal(result.stderr, '');
      assert.ok(result.ms < 5000, `${result.ms} ms: help must not start any work`);
    });
  }

  test('github-audit.sh --help and -h: usage on stdout, exit 0, no gh call, no token needed', {
    skip: process.platform === 'win32',
  }, () => {
    for (const flag of ['--help', '-h']) {
      const result = run('bash', [script('github-audit.sh'), flag]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /^Usage: .*github-audit\.sh \[owner\/repo\]/u);
      assert.match(result.stdout, /~\/\.config\/gh-setup\/token/u);
      assert.equal(result.stderr, '');
    }
  });

  test('a wrong option says how to get help, and exits 1', () => {
    for (const name of ['release.mjs', 'github-settings.mjs']) {
      const result = run(process.execPath, [script(name), '--no-such-flag']);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /--help/u);
      assert.equal(result.stdout, '');
    }
  });
});
