import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { resolveSkillLicense } from '../../dist/license/templates.js';
import { findSkill } from '../../dist/skills/catalog.js';
import type { SkillMetadata } from '../../dist/types.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { withTempDir } from '../helpers/mcp-fixture.ts';

// B8: a skill's LICENSE comes from the skill's own files or the server's texts, never from the
// user's project: a project LICENSE (MIT, GPL, proprietary) would misstate a skill's terms.
const PROJECT_LICENSE = 'MIT License\n\nCopyright (c) 2026 Example Project Ltd\n';
const free = findSkill('qa-core') as SkillMetadata;
const paid = findSkill('qa-security') as SkillMetadata;
const pro = () => validateLicense(signedLicense({ tier: 'pro' }), TEST_LICENSE_OPTIONS);

describe('license › skill-license-source', () => {
  test("the project's own LICENSE never becomes a skill's LICENSE", () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      fs.writeFileSync(path.join(dir, 'LICENSE'), PROJECT_LICENSE);
      const freeText = resolveSkillLicense(free, pro(), dir);
      assert.doesNotMatch(freeText, /Example Project/);
      assert.match(freeText, /^MIT License/);
      const paidText = resolveSkillLicense(paid, pro(), dir);
      assert.doesNotMatch(paidText, /Example Project|^MIT License/);
      assert.match(paidText, /Fredo QA Commercial Skills License/);
    });
  });

  test("the skill's own LICENSE file still wins over the server's text", () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      fs.writeFileSync(path.join(dir, 'LICENSE'), PROJECT_LICENSE);
      const own = path.join(dir, 'skills', 'pro', 'qa-security');
      fs.mkdirSync(own, { recursive: true });
      fs.writeFileSync(path.join(own, 'LICENSE'), 'Skill terms from the download\n');
      const text = resolveSkillLicense(paid, pro(), dir);
      assert.match(text, /^Skill terms from the download\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n/);
    });
  });

  // B9: the search follows the skill's tier: a LICENSE under another tier's folder is not this
  // skill's, so a paid skill never takes an MIT text from skills/free/, and the reverse.
  test("a LICENSE in another tier's folder is never used", () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      const write = (rel: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
      };
      write('skills/free/qa-security/LICENSE', 'MIT License\n');
      write('skills/pro/LICENSE', 'Commercial terms of the pro tier\n');
      write('skills/pro/qa-core/LICENSE', 'Commercial terms in the wrong folder\n');
      const enterprise = findSkill('qa-ai-infrastructure-compliance') as SkillMetadata;
      const paidText = resolveSkillLicense(paid, pro(), dir);
      assert.match(
        paidText,
        /^Commercial terms of the pro tier\n/,
        'its own tier, not skills/free/',
      );
      const freeText = resolveSkillLicense(free, pro(), dir);
      assert.match(freeText, /^MIT License\n/);
      assert.doesNotMatch(freeText, /Commercial terms/);
      const enterpriseText = resolveSkillLicense(enterprise, pro(), dir);
      assert.doesNotMatch(enterpriseText, /Commercial terms of the pro tier/);
      assert.match(enterpriseText, /Fredo QA Commercial Skills License/);
    });
  });
});
