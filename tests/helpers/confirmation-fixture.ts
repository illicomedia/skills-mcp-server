import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { JsonRpcResponse } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { TEST_LICENSE_OPTIONS } from './license-fixture.ts';
import { withTempDir } from './mcp-fixture.ts';
import { CAPS_KEY, MODERN, VERSION_KEY } from './modern-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from './skill-fixture.ts';

// Writes confirmed by the user, not the model (MCP 2026-07-28 MRTR + form elicitation). When a
// modern request declares form elicitation, `confirm: true` from the model only makes the server
// ask: the work runs on the user's own "accept". Without elicitation, `confirm: true` is trusted
// as before (the client cannot ask the user). Legacy requests are unchanged.

/** The `_meta` of a modern request declaring `capabilities`. */
export const metaWith = (capabilities: Record<string, unknown>): Record<string, unknown> => ({
  [VERSION_KEY]: MODERN,
  [CAPS_KEY]: capabilities,
});

/** A client that can show a form (`elicitation: {}` means form). */
export const ELICIT = metaWith({ elicitation: {} });

/** The user's yes. */
export const ACCEPT = { confirm: { action: 'accept', content: { confirm: true } } };

export interface Result {
  resultType?: string;
  isError?: boolean;
  content?: { text: string }[];
  structuredContent?: unknown;
  inputRequests?: Record<string, { method: string; params: Record<string, unknown> }>;
  requestState?: unknown;
}

/** A tools/call to a new server trusting the fixture skills. */
export function call(params: Record<string, unknown>): Promise<JsonRpcResponse> {
  return new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG).handleRequest({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params,
  });
}

/** install_skill of qa-core with confirm: true, by a client declaring form elicitation by default. */
export const install = (
  project: string,
  extra: Record<string, unknown> = {},
  _meta: unknown = ELICIT,
): Promise<JsonRpcResponse> =>
  call({
    name: 'install_skill',
    arguments: { skill_id: 'qa-core', project_path: project, confirm: true },
    _meta,
    ...extra,
  });

/** Whether qa-core was written into `project`. */
export const installed = (project: string): boolean =>
  fs.existsSync(path.join(project, '.agents', 'skills', 'qa-core', 'SKILL.md'));

/** A project holding the qa-core source, so an install can really write. */
export function withProject(run: (project: string) => Promise<unknown>): Promise<void> {
  return withTempDir('fqa-confirm-', async (project) => {
    writeSkillSources(project, ['qa-core']);
    await run(project);
  });
}

/** Asserts that `res` asks the user one yes/no question, and returns its text. */
export function assertAsks(res: JsonRpcResponse, label: string): string {
  assert.equal(res.error, undefined, label);
  const result = res.result as Result;
  assert.equal(result.resultType, 'input_required', label);
  assert.equal('requestState' in result, false, label);
  assert.deepEqual(Object.keys(result.inputRequests ?? {}), ['confirm'], label);
  const request = result.inputRequests?.confirm;
  assert.equal(request?.method, 'elicitation/create', label);
  assert.equal(request?.params.mode, 'form', label);
  assert.deepEqual(request?.params.requestedSchema, {
    type: 'object',
    properties: {
      confirm: {
        type: 'boolean',
        title: 'Allow',
        description: 'Tick to allow this change.',
        default: false,
      },
    },
    required: ['confirm'],
  });
  const message = String(request?.params.message);
  const control = [...message].filter((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);
  assert.deepEqual(control, [], `${label}: no raw control character`);
  return message;
}
