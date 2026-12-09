import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { FredoQaMcpServer } from '../../../dist/server/server.js';
import { MODERN_TOOLS } from '../../../dist/server/tools/registry.js';
import { signedLicense, signedSeat, TEST_LICENSE_OPTIONS } from '../../helpers/license-fixture.ts';
import { withTempDir } from '../../helpers/mcp-fixture.ts';
import { meta } from '../../helpers/modern-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from '../../helpers/skill-fixture.ts';

type Schema = Record<string, unknown>;

interface CallResult {
  content: { type: string; text: string }[];
  structuredContent?: unknown;
  isError?: boolean;
}

/** `schema` with every object closed: an answer field it does not declare fails. */
function closed(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map(closed);
  }
  if (typeof schema !== 'object' || schema === null) {
    return schema;
  }
  const copy = Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [key, closed(value)]),
  );
  return copy.type === 'object' ? { ...copy, additionalProperties: false } : copy;
}

const ajv = new Ajv2020({ strict: true, allErrors: true });

const SCHEMAS = new Map(
  MODERN_TOOLS.filter((tool) => tool.outputSchema !== undefined).map((tool) => [
    tool.name,
    {
      open: ajv.compile(tool.outputSchema as Schema),
      closed: ajv.compile(closed(tool.outputSchema) as Schema),
    },
  ]),
);

/** A tools/call to `server`, modern unless `legacy`. */
async function call(
  server: FredoQaMcpServer,
  name: string,
  args: Record<string, unknown>,
  legacy = false,
): Promise<CallResult> {
  const params = legacy ? { name, arguments: args } : { name, arguments: args, _meta: meta() };
  const res = await server.handleRequest({ jsonrpc: '2.0', id: 1, method: 'tools/call', params });
  assert.equal(res.error, undefined, JSON.stringify(res.error));
  return res.result as CallResult;
}

/** The tools whose text stays prose: their data goes in structuredContent only. */
const PROSE_TOOLS = new Set([
  'list_skills',
  'get_skill_rules',
  'sync_workspace_skills',
  'prune_skills',
]);

/**
 * Asserts that a modern answer of `name` follows its schema, open and closed, and its text: the
 * same JSON for a JSON tool, prose for a prose tool. `failed`: a call that ended without a normal
 * answer (its text is why); otherwise a failed call is one whose data says `success: false`. Either
 * way it is flagged isError and structured like a success: a code-mode script reads that.
 */
function assertConforms(name: string, result: CallResult, label: string, failed?: true): void {
  const schemas = SCHEMAS.get(name);
  assert.ok(schemas, `${name} has an output schema`);
  const structured = result.structuredContent as Record<string, unknown>;
  assert.ok(schemas.open(structured), `${label}: ${ajv.errorsText(schemas.open.errors)}`);
  assert.ok(schemas.closed(structured), `${label}: ${ajv.errorsText(schemas.closed.errors)}`);
  const isError = failed ?? structured.success === false;
  assert.equal(result.isError, isError ? true : undefined, label);
  const text = result.content[0]?.text ?? '';
  if (failed || PROSE_TOOLS.has(name)) {
    assert.ok(text.length > 0, `${label}: text`);
  } else {
    assert.deepEqual(JSON.parse(text), structured, `${label}: same as text`);
  }
}

