import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { sortedText } from '../helpers/sort.ts';

describe('security › capabilities', () => {
  /**
   * The capabilities the README and SECURITY.md declare, checked on the built package that ships
   * (dist/), the code supply-chain scanners such as Socket analyse.
   */

  const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');

  function shippedCode(): Array<{ file: string; code: string }> {
    return fs
      .readdirSync(DIST, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.js'))
      .map((file) => ({ file, code: fs.readFileSync(path.join(DIST, file), 'utf8') }));
  }

  // Environment variables only: the tools do read the local machine (project files, the license
  // file, the working directory, the home folder), always through the path guard (test below).
  test('Capabilities: reads no environment variable (process.env)', () => {
    const reads = shippedCode().flatMap(({ file, code }) =>
      [...code.matchAll(/process\.env\b(?:\.[A-Za-z_][A-Za-z0-9_]*)?/gu)].map(
        (m) => `${file}: ${m[0]}`,
      ),
    );
    assert.deepStrictEqual(reads, []);
  });

  test('Capabilities: no network, no child processes, no dynamic code', () => {
    const forbidden =
      /from 'node:(?:http|https|net|tls|dgram|dns|child_process|worker_threads|vm)'|\bfetch\(|\beval\(|new Function\(|\brequire\(/u;
    const offenders = shippedCode()
      .filter(({ code }) => forbidden.test(code))
      .map(({ file }) => file);
    assert.deepStrictEqual(offenders, []);
  });

  test('Capabilities: the only URLs shipped are the declared links shown to people, never fetched', () => {
    const urls = new Set(
      shippedCode().flatMap(({ code }) =>
        [...code.matchAll(/https?:\/\/[^\s'"`)<>\\]+/gu)].map((m) => m[0].replace(/[.,]$/u, '')),
      ),
    );
    assert.deepStrictEqual(sortedText(urls), [
      'https://www.illicomedia.com/qa-skills/',
      'https://www.illicomedia.com/qa-skills/pricing',
      'https://www.illicomedia.com/qa-skills/skills',
      'https://www.illicomedia.com/schemas/qa-license-v1.schema.json',
      'https://www.illicomedia.com/schemas/qa-license-v2.schema.json',
    ]);
  });

  test('Capabilities: only the path guard touches the disk (one audited module)', () => {
    const importers = shippedCode()
      .filter(({ code }) => /from 'node:fs'|from "node:fs"|require\(['"]node:fs['"]\)/u.test(code))
      .map(({ file }) => file);
    assert.deepStrictEqual(importers, [path.join('security', 'path-guard.js')]);
  });
});
