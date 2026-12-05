import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import type { LicenseValidationResult } from '../../dist/license/license.types.js';
import { ProvenanceWatermark } from '../../dist/license/watermark.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText, withTempDir } from '../helpers/mcp-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from '../helpers/skill-fixture.ts';

// GDPR action G2: what is copied into skill files, committed by projects and sent to AI
// providers carries the opaque license id, never the licensee's name or email.
const NAME = 'Example Licensee Ltd';
const EMAIL = 'licensee@example.invalid';

/** A fixed instant, so a mark (and its token) is exact. */
const DAY = new Date('2026-11-19T10:00:00Z');
const NEXT_DAY = new Date('2026-11-20T00:00:01Z');

/** The mark, as the class renders it, recognised by the same pattern the server uses (B10). */
const LINE =
  /^<!-- Fredo QA Skills Provenance: License=[A-Za-z0-9_/-]+; Skill=[a-z0-9-]+; Token=[0-9a-f]{16}; Copyright \(c\) Frédéric Charles Viallet -->$/u;

/** A validation result holding `licenseId` (the free tier when it is undefined). */
function license(licenseId?: string): LicenseValidationResult {
  return {
    valid: licenseId !== undefined,
    tier: licenseId === undefined ? 'free' : 'pro',
    keyType: licenseId === undefined ? 'none' : 'signed',
    customerName: NAME,
    licenseId,
    isExpired: false,
    fallbackMode: licenseId === undefined,
    message: '',
  };
}

/** The mark line itself: what `applyTo` writes above an empty text. */
function markOf(licenseId: string | undefined, skillId: string, now = DAY): string {
  return ProvenanceWatermark.forLicense(license(licenseId), skillId, now).applyTo('').slice(0, -2);
}

