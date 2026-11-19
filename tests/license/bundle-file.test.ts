import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { bundledPath, readBundledText } from '../../dist/license/bundle-file.js';

describe('license › bundle-file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-bundle-'));
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('bundledPath: refuses path escape', () => {
    assert.throws(() => bundledPath(dir, '../escape.txt'), /bundled path escapes/u);
    assert.throws(() => bundledPath(dir, '..'), /bundled path escapes/u);
  });

  test('readBundledText: reads UTF-8 and normalizes CRLF', () => {
    const file = path.join(dir, 'note.md');
    fs.writeFileSync(file, 'hello\r\nworld\r\n');
    assert.equal(readBundledText(dir, 'note.md'), 'hello\nworld\n');
    assert.equal(bundledPath(dir, 'note.md'), file);
  });
});