describe('server › tools › output-schema', () => {
  test('every modern tool advertises an output schema', () => {
    assert.deepEqual([...SCHEMAS.keys()].sort(), MODERN_TOOLS.map((tool) => tool.name).sort());
    for (const { name, outputSchema } of MODERN_TOOLS) {
      assert.ok(outputSchema === undefined || Object.isFrozen(outputSchema), name);
    }
  });

  test('get_version and verify_license: every license state follows the schema', async () => {
    // The server reads the real clock here: seat dates are taken from it, never from literals.
    const now = Date.now();
    const MONTH = 30 * 86_400_000;
    const iso = (ms: number): string => new Date(ms).toISOString();
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    assertConforms('get_version', await call(server, 'get_version', {}), 'get_version');
    const licenses: [string, Record<string, unknown>][] = [
      ['free tier', {}],
      ['active', { license_key: signedLicense() }],
      ['updates ended', { license_key: signedLicense({ updates_until: '2026-01-01T00:00:00Z' }) }],
      ['not a license', { license_key: '{"not":"a license"}' }],
      [
        'seat, active',
        { license_key: signedSeat({ issued_at: iso(now), valid_until: iso(now + MONTH) }) },
      ],
      [
        'seat, expired',
        {
          license_key: signedSeat({
            issued_at: iso(now - 2 * MONTH),
            valid_until: iso(now - MONTH),
          }),
        },
      ],
      [
        'seat, updates ended',
        {
          license_key: signedSeat({
            issued_at: iso(now),
            valid_until: iso(now + MONTH),
            updates_until: '2026-01-01T00:00:00Z',
          }),
        },
      ],
      [
        'seat, with release hints',
        {
          license_key: signedSeat({
            issued_at: iso(now),
            valid_until: iso(now + MONTH),
            server_latest: '99.0.0',
            server_minimum: '98.0.0',
          }),
        },
      ],
      ['seat, over 92 days', { license_key: signedSeat({ valid_until: '2027-12-20T09:30:00Z' }) }],
    ];
    for (const [label, args] of licenses) {
      assertConforms('verify_license', await call(server, 'verify_license', args), label);
    }
  });

  test('install_skill: preview, install, refusal and failure all follow the schema', async () => {
    await withTempDir('fqa-output-', async (project) => {
      writeSkillSources(project);
      const free = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
      const paid = new FredoQaMcpServer(signedLicense(), TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
      const outcomes: [string, FredoQaMcpServer, Record<string, unknown>][] = [
        ['preview', free, { skill_id: 'qa-core', project_path: project }],
        ['installed', free, { skill_id: 'qa-core', project_path: project, confirm: true }],
        [
          'paid, installed',
          paid,
          { skill_id: 'qa-security', project_path: project, confirm: true },
        ],
        [
          'needs a license',
          free,
          { skill_id: 'qa-security', project_path: project, confirm: true },
        ],
        ['unknown skill', free, { skill_id: 'qa-nope', project_path: project, confirm: true }],
      ];
      for (const [label, server, args] of outcomes) {
        assertConforms('install_skill', await call(server, 'install_skill', args), label);
      }
    });
  });

  test('quick_check: the preview and the full report both follow the schema', async () => {
    await withTempDir('fqa-output-', async (project) => {
      const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
      assertConforms(
        'quick_check',
        await call(server, 'quick_check', { project_path: project }),
        'preview',
      );
      const full = { project_path: project, confirm: true };
      assertConforms('quick_check', await call(server, 'quick_check', full), 'full report');
    });
  });

  test('no structured content in the legacy era', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    assert.deepEqual(Object.keys(await call(server, 'get_version', {}, true)), ['content']);
    assert.deepEqual(Object.keys(await call(server, 'list_skills', {}, true)), ['content']);
  });

  test('list_skills: the whole catalog and a category both follow the schema', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    const all = await call(server, 'list_skills', {});
    assertConforms('list_skills', all, 'all');
    const listed = all.structuredContent as { skills: { id: string; available: boolean }[] };
    assert.equal(listed.skills.find((s) => s.id === 'qa-core')?.available, true);
    assert.match(
      all.content[0]?.text ?? '',
      /^# Fredo QA Skills catalog/u,
      'the text is unchanged',
    );
    assertConforms('list_skills', await call(server, 'list_skills', { category: 'core' }), 'core');
  });

  test('get_skill_rules: rules, a closed skill and an unknown one all follow the schema', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    await withTempDir('fqa-output-', async (project) => {
      writeSkillSources(project, ['qa-core']);
      const rules = await call(server, 'get_skill_rules', {
        skill_id: 'qa-core',
        project_path: project,
      });
      assertConforms('get_skill_rules', rules, 'rules');
      const data = rules.structuredContent as { available: boolean; rules: string };
      assert.equal(data.available, true);
      assert.equal(rules.content[0]?.text, data.rules, 'the text is the rules, as before');
    });
    const restricted = await call(server, 'get_skill_rules', { skill_id: 'qa-security' });
    assertConforms('get_skill_rules', restricted, 'restricted');
    const unknown = await call(server, 'get_skill_rules', { skill_id: 'qa-nope' });
    assertConforms('get_skill_rules', unknown, 'unknown', true);
    assert.match(
      String((unknown.structuredContent as { message: string }).message),
      /Unknown skill/u,
    );
  });

  test('sync_workspace_skills and prune_skills: previews and runs follow the schema', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    await withTempDir('fqa-output-', async (project) => {
      writeSkillSources(project, ['qa-core']);
      const base = { project_path: project, skills: ['qa-core'] };
      assertConforms(
        'sync_workspace_skills',
        await call(server, 'sync_workspace_skills', base),
        'sync preview',
      );
      const synced = await call(server, 'sync_workspace_skills', { ...base, confirm: true });
      assertConforms('sync_workspace_skills', synced, 'sync');
      assert.deepEqual((synced.structuredContent as { installed: string[] }).installed, [
        'qa-core',
      ]);
      const prune = { project_path: project, keep_skills: [] };
      assertConforms('prune_skills', await call(server, 'prune_skills', prune), 'prune preview');
      assertConforms(
        'prune_skills',
        await call(server, 'prune_skills', { ...prune, confirm: true }),
        'prune',
      );
    });
  });

  test('every tool answers invalid arguments in its own schema, flagged isError', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    for (const { name } of MODERN_TOOLS) {
      const result = await call(server, name, { no_such_argument: 1 });
      assertConforms(name, result, `${name} invalid arguments`, true);
      assert.match(result.content[0]?.text ?? '', /Invalid params/u, name);
    }
  });

  test('a refused call keeps its structured content, in the modern era only', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    // An empty project: no source copy of the skill, so the install fails.
    await withTempDir('fqa-output-', async (project) => {
      const missing = { skill_id: 'qa-core', project_path: project, confirm: true };
      const failed = await call(server, 'install_skill', missing);
      assert.equal(failed.isError, true);
      assertConforms('install_skill', failed, 'refused install');
      const legacy = await call(server, 'install_skill', missing, true);
      assert.deepEqual(Object.keys(legacy), ['content', 'isError']);
    });
  });
});
