import process from 'node:process';
import type { LicenseOptions } from '../license/license.js';
import type { JsonRpcRequest, JsonRpcResponse } from '../types.js';
import { SERVER_VERSION } from '../version.js';
import { ToolExecutor } from './executor.js';
import { LineFramer } from './framing.js';
import { negotiateProtocolVersion } from './protocol.js';
import { findToolDefinition, MCP_TOOLS, validateToolParams } from './tools.js';

/** JSON-RPC 2.0 error codes the server answers with. */
const PARSE_ERROR = -32_700;
const METHOD_NOT_FOUND = -32_601;
const INVALID_PARAMS = -32_602;

type RequestId = JsonRpcRequest['id'];

const parseError = (message: string): string =>
  JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: PARSE_ERROR, message } });

/** The answer to a request line larger than MAX_REQUEST_BYTES (the line itself is dropped). */
function oversizeError(): string {
  return parseError(
    `Parse error: request line exceeds maximum allowed size of ${MAX_REQUEST_BYTES} bytes.`,
  );
}

function errorResponse(id: RequestId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/** A tools/call result: one text block, flagged when the tool failed. */
function textResult(id: RequestId, text: string, isError = false): JsonRpcResponse {
  const content = [{ type: 'text', text }];
  return { jsonrpc: '2.0', id, result: isError ? { content, isError } : { content } };
}

function initializeResult(id: RequestId, params: JsonRpcRequest['params']): JsonRpcResponse {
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

/** 1 MiB: a DoS guard per JSON-RPC frame. */
export const MAX_REQUEST_BYTES = 1_048_576;

export class FredoQaMcpServer {
  private licenseKey?: string;
  private readonly licenseOptions: LicenseOptions;

  /**
   * @param licenseSource Signed license JSON or a path to it. When omitted, the license file
   *   is discovered (user config, then project `.qa-license.json`).
   */
  constructor(licenseSource?: string, licenseOptions: LicenseOptions = {}) {
    this.licenseKey = licenseSource;
    this.licenseOptions = licenseOptions;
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
      const request = JSON.parse(trimmed) as JsonRpcRequest;
      const response = this.handleRequest(request);
      return request.id === undefined ? null : JSON.stringify(response);
    } catch (err) {
      return parseError(`Parse error: ${(err as Error).message}`);
    }
  }

  /** tools/call: an unknown tool or invalid arguments are protocol errors; a failing tool is not. */
  private callTool(id: RequestId, params: JsonRpcRequest['params']): JsonRpcResponse {
    const toolName = params?.name as string;
    const toolArgs = (params?.arguments || {}) as Record<string, unknown>;
    const toolDef = findToolDefinition(toolName);
    if (!toolDef) {
      return errorResponse(id, METHOD_NOT_FOUND, `Tool not found: '${toolName}'`);
    }
    const validationError = validateToolParams(toolDef, toolArgs);
    if (validationError) {
      return errorResponse(
        id,
        INVALID_PARAMS,
        `Invalid params for tool '${toolName}': ${validationError}`,
      );
    }
    try {
      const text = ToolExecutor.execute(toolName, toolArgs, {
        licenseKey: this.licenseKey,
        setLicenseKey: (key) => this.setLicenseKey(key),
        licenseOptions: this.licenseOptions,
      });
      return textResult(id, text);
    } catch (error) {
      return textResult(
        id,
        `Error executing tool '${toolName}': ${(error as Error).message}`,
        true,
      );
    }
  }
}