/** Installs qa-security with a license, then returns the installed SKILL.md and the rules answer. */
async function installed(signed: string): Promise<{ skill: string; rules: string }> {
  let out = { skill: '', rules: '' };
  await withTempDir('fqa-ids-', async (project) => {
    writeSkillSources(project, ['qa-security']);
    const server = new FredoQaMcpServer(signed, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    const args = { skill_id: 'qa-security', project_path: project };
    await callToolText(server, 'install_skill', { ...args, confirm: true });
    const file = path.join(project, '.agents', 'skills', 'qa-security', 'SKILL.md');
    out = {
      skill: fs.readFileSync(file, 'utf8'),
      rules: await callToolText(server, 'get_skill_rules', args),
    };
  });
  return out;
}

describe('license › watermark', () => {
  test('the mark is pinned: format and token are a deliberate change', () => {
    assert.equal(
      markOf('LIC-2026-000123', 'qa-security'),
      // biome-ignore lint/security/noSecrets: a pinned canary token of a test mark, not a secret.
      '<!-- Fredo QA Skills Provenance: License=LIC-2026-000123; Skill=qa-security; Token=da496a991091ea73; Copyright (c) Frédéric Charles Viallet -->',
    );
    assert.equal(
      markOf(undefined, 'qa-core'),
      // biome-ignore lint/security/noSecrets: a pinned canary token of a test mark, not a secret.
      '<!-- Fredo QA Skills Provenance: License=community; Skill=qa-core; Token=e8c334a2b1370b11; Copyright (c) Frédéric Charles Viallet -->',
    );
  });

  test('the token depends on the UTC day: the same day gives the same mark, the next day another', () => {
    const later = new Date('2026-11-19T23:59:59Z');
    assert.equal(
      markOf('LIC-2026-000123', 'qa-security', later),
      markOf('LIC-2026-000123', 'qa-security'),
    );
    assert.match(markOf('LIC-2026-000123', 'qa-security', NEXT_DAY), /Token=0e3f5acb997707ea;/u);
  });

  test('the mark carries the license id, never a name or an email; without a license, "community"', () => {
    const mark = markOf('LIC-2026-000123', 'qa-security');
    assert.match(mark, /License=LIC-2026-000123;/u);
    assert.equal(mark.includes(NAME), false);
    assert.match(markOf('', 'qa-security'), /License=community;/u);
  });

  test('the watermark and the rules answer carry the license id, no name or email', async () => {
    const { skill, rules } = await installed(signedLicense({ licensee: NAME, contact: EMAIL }));
    for (const text of [skill, rules]) {
      assert.match(text, /Provenance: License=LIC-2026-000123;/u);
      assert.equal(text.includes(NAME), false);
      assert.equal(text.includes(EMAIL), false);
    }
  });

  test('the mark writes only safe characters, whatever id it is given', () => {
    const mark = markOf('LIC-1 --> <b>\n\r"x"/SEAT_2', 'qa-security');
    assert.equal(mark.indexOf('-->'), mark.length - 3, 'only the closing --> of the comment');
    assert.equal(/[\n\r<">]/u.test(mark.slice(4, -3)), false);
    // each unsafe character becomes '_': ' ', '>', '<', newline, carriage return, quote
    assert.match(mark, /License=LIC-1_--___b____x_\/SEAT_2;/u);
  });

  test('a skill id outside the catalog format is refused, never written', () => {
    for (const skillId of ['', 'Bad Id', 'x-->', 'qa-core\n', 'QA-CORE']) {
      assert.throws(
        () => ProvenanceWatermark.forLicense(license('LIC-1'), skillId, DAY),
        /not a catalog skill id/u,
        JSON.stringify(skillId),
      );
    }
  });

  test('every mark it renders is the one it recognises, for any license id (no drift)', () => {
    for (const id of ['LIC-2026-000123', 'a/b_c-d', ' -->\n\r<"', 'é€😀', 'x'.repeat(300)]) {
      const mark = markOf(id, 'qa-c-cpp');
      assert.match(mark, LINE, id);
      // Re-stamping a stamped text replaces the mark: one mark, the current one.
      const stamped = ProvenanceWatermark.forLicense(license(id), 'qa-c-cpp', NEXT_DAY).applyTo(
        `${mark}\n\n# rules\n`,
      );
      assert.equal(stamped.split('\n')[2], '# rules', id);
      assert.equal(stamped.match(/Provenance:/gu)?.length, 1, id);
    }
  });

  test('applyTo puts the mark above the text and keeps a look-alike first line as text', () => {
    const mark = ProvenanceWatermark.forLicense(license('LIC-1'), 'qa-core', DAY);
    assert.equal(mark.applyTo('# rules\n'), `${markOf('LIC-1', 'qa-core')}\n\n# rules\n`);
    const lookalike =
      '<!-- Fredo QA Skills Provenance: License=x; Skill=qa-core; Token=zz -->\n\n# rules\n';
    assert.equal(mark.applyTo(lookalike), `${markOf('LIC-1', 'qa-core')}\n\n${lookalike}`);
    // A mark that is not the first line, or without its blank line, is the skill's text too.
    const below = `# rules\n\n${markOf('LIC-9', 'qa-core')}\n`;
    assert.equal(mark.applyTo(below).endsWith(below), true);
    const glued = `${markOf('LIC-9', 'qa-core')}\n# rules\n`;
    assert.equal(mark.applyTo(glued).endsWith(glued), true);
  });

  test('only an exact mark is replaced: every malformed one stays the skill text', () => {
    const open = '<!-- Fredo QA Skills Provenance: ';
    const close = '; Copyright (c) Frédéric Charles Viallet -->';
    // biome-ignore lint/security/noSecrets: a made-up canary token of a test mark, not a secret.
    const token = 'Token=0123456789abcdef';
    const malformed = [
      `${open}License=LIC-9; Skill=qa-core${close}`, // a field missing
      `${open}License=LIC-9; Skill=qa-core; ${token}; Extra=x${close}`, // a field too many
      `${open}Skill=qa-core; License=LIC-9; ${token}${close}`, // fields out of order
      `${open}License; Skill=qa-core; ${token}${close}`, // a value missing
      `${open}License=LIC=9; Skill=qa-core; ${token}${close}`, // an extra '='
      `${open}License=LIC 9; Skill=qa-core; ${token}${close}`, // a license id with a space
      `${open}License=LIC-9; Skill=QA-CORE; ${token}${close}`, // a skill id outside the catalog format
      `${open}License=LIC-9; Skill=qa-core; Token=0123456789abcde${close}`, // a token too short
      `${open}License=LIC-9; Skill=qa-core; Token=0123456789ABCDEF${close}`, // a token in upper case
      `${open}License=LIC-9; Skill=qa-core; ${token} -->`, // no closing copyright
      `${open}${close}`, // nothing between the opening and the closing
      // Values that would pass either field: only the field names tell the order.
      `${open}Skill=lic-9; License=qa-core; ${token}${close}`,
      `${open}Licence=LIC-9; Skill=qa-core; ${token}${close}`, // a misspelt field name
      // Another opening or closing of exactly the same length: only their text is the check.
      `${open.replace(/Fredo QA Skills/u, (name) => 'X'.repeat(name.length))}License=LIC-9; Skill=qa-core; ${token}${close}`,
      `${open}License=LIC-9; Skill=qa-core; ${token}${close.replace(/Frédéric Charles Viallet/u, (name) => 'X'.repeat(name.length))}`,
    ];
    const mark = ProvenanceWatermark.forLicense(license('LIC-1'), 'qa-core', DAY);
    for (const line of malformed) {
      const text = `${line}\n\n# rules\n`;
      assert.equal(mark.applyTo(text), `${markOf('LIC-1', 'qa-core')}\n\n${text}`, line);
    }
    // Contrast: the same line, well-formed, is replaced.
    const exact = `${open}License=LIC-9; Skill=qa-core; ${token}${close}`;
    assert.equal(
      mark.applyTo(`${exact}\n\n# rules\n`),
      `${markOf('LIC-1', 'qa-core')}\n\n# rules\n`,
    );
  });
});
