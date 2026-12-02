/**
 * The modern era of MCP (revision 2026-07-28, modelcontextprotocol.io/specification/2026-07-28):
 * no handshake; every request carries its protocol version and client capabilities in `_meta`,
 * and is served from them alone. Every result carries `resultType` and the server's identity.
 */

import { isObject, type JsonObject, own } from '../json.js';
import type { ConfirmationContext } from './confirmation.js';
import { INVALID_PARAMS, MODERN_PROTOCOL_VERSIONS, serverInfo } from './protocol.js';
import type { JsonRpcError } from './protocol.types.js';

const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion';
const CAPABILITIES_KEY = 'io.modelcontextprotocol/clientCapabilities';
const SERVER_INFO_KEY = 'io.modelcontextprotocol/serverInfo';

/** The spec's UnsupportedProtocolVersion error. */
const UNSUPPORTED_PROTOCOL_VERSION = -32_022;

/** How long a client may cache discover and tools/list: both change only with a new release. */
const TTL_MS = 3_600_000;

/** The request's `_meta` when it is an object of its own, else an empty one. */
function metaOf(params: unknown): JsonObject {
  const meta = isObject(params) ? own(params, '_meta') : undefined;
  return isObject(meta) ? meta : {};
}

/**
 * The era of a request (a dual-era server): `initialize` always opens the legacy handshake;
 * `server/discover`, or a request whose own `_meta` carries a per-request protocol field, is
 * modern; anything else is legacy.
 */
function isModernRequest(method: string, params: unknown): boolean {
  if (method === 'initialize') {
    return false;
  }
  const meta = metaOf(params);
  return (
    method === 'server/discover' ||
    Object.hasOwn(meta, VERSION_KEY) ||
    Object.hasOwn(meta, CAPABILITIES_KEY)
  );
}

function missing(key: string, expected: string): JsonRpcError {
  return {
    code: INVALID_PARAMS,
    message: `Invalid params: _meta["${key}"] is required and must be ${expected}.`,
  };
}

/**
 * Why a modern request cannot be served, or null. The version is checked first, so a client of a
 * future revision (whose required fields this server cannot know) is told which version to use.
 * Only modern revisions are listed: a legacy one is reached through `initialize`, never per request.
 */
function modernRequestError(params: unknown): JsonRpcError | null {
  const meta = metaOf(params);
  const version = own(meta, VERSION_KEY);
  if (typeof version !== 'string') {
    return missing(VERSION_KEY, 'a string');
  }
  if (!MODERN_PROTOCOL_VERSIONS.includes(version)) {
    return {
      code: UNSUPPORTED_PROTOCOL_VERSION,
      message: 'Unsupported protocol version',
      data: { supported: [...MODERN_PROTOCOL_VERSIONS], requested: version },
    };
  }
  return isObject(own(meta, CAPABILITIES_KEY)) ? null : missing(CAPABILITIES_KEY, 'an object');
}

/**
 * What a modern request says about confirmations: its declared capabilities and its
 * `inputResponses`, own properties only. Called once `modernRequestError` passed, so `params` is
 * an object whose `_meta` declares the capabilities as an object.
 */
function confirmationContext(params: JsonObject): ConfirmationContext {
  return {
    capabilities: own(metaOf(params), CAPABILITIES_KEY) as JsonObject,
    inputResponses: own(params, 'inputResponses'),
  };
}

/** A modern result: the method's result, `resultType` (complete unless set) and the server identity. */
function completeResult(result: JsonObject): JsonObject {
  return { resultType: 'complete', ...result, _meta: { [SERVER_INFO_KEY]: serverInfo() } };
}

/** A modern result every client may cache alike: it holds nothing about the user. */
function cacheableResult(result: JsonObject): JsonObject {
  return { ...completeResult(result), ttlMs: TTL_MS, cacheScope: 'public' };
}

/** The `server/discover` result: the versions a modern request may use, and the capabilities. */
function discoverResult(capabilities: JsonObject): JsonObject {
  return cacheableResult({ supportedVersions: [...MODERN_PROTOCOL_VERSIONS], capabilities });
}

export {
  cacheableResult,
  completeResult,
  confirmationContext,
  discoverResult,
  isModernRequest,
  modernRequestError,
};
