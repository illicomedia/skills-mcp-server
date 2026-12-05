import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { signedLicense } from '../helpers/license-fixture.ts';
import { runTool, testSession } from '../helpers/mcp-fixture.ts';
import { writeSkillSources } from '../helpers/skill-fixture.ts';

describe('server › executor', () => {
  const { project } = suiteProjects('fqa-executor-');

  test('Executor: category filter and restricted skill prompt', async () => {
    // Category filter
    const resCat = (await runTool('list_skills', { category: 'core' }, testSession())) as string;
    assert.match(resCat, /qa-core/u);
    assert.ok(!resCat.includes('qa-python'));

    // Access restricted prompt when asking for pro rules under free tier
    const restrictedRes = (await runTool(
      'get_skill_rules',
      { skill_id: 'qa-security' },
      testSession(),
    )) as string;
    assert.match(restrictedRes, /# Access Restricted: qa-security/u);
    assert.match(restrictedRes, /https:\/\/www\.illicomedia\.com\/qa-skills\/pricing/u);
  });

  test('ToolExecutor: non-boolean confirm values ("false", "no", 0, 1, "true", null) never trigger writes', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-confirm-coercion-'));
    writeSkillSources(tmpDir, ['qa-go']);
    try {
      for (const badConfirm of ['false', 'no', 0, 1, 'true', null, undefined, {}]) {
        const result = (await runTool(
          'install_skill',
          { skill_id: 'qa-go', project_path: tmpDir, confirm: badConfirm as never },
          testSession(),
        )) as Record<string, unknown>;
        assert.strictEqual(
          result.previewOnly,
          true,
          `confirm=${String(badConfirm)} must stay previewOnly`,
        );
        assert.strictEqual(result.requiresConfirmation, true);
        assert.ok(
          !fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go', 'SKILL.md')),
          `confirm=${String(badConfirm)} must write zero files`,
        );
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('tools: license tools report valid, invalid and empty licenses', async () => {
    const run = async (name: string, args: Record<string, unknown> = {}, key?: string) =>
      (await runTool(name, args, testSession(key))) as Record<string, unknown>;

    const valid = await run('set_license_key', {
      license_key: signedLicense({ licensee: 'Example Licensee Ltd' }),
    });
    assert.equal(valid.status, 'AUTHENTICATED');
    assert.equal(valid.customer, 'Example Licensee Ltd');
    assert.equal(typeof valid.licenseId, 'string');

    const invalid = await run('set_license_key', { license_key: 'not-a-license' });
    assert.equal(invalid.status, 'FREE_TIER_FALLBACK');
    assert.equal(invalid.customer, 'Community User');
    assert.equal(invalid.licenseId, null);
    assert.equal(invalid.updatesUntil, null);

    assert.equal((await run('verify_license', { license_key: signedLicense() })).status, 'ACTIVE');
    assert.equal((await run('verify_license')).status, 'FREE_TIER');
  });

  test('tools: project tools use the given folder, or the working directory', async () => {
    const run = async (args: Record<string, unknown>) =>
      (await runTool('prune_skills', args, testSession())) as string;
    assert.match(await run({ project_path: project() }), /Nothing to do/u);
    assert.ok((await run({})).length > 0);
  });
});
