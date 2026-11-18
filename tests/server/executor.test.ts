import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { ToolExecutor } from '../../dist/server/executor.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { writeSkillSources } from '../helpers/skill-fixture.ts';

describe('server › executor', () => {
  const { project } = suiteProjects('fqa-executor-');

  test('Executor: category filter and restricted skill prompt', () => {
    // Category filter
    const resCat = ToolExecutor.execute(
      'list_skills',
      { category: 'core' },
      { licenseKey: undefined, setLicenseKey: () => {}, licenseOptions: TEST_LICENSE_OPTIONS },
    );
    assert.match(resCat, /qa-core/u);
    assert.ok(!resCat.includes('qa-python'));

    // Access restricted prompt when asking for pro rules under free tier
    const restrictedRes = ToolExecutor.execute(
      'get_skill_rules',
      { skill_id: 'qa-security' },
      { licenseKey: undefined, setLicenseKey: () => {}, licenseOptions: TEST_LICENSE_OPTIONS },
    );
    assert.match(restrictedRes, /# Access Restricted: qa-security/u);
    assert.match(restrictedRes, /https:\/\/www\.illicomedia\.com\/qa-skills\/pricing/u);

    // Unsupported tool name
    assert.throws(
      () =>
        ToolExecutor.execute(
          'invalid_tool',
          {},
          { licenseKey: undefined, setLicenseKey: () => {} },
        ),
      /Unsupported tool: invalid_tool/u,
    );
  });

  test('ToolExecutor: non-boolean confirm values ("false", "no", 0, 1, "true", null) never trigger writes', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-confirm-coercion-'));
    writeSkillSources(tmpDir, ['qa-go']);
    try {
      for (const badConfirm of ['false', 'no', 0, 1, 'true', null, undefined, {}]) {
        const text = ToolExecutor.execute(
          'install_skill',
          { skill_id: 'qa-go', project_path: tmpDir, confirm: badConfirm as never },
          {
            licenseKey: undefined,
            setLicenseKey: () => undefined,
            licenseOptions: TEST_LICENSE_OPTIONS,
          },
        );
        const result = JSON.parse(text);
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

  test('tools: license tools report valid, invalid and empty licenses', () => {
    const run = (name: string, args: Record<string, unknown> = {}, key?: string) =>
      JSON.parse(
        ToolExecutor.execute(name, args, {
          licenseKey: key,
          setLicenseKey: () => undefined,
          licenseOptions: TEST_LICENSE_OPTIONS,
        }),
      );

    const valid = run('set_license_key', {
      license_key: signedLicense({ licensee: 'Example Licensee Ltd' }),
    });
    assert.equal(valid.status, 'AUTHENTICATED');
    assert.equal(valid.customer, 'Example Licensee Ltd');
    assert.equal(typeof valid.licenseId, 'string');

    const invalid = run('set_license_key', { license_key: 'not-a-license' });
    assert.equal(invalid.status, 'FREE_TIER_FALLBACK');
    assert.equal(invalid.customer, 'Community User');
    assert.equal(invalid.licenseId, null);
    assert.equal(invalid.updatesUntil, null);

    assert.equal(run('verify_license', { license_key: signedLicense() }).status, 'ACTIVE');
    assert.equal(run('verify_license').status, 'FREE_TIER');
  });

  test('tools: project tools use the given folder, or the working directory', () => {
    const run = (args: Record<string, unknown>) =>
      ToolExecutor.execute('prune_skills', args, {
        licenseKey: undefined,
        setLicenseKey: () => undefined,
        licenseOptions: TEST_LICENSE_OPTIONS,
      });
    assert.match(run({ project_path: project() }), /Nothing to do/u);
    assert.ok(run({}).length > 0);
  });
});
