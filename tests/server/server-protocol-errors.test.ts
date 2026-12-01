import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import type { JsonRpcRequest } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';

describe('server › server-protocol-errors', () => {
  test('MCP Protocol Negative: missing method returns code -32600', () => {
    const server = new FredoQaMcpServer();
    const res = JSON.parse(String(server.handleLine('{"jsonrpc":"2.0","id":100,"params":{}}'))) as {
      id: number;
      error: { code: number; message: string };
    };
    assert.strictEqual(res.id, 100);
    assert.strictEqual(res.error.code, -32_600);
    assert.match(res.error.message, /Invalid Request/iu);
  });

  test('MCP Protocol Negative: wrong jsonrpc version returns code -32600', () => {
    const server = new FredoQaMcpServer();
    const res = JSON.parse(
      String(server.handleLine('{"jsonrpc":"1.0","id":100,"method":"ping"}')),
    ) as { id: number; error: { code: number; message: string } };
    assert.strictEqual(res.id, 100);
    assert.strictEqual(res.error.code, -32_600);
    assert.match(res.error.message, /Invalid Request/iu);
  });

  test('MCP Protocol Negative: Unknown JSON-RPC method returns code -32601', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 101,
      method: 'unsupported/method',
      params: {},
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 101);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_601);
    assert.match(res.error.message, /Method not found/iu);
  });

  test('MCP Protocol Negative: Unknown tool name returns code -32601', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 102,
      method: 'tools/call',
      params: {
        name: 'non_existent_tool_xyz',
        arguments: {},
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 102);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_601);
    assert.match(res.error.message, /Tool not found/iu);
  });

  test('MCP Protocol Negative: Missing required parameter returns code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 103,
      method: 'tools/call',
      params: {
        name: 'get_skill_rules',
        arguments: {}, // Missing required 'skill_id'
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 103);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(res.error.message, /Missing required parameter: 'skill_id'/iu);
  });

  test('MCP Protocol Negative: Undeclared property violates additionalProperties: false with code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 104,
      method: 'tools/call',
      params: {
        name: 'list_skills',
        arguments: {
          category: 'core',
          injected_bad_param: 'malicious_payload', // Not declared in schema
        },
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 104);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(res.error.message, /does not allow additional properties/iu);
  });

  test('MCP Protocol Negative: String passed where boolean is expected returns code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 105,
      method: 'tools/call',
      params: {
        name: 'install_skill',
        arguments: {
          skill_id: 'qa-core',
          confirm: 'false', // String instead of boolean
        },
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 105);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(
      res.error.message,
      /Invalid type for parameter 'confirm': expected boolean, received string/iu,
    );
  });

  test('MCP Protocol Negative: Number 0 passed where boolean is expected returns code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 1051,
      method: 'tools/call',
      params: {
        name: 'install_skill',
        arguments: {
          skill_id: 'qa-core',
          confirm: 0, // Number instead of boolean
        },
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 1051);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(
      res.error.message,
      /Invalid type for parameter 'confirm': expected boolean, received number/iu,
    );
  });

  test('MCP Protocol Negative: Number passed where string is expected returns code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 106,
      method: 'tools/call',
      params: {
        name: 'list_skills',
        arguments: {
          category: 123, // Number instead of string
        },
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 106);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(
      res.error.message,
      /Invalid type for parameter 'category': expected string, received number/iu,
    );
  });

  test('MCP Protocol Negative: String passed where array is expected returns code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 107,
      method: 'tools/call',
      params: {
        name: 'sync_workspace_skills',
        arguments: {
          skills: 'qa-core', // String instead of array
        },
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 107);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(
      res.error.message,
      /Invalid type for parameter 'skills': expected array, received string/iu,
    );
  });

  test('MCP Protocol Negative: Non-string item in array parameter returns code -32602', () => {
    const server = new FredoQaMcpServer();
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 108,
      method: 'tools/call',
      params: {
        name: 'sync_workspace_skills',
        arguments: {
          skills: ['qa-core', 42], // Non-string item
        },
      },
    };
    const res = server.handleRequest(req);
    assert.strictEqual(res.id, 108);
    assert.ok(res.error);
    assert.strictEqual(res.error.code, -32_602);
    assert.match(res.error.message, /all items must be strings/iu);
  });
});
