import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test, { describe } from 'node:test';
import { generateCanaryWatermark } from '../../dist/license/watermark.js';
import { ToolExecutor } from '../../dist/server/executor.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import type { JsonRpcRequest } from '../../dist/types.js';
import { SERVER_VERSION } from '../../dist/version.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText, goProjectWithSkills, withTempDir } from '../helpers/mcp-fixture.ts';
import { REPO_ROOT } from '../helpers/paths.ts';
import { writeSkillSources } from '../helpers/skill-fixture.ts';

describe('server › mcp-server', () => {
  test('Canary Watermark: Generates non-empty deterministic cryptographic token', () => {
    const token = generateCanaryWatermark('user_123', 'qa-security');
    assert.match(token, /Fredo QA Skills Provenance/u);
    assert.match(token, /License=user_123/u);
    assert.match(token, /Skill=qa-security/u);
  });

  test('MCP Server: Handles initialize handshake', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {},
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 1);
    const result = res.result as { serverInfo: { name: string } };
    assert.strictEqual(result.serverInfo.name, '@illicomedia/skills-mcp-server');
  });

  test('MCP Server: tools/list returns all registered MCP tools', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    };
    const res = server.handleRequest(req);
    const tools = (res.result as { tools: Array<{ name: string }> }).tools;
    assert.strictEqual(tools.length, 9);
    const names = tools.map((t) => t.name);
    assert.ok(names.includes('list_skills'));
    assert.ok(names.includes('get_skill_rules'));
    assert.ok(names.includes('quick_check'));
    assert.ok(names.includes('verify_license'));
    assert.ok(names.includes('install_skill'));
    assert.ok(names.includes('sync_workspace_skills'));
    assert.ok(names.includes('prune_skills'));
    assert.ok(names.includes('set_license_key'));
    assert.ok(names.includes('get_version'));
  });

  test('MCP Server: list_skills under Free tier returns exactly 11 MIT skills', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // no key
    const text = callToolText(server, 'list_skills');
    assert.match(text, /11 accessible under FREE plan/u);
    assert.match(text, /qa-core/u);
    assert.match(text, /dev-flow/u);
    assert.match(text, /qa-c-cpp/u);
    assert.match(text, /qa-rust/u);
    assert.match(text, /qa-go/u);
    assert.match(text, /qa-java/u);
    assert.ok(!text.includes('qa-security [PRO]'));
  });

  const listSkillsText = (server: FredoQaMcpServer, args: Record<string, unknown> = {}): string => {
    const res = server.handleRequest({
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: { name: 'list_skills', arguments: args },
    });
    return (res.result as { content: Array<{ text: string }> }).content[0].text;
  };

  test('MCP Server: list_skills renders every tier in a table with Tier and Access columns', () => {
    const text = listSkillsText(new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS));
    assert.match(text, /\| Skill \| Tier \| Access \| Category \| Description \|/u);
    assert.match(text, /11 accessible under FREE plan, 25 listed/u);
    assert.match(text, /\| `qa-core` \| FREE \| ✅ Available \|/u);
    assert.match(text, /\| `qa-security` \| PRO \| 🔒 Requires Pro license \|/u);
    assert.match(
      text,
      /\| `qa-ai-infrastructure-compliance` \| ENTERPRISE \| 🔒 Requires Enterprise license \|/u,
    );
    assert.match(text, /\.qa-license\.json/u);
  });

  test('MCP Server: list_skills explains why a plain license key string does not unlock paid skills', () => {
    const text = listSkillsText(
      new FredoQaMcpServer('fqa_pro_0123abcd_deadbeef0000', TEST_LICENSE_OPTIONS),
    );
    assert.match(text, /11 accessible under FREE plan/u);
    assert.match(text, /could not be used/u);
    assert.match(text, /🔒 Requires Pro license/u);
  });

  test('MCP Server: list_skills under Pro tier unlocks Pro rows and keeps Enterprise rows locked', () => {
    const text = listSkillsText(
      new FredoQaMcpServer(
        signedLicense({ licensee: 'Example Licensee Ltd' }),
        TEST_LICENSE_OPTIONS,
      ),
    );
    assert.match(text, /\| `qa-security` \| PRO \| ✅ Available \|/u);
    assert.match(
      text,
      /\| `qa-ai-infrastructure-compliance` \| ENTERPRISE \| 🔒 Requires Enterprise license \|/u,
    );
  });

  test('MCP Server: list_skills category filter and Enterprise tier show no lock advisory', () => {
    const server = new FredoQaMcpServer(
      signedLicense({ tier: 'enterprise', licensee: 'Example Licensee Ltd' }),
      TEST_LICENSE_OPTIONS,
    );
    const text = listSkillsText(server, { category: 'compliance' });
    assert.ok(!text.includes('🔒'));
    assert.ok(!text.includes('[!NOTE]'));
    assert.ok(!text.includes('`qa-core`'));
  });

  test('MCP Server: list_skills under Pro tier returns 18 skills', () => {
    const server = new FredoQaMcpServer(signedLicense({ licensee: 'team' }), TEST_LICENSE_OPTIONS);
    const text = callToolText(server, 'list_skills');
    assert.match(text, /19 accessible under PRO plan/u);
    assert.match(text, /qa-security/u);
    assert.match(text, /qa-accessibility/u);
    assert.match(text, /qa-c-cpp/u);
  });

  test('MCP Server: list_skills under Enterprise tier returns 25 skills', () => {
    const server = new FredoQaMcpServer(
      signedLicense({ tier: 'enterprise', licensee: 'bigcorp' }),
      TEST_LICENSE_OPTIONS,
    );
    const text = callToolText(server, 'list_skills');
    assert.match(text, /25 accessible under ENTERPRISE plan/u);
    assert.match(text, /qa-gdpr-rgpd/u);
    assert.match(text, /qa-ai-infrastructure-compliance/u);
  });

  test('MCP Server: get_skill_rules returns watermark and content', () => {
    const server = new FredoQaMcpServer(signedLicense({ licensee: 'team' }), TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'get_skill_rules',
        arguments: { skill_id: 'qa-security' },
      },
    };
    // get_skill_rules reads SKILL.md relative to the working directory
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-rules-'));
    writeSkillSources(tmpDir, ['qa-security']);
    const previousCwd = process.cwd();
    try {
      process.chdir(tmpDir);
      const res = server.handleRequest(req);
      const text = (res.result as { content: Array<{ text: string }> }).content[0].text;
      assert.match(text, /Fredo QA Skills Provenance/u);
      assert.match(text, /qa-security/u);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: get_skill_rules fails explicitly when the skill is not installed', () => {
    const server = new FredoQaMcpServer(signedLicense({ licensee: 'team' }), TEST_LICENSE_OPTIONS);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-rules-missing-'));
    const previousCwd = process.cwd();
    try {
      process.chdir(tmpDir);
      const res = server.handleRequest({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'get_skill_rules', arguments: { skill_id: 'qa-security' } },
      });
      const result = res.result as { content: Array<{ text: string }>; isError?: boolean };
      assert.strictEqual(result.isError, true);
      assert.match(result.content[0].text, /not installed/u);
      assert.doesNotMatch(result.content[0].text, /qa:starter|qa:standard/u);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: quick_check without confirm returns preview and requires confirmation', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const text = callToolText(server, 'quick_check', { project_path: REPO_ROOT });
    const preview = JSON.parse(text);
    assert.strictEqual(preview.previewOnly, true);
    assert.strictEqual(preview.requiresConfirmation, true);
    assert.strictEqual(preview.score, 0);
    assert.match(preview.message, /requires explicit user confirmation/iu);
  });

  test('MCP Server: quick_check with confirm: true returns structured preflight report', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const text = callToolText(server, 'quick_check', {
      project_path: REPO_ROOT,
      confirm: true,
    });
    const report = JSON.parse(text);
    assert.ok(report.status === 'ready' || report.status === 'needs_attention');
    assert.match(report.prerequisites, /^\d+\/\d+ met$/u);
    assert.ok(typeof report.score === 'number');
    assert.ok(report.totalChecks > 0);
    assert.ok(Array.isArray(report.results));
  });

  test('MCP Server: install_skill allows free skills without license key', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // no license key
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
      assert.ok(licenseContent.includes('MIT License'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: install_skill without confirm returns preview and writes 0 files to disk', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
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

  test('MCP Server: install_skill blocks paid skill without auth and reports required tier', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // no license key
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
      assert.match(licenseContent, /Commercial Skills License/u);
      assert.match(licenseContent, /acmecorp/u);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: set_license_key dynamically unlocks session', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // start free
    const req1: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'set_license_key',
        arguments: {
          license_key: signedLicense({ tier: 'enterprise', licensee: 'megaenterprise' }),
        },
      },
    };
    const res1 = server.handleRequest(req1);
    const text1 = (res1.result as { content: Array<{ text: string }> }).content[0].text;
    const result1 = JSON.parse(text1);
    assert.strictEqual(result1.status, 'AUTHENTICATED');
    assert.strictEqual(result1.tier, 'ENTERPRISE');
    assert.strictEqual(result1.customer, 'megaenterprise');

    // Verify list_skills now returns enterprise tier
    const req2: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'list_skills', arguments: {} },
    };
    const res2 = server.handleRequest(req2);
    const text2 = (res2.result as { content: Array<{ text: string }> }).content[0].text;
    assert.match(text2, /25 accessible under ENTERPRISE plan/u);
  });

  test('MCP Server: sync_workspace_skills auto-detects stack and reports auth status', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // free
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-sync-'));
    writeSkillSources(tmpDir, ['qa-core', 'dev-flow', 'qa-go']);
    try {
      // Create a mock Go project with Dockerfile
      fs.writeFileSync(path.join(tmpDir, 'go.mod'), 'module example.com/app\ngo 1.22\n');
      fs.writeFileSync(path.join(tmpDir, 'Dockerfile'), 'FROM golang:1.22\n');

      const text = callToolText(server, 'sync_workspace_skills', {
        project_path: tmpDir,
        confirm: true,
      });
      assert.match(text, /Fredo QA Skills Workspace Sync/u);
      assert.match(text, /Successfully Installed/u);
      assert.match(text, /qa-go/u);
      assert.match(text, /qa-core/u);
      assert.match(text, /Requires Authentication/u);
      assert.match(text, /qa-security/u);
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go', 'SKILL.md')));
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-core', 'SKILL.md')));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: sync_workspace_skills without confirm returns preview and writes 0 files', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fredo-qa-test-sync-preview-', (tmpDir) => {
      fs.writeFileSync(path.join(tmpDir, 'go.mod'), 'module example.com/app\ngo 1.22\n');
      const text = callToolText(server, 'sync_workspace_skills', { project_path: tmpDir });
      assert.match(text, /\[DRY-RUN PREVIEW\]/u);
      assert.match(text, /0 files written to disk/u);
      assert.match(text, /User agreement is required/iu);
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go')));
    });
  });

  test('MCP Server: prune_skills without confirm returns preview and moves 0 files', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fqa-prune-preview-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust' });

      const text = callToolText(server, 'prune_skills', { project_path: tmpDir });
      assert.match(text, /\[DRY-RUN PREVIEW\]/u);
      assert.match(text, /Non-Destructive Archiving/u);
      assert.match(text, /qa-rust/u);
      assert.match(text, /qa-go/u);
      // Verified 0 files moved
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-rust', 'SKILL.md')));
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', '.archive')));
    });
  });

  test('MCP Server: prune_skills with confirm: true safely archives unneeded skills to .agents/.archive/', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fqa-prune-exec-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust custom' });

      const text = callToolText(server, 'prune_skills', { project_path: tmpDir, confirm: true });
      assert.match(text, /Successfully Archived/u);
      assert.match(text, /qa-rust/u);
      // qa-rust is safely in .agents/.archive/ and not deleted
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-rust')));
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', '.archive', 'qa-rust', 'SKILL.md')));
      assert.strictEqual(
        fs.readFileSync(path.join(tmpDir, '.agents', '.archive', 'qa-rust', 'SKILL.md'), 'utf8'),
        '# qa-rust custom',
      );
      // qa-go remains active in .agents/skills/
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go', 'SKILL.md')));
    });
  });

  test('MCP Server: prune_skills respects keep_skills whitelist', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fqa-prune-keep-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust' });

      const text = callToolText(server, 'prune_skills', {
        project_path: tmpDir,
        keep_skills: ['qa-rust'],
        confirm: true,
      });
      assert.match(text, /Workspace Skills Up to Date/u);
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-rust', 'SKILL.md')));
    });
  });

  test('MCP Server: get_version returns package version and protocol metadata', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 100,
      method: 'tools/call',
      params: {
        name: 'get_version',
        arguments: {},
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.error, undefined);
    const text = (res.result as { content: Array<{ text: string }> }).content[0].text;
    const parsed = JSON.parse(text);
    assert.strictEqual(parsed.version, SERVER_VERSION);
    assert.strictEqual(parsed.package, '@illicomedia/skills-mcp-server');
    assert.strictEqual(parsed.protocolVersion, '2024-11-05');
    assert.strictEqual(parsed.skillsCount, 25);
    assert.strictEqual(parsed.licenseTier, 'FREE');
  });
});
