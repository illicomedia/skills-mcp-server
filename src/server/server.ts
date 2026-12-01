import process from 'node:process';
import { errorMessage } from '../error-message.js';
import type { LicenseOptions } from '../license/license.js';
import { SKILL_CATALOG, type SkillCatalog } from '../skills/skill-catalog.js';
import { type ConfirmationContext, confirmationGate } from './confirmation.js';
import { ToolExecutor } from './executor.js';
import { LineFramer } from './framing.js';
import { isObject } from './json.js';
import {
  cacheableResult,
  completeResult,
  confirmationContext,
  discoverResult,
  isModernRequest,
  modernRequestError,
} from './modern.js';
import {
  errorResponse,
  INVALID_PARAMS,
  INVALID_REQUEST,
  initializeResult,
  isJsonRpcRequest,
  type JsonRpcId,
  type JsonRpcRequest,
  type JsonRpcResponse,
  METHOD_NOT_FOUND,
  parseErrorLine,
  serverCapabilities,
  textResult,
} from './protocol.js';
import { findTool, MCP_TOOLS, MODERN_TOOLS } from './tools/registry.js';
import type { ToolHandler, ToolOutput } from './tools/types.js';
import { validateToolParams } from './tools/validate.js';

type Params = JsonRpcRequest['params'];

/** 1 MiB: a DoS guard per JSON-RPC frame. */
const MAX_REQUEST_BYTES = 1_048_576;

/** The answer to a request line larger than MAX_REQUEST_BYTES (the line itself is dropped). */
function oversizeError(): string {
  return parseErrorLine(
    `Parse error: request line exceeds maximum allowed size of ${MAX_REQUEST_BYTES} bytes.`,
  );
}

/** Best-effort id from a parsed value that failed `isJsonRpcRequest`. */
function idFromUnknown(value: unknown): JsonRpcId | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const { id } = value as { id?: unknown };
  return typeof id === 'string' || typeof id === 'number' ? id : null;
}

/** What a tool call may use: its era, its license, and where a verified license_key goes. */
interface CallContext {
  /** MCP 2026-07-28: arguments failing the input schema are a tool error, not a JSON-RPC one. */
  readonly modern: boolean;
  readonly license: string | undefined;
  readonly keepLicense: (key: string) => void;
  /** Modern only: what the request says about confirming a write (confirmation.ts). */
  readonly confirmation?: ConfirmationContext;
}

/** A modern request keeps nothing: a verified `license_key` serves its own call only. */
function keepNothing(): void {
  // Stateless by the 2026-07-28 revision: nothing outlives the request.
}

/** A tools/call whose name, arguments and tool are known and valid. */
interface ResolvedCall {
  readonly name: string;
  readonly tool: ToolHandler;
  readonly args: Record<string, unknown>;
}

/**
 * What a tools/call asks for, or why it cannot be served: a malformed call or an unknown tool, or
 * arguments that fail the tool's input schema (`invalidArguments`: a tool error in modern).
 */
function resolveCall(
  params: Params,
  modern: boolean,
): ResolvedCall | { error: string; invalidArguments?: true } {
  const name = params?.name;
  if (typeof name !== 'string') {
    return { error: 'Invalid params: name must be a tool name (a string).' };
  }
  const args = params?.arguments === undefined ? {} : params.arguments;
  if (!isObject(args)) {
    return { error: 'Invalid params: arguments must be an object.' };
  }
  const tool = findTool(name, modern);
  if (tool === undefined) {
    return { error: `Unknown tool: ${name}` };
  }
  const invalid = validateToolParams(tool.definition, args);
  return invalid
    ? { error: `Invalid params for tool '${name}': ${invalid}`, invalidArguments: true }
    : { name, tool, args };
}

/**
 * A tool's answer as a result: text as is; a JSON object as text for every client and, for a
 * modern one, as the same object in structuredContent (2026-07-28: a tool with an outputSchema
 * returns structuredContent, and should also return it serialized as text).
 */
function toolResult(
  id: JsonRpcId | undefined,
  output: ToolOutput,
  modern: boolean,
): JsonRpcResponse {
  if (typeof output === 'string') {
    return textResult(id, output);
  }
  const response = textResult(id, JSON.stringify(output, null, 2));
  return modern
    ? { ...response, result: { ...(response.result as object), structuredContent: output } }
    : response;
}

class FredoQaMcpServer {
  /** The license the server was started with: process configuration, read by both eras. */
  private readonly configuredLicense: string | undefined;
  /** The legacy session license (set_license_key); a modern request never reads it. */
  private sessionLicense: string | undefined;
  private readonly licenseOptions: LicenseOptions;
  private readonly catalog: SkillCatalog;

  /**
   * @param licenseSource Signed license JSON or a path to it. When omitted, the license file
   *   is discovered (user config, then project `.qa-license.json`).
   * @param catalog The skill catalog to serve and verify skills against: the shipped one.
   */
  constructor(
    licenseSource?: string,
    licenseOptions: LicenseOptions = {},
    catalog: SkillCatalog = SKILL_CATALOG,
  ) {
    this.configuredLicense = licenseSource;
    this.licenseOptions = licenseOptions;
    this.catalog = catalog;
  }

