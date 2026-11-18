import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { planSettings } from '../../../scripts/github-settings/flow.mjs';
import { readState } from '../../../scripts/github-settings/state.mjs';
import { DECLARED, fakeGitHub, USER_ID } from '../../helpers/fake-github.ts';
import { REPO_ROOT } from '../../helpers/paths.ts';

describe('scripts › github-settings › flow-plan', () => {
  test('Settings can also be switched off: features are disabled, not left as they were', () => {
    const declared = {
      ...DECLARED,
      security: {
        privateVulnerabilityReporting: false,
        vulnerabilityAlerts: true,
        automatedSecurityFixes: true,
        secretScanning: false,
        pushProtection: false,
      },
    };
    const state = {
      rulesets: [],
      reviewerIds: { illicomedia: USER_ID },
      environment: null,
      actions: { enabled: true, allowed_actions: 'all', sha_pinning_required: false },
      selectedActions: null,
      workflow: {},
      forkApproval: 'x',
      security: {
        privateVulnerabilityReporting: true,
        vulnerabilityAlerts: true,
        automatedSecurityFixes: true,
        secretScanning: true,
        pushProtection: true,
      },
    };
    const { changes } = planSettings(declared, state);
    const pvr = changes.find((change) => change.path.endsWith('private-vulnerability-reporting'));
    assert.strictEqual(pvr?.method, 'DELETE');
    const patch = changes.find(
      (change) => change.summary === 'secret scanning and push protection',
    );
    assert.deepStrictEqual(patch?.body, {
      security_and_analysis: {
        secret_scanning: { status: 'disabled' },
        secret_scanning_push_protection: { status: 'disabled' },
      },
    });
  });

  test('.github/settings.json allows every action the workflows use', () => {
    const allowed = DECLARED.actions.patternsAllowed.map(
      (pattern: string) => pattern.split('@')[0],
    );
    const dir = path.join(REPO_ROOT, '.github', 'workflows');
    for (const file of fs.readdirSync(dir)) {
      const uses = [
        ...fs.readFileSync(path.join(dir, file), 'utf8').matchAll(/uses:\s*(?<ref>[^@\s]+)@/gu),
      ];
      for (const [, ref] of uses.filter(([, used]) => !used.startsWith('./'))) {
        const [owner] = ref.split('/');
        const githubOwned =
          DECLARED.actions.githubOwnedAllowed && ['actions', 'github'].includes(owner);
        const action = ref.split('/').slice(0, 2).join('/');
        assert.ok(githubOwned || allowed.includes(action), `${file}: ${ref} is not allowed`);
      }
    }
  });

  test('When features are not declared, features are skipped and keys/topics are not fetched', async () => {
    const world = fakeGitHub({ configured: true });
    await world.ready;
    const noFeatures = { ...DECLARED, features: undefined };
    const state = await readState(world.ctx, noFeatures);
    assert.deepStrictEqual(state.deployKeys, []);
    assert.deepStrictEqual(state.features.topics, []);
    const plan = planSettings(noFeatures, state);
    assert.strictEqual(
      plan.changes.some((c) => c.summary.startsWith('update repository')),
      false,
    );
  });

  test('Removing all topics plans clearing topics', async () => {
    const world = fakeGitHub({ configured: true });
    await world.ready;
    const state = await readState(world.ctx, DECLARED);
    const declared = { ...DECLARED, features: { ...DECLARED.features, topics: [] } };
    const plan = planSettings(declared, state);
    const change = plan.changes.find((c) => c.summary === 'update repository topics');
    assert.strictEqual(change?.rows[0].required, '(none)');
  });

  test('Partial feature declaration diffs only declared features', async () => {
    const world = fakeGitHub({ configured: true });
    await world.ready;
    const state = await readState(world.ctx, DECLARED);
    const declared = { ...DECLARED, features: { hasIssues: false } };
    const plan = planSettings(declared, state);
    const change = plan.changes.find((c) => c.summary === 'update repository features');
    assert.deepStrictEqual(change?.body, { has_issues: false });
  });

  test('When declared features omit topics, topics are not planned', async () => {
    const world = fakeGitHub();
    const state = await readState(world.ctx, DECLARED);
    const declared = { ...DECLARED, features: { ...DECLARED.features, topics: undefined } };
    const plan = planSettings(declared, state);
    assert.strictEqual(
      plan.changes.some((c) => c.summary === 'update repository topics'),
      false,
    );
  });
});
