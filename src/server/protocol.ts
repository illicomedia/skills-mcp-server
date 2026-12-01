/**
 * MCP / JSON-RPC protocol: the revisions of both eras, the legacy version negotiation, the
 * standard error codes, the server's identity, and response builders.
 */

import { SERVER_VERSION } from '../version.js';
import type { JsonRpcId, JsonRpcRequest, JsonRpcResponse } from './protocol.types.js';

/**
 * Modern MCP revisions, newest first: the version and client capabilities travel in every
 * request's `_meta`, with no handshake (2026-07-28 and later).
 */
const MODERN_PROTOCOL_VERSIONS: readonly string[] = Object.freeze(['2026-07-28']);

/** Legacy MCP revisions, newest first: reached through `initialize` only. */
const LEGACY_PROTOCOL_VERSIONS: readonly string[] = Object.freeze(['2024-11-05']);

/** Every MCP revision this server implements, newest first (both eras). */
const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = Object.freeze([
  ...MODERN_PROTOCOL_VERSIONS,
  ...LEGACY_PROTOCOL_VERSIONS,
]);

/** The newest MCP revision this server implements. */
const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0] as string;

/** The newest legacy revision: what `initialize` answers when it cannot echo the client's. */
const LATEST_LEGACY_PROTOCOL_VERSION = LEGACY_PROTOCOL_VERSIONS[0] as string;

/** JSON-RPC 2.0: invalid JSON was received. */
const PARSE_ERROR = -32_700;
/** JSON-RPC 2.0: valid JSON that is not a Request object. */
const INVALID_REQUEST = -32_600;
/** JSON-RPC 2.0: the method does not exist. */
const METHOD_NOT_FOUND = -32_601;
/** JSON-RPC 2.0: invalid method parameters. */
const INVALID_PARAMS = -32_602;

/**
 * Version negotiation of `initialize` (the legacy handshake): a legacy version asked for by the
 * client is answered as is, anything else (a modern version, which has no handshake, or an
 * unknown, future, malformed or non-string value) with the newest legacy version.
 */
function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === 'string' && LEGACY_PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : LATEST_LEGACY_PROTOCOL_VERSION;
}

/** Who answers: `serverInfo` of `initialize`, and the `_meta` serverInfo of every modern result. */
function serverInfo(): Record<string, string> {
  return {
    name: '@illicomedia/skills-mcp-server',
    version: SERVER_VERSION,
    description: 'Official Fredo QA Skills Model Context Protocol Server',
  };
}

/** What this server offers, in both eras: tools only. A fresh object for every answer. */
function serverCapabilities(): Record<string, unknown> {
  return { tools: {} };
}

/** True when `value` is a JSON-RPC 2.0 Request (notifications may omit `id`). */
function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (record.jsonrpc !== '2.0') {
    return false;
  }
  if (typeof record.method !== 'string' || record.method.length === 0) {
    return false;
  }
  if (record.id !== undefined && typeof record.id !== 'string' && typeof record.id !== 'number') {
    return false;
  }
  if (
    record.params !== undefined &&
    (record.params === null || typeof record.params !== 'object' || Array.isArray(record.params))
  ) {
    return false;
  }
  return true;
}

/** A parse-error response line (id is always null: the request id may be unknown). */
function parseErrorLine(message: string): string {
  return JSON.stringify({
    jsonrpc: '2.0',
    id: null,
    error: { code: PARSE_ERROR, message },
  });
}

function errorResponse(
  id: JsonRpcId | null | undefined,
  code: number,
  message: string,
): JsonRpcResponse {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

/** A tools/call result: one text block, flagged when the tool failed. */
function textResult(id: JsonRpcId | undefined, text: string, isError = false): JsonRpcResponse {
  const content = [{ type: 'text', text }];
  return { jsonrpc: '2.0', id, result: isError ? { content, isError } : { content } };
}

function initializeResult(
  id: JsonRpcId | undefined,
  params: JsonRpcRequest['params'],
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    result: {
      protocolVersion: negotiateProtocolVersion(params?.protocolVersion),
      capabilities: serverCapabilities(),
      serverInfo: serverInfo(),
    },
  };
}

export type { JsonRpcId, JsonRpcRequest, JsonRpcResponse } from './protocol.types.js';
export {
  errorResponse,
  INVALID_PARAMS,
  INVALID_REQUEST,
  initializeResult,
  isJsonRpcRequest,
  LATEST_LEGACY_PROTOCOL_VERSION,
  LATEST_PROTOCOL_VERSION,
  METHOD_NOT_FOUND,
  MODERN_PROTOCOL_VERSIONS,
  negotiateProtocolVersion,
  parseErrorLine,
  SUPPORTED_PROTOCOL_VERSIONS,
  serverCapabilities,
  serverInfo,
  textResult,
};
