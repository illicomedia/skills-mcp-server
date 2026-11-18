import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  bumpVersion,
  checkTagMatchesVersion,
  ciTagOutputs,
  nextDistTagAfterPromotion,
  tagForVersion,
  tarballFileName,
  versionAtLeast,
} from '../../../scripts/release/versions.mjs';

describe('scripts › release › versions', () => {
  test('versionAtLeast: compares x.y.z, ignoring a pre-release suffix', () => {
    assert.strictEqual(versionAtLeast('11.5.1', '11.5.1'), true);
    assert.strictEqual(versionAtLeast('11.6.0', '11.5.1'), true);
    assert.strictEqual(versionAtLeast('12.0.0', '11.5.1'), true);
    assert.strictEqual(versionAtLeast('11.5.0', '11.5.1'), false);
    assert.strictEqual(versionAtLeast('10.9.9', '11.5.1'), false);
    assert.strictEqual(versionAtLeast('11.5.1-pre.1', '11.5.1'), true);
  });

  test('tarballFileName and ciTagOutputs: names and step outputs CI relies on', () => {
    assert.strictEqual(
      tarballFileName('@illicomedia/skills-mcp-server', '2.0.2'),
      'illicomedia-skills-mcp-server-2.0.2.tgz',
    );
    assert.strictEqual(tarballFileName('plain', '1.0.0'), 'plain-1.0.0.tgz');
    const pkg = { name: '@illicomedia/skills-mcp-server', version: '2.0.2' };
    assert.strictEqual(
      ciTagOutputs('v2.0.2', pkg),
      'ref=refs/tags/v2.0.2\nname=@illicomedia/skills-mcp-server\nversion=2.0.2\n',
    );
    assert.throws(() => ciTagOutputs('v2.0.3', pkg), /does not match/u);
  });

  test('Tags: CI publishes only when the tag is exactly v<package version>', () => {
    assert.strictEqual(tagForVersion('1.5.0'), 'v1.5.0');
    assert.strictEqual(checkTagMatchesVersion('v1.5.0', '1.5.0'), 'v1.5.0');
    assert.strictEqual(checkTagMatchesVersion('refs/tags/v1.5.0', '1.5.0'), 'v1.5.0');
    assert.throws(() => checkTagMatchesVersion('v1.5.1', '1.5.0'), /does not match/u);
    assert.throws(() => checkTagMatchesVersion('main', '1.5.0'), /does not match/u);
  });

  test('bumpVersion: follows semantic versioning', () => {
    assert.strictEqual(bumpVersion('1.4.1', 'patch'), '1.4.2');
    assert.strictEqual(bumpVersion('1.4.1', 'minor'), '1.5.0');
    assert.strictEqual(bumpVersion('1.4.1', 'major'), '2.0.0');
    assert.throws(() => bumpVersion('1.4', 'patch'), /Cannot parse/u);
  });

  test('nextDistTagAfterPromotion: next is dropped only when it points at the promoted version', () => {
    assert.strictEqual(
      nextDistTagAfterPromotion({ latest: '1.4.1', next: '1.5.0' }, '1.5.0'),
      true,
    );
    assert.strictEqual(
      nextDistTagAfterPromotion({ latest: '1.5.0', next: '1.6.0' }, '1.4.1'),
      false,
    );
    assert.strictEqual(nextDistTagAfterPromotion({ latest: '1.5.0' }, '1.4.1'), false);
  });

  test('bumpVersion: release candidates, the next candidate, then the final version', () => {
    assert.strictEqual(bumpVersion('2.0.2', 'major', 'rc'), '3.0.0-rc.0');
    assert.strictEqual(bumpVersion('2.0.2', 'minor', 'rc'), '2.1.0-rc.0');
    assert.strictEqual(bumpVersion('2.0.2', 'patch', 'beta'), '2.0.3-beta.0');
    assert.strictEqual(bumpVersion('3.0.0-rc.0', 'prerelease'), '3.0.0-rc.1');
    assert.strictEqual(bumpVersion('3.0.0-rc.9', 'prerelease'), '3.0.0-rc.10');
    assert.strictEqual(bumpVersion('3.0.0-rc.1', 'release'), '3.0.0');
    assert.throws(() => bumpVersion('3.0.0-rc.1', 'major'), /is a release candidate/u);
    assert.throws(() => bumpVersion('2.0.2', 'prerelease'), /not a release candidate/u);
    assert.throws(() => bumpVersion('2.0.2', 'release'), /not a release candidate/u);
    assert.throws(() => bumpVersion('3.0.0-weird', 'release'), /Cannot parse/u);
  });
});
