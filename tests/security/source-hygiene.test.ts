import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test, { describe } from 'node:test';
import { REPO_ROOT } from '../helpers/paths.ts';

describe('security › source-hygiene', () => {
  /**
   * Invisible and bidirectional characters make code read differently from how it runs
   * ("Trojan Source", CVE-2021-42574). Sources must spell them as escapes (backslash-u and the code point).
   */
  const FORBIDDEN = new Map<number, string>([
    [0x00_00, 'NUL'],
    [0x00_a0, 'no-break space'],
    [0x20_0b, 'zero-width space'],
    [0x20_0c, 'zero-width non-joiner'],
    [0x20_0d, 'zero-width joiner'],
    [0x20_0e, 'left-to-right mark'],
    [0x20_0f, 'right-to-left mark'],
    [0x20_2a, 'left-to-right embedding'],
    [0x20_2b, 'right-to-left embedding'],
    [0x20_2c, 'pop directional formatting'],
    [0x20_2d, 'left-to-right override'],
    [0x20_2e, 'right-to-left override'],
    [0x20_66, 'left-to-right isolate'],
    [0x20_67, 'right-to-left isolate'],
    [0x20_68, 'first strong isolate'],
    [0x20_69, 'pop directional isolate'],
    [0xfe_ff, 'byte order mark'],
  ]);

  function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === 'fixtures' ? [] : sourceFiles(full);
      }
      return /\.(ts|mts|mjs|js|json)$/.test(entry.name) ? [full] : [];
    });
  }

  test('sources contain no invisible or bidirectional characters', () => {
    const files = ['src', 'tests', 'scripts'].flatMap((dir) =>
      sourceFiles(path.join(REPO_ROOT, dir)),
    );
    assert.ok(files.length > 20);
    const found: string[] = [];
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        for (const char of line) {
          const name = FORBIDDEN.get(char.codePointAt(0) as number);
          if (name) {
            found.push(`${file}:${index + 1} ${name}`);
          }
        }
      });
    }
    assert.deepEqual(found, []);
  });

  test('tests never resolve a path from the folder they are started from', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(path.join(REPO_ROOT, 'tests'))) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        const fromCwd =
          /path\.resolve\(\s*'(?!\/)/.test(line) ||
          /path\.resolve\(\s*\)/.test(line) ||
          /(readFileSync|readdirSync|existsSync|statSync|sourceFiles)\(\s*'(?!\/)[^']*'\s*[,)]/.test(
            line,
          );
        if (fromCwd) {
          offenders.push(`${file}:${index + 1}`);
        }
      });
    }
    assert.deepEqual(offenders, [], 'use REPO_ROOT or distFile() from tests/helpers/paths.ts');
  });
});
