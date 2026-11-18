import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { getCommercialLicenseText, resolveSkillLicense } from '../../dist/license/templates.js';
import { findSkill } from '../../dist/skills/catalog.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';

describe('license › templates', () => {
  test('License Templates: fallback when no license file exists on disk', () => {
    const meta = findSkill('qa-core');
    assert.ok(meta);
    const license = validateLicense(undefined, TEST_LICENSE_OPTIONS);
    const tmpEmptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-no-lic-'));
    try {
      const mitText = resolveSkillLicense(meta, license, tmpEmptyDir);
      assert.match(mitText, /MIT License/u);

      const proMeta = findSkill('qa-security');
      assert.ok(proMeta);
      const proLicense = validateLicense(
        signedLicense({ tier: 'pro', licensee: 'Acme Corp' }),
        TEST_LICENSE_OPTIONS,
      );
      const commText = resolveSkillLicense(proMeta, proLicense, tmpEmptyDir);
      assert.match(commText, /Fredo QA Commercial Skills License/u);
      assert.match(commText, /Licensee: Acme Corp/u);
    } finally {
      fs.rmSync(tmpEmptyDir, { recursive: true, force: true });
    }
  });

  test('license text: placeholders when the license carries no detail', () => {
    const meta = findSkill('qa-security');
    assert.ok(meta);
    const text = getCommercialLicenseText(meta, {} as never);
    assert.match(text, /Licensed Organization/u);
    assert.match(text, /License: unknown/u);
    assert.match(text, /Updates Until: unknown/u);
    assert.ok(
      resolveSkillLicense(meta, {} as never).length > 0,
      'searches from the working directory',
    );
  });

  test("activation block: placeholders when the license carries no detail, after the skill's own terms", () => {
    const meta = findSkill('qa-security');
    assert.ok(meta);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-activation-'));
    try {
      const own = path.join(dir, 'skills', 'pro', 'qa-security');
      fs.mkdirSync(own, { recursive: true });
      fs.writeFileSync(path.join(own, 'LICENSE'), 'Skill terms\n');
      const text = resolveSkillLicense(meta, {} as never, dir);
      assert.match(text, /^Skill terms\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n/u);
      assert.match(text, /Licensee: Licensed Organization\n/u);
      assert.match(text, /License: unknown /u);
      assert.match(text, /Updates Until: unknown\n/u);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
