import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { FredoQaMcpServer } from '../../../dist/server/server.js';
import { MCP_TOOLS, MODERN_TOOLS } from '../../../dist/server/tools/registry.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../../helpers/license-fixture.ts';
import { withTempDir } from '../../helpers/mcp-fixture.ts';
import { meta } from '../../helpers/modern-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from '../../helpers/skill-fixture.ts';

// Tool title and annotations (MCP 2026-07-28, schema ToolAnnotations). Clients may skip their
// confirmation prompt on readOnlyHint, so a hint must be true: the read-only claim is checked by
// calling each tool and comparing the project before and after.
const modernTools = MODERN_TOOLS;
const READ_ONLY = ['get_skill_rules', 'get_version', 'list_skills', 'verify_license'];
const WRITING = ['install_skill', 'prune_skills', 'sync_workspace_skills'];
// It writes nothing either, but it reads any folder it is given: no read-only hint, so clients
// that auto-run read-only tools still ask (vulnerability review B3).
const READS_WITHOUT_HINT = ['quick_check'];

/** Every file under a folder, with its bytes, to compare a project before and after a call. */
function snapshot(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath, entry.name);
    files[path.relative(dir, full)] = entry.isFile() ? fs.readFileSync(full, 'base64') : 'dir';
  }
  return files;
}

/** Arguments that make each read-only tool do its full work on the project (confirm included). */
function fullArguments(name: string, project: string): Record<string, unknown> {
  const args: Record<string, Record<string, unknown>> = {
    get_skill_rules: { skill_id: 'qa-security', project_path: project },
    quick_check: { project_path: project, confirm: true },
    verify_license: { license_key: signedLicense() },
  };
  return args[name] ?? {};
}

describe('server › tools › annotations', () => {
  test('modern: every tool has a title and closed-world annotations', () => {
    for (const tool of modernTools) {
      assert.equal(typeof tool.title, 'string', tool.name);
      assert.ok(tool.title.length > 0 && tool.title.length <= 40, tool.name);
      assert.equal(tool.annotations?.openWorldHint, false, `${tool.name}: no network`);
      for (const value of Object.values(tool.annotations ?? {})) {
        assert.equal(typeof value, 'boolean', tool.name);
      }
    }
  });

  test('modern: no tool is left to the spec defaults it would contradict (destructive, open world)', () => {
    for (const tool of modernTools) {
      const { readOnlyHint, destructiveHint } = tool.annotations;
      assert.ok(readOnlyHint === true || destructiveHint !== undefined, `${tool.name}: say it`);
    }
  });

  test('modern: read-only and writing tools are exactly the expected sets', () => {
    const readOnly = modernTools.filter((t) => t.annotations?.readOnlyHint === true);
    assert.deepEqual(readOnly.map((t) => t.name).sort(), READ_ONLY);
    const writing = modernTools.filter((t) => t.annotations?.readOnlyHint === false);
    assert.deepEqual(writing.map((t) => t.name).sort(), WRITING);
    for (const tool of writing) {
      // they overwrite SKILL.md and LICENSE, or move skill folders to the archive
      assert.equal(tool.annotations?.destructiveHint, true, tool.name);
      assert.equal('idempotentHint' in (tool.annotations ?? {}), false, tool.name);
    }
    for (const tool of readOnly) {
      assert.equal('destructiveHint' in (tool.annotations ?? {}), false, tool.name);
    }
    for (const name of READS_WITHOUT_HINT) {
      const tool = modernTools.find((t) => t.name === name);
      assert.deepEqual(tool?.annotations, { destructiveHint: false, openWorldHint: false }, name);
    }
  });

  test('modern: a read-only tool leaves the project byte for byte unchanged', async () => {
    for (const name of [...READ_ONLY, ...READS_WITHOUT_HINT]) {
      await withTempDir('fqa-readonly-', async (project) => {
        writeSkillSources(project);
        fs.writeFileSync(path.join(project, 'package.json'), '{"name":"demo"}\n');
        const server = new FredoQaMcpServer(signedLicense(), TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
        const before = snapshot(project);
        const res = await server.handleRequest({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: fullArguments(name, project), _meta: meta() },
        });
        assert.equal(res.error, undefined, name);
        assert.equal((res.result as { isError?: boolean }).isError, undefined, name);
        assert.deepEqual(snapshot(project), before, name);
      });
    }
  });

  test('legacy: tools/list is unchanged (no title, no annotations)', () => {
    for (const tool of MCP_TOOLS) {
      assert.deepEqual(Object.keys(tool).sort(), ['description', 'inputSchema', 'name'], tool.name);
    }
  });

  test('modern: the annotated tools keep the legacy name, description and input schema', () => {
    for (const tool of modernTools) {
      const legacy = MCP_TOOLS.find((t) => t.name === tool.name);
      assert.ok(legacy, tool.name);
      assert.equal(tool.description, legacy.description);
      assert.deepEqual(tool.inputSchema, legacy.inputSchema);
    }
  });

  test('the tool lists cannot be changed from outside', () => {
    for (const list of [MCP_TOOLS, MODERN_TOOLS]) {
      assert.equal(Object.isFrozen(list), true);
      assert.throws(() => (list as unknown as unknown[]).push({}));
    }
    for (const tool of modernTools) {
      assert.equal(Object.isFrozen(tool), true, tool.name);
      assert.equal(Object.isFrozen(tool.annotations), true, tool.name);
    }
  });
});
