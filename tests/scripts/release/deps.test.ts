import assert from 'node:assert/strict';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  dependencyProblem,
  describeUpdates,
  manifestChanges,
} from '../../../scripts/release/deps.mjs';
import { fakeWorld, PKG_DIR } from '../../helpers/release-world.ts';

const repoFile = (name: string): string => path.join(PKG_DIR, name);

describe('scripts › release › deps', () => {
  test('nothing due: no problem; pnpm ran on a throwaway copy, which is removed', () => {
    const { ctx, calls, removed, files } = fakeWorld();
    const before = new Map(files);
    assert.equal(dependencyProblem(ctx), null);
    const update = calls.find((call) => call.startsWith('pnpm update')) ?? 'no pnpm update';
    assert.match(update, /^pnpm update --latest --lockfile-only @\/tmp\//u);
    assert.equal(update.includes(`@${PKG_DIR}`), false, 'never in the repository');
    assert.ok(calls.includes(`copy ${repoFile('package.json')} ${removed[0]}/package.json`));
    assert.ok(calls.includes(`copy ${repoFile('pnpm-lock.yaml')} ${removed[0]}/pnpm-lock.yaml`));
    assert.equal(removed.length, 1);
    for (const [file, text] of before) {
      assert.equal(files.get(file), text, `${file} unchanged`);
    }
  });

  test('a direct dependency due: named with its move, and what to run', () => {
    const { ctx } = fakeWorld({ dependencies: 'direct' });
    assert.equal(
      dependencyProblem(ctx),
      'Dependencies are not at the newest versions pnpm allows:\n    knip 6.48.0 -> 6.49.0\n  Run pnpm update --latest, review the lockfile, run the gates, commit.',
    );
  });

  test('an indirect dependency due: the lockfile alone moved', () => {
    const { ctx } = fakeWorld({ dependencies: 'indirect' });
    assert.match(dependencyProblem(ctx) ?? '', /\(indirect dependencies in pnpm-lock\.yaml\)/u);
  });

  test('a check that cannot run is a problem, never a pass: offline, a timeout, no lockfile', () => {
    const offline = fakeWorld({ dependencies: 'offline' });
    assert.match(
      dependencyProblem(offline.ctx) ?? '',
      /^Could not check the dependencies with pnpm: .*ENOTFOUND registry\.npmjs\.org/su,
    );
    assert.equal(offline.removed.length, 1, 'the copy is removed after a failure too');
    const slow = fakeWorld({ dependencies: 'timeout' });
    assert.match(dependencyProblem(slow.ctx) ?? '', /did not finish within 120 s/u);
    const noLockfile = fakeWorld();
    noLockfile.files.delete(repoFile('pnpm-lock.yaml'));
    assert.match(
      dependencyProblem(noLockfile.ctx) ?? '',
      /^Could not check the dependencies with pnpm: package\.json and pnpm-lock\.yaml are both needed: run pnpm install$/u,
    );
  });

  test('manifestChanges lists every dependency field, and describeUpdates sees any change', () => {
    const before = JSON.stringify({
      dependencies: { a: '1.0.0' },
      devDependencies: { b: '2.0.0' },
      optionalDependencies: { c: '3.0.0' },
    });
    const after = JSON.stringify({
      dependencies: { a: '1.0.1' },
      devDependencies: { b: '2.0.0' },
      optionalDependencies: { c: '3.1.0' },
    });
    assert.deepEqual(manifestChanges(before, after), ['a 1.0.0 -> 1.0.1', 'c 3.0.0 -> 3.1.0']);
    const same = { manifest: before, lockfile: 'x' };
    assert.equal(describeUpdates(same, { ...same }), null);
  });
});
