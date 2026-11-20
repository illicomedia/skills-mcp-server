import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { REPO_ROOT } from '../helpers/paths.ts';

/** The .gitattributes rules that keep the data files under src/ at LF on every platform. */
const LF_RULES = [
  'src/**/*.json text eol=lf',
  'src/**/*.md text eol=lf',
  'src/**/*.pem text eol=lf',
  'src/**/*.sha3-512 text eol=lf',
] as const;

/** Every file under src/ that is not TypeScript: the data the server reads at run time. */
function dataFiles(): string[] {
  const src = path.join(REPO_ROOT, 'src');
  return fs
    .readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => fs.statSync(path.join(src, file)).isFile() && !file.endsWith('.ts'))
    .map((file) => path.join(src, file));
}

describe('ci › data-files', () => {
  test('.gitattributes keeps every data file under src/ at LF: a CRLF checkout breaks the pins', () => {
    const rules = fs.readFileSync(path.join(REPO_ROOT, '.gitattributes'), 'utf8').split('\n');
    for (const rule of LF_RULES) {
      assert.ok(rules.includes(rule), rule);
    }
    const covered = new Set(LF_RULES.map((rule) => path.extname(rule.split(' ')[0])));
    const files = dataFiles();
    assert.ok(files.length > 0);
    for (const file of files) {
      assert.ok(covered.has(path.extname(file)), `no LF rule covers ${file}`);
    }
  });

  test('no data file under src/ holds a carriage return', () => {
    for (const file of dataFiles()) {
      assert.equal(fs.readFileSync(file).includes('\r'), false, file);
    }
  });
});
