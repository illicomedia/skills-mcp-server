import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { parseReleaseArgs } from '../../../scripts/release/args.mjs';

describe('scripts › release › args', () => {
  test('Release args: prepare needs a bump, and the npm "--" separator is ignored', () => {
    assert.deepStrictEqual(parseReleaseArgs([]), {
      action: 'status',
      dryRun: false,
      yes: false,
    });
    assert.deepStrictEqual(parseReleaseArgs(['--', '--dry-run', '--bump', 'minor', '--yes']), {
      action: 'prepare',
      dryRun: true,
      yes: true,
      bump: 'minor',
    });
    assert.deepStrictEqual(parseReleaseArgs(['-y']), {
      action: 'status',
      dryRun: false,
      yes: true,
    });
  });

  test('Release args: promote and deprecate target one exact version', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--promote', '1.5.0']), {
      action: 'promote',
      dryRun: false,
      yes: false,
      version: '1.5.0',
    });
    assert.deepStrictEqual(
      parseReleaseArgs(['--deprecate', '1.5.0', '--message', 'Broken. Use 1.5.1.']),
      {
        action: 'deprecate',
        dryRun: false,
        yes: false,
        version: '1.5.0',
        message: 'Broken. Use 1.5.1.',
      },
    );
  });

  test('Release args: ship is one action, with or without a bump', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--ship']), {
      action: 'ship',
      dryRun: false,
      yes: false,
      bump: null,
    });
    assert.deepStrictEqual(parseReleaseArgs(['--ship', '--bump', 'minor', '--dry-run']), {
      action: 'ship',
      dryRun: true,
      yes: false,
      bump: 'minor',
    });
    assert.throws(() => parseReleaseArgs(['--ship', '--promote', '1.5.0']), /Choose one action/u);
    assert.throws(() => parseReleaseArgs(['--ship', '--bump', 'huge']), /--bump expects/u);
  });

  test('Release args: smoke-only runs without the registry, optionally on a tarball folder', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--smoke-only']), {
      action: 'smoke',
      dryRun: false,
      yes: false,
      tarballDir: null,
    });
    assert.deepStrictEqual(parseReleaseArgs(['--smoke-only', '--tarball-dir', 'packed']), {
      action: 'smoke',
      dryRun: false,
      yes: false,
      tarballDir: 'packed',
    });
    assert.throws(
      () => parseReleaseArgs(['--tarball-dir', 'packed']),
      /--tarball-dir only applies/u,
    );
    assert.throws(() => parseReleaseArgs(['--tarball', 'x.tgz']), /Unknown option: --tarball/u);
  });

  test('Release args: CI commands stage, rehearse and publish the GitHub Release from a folder', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--stage', '--tarball-dir', 'release']), {
      action: 'stage',
      dryRun: false,
      yes: false,
      tarballDir: 'release',
    });
    assert.deepStrictEqual(parseReleaseArgs(['--rehearse', '--tarball-dir', 'packed']), {
      action: 'rehearse',
      dryRun: false,
      yes: false,
      tarballDir: 'packed',
    });
    assert.deepStrictEqual(
      parseReleaseArgs(['--github-release', 'v1.5.0', '--tarball-dir', 'release']),
      { action: 'github-release', dryRun: false, yes: false, tag: 'v1.5.0', tarballDir: 'release' },
    );
    assert.deepStrictEqual(parseReleaseArgs(['--expect-refusal', '--tarball-dir', 'packed']), {
      action: 'expect-refusal',
      dryRun: false,
      yes: false,
      tarballDir: 'packed',
    });
    assert.throws(() => parseReleaseArgs(['--expect-refusal']), /--tarball-dir expects a folder/u);
    assert.throws(() => parseReleaseArgs(['--stage']), /--tarball-dir expects a folder/u);
    assert.throws(
      () => parseReleaseArgs(['--github-release', '', '--tarball-dir', 'r']),
      /expects a tag/u,
    );
    assert.throws(() => parseReleaseArgs(['--stage', '--rehearse']), /Choose one action/u);
  });

  test('Release args: CI helpers check the tag and print release notes', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--check-tag', 'v1.5.0']), {
      action: 'check-tag',
      dryRun: false,
      yes: false,
      tag: 'v1.5.0',
    });
    assert.deepStrictEqual(parseReleaseArgs(['--release-notes', '1.5.0']), {
      action: 'release-notes',
      dryRun: false,
      yes: false,
      version: '1.5.0',
    });
    assert.throws(() => parseReleaseArgs(['--check-tag']), /--check-tag expects a tag/u);
    assert.strictEqual(parseReleaseArgs(['--release-notes', '2.0.0-rc.1']).version, '2.0.0-rc.1');
    assert.throws(() => parseReleaseArgs(['--release-notes', 'v1.5.0']), /expects a version/u);
  });

  test('Release args: rejects removed lifecycle flags instead of ignoring them', () => {
    assert.throws(
      () => parseReleaseArgs(['--unpublish-older']),
      /Unknown option: --unpublish-older/u,
    );
    assert.throws(
      () => parseReleaseArgs(['--deprecate-only']),
      /Unknown option: --deprecate-only/u,
    );
  });

  test('Release args: rejects bad values and ambiguous actions', () => {
    assert.throws(() => parseReleaseArgs(['--bump', 'huge']), /--bump expects/u);
    assert.throws(() => parseReleaseArgs(['--promote']), /--promote expects an exact version/u);
    assert.throws(
      () => parseReleaseArgs(['--promote', '<1.5.0']),
      /--promote expects an exact version/u,
    );
    assert.throws(
      () => parseReleaseArgs(['--deprecate', '<1.5.0', '--message', 'x']),
      /--deprecate expects an exact version/u,
    );
    assert.throws(() => parseReleaseArgs(['--deprecate', '1.5.0']), /--message expects/u);
    assert.throws(
      () => parseReleaseArgs(['--message', 'x']),
      /--message only applies to --deprecate/u,
    );
    assert.throws(() => parseReleaseArgs(['--promote', '1.5.0', '--smoke-only']), /one action/u);
    assert.throws(
      () => parseReleaseArgs(['--promote', '1.5.0', '--bump', 'patch']),
      /--bump only applies/u,
    );
    assert.throws(() => parseReleaseArgs(['-z']), /Unknown option: -z/u);
    assert.throws(() => parseReleaseArgs(['--dry-run=true']), /takes no value/u);
    assert.throws(() => parseReleaseArgs(['--bump']), /--bump expects/u);
    assert.throws(() => parseReleaseArgs(['status']), /Unknown option: status/u);
  });

  test('Release args: --preid only with a patch, minor or major bump, in lowercase letters', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--bump', 'major', '--preid', 'rc']), {
      action: 'prepare',
      dryRun: false,
      yes: false,
      bump: 'major',
      preid: 'rc',
    });
    assert.deepStrictEqual(parseReleaseArgs(['--ship', '--bump', 'major', '--preid', 'rc']), {
      action: 'ship',
      dryRun: false,
      yes: false,
      bump: 'major',
      preid: 'rc',
    });
    assert.strictEqual(parseReleaseArgs(['--bump', 'prerelease']).bump, 'prerelease');
    assert.strictEqual(parseReleaseArgs(['--bump', 'release']).bump, 'release');
    assert.throws(() => parseReleaseArgs(['--preid', 'rc']), /--preid only applies/u);
    assert.throws(() => parseReleaseArgs(['--bump', 'release', '--preid', 'rc']), /--preid only/u);
    assert.throws(() => parseReleaseArgs(['--bump', 'major', '--preid', 'RC1']), /lowercase/u);
  });

  test('Release args: --publish-listing retries the MCP Registry listing alone', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--publish-listing', '--dry-run']), {
      action: 'publish-listing',
      dryRun: true,
      yes: false,
    });
  });

  test('Release args: --with-listing opts in to the MCP Registry, only for --promote or --ship', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--promote', '3.0.0', '--with-listing']), {
      action: 'promote',
      dryRun: false,
      yes: false,
      version: '3.0.0',
      withListing: true,
    });
    assert.strictEqual(parseReleaseArgs(['--ship', '--with-listing']).withListing, true);
    assert.strictEqual(parseReleaseArgs(['--promote', '3.0.0']).withListing, undefined);
    assert.throws(
      () => parseReleaseArgs(['--with-listing']),
      /only applies to --promote or --ship/u,
    );
    assert.throws(
      () => parseReleaseArgs(['--deprecate', '1.0.0', '--message', 'x', '--with-listing']),
      /only applies to --promote or --ship/u,
    );
  });

  test('Release args: --approve takes a version (candidates included)', () => {
    assert.deepStrictEqual(parseReleaseArgs(['--approve', '3.0.0']), {
      action: 'approve',
      dryRun: false,
      yes: false,
      version: '3.0.0',
    });
    assert.strictEqual(parseReleaseArgs(['--approve', '3.0.0-rc.1']).version, '3.0.0-rc.1');
    assert.throws(() => parseReleaseArgs(['--approve', 'latest']), /--approve expects a version/u);
  });
});
