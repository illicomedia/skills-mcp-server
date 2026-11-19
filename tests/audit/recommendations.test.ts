import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import type { AuditCheck, CheckId } from '../../dist/audit/checks.js';
import { createAuditContext } from '../../dist/audit/context.js';
import { buildRecommendations } from '../../dist/audit/recommendations.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';

describe('audit › recommendations', () => {
  const { project } = suiteProjects('fqa-advice-');

  const check = (id: CheckId, passed: boolean, name: string = id): AuditCheck => ({
    id,
    result: { category: 'governance', name, passed, severity: 'warning', details: '' },
  });

  test('a failed check gets its advice; a passed or absent one gets none', () => {
    const ctx = createAuditContext(project());
    assert.deepEqual(buildRecommendations(ctx, []), []);
    assert.deepEqual(buildRecommendations(ctx, [check('license', true)]), []);
    assert.deepEqual(buildRecommendations(ctx, [check('license', false)]), [
      'Add a LICENSE or COPYING file in project root declaring usage and distribution terms.',
    ]);
  });

  test('advice follows the table order, whatever the order of the results', () => {
    const ctx = createAuditContext(project());
    const advice = buildRecommendations(ctx, [check('license', false), check('agents-md', false)]);
    assert.equal(advice.length, 2);
    assert.match(advice[0], /AGENTS\.md/u);
    assert.match(advice[1], /LICENSE/u);
  });

  test('advice finds its check by id: the display name plays no part', () => {
    const ctx = createAuditContext(project());
    assert.equal(buildRecommendations(ctx, [check('license', false, 'reworded')]).length, 1);
    assert.deepEqual(
      buildRecommendations(ctx, [check('env-ignored', false, 'LICENSE file present')]),
      ['Add .env to .gitignore so local secrets and environment files are not committed.'],
    );
  });

  test('the disclosure advice is worded for the project, whichever name its check has', () => {
    const cli = createAuditContext(project());
    const site = createAuditContext(project('index.html'));
    for (const name of ['security.txt present', 'SECURITY.md present']) {
      const failed = check('disclosure-policy', false, name);
      assert.match(buildRecommendations(cli, [failed])[0], /SECURITY\.md/u);
      assert.match(buildRecommendations(site, [failed])[0], /security\.txt/u);
    }
  });

  test('qa-gates and CI advice follow the detected stack and forge', () => {
    const base = createAuditContext(project());
    const withStack = (
      flags: Partial<typeof base.stack>,
      forge: typeof base.detectedForge = 'unknown',
    ) => ({
      ...base,
      detectedForge: forge,
      stack: {
        ...base.stack,
        isNode: false,
        isRust: false,
        isGo: false,
        isPython: false,
        isJava: false,
        isPhp: false,
        isCpp: false,
        isBash: false,
        isOfflineCliProject: false,
        ...flags,
      },
    });
    const failed = [check('qa-gates', false), check('ci-workflow', false)];

    assert.match(buildRecommendations(withStack({ isGo: true }), failed)[0], /golangci-lint/u);
    assert.match(buildRecommendations(withStack({ isPython: true }), failed)[0], /ruff\/flake8/u);
    assert.match(buildRecommendations(withStack({ isJava: true }), failed)[0], /checkstyle/u);
    assert.match(buildRecommendations(withStack({ isCpp: true }), failed)[0], /CMakeLists/u);
    assert.match(buildRecommendations(withStack({ isBash: true }), failed)[0], /ShellCheck/u);
    assert.match(buildRecommendations(withStack({ isPhp: true }), failed)[0], /phpcs/u);
    assert.match(buildRecommendations(withStack({ isRust: true }), failed)[0], /clippy/u);
    assert.match(buildRecommendations(withStack({ isNode: true }), failed)[0], /qa:starter/u);

    assert.match(
      buildRecommendations(withStack({}, 'gitlab'), [check('ci-workflow', false)])[0],
      /GitLab CI/u,
    );
    assert.match(
      buildRecommendations(withStack({ isOfflineCliProject: true }), [
        check('ci-workflow', false),
      ])[0],
      /canonical local QA runner/u,
    );

    const blocker: AuditCheck = {
      id: 'key-hygiene',
      result: {
        category: 'security',
        name: 'key',
        passed: false,
        severity: 'blocker',
        details: '',
      },
    };
    const warning: AuditCheck = {
      id: 'key-hygiene',
      result: {
        category: 'security',
        name: 'key',
        passed: false,
        severity: 'warning',
        details: '',
      },
    };
    assert.match(buildRecommendations(base, [blocker])[0], /Remove unignored private key/u);
    assert.match(buildRecommendations(base, [warning])[0], /Add pattern rules/u);

    // Default fallback when no language flag is set.
    assert.match(
      buildRecommendations(withStack({}), [check('qa-gates', false)])[0],
      /canonical local QA runner \(scripts\/qa\.sh or Makefile\)/u,
    );
    assert.match(
      buildRecommendations(withStack({}), [check('ci-workflow', false)])[0],
      /\.github\/workflows\/ci\.yml/u,
    );
    assert.match(
      buildRecommendations(withStack({ hasManifest: true }), [check('lockfile', false)])[0],
      /Commit a dependency lockfile/u,
    );
    assert.deepEqual(
      buildRecommendations(withStack({ hasManifest: false }), [check('lockfile', false)]),
      [],
    );
    assert.match(
      buildRecommendations(withStack({}, 'forgejo'), [check('ci-workflow', false)])[0],
      /Forgejo/u,
    );
    assert.match(
      buildRecommendations(withStack({}, 'bitbucket'), [check('ci-workflow', false)])[0],
      /Bitbucket/u,
    );
    assert.match(
      buildRecommendations(withStack({}, 'azure'), [check('ci-workflow', false)])[0],
      /Azure/u,
    );
  });
});
