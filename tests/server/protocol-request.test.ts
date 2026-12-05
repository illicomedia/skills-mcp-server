import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isJsonRpcRequest } from '../../dist/server/protocol.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';

describe('server › protocol-request', () => {
  test('isJsonRpcRequest: rejects null, arrays, bad version, empty method, bad id and bad params', () => {
    assert.equal(isJsonRpcRequest(null), false);
    assert.equal(isJsonRpcRequest([]), false);
    assert.equal(isJsonRpcRequest('ping'), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '1.0', method: 'ping' }), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: '' }), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: 'ping', id: true }), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: 'ping', id: {} }), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: 'ping', params: null }), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: 'ping', params: [] }), false);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: 'ping' }), true);
    assert.equal(isJsonRpcRequest({ jsonrpc: '2.0', method: 'ping', id: 1, params: {} }), true);
  });

  test('handleLine: non-object JSON yields invalid request with null id', async () => {
    const server = new FredoQaMcpServer();
    for (const line of ['null', '[]', 'true', '"x"']) {
      const res = JSON.parse(String(await server.handleLine(line))) as {
        id: unknown;
        error: { code: number };
      };
      assert.equal(res.id, null, line);
      assert.equal(res.error.code, -32_600, line);
    }
  });

  test('handleLine: invalid request keeps a string or number id, drops other id types', async () => {
    const server = new FredoQaMcpServer();
    const keep = JSON.parse(
      String(await server.handleLine('{"jsonrpc":"1.0","id":"keep-me","method":"ping"}')),
    ) as { id: unknown };
    assert.equal(keep.id, 'keep-me');
    const drop = JSON.parse(
      String(await server.handleLine('{"jsonrpc":"1.0","id":true,"method":"ping"}')),
    ) as { id: unknown };
    assert.equal(drop.id, null);
  });
});
