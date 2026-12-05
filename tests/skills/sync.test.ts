import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { syncWorkspaceSkills } from '../../dist/skills/sync.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText, withTempDir } from '../helpers/mcp-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from '../helpers/skill-fixture.ts';

describe('skills › sync', () => {
  const { project } = suiteProjects('fqa-sync-');

  test('MCP Server: sync_workspace_skills auto-detects stack and reports auth status', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG); // free
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-sync-'));
    writeSkillSources(tmpDir, ['qa-core', 'dev-flow', 'qa-go']);
    try {
      // Create a mock Go project with Dockerfile
      fs.writeFileSync(path.join(tmpDir, 'go.mod'), 'module example.com/app\ngo 1.22\n');
      fs.writeFileSync(path.join(tmpDir, 'Dockerfile'), 'FROM golang:1.22\n');

      const text = await callToolText(server, 'sync_workspace_skills', {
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

  test('MCP Server: sync_workspace_skills without confirm returns preview and writes 0 files', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    await withTempDir('fredo-qa-test-sync-preview-', async (tmpDir) => {
      fs.writeFileSync(path.join(tmpDir, 'go.mod'), 'module example.com/app\ngo 1.22\n');
      const text = await callToolText(server, 'sync_workspace_skills', { project_path: tmpDir });
      assert.match(text, /\[DRY-RUN PREVIEW\]/u);
      assert.match(text, /0 files written to disk/u);
      assert.match(text, /User agreement is required/iu);
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go')));
    });
  });

  test('a sync preview asks about exactly the skills it would install', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    await withTempDir('fredo-qa-test-sync-ask-', async (tmpDir) => {
      fs.writeFileSync(path.join(tmpDir, 'go.mod'), 'module example.com/app\ngo 1.22\n');
      writeSkillSources(tmpDir, ['qa-core', 'dev-flow', 'qa-go']);
      const text = await callToolText(server, 'sync_workspace_skills', { project_path: tmpDir });
      assert.match(
        text,
        /I detected the following QA skills for this repository \(qa-core, dev-flow, qa-go\)/u,
      );
      assert.equal(fs.existsSync(path.join(tmpDir, '.agents')), false);
    });
  });

  test('syncWorkspaceSkills: reads the license itself, and reports skills it cannot install', () => {
    const dir = project();
    assert.ok(syncWorkspaceSkills(dir).summaryMessage.length > 0);
    assert.ok(
      syncWorkspaceSkills(dir, []).summaryMessage.length > 0,
      'an empty list means detection',
    );

    const requested = syncWorkspaceSkills(project('skills/free/qa-core/SKILL.md'), [
      'qa-core',
      'qa-security',
      'no-such-skill',
    ]);
    assert.ok(requested.summaryMessage.includes('qa-core'));
    assert.ok(requested.summaryMessage.includes('qa-security'));
    assert.ok(requested.summaryMessage.includes('no-such-skill'));
  });
});
