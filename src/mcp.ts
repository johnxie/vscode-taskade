// Facts about the hosted Taskade MCP server, and the choice of editor API.
// This file does not import `vscode`, so the unit tests can run it in Node.

export const TASKADE_MCP_URL = 'https://www.taskade.com/mcp';

// Must match `contributes.mcpServerDefinitionProviders[0].id` in package.json.
export const MCP_PROVIDER_ID = 'taskade';
export const MCP_SERVER_LABEL = 'Taskade';
export const CURSOR_SERVER_NAME = 'taskade';

// With a token, the server gets it as a Bearer header. Without one, the editor
// runs the OAuth sign-in that the server advertises.
export function mcpHeaders(token: string | undefined): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface CursorRemoteServerConfig {
  name: string;
  server: { url: string; headers?: Record<string, string> };
}

// Shape of `vscode.cursor.mcp.registerServer` in Cursor.
export function cursorServerConfig(token: string): CursorRemoteServerConfig {
  return { name: CURSOR_SERVER_NAME, server: { url: TASKADE_MCP_URL, headers: mcpHeaders(token) } };
}

export type McpHost = 'cursor' | 'vscode' | 'none';

export interface McpApiShape {
  cursor?: { mcp?: { registerServer?: unknown } };
  lm?: { registerMcpServerDefinitionProvider?: unknown };
}

// Cursor has its own MCP API. VS Code 1.101 and later has the provider API.
// Other editors get the server URL to add by hand.
export function detectMcpHost(api: McpApiShape): McpHost {
  if (typeof api.cursor?.mcp?.registerServer === 'function') {
    return 'cursor';
  }
  if (typeof api.lm?.registerMcpServerDefinitionProvider === 'function') {
    return 'vscode';
  }
  return 'none';
}
