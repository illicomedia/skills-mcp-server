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
});
