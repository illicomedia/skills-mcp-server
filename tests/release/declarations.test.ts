import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { REPO_ROOT } from '../helpers/paths.ts';
import { sortedText } from '../helpers/sort.ts';

// The scripts are JavaScript with a hand-written .d.mts beside each module the tests import: a
// runtime export missing from it is an export the type check knows nothing about (B12).
const RUNTIME_EXPORT =
  /^export (?:async )?(?:function\*? ?|const |let |class )(?<name>[A-Za-z_$][\w$]*)/gmu;
const LIST_EXPORT = /^export \{(?<names>[^}]+)\}/gmu;
const DECLARED =
  /^export (?:declare )?(?:function|const|let|class|interface|type) (?<name>[A-Za-z_$][\w$]*)/gmu;

function runtimeExports(source: string): string[] {
  const names = [...source.matchAll(RUNTIME_EXPORT)].map((m) => m.groups?.name ?? '');
  for (const m of source.matchAll(LIST_EXPORT)) {
    names.push(
      ...(m.groups?.names ?? '').split(',').map(
        (n) =>
          n
            .trim()
            .split(/\s+as\s+/u)
            .pop() ?? '',
      ),
    );
  }
  return sortedText(names.filter(Boolean));
}

/** Every .d.mts under scripts/, recursively, with the module it declares. */
function declarationPairs(): [string, string][] {
  return fs
    .readdirSync(path.join(REPO_ROOT, 'scripts'), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.d.mts'))
    .map((file) => {
      const declaration = path.join('scripts', file);
      return [declaration.replace(/\.d\.mts$/u, '.mjs'), declaration];
    });
}

describe('release › declarations', () => {
  test('every script module with a .d.mts declares each of its runtime exports', () => {
    const pairs = declarationPairs();
    assert.ok(pairs.length > 5, 'the scripts have declaration files');
    const gaps = pairs.flatMap(([module, declaration]) => {
      const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      const declared = new Set(
        [...read(declaration).matchAll(DECLARED)].map((m) => m.groups?.name),
      );
      const missing = runtimeExports(read(module)).filter((name) => !declared.has(name));
      return missing.length > 0 ? [`${declaration} lacks: ${missing.join(', ')}`] : [];
    });
    assert.deepEqual(gaps, []);
  });
});
