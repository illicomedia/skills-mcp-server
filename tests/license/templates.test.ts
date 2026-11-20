import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { LicenseValidationResult } from '../../dist/license/license.types.js';
import { installedLicense } from '../../dist/license/templates.js';
import type { SkillMetadata } from '../../dist/skills/catalog.types.js';
import { SKILL_CATALOG } from '../../dist/skills/skill-catalog.js';

/** What separates a paid skill's published LICENSE from its activation lines. */
const SEPARATOR = '\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n';

/** Published terms with CRLF and blank lines at the end: written back byte for byte. */
const PUBLISHED = 'Published terms of the skill\r\nkept as they are\n\n';

function skill(id: string): SkillMetadata {
  const meta = SKILL_CATALOG.find(id);
  assert.ok(meta, id);
  return meta;
}

function license(details: Partial<LicenseValidationResult> = {}): LicenseValidationResult {
  return {
    valid: true,
    tier: 'enterprise',
    keyType: 'signed',
    isExpired: false,
    fallbackMode: false,
    message: '',
    ...details,
  };
}

describe('license › templates', () => {
  test('a free skill gets the LICENSE it was published with, byte for byte', () => {
    assert.equal(installedLicense(skill('qa-core'), license(), PUBLISHED), PUBLISHED);
  });

  test('a paid skill gets its published LICENSE, then the activation lines of this license', () => {
    const text = installedLicense(
      skill('qa-security'),
      license({
        customerName: 'Example Licensee Ltd',
        licenseId: 'LIC-2026-000123',
        updatesUntil: '2027-01-01T00:00:00Z',
      }),
      PUBLISHED,
    );
    assert.equal(
      text,
      `${PUBLISHED}${SEPARATOR}${[
        'Licensee: Example Licensee Ltd',
        'License Tier: PRO',
        'License: LIC-2026-000123 (Ed25519 signature verified)',
        'Updates Until: 2027-01-01T00:00:00Z',
        'Authorized by: Frédéric Charles Viallet (www.illicomedia.com/qa-skills/)',
      ].join('\n')}`,
    );
  });

  test('activation lines name placeholders when the license carries no detail', () => {
    const text = installedLicense(skill('qa-security'), license(), PUBLISHED);
    assert.match(text, /^Licensee: Licensed Organization$/mu);
    assert.match(text, /^License: unknown \(Ed25519 signature verified\)$/mu);
    assert.match(text, /^Updates Until: unknown$/mu);
  });

  test('a licensee name is written as it is: replacement patterns rewrite nothing', () => {
    for (const name of ["Acme $' Ltd", 'Acme $& Ltd', 'Acme $` Ltd', 'Ca$$h Ltd']) {
      const text = installedLicense(
        skill('qa-security'),
        license({ customerName: name }),
        PUBLISHED,
      );
      assert.equal(text.startsWith(`${PUBLISHED}${SEPARATOR}Licensee: ${name}\n`), true, name);
    }
  });
});
