import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import process from 'node:process';
import { createInterface } from 'node:readline';

export interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: number | string | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/**
 * A minimal MCP client over stdio for end-to-end tests: starts the built server as a child
 * process, writes one JSON-RPC message per line and matches answers by id. Every stdout line is
 * kept in `lines`, so a test can check that the server wrote nothing but valid JSON-RPC.
 */
export class StdioMcpClient {
  readonly lines: string[] = [];
  stderr = '';
  readonly #child: ReturnType<typeof spawn>;
  readonly #pending = new Map<string, (message: JsonRpcMessage) => void>();
  #nextId = 1;

  constructor(cliPath: string, cwd: string, env: NodeJS.ProcessEnv = {}) {
    this.#child = spawn(process.execPath, [cliPath], {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.#child.stderr?.on('data', (chunk) => {
      this.stderr += String(chunk);
    });
    const { stdout } = this.#child;
    assert.ok(stdout, 'the server is started with a piped stdout');
    createInterface({ input: stdout }).on('line', (line) => this.#receive(line));
  }

  /** Keeps the raw line; resolves the request it answers (a line that is not JSON resolves none). */
  #receive(line: string): void {
    this.lines.push(line);
    let message: JsonRpcMessage;
    try {
      message = JSON.parse(line) as JsonRpcMessage;
    } catch {
      return;
    }
    const key = JSON.stringify(message.id ?? null);
    this.#pending.get(key)?.(message);
    this.#pending.delete(key);
  }

  /** Sends a request (an automatic numeric id unless one is given) and waits for its answer. */
  request(method: string, params?: unknown, id?: number | string): Promise<JsonRpcMessage> {
    const requestId = id ?? this.#nextId;
    this.#nextId += 1;
    return new Promise((resolve, reject) => {
      this.#pending.set(JSON.stringify(requestId), resolve);
      this.write(`${JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params })}\n`, reject);
    });
  }

  /** Sends a notification: no id, so no answer is expected. */
  notify(method: string, params?: unknown): void {
    this.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  /** Writes raw text, for malformed input. */
  write(text: string, onError?: (error: Error) => void): void {
    this.#child.stdin?.write(text, (error) => {
      if (error) {
        onError?.(error);
      }
    });
  }

  /** Ends stdin and resolves with the exit code once the server has closed. */
  close(): Promise<number | null> {
    return new Promise((resolve) => {
      this.#child.on('close', (code) => resolve(code));
      this.#child.stdin?.end();
    });
  }
}
