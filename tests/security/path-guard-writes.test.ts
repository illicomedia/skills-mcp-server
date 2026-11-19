import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { ProjectRoot, validateSafeProjectPath } from '../../dist/security/path-guard.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';

describe('security › path-guard-writes', () => {
  /** ProjectRoot is the only public write API (decision D17 helpers stay module-private). */

  function sandbox(run: (dir: ProjectRoot, outside: string) => void): void {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-guard-'));
    const root = path.join(base, 'project');
    const outside = path.join(base, 'outside');
    fs.mkdirSync(root);
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'keep me');
    try {
      run(new ProjectRoot(root, 'op'), outside);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  }

  test('Guarded writes: inside the project root they work', () => {
    sandbox((dir) => {
      const skill = dir.join('.agents', 'skills', 'qa-core');
      dir.makeDir(skill);
      dir.writeText(path.join(skill, 'SKILL.md'), '# rules');
      dir.copyDir(skill, dir.join('.agents', 'copy'));
      dir.rename(dir.join('.agents', 'copy'), dir.join('.agents', 'moved'));
      assert.strictEqual(
        fs.readFileSync(dir.join('.agents', 'moved', 'SKILL.md'), 'utf8'),
        '# rules',
      );
      dir.remove(dir.join('.agents', 'moved'));
      assert.strictEqual(fs.existsSync(dir.join('.agents', 'moved')), false);
    });
  });

  test('Guarded writes: every helper refuses a target outside the project root', () => {
    sandbox((dir, outside) => {
      const outsidePath = path.join(dir.path, '..', 'outside', 'x');
      assert.throws(() => dir.makeDir(outsidePath), /escapes project root/u);
      assert.throws(() => dir.writeText(outsidePath, 'x'), /escapes project root/u);
      assert.throws(() => dir.remove(outsidePath), /not inside project root/u);
      assert.throws(() => dir.unlink(outsidePath), /not inside project root/u);
      assert.throws(() => dir.rename(dir.join('a'), outsidePath), /not inside project root/u);
      assert.throws(() => dir.rename(outsidePath, dir.join('a')), /not inside project root/u);
      assert.throws(() => dir.copyDir(outside, outsidePath), /not inside project root/u);
      assert.throws(
        () => dir.remove(dir.path),
        /not inside project root/u,
        'never the root itself',
      );
      assert.strictEqual(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'keep me');
    });
  });

  test('Guarded writes: a symlinked folder leading outside cannot be written through', () => {
    sandbox((dir, outside) => {
      fs.symlinkSync(outside, dir.join('link'));
      assert.throws(
        () => dir.writeText(dir.join('link', 'secret.txt'), 'overwritten'),
        /points outside project root/u,
      );
      assert.throws(() => dir.remove(dir.join('link', 'secret.txt')), /points outside/u);
      assert.strictEqual(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'keep me');
    });
  });

  test('Guarded writes: removing or moving a symlink never touches what it points to', () => {
    sandbox((dir, outside) => {
      const link = dir.join('skill');
      fs.symlinkSync(outside, link);
      dir.rename(link, dir.join('archived'));
      assert.ok(fs.lstatSync(dir.join('archived')).isSymbolicLink());
      dir.remove(dir.join('archived'));
      fs.symlinkSync(outside, link);
      dir.unlink(link);
      assert.strictEqual(fs.existsSync(link), false);
      assert.strictEqual(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'keep me');
    });
  });

  const { project } = suiteProjects('fqa-guard-input-');

  test('security guard: bad input, files, and symlinks that leave the project', () => {
    assert.throws(() => validateSafeProjectPath('', 'op'), /non-empty string/u);
    assert.throws(() => validateSafeProjectPath(7 as never, 'op'), /non-empty string/u);
    const file = path.join(project('file.txt'), 'file.txt');
    assert.throws(() => validateSafeProjectPath(file, 'op'), /not a directory/u);

    const dir = new ProjectRoot(project('real/'), 'op');
    fs.symlinkSync(dir.join('real'), dir.join('inside'));
    fs.symlinkSync(project(), dir.join('outside'));
    dir.checkWriteTarget(dir.join('inside', 'x'));
    assert.throws(() => dir.checkWriteTarget(dir.join('outside', 'x')), /Security restriction/u);
  });
});
