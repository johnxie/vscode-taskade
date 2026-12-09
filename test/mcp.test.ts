import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cursorServerConfig, detectMcpHost, mcpHeaders, TASKADE_MCP_URL } from '../src/mcp';

test('the server URL is the hosted Taskade MCP server', () => {
  assert.equal(TASKADE_MCP_URL, 'https://www.taskade.com/mcp');
});

test('mcpHeaders adds a Bearer header only when a token exists', () => {
  assert.deepEqual(mcpHeaders('tskdp_x'), { Authorization: 'Bearer tskdp_x' });
  assert.deepEqual(mcpHeaders(undefined), {});
  assert.deepEqual(mcpHeaders(''), {});
});

test('cursorServerConfig matches the Cursor registerServer shape', () => {
  assert.deepEqual(cursorServerConfig('tskdp_x'), {
    name: 'taskade',
    server: { url: 'https://www.taskade.com/mcp', headers: { Authorization: 'Bearer tskdp_x' } },
  });
});

test('detectMcpHost prefers the Cursor API, then the VS Code provider API', () => {
  const fn = () => undefined;
  assert.equal(
    detectMcpHost({ cursor: { mcp: { registerServer: fn } }, lm: { registerMcpServerDefinitionProvider: fn } }),
    'cursor',
  );
  assert.equal(detectMcpHost({ lm: { registerMcpServerDefinitionProvider: fn } }), 'vscode');
  assert.equal(detectMcpHost({ lm: {} }), 'none');
  assert.equal(detectMcpHost({}), 'none');
});
