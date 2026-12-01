import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  findToolHandler,
  HANDLER_LIST,
  HANDLERS,
  MCP_TOOLS,
} from '../../dist/server/tools/registry.js';

describe('server › tools-registry', () => {
  test('every handler definition name is unique and matches the HANDLERS key', () => {
    const names = HANDLER_LIST.map((handler) => handler.definition.name);
    assert.equal(new Set(names).size, names.length);
    for (const handler of HANDLER_LIST) {
      assert.equal(HANDLERS[handler.definition.name], handler);
      assert.equal(findToolHandler(handler.definition.name), handler);
    }
  });

  test('MCP_TOOLS is derived from HANDLER_LIST in the same order', () => {
    assert.deepEqual(
      MCP_TOOLS.map((tool) => tool.name),
      HANDLER_LIST.map((handler) => handler.definition.name),
    );
    assert.equal(MCP_TOOLS.length, HANDLER_LIST.length);
    assert.equal(Object.keys(HANDLERS).length, HANDLER_LIST.length);
  });

  test('every catalogued tool has a runnable handler', () => {
    for (const tool of MCP_TOOLS) {
      const handler = findToolHandler(tool.name);
      assert.ok(handler, tool.name);
      assert.equal(typeof handler.run, 'function');
      assert.equal(handler.definition, tool);
    }
  });
});
