import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { errorMessage, installSkill } from '../../dist/skills/installer.js';
import { makeProject, suiteProjects } from '../helpers/audit-fixture.ts';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText, withTempDir } from '../helpers/mcp-fixture.ts';
import {
  catalogTrusting,
  FIXTURE_CATALOG,
  PUBLISHED_TERMS,
  writeSkillSources,
} from '../helpers/skill-fixture.ts';

describe('skills › installer', () => {
  const { root, project } = suiteProjects('fqa-installer-');

  test('errorMessage: Error.message and String(non-Error)', () => {
    assert.equal(errorMessage(new Error('boom')), 'boom');
    assert.equal(errorMessage('raw'), 'raw');
  });

  test('MCP Server: install_skill allows free skills without license key', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG); // no license key
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-free-'));
    writeSkillSources(tmpDir, ['qa-go']);
    try {
      const text = callToolText(server, 'install_skill', {
        skill_id: 'qa-go',
        project_path: tmpDir,
        confirm: true,
      });
      const result = JSON.parse(text);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.tier, 'free');
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go', 'SKILL.md')));
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go', 'LICENSE')));
      const licenseContent = fs.readFileSync(
        path.join(tmpDir, '.agents', 'skills', 'qa-go', 'LICENSE'),
        'utf-8',
      );
      // The LICENSE the skill was published with, byte for byte: never a text of the server's own.
      assert.equal(licenseContent, PUBLISHED_TERMS);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: install_skill without confirm returns preview and writes 0 files to disk', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-preview-'));
    writeSkillSources(tmpDir, ['qa-go']);
    try {
      const text = callToolText(server, 'install_skill', {
        skill_id: 'qa-go',
        project_path: tmpDir,
      });
      const result = JSON.parse(text);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.previewOnly, true);
      assert.strictEqual(result.requiresConfirmation, true);
      assert.match(result.message, /PREVIEW ONLY - 0 files written to disk/u);
      assert.match(result.message, /USER CONFIRMATION REQUIRED/u);
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go')));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: install_skill blocks paid skill without auth and reports required tier', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG); // no license key
    withTempDir('fredo-qa-test-paid-block-', (tmpDir) => {
      const text = callToolText(server, 'install_skill', {
        skill_id: 'qa-security',
        project_path: tmpDir,
      });
      const result = JSON.parse(text);
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.requiresAuth, true);
      assert.strictEqual(result.requiredTier, 'pro');
      assert.match(result.message, /Authentication required/u);
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-security')));
    });
  });

  test('MCP Server: install_skill succeeds for paid skill with valid license key', () => {
    const server = new FredoQaMcpServer(
      signedLicense({ licensee: 'acmecorp' }),
      TEST_LICENSE_OPTIONS,
      FIXTURE_CATALOG,
    );
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-paid-ok-'));
    writeSkillSources(tmpDir, ['qa-security']);
    try {
      const text = callToolText(server, 'install_skill', {
        skill_id: 'qa-security',
        project_path: tmpDir,
        confirm: true,
      });
      const result = JSON.parse(text);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.tier, 'pro');
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-security', 'SKILL.md')));
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-security', 'LICENSE')));
      const skillContent = fs.readFileSync(
        path.join(tmpDir, '.agents', 'skills', 'qa-security', 'SKILL.md'),
        'utf-8',
      );
      assert.match(skillContent, /Fredo QA Skills Provenance/u);
      const licenseContent = fs.readFileSync(
        path.join(tmpDir, '.agents', 'skills', 'qa-security', 'LICENSE'),
        'utf-8',
      );
      // The published LICENSE, then this license's activation lines.
      assert.ok(
        licenseContent.startsWith(`${PUBLISHED_TERMS}\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n`),
      );
      assert.match(licenseContent, /^Licensee: acmecorp$/mu);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Installer: installSkill blocks enterprise skill for pro tier', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-ent-block-'));
    try {
      const proLicense = validateLicense(
        signedLicense({ tier: 'pro', licensee: 'Pro User' }),
        TEST_LICENSE_OPTIONS,
      );
      const res = installSkill('qa-ai-infrastructure-compliance', tmp, proLicense);
      assert.strictEqual(res.success, false);
      assert.strictEqual(res.requiredTier, 'enterprise');
      assert.match(res.message, /Enterprise Assurance skill/u);

      // Filesystem error handling in installSkill
      const fsErrRes = installSkill('qa-core', '/dev/null/forbidden-dir', proLicense, {
        confirm: true,
      });
      assert.strictEqual(fsErrRes.success, false);
      assert.match(fsErrRes.message, /Failed to install skill 'qa-core'/u);

      // Symlink cleanup in installSkill
      writeSkillSources(tmp, ['qa-core']);
      const symlinkTargetDir = path.join(tmp, '.agents', 'skills', 'qa-core');
      fs.mkdirSync(path.dirname(symlinkTargetDir), { recursive: true });
      fs.symlinkSync(path.join(tmp, 'non-existent-target'), symlinkTargetDir);
      const symlinkRes = installSkill('qa-core', tmp, undefined, {
        confirm: true,
        catalog: FIXTURE_CATALOG,
      });
      assert.strictEqual(symlinkRes.success, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('Installer: installSkill returns failure for unknown skill', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-inst-unknown-'));
    try {
      const res = installSkill('totally-unknown-skill', tmp);
      assert.strictEqual(res.success, false);
      assert.match(res.message, /Unknown skill/u);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('Security Guard: installSkill rejects attempts to write outside project root', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-jail-'));
    try {
      const res = installSkill('qa-core', '/etc', undefined, { confirm: true });
      assert.strictEqual(res.success, false);
      assert.match(res.message, /Security restriction/u);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('installSkill: refuses a bad project and a symlink escape, without writing', () => {
    assert.match(installSkill('qa-core', path.join(root, 'absent')).message, /Failed to install/u);

    const dir = project('skills/free/qa-core/SKILL.md');
    const outside = project();
    fs.symlinkSync(outside, path.join(dir, '.agents'));
    const result = installSkill('qa-core', dir, undefined, { confirm: true });
    assert.equal(result.success, false);
    assert.match(result.message, /Security restriction/u);
    assert.deepEqual(fs.readdirSync(outside), []);
  });

  test('installSkill: a paid copy is installed under one mark, the current one, whatever its source carries', () => {
    const stale =
      // biome-ignore lint/security/noSecrets: a made-up canary token of a test mark, not a secret.
      '<!-- Fredo QA Skills Provenance: License=LIC-2026-000001; Skill=qa-security; Token=0123456789abcdef; Copyright (c) Frédéric Charles Viallet -->';
    const lookalike = '<!-- Fredo QA Skills Provenance: License=x; Skill=qa-security; Token=zz -->';
    const license = validateLicense(
      signedLicense({ tier: 'pro', license_id: 'LIC-2026-000002' }),
      TEST_LICENSE_OPTIONS,
    );
    const cases: [string, string][] = [
      // An installed copy copied back as the source: its mark is replaced, never stacked (B10).
      [`${stale}\n\n# rules\n`, '# rules\n'],
      // A line that only looks like a mark is the skill's own text and stays.
      [`${lookalike}\n\n# rules\n`, `${lookalike}\n\n# rules\n`],
    ];
    for (const [source, body] of cases) {
      const dir = makeProject(
        root,
        ['skills/pro/qa-security/SKILL.md', 'skills/pro/qa-security/LICENSE'],
        (name) => (name.endsWith('SKILL.md') ? source : 'Published terms\n'),
      );
      const catalog = catalogTrusting(dir);
      assert.equal(
        installSkill('qa-security', dir, license, { confirm: true, catalog }).success,
        true,
      );
      const installed = path.join(dir, '.agents', 'skills', 'qa-security', 'SKILL.md');
      const [first, blank, ...rest] = fs.readFileSync(installed, 'utf8').split('\n');
      assert.match(first, /^<!-- Fredo QA Skills Provenance: License=LIC-2026-000002;/u);
      assert.equal(blank, '');
      assert.equal(rest.join('\n'), body);
    }
  });

  test('installSkill: a write failure is reported', () => {
    // A real skill source, and a file where the .agents folder must be created.
    const dir = makeProject(
      root,
      ['skills/free/qa-core/SKILL.md', 'skills/free/qa-core/LICENSE', '.agents'],
      (name) => (name === '.agents' ? '' : `${path.basename(name)} of qa-core\n`),
    );
    const result = installSkill('qa-core', dir, undefined, { confirm: true });
    assert.equal(result.success, false);
    assert.match(result.message, /Failed to install skill 'qa-core'/u);
    assert.doesNotMatch(result.message, /empty|not installed|no LICENSE/u);
  });
});
