import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { createAuditContext } from '../../dist/audit/context.js';
import { buildRecommendations } from '../../dist/audit/recommendations.js';
import type { AuditCheckResult } from '../../dist/audit/types.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';

describe('audit › recommendations', () => {
  const { project } = suiteProjects('fqa-advice-');

  const check = (name: string, passed: boolean): AuditCheckResult => ({
    category: 'governance',
    name,
    passed,
    severity: 'warning',
    details: '',
  });

  test('a failed check gets its advice; a passed or absent one gets none', () => {
    const ctx = createAuditContext(project());
    assert.deepEqual(buildRecommendations(ctx, []), []);
    assert.deepEqual(buildRecommendations(ctx, [check('LICENSE file present', true)]), []);
    assert.deepEqual(buildRecommendations(ctx, [check('LICENSE file present', false)]), [
      'Add a LICENSE or COPYING file in project root declaring usage and distribution terms.',
    ]);
  });

  test('advice follows the table order, whatever the order of the results', () => {
    const ctx = createAuditContext(project());
    const advice = buildRecommendations(ctx, [
      check('LICENSE file present', false),
      check('AGENTS.md present', false),
    ]);
    assert.equal(advice.length, 2);
    assert.match(advice[0], /AGENTS\.md/u);
    assert.match(advice[1], /LICENSE/u);
  });

  test('one advice answers either name of a check, worded for the project', () => {
    const cli = createAuditContext(project());
    const site = createAuditContext(project('index.html'));
    for (const name of ['security.txt present', 'SECURITY.md present']) {
      assert.match(buildRecommendations(cli, [check(name, false)])[0], /SECURITY\.md/u);
      assert.match(buildRecommendations(site, [check(name, false)])[0], /security\.txt/u);
    }
  });
});
