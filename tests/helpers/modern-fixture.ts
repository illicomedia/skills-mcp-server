import assert from 'node:assert/strict';
import type { JsonRpcResponse } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { SERVER_VERSION } from '../../dist/version.js';
import { TEST_LICENSE_OPTIONS } from './license-fixture.ts';

// MCP 2026-07-28 (modelcontextprotocol.io/specification/2026-07-28): basic, versioning,
// server/discover, caching. The keys and codes below are the spec's, written out on purpose.
export const MODERN = '2026-07-28';
export const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion';
export const CAPS_KEY = 'io.modelcontextprotocol/clientCapabilities';
export const SERVER_INFO_KEY = 'io.modelcontextprotocol/serverInfo';
export const CLIENT_INFO_KEY = 'io.modelcontextprotocol/clientInfo';
export const SERVER_INFO = {
  name: '@illicomedia/skills-mcp-server',
  version: SERVER_VERSION,
  description: 'Official Fredo QA Skills Model Context Protocol Server',
};

export type Result = Record<string, unknown> & { _meta?: Record<string, unknown> };

/** A server with the test trust anchors. */
export const server = (): FredoQaMcpServer => new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);

/** The required `_meta` of a modern request, with `extra` fields. */
export const meta = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  [VERSION_KEY]: MODERN,
  [CAPS_KEY]: {},
  ...extra,
});

/** A request to a new server. */
export const send = (
  method: string,
  params?: unknown,
  id: string | number = 1,
): Promise<JsonRpcResponse> =>
  new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS).handleRequest({
    jsonrpc: '2.0',
    id,
    method,
    params,
  } as never);

/** A modern request: `params` with the required `_meta`. */
export const modern = (
  method: string,
  params: Record<string, unknown> = {},
): Promise<JsonRpcResponse> => send(method, { ...params, _meta: meta() });

/** The result of a response that must not be an error. */
export const resultOf = (res: JsonRpcResponse): Result => {
  assert.equal(res.error, undefined, JSON.stringify(res.error));
  return res.result as Result;
};

/** The fields every modern result carries: resultType and the server identity. */
export function assertModernResult(result: Result): void {
  assert.equal(result.resultType, 'complete');
  assert.deepEqual(result._meta?.[SERVER_INFO_KEY], SERVER_INFO);
}
