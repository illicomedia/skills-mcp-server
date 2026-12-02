import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { findTool, MCP_TOOLS } from '../../dist/server/tools/registry.js';

describe('server › tools-registry', () => {
  test('every advertised tool has its handler, under a unique name', () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    assert.equal(new Set(names).size, names.length);
    for (const tool of MCP_TOOLS) {
      const handler = findTool(tool.name);
      assert.ok(handler, tool.name);
      assert.equal(handler.definition, tool);
      assert.equal(typeof handler.run, 'function');
    }
  });

  test('findTool: only a tool name finds a tool; an inherited name never does', () => {
    for (const name of ['nope', 'constructor', '__proto__', 'hasOwnProperty', '']) {
      assert.equal(findTool(name), undefined, name);
    }
  });

  test('findTool: a modern request reaches every tool but the legacy-only one', () => {
    assert.equal(findTool('set_license_key')?.definition.name, 'set_license_key');
    assert.equal(findTool('set_license_key', true), undefined);
    assert.equal(findTool('get_version', true)?.definition.name, 'get_version');
  });

  test('the registry is frozen: no module can add, remove or reorder a tool', () => {
    assert.ok(Object.isFrozen(MCP_TOOLS));
  });
});
