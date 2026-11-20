import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { loadSkillFiles } from '../../dist/skills/catalog.js';
import { installSkill } from '../../dist/skills/installer.js';
import { SKILL_CATALOG } from '../../dist/skills/skill-catalog.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { catalogTrusting } from '../helpers/skill-fixture.ts';

describe('skills › catalog', () => {
  const { project } = suiteProjects('fqa-catalog-');

  test('Catalog: an unknown skill, and a skill with no SKILL.md on disk', () => {
    assert.strictEqual(SKILL_CATALOG.find('non-existent-skill'), undefined);

    assert.throws(() => loadSkillFiles('non-existent-skill'), /Unknown skill: non-existent-skill/u);

    const license = validateLicense(undefined, TEST_LICENSE_OPTIONS);

    // No SKILL.md on disk: fail explicitly instead of synthesizing rules
    const tmpEmptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-empty-'));
    try {
      assert.throws(
        () => loadSkillFiles('qa-core', tmpEmptyDir),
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

    // Skills by tier
    const freeSkills = SKILL_CATALOG.availableTo('free');
    assert.strictEqual(freeSkills.length, 11);
    const proSkills = SKILL_CATALOG.availableTo('pro');
    assert.strictEqual(proSkills.length, 19);
    const entSkills = SKILL_CATALOG.availableTo('enterprise');
    assert.strictEqual(entSkills.length, 25);
  });

  test('Catalog: loadSkillFiles reads a real copy from disk', () => {
    const fixtureDir = path.resolve(import.meta.dirname, '..', 'fixtures');
    const content = loadSkillFiles('qa-core', fixtureDir, catalogTrusting(fixtureDir)).skill;
    assert.ok(content.length > 0);
    assert.match(content, /Core engineering policy/iu);
  });

  test('loadSkillFiles: an unreadable candidate falls through to "not installed"', () => {
    const dir = project('skills/free/qa-core/SKILL.md/');
    assert.throws(() => loadSkillFiles('qa-core', dir), /not installed|SKILL\.md/iu);
  });
});