  /** Sets the legacy session license, as set_license_key does. */
  setLicenseKey(key: string): void {
    this.sessionLicense = key;
  }

  /** One request, in the era it selects (a dual-era server, MCP 2026-07-28 versioning). */
  handleRequest(request: JsonRpcRequest): JsonRpcResponse {
    const { id, method, params } = request;
    return isModernRequest(method, params)
      ? this.#handleModern(id, method, params)
      : this.#handleLegacy(id, method, params);
  }

  /** A request of the legacy era (MCP 2024-11-05, after or without `initialize`). */
  #handleLegacy(id: JsonRpcId | undefined, method: string, params: Params): JsonRpcResponse {
    switch (method) {
      case 'initialize':
        return initializeResult(id, params);
      case 'notifications/initialized':
        return { jsonrpc: '2.0', id };
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      case 'tools/call':
        return this.#callTool(id, params, {
          modern: false,
          license: this.sessionLicense ?? this.configuredLicense,
          keepLicense: (key) => this.setLicenseKey(key),
        });
      default:
        return errorResponse(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  /** A request of the modern era (MCP 2026-07-28): served from its own `_meta` alone. */
  #handleModern(id: JsonRpcId | undefined, method: string, params: Params): JsonRpcResponse {
    const error = modernRequestError(params);
    if (error !== null) {
      return { jsonrpc: '2.0', id: id ?? null, error };
    }
    switch (method) {
      case 'server/discover':
        return { jsonrpc: '2.0', id, result: discoverResult(serverCapabilities()) };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: cacheableResult({ tools: MODERN_TOOLS }) };
      case 'tools/call': {
        const response = this.#callTool(id, params, {
          modern: true,
          license: this.configuredLicense,
          keepLicense: keepNothing,
          confirmation: confirmationContext(params as Record<string, unknown>),
        });
        return isObject(response.result)
          ? { ...response, result: completeResult(response.result) }
          : response;
      }
      default:
        return errorResponse(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  /**
   * tools/call, in both eras, in order: a malformed call or an unknown tool (-32602), the
   * arguments' check (a JSON-RPC error in legacy, an isError result in modern), the user's
   * confirmation (modern), then the tool. A tool that fails is a result flagged isError.
   */
  #callTool(id: JsonRpcId | undefined, params: Params, context: CallContext): JsonRpcResponse {
    const call = resolveCall(params, context.modern);
    if ('error' in call) {
      return call.invalidArguments && context.modern
        ? textResult(id, call.error, true)
        : errorResponse(id, INVALID_PARAMS, call.error);
    }
    try {
      return this.#runTool(id, call, context);
    } catch (error) {
      return textResult(id, `Error executing tool '${call.name}': ${errorMessage(error)}`, true);
    }
  }

  /** The confirmation step (modern), then the tool; what either answers. */
  #runTool(id: JsonRpcId | undefined, call: ResolvedCall, context: CallContext): JsonRpcResponse {
    const { name, tool, args } = call;
    if (context.confirmation !== undefined) {
      // Modern: the user, not the model, may have to confirm the work first.
      const gate = confirmationGate(context.confirmation, tool, args, this.catalog);
      if ('error' in gate) {
        return { jsonrpc: '2.0', id: id ?? null, error: gate.error };
      }
      if ('answer' in gate) {
        return { jsonrpc: '2.0', id, result: gate.answer };
      }
    }
    const output = ToolExecutor.execute(name, args, {
      licenseKey: context.license,
      setLicenseKey: context.keepLicense,
      licenseOptions: this.licenseOptions,
      catalog: this.catalog,
    });
    return toolResult(id, output, context.modern);
  }

  startStdio(): void {
    const write = (output: string | null): void => {
      if (output !== null) {
        process.stdout.write(`${output}\n`);
      }
    };
    const framer = new LineFramer(
      MAX_REQUEST_BYTES,
      (line) => write(this.handleLine(line)),
      () => write(oversizeError()),
    );
    process.stdin.on('data', (chunk: Buffer) => framer.push(chunk));
    process.stdin.on('end', () => framer.end());
  }

  /** One line of the stdio protocol: the JSON to answer with, or null when no answer is due. */
  handleLine(line: string): string | null {
    if (Buffer.byteLength(line, 'utf8') > MAX_REQUEST_BYTES) {
      return oversizeError();
    }
    const trimmed = line.trim();
    if (!trimmed) {
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!isJsonRpcRequest(parsed)) {
        return JSON.stringify(
          errorResponse(idFromUnknown(parsed), INVALID_REQUEST, 'Invalid Request'),
        );
      }
      const response = this.handleRequest(parsed);
      return parsed.id === undefined ? null : JSON.stringify(response);
    } catch (error) {
      const message = errorMessage(error);
      return parseErrorLine(`Parse error: ${message}`);
    }
  }
}

export { FredoQaMcpServer, MAX_REQUEST_BYTES };
