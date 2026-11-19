import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { createAuditContext } from '../../dist/audit/context.js';
import { gitignoreRules, isIgnored } from '../../dist/audit/gitignore.js';
import { withTempDir } from '../helpers/mcp-fixture.ts';

// The parsed rules themselves; the differential tests against git check the decisions.
function rulesOf(gitignore: string) {
  let rules: ReturnType<typeof gitignoreRules> = [];
  withTempDir('fqa-gitignore-rules-', (dir) => {
    fs.writeFileSync(path.join(dir, '.gitignore'), gitignore);
    rules = gitignoreRules(createAuditContext(dir));
  });
  return rules;
}

describe('audit › gitignore-rules', () => {
  test('no .gitignore anywhere: no rules, and parent lookup yields an empty file', () => {
    withTempDir('fqa-gitignore-none-', (dir) => {
      assert.deepEqual(gitignoreRules(createAuditContext(dir)), []);
    });
  });

  test('a repeated line is kept once: the work is bounded, the decision unchanged', () => {
    const repeated = rulesOf(`${'.env\n'.repeat(10_000)}!.env\n.env\n`);
    assert.equal(repeated.length, 2, 'one rule per distinct line');
    assert.equal(isIgnored(repeated, '.env'), true, 'the last ".env" still wins over "!.env"');
    assert.equal(isIgnored(rulesOf('.env\n!.env\n'), '.env'), false);
  });

  test('rules come last first; blank lines and comments are not rules', () => {
    const rules = rulesOf('# secrets\n\n.env\n!.env.example\n');
    assert.deepEqual(
      rules.map(({ negated }) => negated),
      [true, false],
    );
  });

  test('a rule that applies to nothing is left out: "/" alone, "**/" alone', () => {
    assert.equal(rulesOf('/\n**/\n/**/\n').length, 0);
  });

  test('name and path globs: "?", "*", "**" and "**/" match as git does', () => {
    const nameRules = rulesOf('f?o\n*.log\n');
    assert.equal(isIgnored(nameRules, 'foo'), true);
    assert.equal(isIgnored(nameRules, 'fao'), true);
    assert.equal(isIgnored(nameRules, 'fooo'), false);
    assert.equal(isIgnored(nameRules, 'debug.log'), true);

    // Leading "**/" is stripped to a name rule; mid-path "**/" / trailing "**" stay path globs.
    const pathRules = rulesOf('a?/b\nsrc/*/out\ndir/**/deep.txt\nbuild/**\n');
    assert.equal(isIgnored(pathRules, 'a/b'), false);
    assert.equal(isIgnored(pathRules, 'abc/b'), false);
    assert.equal(isIgnored(pathRules, 'ax/b'), true);
    assert.equal(isIgnored(pathRules, 'src/a/out'), true);
    assert.equal(isIgnored(pathRules, 'src/a/b/out'), false);
    assert.equal(isIgnored(pathRules, 'dir/deep.txt'), true);
    assert.equal(isIgnored(pathRules, 'dir/x/y/deep.txt'), true);
    assert.equal(isIgnored(pathRules, 'build/out/file'), true);

    // Negated name globs use case-insensitive matching (git may run with core.ignorecase).
    const negated = rulesOf('*.log\n!Debug.LOG\n');
    assert.equal(isIgnored(negated, 'Debug.LOG'), false);
    assert.equal(isIgnored(negated, 'other.log'), true);

    // Folder-only path rules and fail-closed character classes.
    const folderPath = rulesOf('src/tmp/\n');
    assert.equal(isIgnored(folderPath, 'src/tmp/file.txt'), true);
    assert.equal(isIgnored(folderPath, 'src/other/file.txt'), false);

    const bracket = rulesOf('*.[cC]\nfile\\name\n');
    assert.equal(isIgnored(bracket, 'x.c'), false);
    // A negation that cannot be evaluated restores the path (fail closed).
    assert.equal(isIgnored(rulesOf('secret\n!sec[r]et\n'), 'secret'), false);

    // Anchored rules from a parent .gitignore are dropped.
    withTempDir('fqa-gitignore-parent-', (dir) => {
      const parent = path.join(dir, 'parent');
      const child = path.join(parent, 'child');
      fs.mkdirSync(child, { recursive: true });
      fs.writeFileSync(path.join(parent, '.gitignore'), '/anchored\n');
      assert.equal(gitignoreRules(createAuditContext(child)).length, 0);
    });
  });
});
