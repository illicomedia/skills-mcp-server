import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import test, { describe } from 'node:test';
import { ProjectRoot } from '../../dist/security/path-guard.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';

describe('security › path-guard-project-root', () => {
  const { root, project } = suiteProjects('fqa-project-root-');

  test('only a validated project folder becomes a ProjectRoot, under its canonical path', () => {
    assert.throws(
      () => new ProjectRoot('', 'op'),
      /\[op\] project_path must be a non-empty string/u,
    );
    // The filesystem root of this platform: / on POSIX, the drive root on Windows.
    assert.throws(
      () => new ProjectRoot(path.parse(process.cwd()).root, 'op'),
      /Security restriction/u,
    );
    const file = path.join(project('a.txt'), 'a.txt');
    assert.throws(() => new ProjectRoot(file, 'op'), /not a directory/u);

    const real = project();
    const link = path.join(root, `link-${path.basename(real)}`);
    fs.symlinkSync(real, link);
    assert.equal(new ProjectRoot(link, 'op').path, fs.realpathSync(real));
    assert.equal(
      new ProjectRoot(real, 'op').join('a', 'b.txt'),
      path.join(fs.realpathSync(real), 'a', 'b.txt'),
    );
  });

  test('writes land inside the project: folders, text, copies, moves, removals', () => {
    const dir = new ProjectRoot(project(), 'op');
    dir.makeDir(dir.join('one', 'two'));
    dir.writeText(dir.join('one', 'two', 'f.txt'), 'text');
    dir.copyDir(dir.join('one'), dir.join('copy'));
    assert.equal(fs.readFileSync(dir.join('copy', 'two', 'f.txt'), 'utf8'), 'text');
    dir.rename(dir.join('copy'), dir.join('moved'));
    assert.equal(fs.existsSync(dir.join('copy')), false);
    dir.remove(dir.join('moved'));
    assert.equal(fs.existsSync(dir.join('moved')), false);
    dir.checkWriteTarget(dir.join('one', 'new.txt'));
  });

  test('a target outside the project, or reached through a symlink that leaves it, throws first', () => {
    const dir = new ProjectRoot(project(), 'op');
    const outside = project('secret.txt');
    assert.throws(
      () => dir.writeText(path.join(dir.path, '..', 'escape.txt'), 'x'),
      /escapes project root/u,
    );
    fs.symlinkSync(outside, dir.join('out'));
    assert.throws(
      () => dir.writeText(dir.join('out', 'secret.txt'), 'x'),
      /points outside project root/u,
    );
    assert.throws(
      () => dir.checkWriteTarget(dir.join('out', 'new.txt')),
      /points outside project root/u,
    );
    assert.equal(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), '');
  });

  test('unlink removes a link inside the project, never what it points to', () => {
    const dir = new ProjectRoot(project('kept/'), 'op');
    fs.symlinkSync(dir.join('kept'), dir.join('alias'));
    dir.unlink(dir.join('alias'));
    assert.equal(fs.existsSync(dir.join('alias')), false);
    assert.equal(fs.existsSync(dir.join('kept')), true);
  });
});
