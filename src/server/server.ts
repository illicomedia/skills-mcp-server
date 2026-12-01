import process from 'node:process';
import { errorMessage } from '../error-message.js';
import type { LicenseOptions } from '../license/license.js';
import { SKILL_CATALOG, type SkillCatalog } from '../skills/skill-catalog.js';
import { ToolExecutor } from './executor.js';
import { LineFramer } from './framing.js';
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
  textResult,
} from './protocol.js';
import { findTool, MCP_TOOLS } from './tools/registry.js';
import { validateToolParams } from './tools/validate.js';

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

class FredoQaMcpServer {
  private licenseKey?: string;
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
    this.licenseKey = licenseSource;
    this.licenseOptions = licenseOptions;
    this.catalog = catalog;
  }

  setLicenseKey(key: string): void {
    this.licenseKey = key;
  }

  handleRequest(request: JsonRpcRequest): JsonRpcResponse {
    const { id, method, params } = request;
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
        return this.callTool(id, params);
      default:
        return errorResponse(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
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

  /**
   * tools/call: a malformed call, an unknown tool or invalid arguments are protocol errors
   * (-32602); a tool that fails is a result flagged isError.
   */
  private callTool(id: JsonRpcId | undefined, params: JsonRpcRequest['params']): JsonRpcResponse {
    const name = params?.name;
    if (typeof name !== 'string') {
      return errorResponse(
        id,
        INVALID_PARAMS,
        'Invalid params: name must be a tool name (a string).',
      );
    }
    const args = params?.arguments === undefined ? {} : params.arguments;
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      return errorResponse(id, INVALID_PARAMS, 'Invalid params: arguments must be an object.');
    }
    const tool = findTool(name);
    if (tool === undefined) {
      return errorResponse(id, INVALID_PARAMS, `Unknown tool: ${name}`);
    }
    const validationError = validateToolParams(tool.definition, args as Record<string, unknown>);
    if (validationError) {
      return errorResponse(
        id,
        INVALID_PARAMS,
        `Invalid params for tool '${name}': ${validationError}`,
      );
    }
    try {
      const text = ToolExecutor.execute(name, args as Record<string, unknown>, {
        licenseKey: this.licenseKey,
        setLicenseKey: (key) => this.setLicenseKey(key),
        licenseOptions: this.licenseOptions,
        catalog: this.catalog,
      });
      return textResult(id, text);
    } catch (error) {
      const message = errorMessage(error);
      return textResult(id, `Error executing tool '${name}': ${message}`, true);
    }
  }
}

export { FredoQaMcpServer, MAX_REQUEST_BYTES };
