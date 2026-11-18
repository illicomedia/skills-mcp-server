import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { applySettings, planSettings } from '../../../scripts/github-settings/flow.mjs';
import { readState } from '../../../scripts/github-settings/state.mjs';
import { DECLARED, ENV, REPO, USER_ID } from '../../helpers/fake-github.ts';

describe('scripts › github-settings › state', () => {
  test('Sparse GitHub answers (missing fields) are read as "not configured", errors without details', async () => {
    const answers: Record<string, { status: number; data: unknown }> = {
      [`${REPO}/rulesets?includes_parents=false`]: { status: 200, data: [] },
      '/users/illicomedia': { status: 200, data: { id: USER_ID } },
      [ENV]: { status: 200, data: { protection_rules: [{ type: 'required_reviewers' }] } },
      [`${ENV}/deployment-branch-policies`]: { status: 200, data: {} },
      [`${REPO}/actions/permissions`]: { status: 200, data: { allowed_actions: 'selected' } },
      [`${REPO}/actions/permissions/selected-actions`]: { status: 200, data: {} },
      [`${REPO}/actions/permissions/workflow`]: { status: 200, data: {} },
      [`${REPO}/actions/permissions/fork-pr-contributor-approval`]: { status: 200, data: {} },
      [`${REPO}/private-vulnerability-reporting`]: { status: 200, data: { enabled: false } },
      [`${REPO}/vulnerability-alerts`]: { status: 404, data: null },
      [`${REPO}/automated-security-fixes`]: { status: 200, data: { enabled: false } },
      [`${REPO}/topics`]: { status: 200, data: {} },
      [`${REPO}/keys`]: { status: 200, data: [] },
      [REPO]: { status: 200, data: {} },
    };
    const ctx = {
      api: async (method: string, url: string) =>
        method === 'GET'
          ? (answers[url] ?? { status: 404, data: null })
          : { status: 500, data: null },
      interactive: false,
      confirm: async () => true,
      print: () => undefined,
      log: () => undefined,
      ok: () => undefined,
      warn: () => undefined,
    };
    const state = await readState(ctx, DECLARED);
    assert.deepStrictEqual(state.environment, {
      reviewers: [],
      preventSelfReview: false,
      adminsBypass: undefined,
      customPolicies: false,
      policies: [],
    });
    assert.strictEqual(state.security.secretScanning, false);
    assert.ok(
      planSettings(DECLARED, state).changes.some((c) => c.summary === 'list the allowed actions'),
    );
    await assert.rejects(applySettings(ctx, DECLARED, { yes: true }), /failed: 500$/u);

    const reviewersWithoutLogin: Record<string, { status: number; data: unknown }> = {
      ...answers,
      [ENV]: {
        status: 200,
        data: { protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User' }] }] },
      },
    };
    const odd = { ...ctx, api: async (_m: string, url: string) => reviewersWithoutLogin[url] };
    assert.deepStrictEqual((await readState(odd, DECLARED)).environment.reviewers, [undefined]);

    const bareEnvironment: Record<string, { status: number; data: unknown }> = {
      ...answers,
      [ENV]: { status: 200, data: {} },
    };
    const bare = { ...ctx, api: async (_m: string, url: string) => bareEnvironment[url] };
    assert.deepStrictEqual((await readState(bare, DECLARED)).environment.reviewers, []);

    const envError = {
      ...ctx,
      api: async (_m: string, url: string) =>
        url === ENV ? { status: 503, data: null } : answers[url],
    };
    await assert.rejects(readState(envError, DECLARED), /npm-publish answered 503: no details/u);
  });
});
