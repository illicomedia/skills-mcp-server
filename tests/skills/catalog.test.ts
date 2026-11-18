import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import {
  findSkill,
  getAvailableSkills,
  loadSkillContent,
  loadSkillLicense,
} from '../../dist/skills/catalog.js';
import { installSkill } from '../../dist/skills/installer.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';

describe('skills › catalog', () => {
  const { project } = suiteProjects('fqa-catalog-');

  test('Catalog: findSkill, loadSkillContent and loadSkillLicense error branches', () => {
    assert.strictEqual(findSkill('non-existent-skill'), undefined);

    assert.throws(
      () => loadSkillContent('non-existent-skill'),
      /Unknown skill: non-existent-skill/u,
    );

    const license = validateLicense(undefined, TEST_LICENSE_OPTIONS);
    assert.throws(
      () => loadSkillLicense('non-existent-skill', license),
      /Unknown skill: non-existent-skill/u,
    );

    // No SKILL.md on disk: fail explicitly instead of synthesizing rules
    const tmpEmptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-empty-'));
    try {
      assert.throws(
        () => loadSkillContent('qa-core', tmpEmptyDir),
        (err: unknown) =>
          err instanceof Error &&
          err.name === 'SkillNotInstalledError' &&
          /not installed/u.test(err.message) &&
          /\.agents\/skills\/qa-core\//u.test(err.message) &&
          !/qa:starter|qa:standard/u.test(err.message),
      );

      const res = installSkill('qa-core', tmpEmptyDir, license, { confirm: true });
      assert.strictEqual(res.success, false);
      assert.deepStrictEqual(res.installedFiles, []);
      assert.match(res.message, /not installed/u);
      assert.strictEqual(fs.existsSync(path.join(tmpEmptyDir, '.agents')), false);
    } finally {
      fs.rmSync(tmpEmptyDir, { recursive: true, force: true });
    }

    // Test getAvailableSkills tiers
    const freeSkills = getAvailableSkills('free');
    assert.strictEqual(freeSkills.length, 11);
    const proSkills = getAvailableSkills('pro');
    assert.strictEqual(proSkills.length, 19);
    const entSkills = getAvailableSkills('enterprise');
    assert.strictEqual(entSkills.length, 25);
  });

  test('Catalog: loadSkillContent reads real file from disk', () => {
    const fixtureDir = path.resolve(import.meta.dirname, '..', 'fixtures');
    const content = loadSkillContent('qa-core', fixtureDir);
    assert.ok(content.length > 0);
    assert.match(content, /Core engineering policy/iu);
  });

  test('loadSkillContent: an unreadable candidate falls through to "not installed"', () => {
    const dir = project('skills/free/qa-core/SKILL.md/');
    assert.throws(() => loadSkillContent('qa-core', dir), /not installed|SKILL\.md/iu);
  });
});
