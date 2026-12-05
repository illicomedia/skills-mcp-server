import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ToolExecutor } from '../../dist/server/executor.js';
import type { JsonRpcRequest } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer, MAX_REQUEST_BYTES } from '../../dist/server/server.js';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { runStdio } from '../helpers/mcp-fixture.ts';

describe('server › server', () => {
  test('MCP Server: Handles initialize handshake', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {},
    };
    const res = await server.handleRequest(req);
    assert.strictEqual(res.id, 1);
    const result = res.result as { serverInfo: { name: string } };
    assert.strictEqual(result.serverInfo.name, '@illicomedia/skills-mcp-server');
  });

  test('MCP Server: tools/list returns all registered MCP tools', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    };
    const res = await server.handleRequest(req);
    const { tools } = res.result as { tools: Array<{ name: string }> };
    assert.strictEqual(tools.length, 9);
    const names = tools.map((t) => t.name);
    assert.ok(names.includes('list_skills'));
    assert.ok(names.includes('get_skill_rules'));
    assert.ok(names.includes('quick_check'));
    assert.ok(names.includes('verify_license'));
    assert.ok(names.includes('install_skill'));
    assert.ok(names.includes('sync_workspace_skills'));
    assert.ok(names.includes('prune_skills'));
    assert.ok(names.includes('set_license_key'));
    assert.ok(names.includes('get_version'));
  });

  test('Server: handleRequest ping and initialized notifications', async () => {
    const server = new FredoQaMcpServer();
    const pingRes = await server.handleRequest({
      jsonrpc: '2.0',
      id: 10,
      method: 'ping',
    });
    assert.strictEqual(pingRes.id, 10);
    assert.deepStrictEqual(pingRes.result, {});

    const initRes = await server.handleRequest({
      jsonrpc: '2.0',
      id: 11,
      method: 'notifications/initialized',
    });
    assert.strictEqual(initRes.id, 11);
  });

  test('Server: handleRequest captures tool execution exceptions gracefully', async () => {
    const server = new FredoQaMcpServer();
    // Pass an invalid project path or induce an error in tool execution
    const originalExecute = ToolExecutor.execute;
    ToolExecutor.execute = () => {
      throw new Error('Forced execution failure');
    };
    try {
      const res = await server.handleRequest({
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'list_skills', arguments: {} },
      });
      assert.strictEqual(res.id, 99);
      const result = res.result as { isError: boolean; content: Array<{ text: string }> };
      assert.strictEqual(result.isError, true);
      assert.match(result.content[0].text, /Forced execution failure/u);
    } finally {
      ToolExecutor.execute = originalExecute;
    }
  });

  test('Server: startStdio handles valid lines, empty lines, and parse errors', async () => {
    const outputText = await runStdio(new FredoQaMcpServer(), (input) => {
      // 1. Empty lines should be ignored
      input.push('   \n');
      input.push('\n');
      // 2. Valid ping request
      input.push('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
      // 3. Notification (no id)
      input.push('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      // 4. Malformed JSON (parse error)
      input.push('{ broken json \n');
    });

    const lines = outputText
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.strictEqual(lines.length, 2); // 1 ping response + 1 parse error response

    // Check ping response
    assert.strictEqual(lines[0].id, 1);
    assert.deepStrictEqual(lines[0].result, {});

    // Check parse error response
    assert.strictEqual(lines[1].id, null);
    assert.strictEqual(lines[1].error.code, -32_700);
  });

  test('tools/call works without arguments', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const response = await server.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'get_version' },
    });
    assert.equal(response.error, undefined);
  });

  test('stdio lines: size limit, blank lines, notifications, bad JSON, requests', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const tooLong = JSON.parse(String(await server.handleLine('x'.repeat(MAX_REQUEST_BYTES + 1))));
    assert.equal(tooLong.error.code, -32_700);
    assert.match(tooLong.error.message, /maximum allowed size/u);
    assert.equal(await server.handleLine('   '), null);
    assert.equal(
      await server.handleLine('{"jsonrpc":"2.0","method":"notifications/initialized"}'),
      null,
    );
    assert.match(String(await server.handleLine('{oops')), /Parse error/u);
    assert.equal(
      JSON.parse(String(await server.handleLine('{"jsonrpc":"2.0","id":1,"method":"tools/list"}')))
        .id,
      1,
    );
  });
});
