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

/** Asserts that a modern answer of `name` follows its schema, open and closed, and its text. */
function assertConforms(name: string, result: CallResult, label: string): void {
  const schemas = SCHEMAS.get(name);
  assert.ok(schemas, `${name} has an output schema`);
  const text = JSON.parse(result.content[0]?.text ?? '');
  // A refusal (success: false) is a failed call, flagged isError, and structured like a success:
  // a code-mode script reads structuredContent.
  const refused = text.success === false;
  assert.equal(result.isError, refused ? true : undefined, label);
  const structured = result.structuredContent;
  assert.ok(schemas.open(structured), `${label}: ${ajv.errorsText(schemas.open.errors)}`);
  assert.ok(schemas.closed(structured), `${label}: ${ajv.errorsText(schemas.closed.errors)}`);
  assert.deepEqual(structured, text, `${label}: same as text`);
}

describe('server › tools › output-schema', () => {
  test('the tools that answer JSON, and only they, advertise an output schema', () => {
    assert.deepEqual([...SCHEMAS.keys()].sort(), [
      'get_version',
      'install_skill',
      'quick_check',
      'verify_license',
    ]);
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

  test('no structured content in the legacy era or for a text tool', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
    assert.deepEqual(Object.keys(await call(server, 'get_version', {}, true)), ['content']);
    assert.equal((await call(server, 'list_skills', {})).structuredContent, undefined, 'text tool');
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
