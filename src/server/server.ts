import process from 'node:process';
import { errorMessage } from '../error-message.js';
import { isObject, type JsonObject } from '../json.js';
import type { LicenseOptions } from '../license/license.js';
import { SKILL_CATALOG, type SkillCatalog } from '../skills/skill-catalog.js';
import { confirmationGate } from './confirmation.js';
import { ToolExecutor } from './executor.js';
import { LineFramer } from './framing.js';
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
  toolError,
} from './protocol.js';
import {
  type Era,
  failedResult,
  type ResolvedCall,
  RUN_AS_ASKED,
  resolveCall,
  toolResult,
} from './tool-call.js';
import { findTool, MCP_TOOLS, MODERN_TOOLS } from './tools/registry.js';
import type { SharedTool, ToolHandler } from './tools/types.js';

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
  if (!isObject(value)) {
    return null;
  }
  const { id } = value;
  return typeof id === 'string' || typeof id === 'number' ? id : null;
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
  async handleRequest(request: JsonRpcRequest): Promise<JsonRpcResponse> {
    const { id, method, params } = request;
    return await (isModernRequest(method, params)
      ? this.#handleModern(id, method, params)
      : this.#handleLegacy(id, method, params));
  }

  /** A request of the legacy era (MCP 2024-11-05, after or without `initialize`). */
  #handleLegacy(
    id: JsonRpcId | undefined,
    method: string,
    params: Params,
  ): JsonRpcResponse | Promise<JsonRpcResponse> {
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
        return this.#callTool(id, params, this.#legacyEra());
      default:
        return errorResponse(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  /** A request of the modern era (MCP 2026-07-28): served from its own `_meta` alone. */
  async #handleModern(
    id: JsonRpcId | undefined,
    method: string,
    params: Params,
  ): Promise<JsonRpcResponse> {
    const error = modernRequestError(params);
    if (error !== null) {
      return errorResponse(id, error.code, error.message, error.data);
    }
    switch (method) {
      case 'server/discover':
        return { jsonrpc: '2.0', id, result: discoverResult(serverCapabilities()) };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: cacheableResult({ tools: MODERN_TOOLS }) };
      case 'tools/call': {
        const response = await this.#callTool(id, params, this.#modernEra(params as JsonObject));
        return isObject(response.result)
          ? { ...response, result: completeResult(response.result) }
          : response;
      }
      default:
        return errorResponse(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  /** The legacy era: the session license, kept when a verified license_key comes with a call. */
  #legacyEra(): Era {
    return {
      find: (name) => findTool(name),
      session: {
        licenseKey: this.sessionLicense ?? this.configuredLicense,
        keepLicense: (key) => this.setLicenseKey(key),
      },
      gate: () => RUN_AS_ASKED,
      invalidArguments: (id, message) => errorResponse(id, INVALID_PARAMS, message),
      result: (id, output) => toolResult(id, output, false),
      failed: (id, _call, text) => toolError(id, text),
    };
  }

  /**
   * The modern era (2026-07-28): stateless, so the configured license only and nothing kept; the
   * user confirms writes when the client can ask; invalid arguments are a tool error the model can
   * correct; answers are structured too, a failed call's included, when the tool has a schema.
   */
  #modernEra(params: JsonObject): Era<SharedTool> {
    const confirmation = confirmationContext(params);
    return {
      find: (name) => findTool(name, true),
      session: { licenseKey: this.configuredLicense },
      gate: (tool, args) => confirmationGate(confirmation, tool, args, this.catalog),
      invalidArguments: (id, message, call) => failedResult(id, call, message, message),
      result: (id, output) => toolResult(id, output, true),
      failed: failedResult,
    };
  }

  /**
   * tools/call, in both eras, in order: a malformed call or an unknown tool (-32602), the
   * arguments' check, the user's confirmation, then the tool. A tool that fails is a result
   * flagged isError.
   */
  async #callTool<T extends ToolHandler>(
    id: JsonRpcId | undefined,
    params: Params,
    era: Era<T>,
  ): Promise<JsonRpcResponse> {
    const call = resolveCall(params, era);
    if ('error' in call) {
      return call.invalidArguments
        ? era.invalidArguments(id, call.error, call.invalidArguments)
        : errorResponse(id, INVALID_PARAMS, call.error);
    }
    try {
      return await this.#runTool(id, call, era);
    } catch (error) {
      const message = errorMessage(error);
      const text = `Error executing tool '${call.tool.definition.name}': ${message}`;
      return era.failed(id, call, text, message);
    }
  }

  /** The confirmation step, then the tool; what either answers. */
  async #runTool<T extends ToolHandler>(
    id: JsonRpcId | undefined,
    { tool, args }: ResolvedCall<T>,
    era: Era<T>,
  ): Promise<JsonRpcResponse> {
    const gate = era.gate(tool, args);
    if ('error' in gate) {
      return errorResponse(id, gate.error.code, gate.error.message);
    }
    if ('refused' in gate) {
      return era.failed(id, { tool, args }, gate.refused, gate.refused);
    }
    if ('answer' in gate) {
      return { jsonrpc: '2.0', id, result: gate.answer };
    }
    const session = { ...era.session, licenseOptions: this.licenseOptions, catalog: this.catalog };
    return era.result(id, await ToolExecutor.execute(tool, args, session));
  }

  /**
   * Serves stdio: one request at a time, in the order received, so answers keep that order and a
   * call sees the session the previous one left (a license check makes a call wait on the network).
   */
  startStdio(): void {
    const write = (output: string | null): void => {
      if (output !== null) {
        process.stdout.write(`${output}\n`);
      }
    };
    let queue: Promise<void> = Promise.resolve();
    const answer = (output: () => Promise<string | null> | string | null): void => {
      queue = queue.then(async () => write(await output()));
    };
    const framer = new LineFramer(
      MAX_REQUEST_BYTES,
      (line) => answer(() => this.handleLine(line)),
      () => answer(oversizeError),
    );
    process.stdin.on('data', (chunk: Buffer) => framer.push(chunk));
    process.stdin.on('end', () => framer.end());
  }

  /** One line of the stdio protocol: the JSON to answer with, or null when no answer is due. */
  async handleLine(line: string): Promise<string | null> {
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
      const response = await this.handleRequest(parsed);
      return parsed.id === undefined ? null : JSON.stringify(response);
    } catch (error) {
      const message = errorMessage(error);
      return parseErrorLine(`Parse error: ${message}`);
    }
  }
}

export { FredoQaMcpServer, MAX_REQUEST_BYTES };
