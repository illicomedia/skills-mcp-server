import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  applySettings,
  checkSettings,
  parseSettingsArgs,
} from '../../../scripts/github-settings/flow.mjs';
import { readState } from '../../../scripts/github-settings/state.mjs';
import { DECLARED, ENV, fakeGitHub, LEGACY_RULESET, REPO } from '../../helpers/fake-github.ts';

describe('scripts › github-settings › flow-apply', () => {
  test('Settings args: one action, --yes, an optional token file; anything else is refused', () => {
    assert.deepStrictEqual(parseSettingsArgs(['--check']), {
      action: 'check',
      yes: false,
      tokenFile: null,
    });
    assert.deepStrictEqual(parseSettingsArgs(['--', '--apply', '-y', '--token-file', '/t']), {
      action: 'apply',
      yes: true,
      tokenFile: '/t',
    });
    assert.strictEqual(parseSettingsArgs(['--apply', '--yes']).yes, true);
    assert.throws(() => parseSettingsArgs([]), /Choose one of --check or --apply/u);
    assert.throws(() => parseSettingsArgs(['--check', '--apply']), /Choose one/u);
    assert.throws(() => parseSettingsArgs(['--check', '--token-file']), /expects a path/u);
    assert.throws(() => parseSettingsArgs(['--delete-everything']), /Unknown option/u);
  });

  test('A bare repository is configured in a safe order, then read back as matching', async () => {
    const { gh, ctx, writes, questions } = fakeGitHub();
    assert.strictEqual(await checkSettings(ctx, DECLARED), false);
    assert.strictEqual(await applySettings(ctx, DECLARED), true);
    assert.deepStrictEqual(questions, ['Apply 15 change(s) to GitHub?']);
    const order = writes();
    const appliedBefore = (a: string, b: string) =>
      assert.ok(order.indexOf(a) < order.indexOf(b), `${a} < ${b}`);
    appliedBefore(
      `PUT ${REPO}/actions/permissions`,
      `PUT ${REPO}/actions/permissions/selected-actions`,
    );
    appliedBefore(`PUT ${REPO}/vulnerability-alerts`, `PUT ${REPO}/automated-security-fixes`);
    appliedBefore(`PUT ${ENV}`, `POST ${ENV}/deployment-branch-policies`);
    assert.deepStrictEqual(
      gh.rulesets.map((r) => [r.name, r.bypass_actors?.length]),
      [
        ['main', 0],
        ['release tags: who creates', 1],
        ['release tags: immutable', 0],
      ],
    );
    assert.deepStrictEqual(gh.rulesets[1].bypass_actors, [
      { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
    ]);
    assert.strictEqual(gh.environment?.can_admins_bypass, false);
    assert.deepStrictEqual(gh.policies, [{ name: 'v*', type: 'tag' }]);
    assert.strictEqual(gh.actions.sha_pinning_required, true);
    assert.strictEqual(gh.workflow.default_workflow_permissions, 'read');
    assert.strictEqual(gh.features.has_issues, true);
    assert.strictEqual(gh.features.has_projects, false);
    assert.strictEqual(gh.features.delete_branch_on_merge, true);
    assert.deepStrictEqual(gh.topics, DECLARED.features.topics);
    assert.ok(!order.some((request) => request.startsWith('DELETE')), 'nothing deleted');
  });

  test('An already configured repository needs nothing; a changed ruleset is updated in place', async () => {
    const world = fakeGitHub({ configured: true });
    await world.ready;
    const writesBefore = world.writes().length;
    assert.strictEqual(await applySettings(world.ctx, DECLARED), true);
    assert.strictEqual(world.writes().length, writesBefore, 'no write when nothing differs');
    assert.ok(world.logs.includes('Nothing to change.'));

    world.gh.rulesets[0].rules = [{ type: 'deletion' }];
    assert.strictEqual(await checkSettings(world.ctx, DECLARED), false);
    assert.strictEqual(await applySettings(world.ctx, DECLARED, { yes: true }), true);
    assert.strictEqual(world.writes().at(-1), `PUT ${REPO}/rulesets/${world.gh.rulesets[0].id}`);
  });

  test('Undeclared rulesets and deployment policies are reported, never deleted', async () => {
    const world = fakeGitHub({ configured: true });
    await world.ready;
    world.gh.rulesets.push({ ...LEGACY_RULESET });
    world.gh.policies.push({ name: 'x*', type: 'tag' });
    world.gh.policies.push({ name: 'v*', type: 'branch' });
    assert.strictEqual(await checkSettings(world.ctx, DECLARED), false);
    assert.strictEqual(await applySettings(world.ctx, DECLARED, { yes: true }), false);
    assert.ok(world.logs.some((line) => /^rulesets › legacy .*\(not declared/u.test(line)));
    assert.ok(
      world.logs.some((line) =>
        /^environments › npm-publish › branches allowed to deploy\s+v\*\s+\(not declared/u.test(
          line,
        ),
      ),
    );
    assert.ok(!world.gh.requests.some((request) => request.startsWith('DELETE')));
    assert.strictEqual(world.gh.rulesets.length, 4);
  });

  test('Applying waits for a yes, and fails closed without a terminal', async () => {
    const declined = fakeGitHub();
    declined.ctx.answer = false;
    assert.strictEqual(await applySettings(declined.ctx, DECLARED), false);
    assert.deepStrictEqual(declined.writes(), []);

    const unattended = fakeGitHub();
    unattended.ctx.interactive = false;
    await assert.rejects(applySettings(unattended.ctx, DECLARED), /pass --yes/u);
    assert.deepStrictEqual(unattended.writes(), []);
  });

  test('GitHub errors stop the run with the endpoint and the reason', async () => {
    const failing = fakeGitHub();
    failing.gh.failOn = `POST ${REPO}/rulesets`;
    await assert.rejects(
      applySettings(failing.ctx, DECLARED, { yes: true }),
      /create ruleset "main" failed: 422 Validation Failed/u,
    );
    const forbidden = fakeGitHub();
    forbidden.gh.getStatus[`${REPO}/actions/permissions`] = 403;
    await assert.rejects(
      readState(forbidden.ctx, DECLARED),
      /actions\/permissions answered 403: Forbidden/u,
    );
    const broken = fakeGitHub();
    broken.gh.getStatus[ENV] = 500;
    await assert.rejects(readState(broken.ctx, DECLARED), /npm-publish answered 500/u);
    const silent = fakeGitHub();
    silent.ctx.api = async () => ({ status: 401, data: null });
    await assert.rejects(readState(silent.ctx, DECLARED), /answered 401: no details/u);
  });

  test('Deploy keys are reported as drift and never deleted', async () => {
    const world = fakeGitHub({ configured: true });
    await world.ready;
    world.gh.keys.push({ id: 10, title: 'deploy-key-ci' });
    world.logs.length = 0;
    assert.strictEqual(await checkSettings(world.ctx, DECLARED), false);
    assert.ok(
      world.logs.some((line) =>
        /^features › deploy key "deploy-key-ci"\s+present\s+\(not declared/u.test(line),
      ),
    );
  });
});
