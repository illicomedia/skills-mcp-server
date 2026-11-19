/**
 * MCP / JSON-RPC protocol: version negotiation, standard error codes, and response builders.
 */

import { SERVER_VERSION } from '../version.js';
import type { JsonRpcId, JsonRpcRequest, JsonRpcResponse } from './protocol.types.js';

/** The newest MCP revision this server implements. */
const LATEST_PROTOCOL_VERSION = '2024-11-05';

/** Every MCP revision this server implements, newest first. */
const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = Object.freeze([LATEST_PROTOCOL_VERSION]);

/** JSON-RPC 2.0: invalid JSON was received. */
const PARSE_ERROR = -32_700;
/** JSON-RPC 2.0: valid JSON that is not a Request object. */
const INVALID_REQUEST = -32_600;
/** JSON-RPC 2.0: the method does not exist. */
const METHOD_NOT_FOUND = -32_601;
/** JSON-RPC 2.0: invalid method parameters. */
const INVALID_PARAMS = -32_602;
/** JSON-RPC 2.0: internal JSON-RPC error (reserved; tool failures use isError instead). */
const INTERNAL_ERROR = -32_603;

/**
 * Version negotiation of `initialize`: a supported version asked for by the client is
 * answered as is, anything else (unknown, future, malformed, not a string) with the
 * newest version this server supports.
 */
function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === 'string' && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : LATEST_PROTOCOL_VERSION;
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
      capabilities: { tools: {} },
      serverInfo: {
        name: '@illicomedia/skills-mcp-server',
        version: SERVER_VERSION,
        description: 'Official Fredo QA Skills Model Context Protocol Server',
      },
    },
  };
}

export type { JsonRpcId, JsonRpcRequest, JsonRpcResponse } from './protocol.types.js';
/** @public Dist-surface codes (not referenced inside src/; clients and the surface pin use them). */
export {
  errorResponse,
  INTERNAL_ERROR,
  INVALID_PARAMS,
  INVALID_REQUEST,
  initializeResult,
  isJsonRpcRequest,
  LATEST_PROTOCOL_VERSION,
  METHOD_NOT_FOUND,
  negotiateProtocolVersion,
  PARSE_ERROR,
  parseErrorLine,
  SUPPORTED_PROTOCOL_VERSIONS,
  textResult,
};
