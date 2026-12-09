import * as vscode from 'vscode';

import { Project, projectUrl, TaskadeApiError, TaskadeClient } from './api';
import {
  CURSOR_SERVER_NAME,
  cursorServerConfig,
  detectMcpHost,
  MCP_PROVIDER_ID,
  MCP_SERVER_LABEL,
  McpHost,
  mcpHeaders,
  TASKADE_MCP_URL,
} from './mcp';
import { taskContentFromSelection } from './tasks';
import { TaskadeTreeProvider, TreeNode } from './tree';

const TOKEN_KEY = 'taskade.personalAccessToken';
const LAST_PROJECT_KEY = 'taskade.lastProject';
const TOKEN_URL = 'https://www.taskade.com/settings/api';

// Cursor adds this namespace to the `vscode` module. VS Code does not have it.
interface CursorApi {
  mcp: {
    registerServer(config: ReturnType<typeof cursorServerConfig>): void;
    unregisterServer(name: string): void;
  };
}

export function activate(context: vscode.ExtensionContext): void {
  const secrets = context.secrets;
  const getToken = async () => (await secrets.get(TOKEN_KEY)) || undefined;
  const getClient = async () => {
    const token = await getToken();
    return token ? new TaskadeClient(token) : undefined;
  };

  const tree = new TaskadeTreeProvider(getClient);
  const mcpChanged = new vscode.EventEmitter<void>();
  const mcpHost: McpHost = detectMcpHost(vscode as unknown as Parameters<typeof detectMcpHost>[0]);
  const cursor = (vscode as unknown as { cursor?: CursorApi }).cursor;
  const mcpEnabled = () =>
    vscode.workspace.getConfiguration('taskade').get<boolean>('mcp.enabled', false);


  // Brings the editor in line with the `taskade.mcp.enabled` setting and the token.
  const syncMcp = async () => {
    if (mcpHost === 'vscode') {
      mcpChanged.fire();
      return;
    }
    if (mcpHost === 'cursor' && cursor != null) {
      // Register again from a clean state, so a new token replaces the old header.
      try {
        cursor.mcp.unregisterServer(CURSOR_SERVER_NAME);
      } catch {
        // The server was not registered.
      }
      const token = await getToken();
      if (mcpEnabled() && token != null) {
        cursor.mcp.registerServer(cursorServerConfig(token));
      }
    }
  };

  // Runs after this window or another window of the editor changes the token.
  let knownToken: string | undefined;
  const onTokenChange = async () => {
    const token = await getToken();
    if (token === knownToken) {
      return;
    }
    knownToken = token;
    await vscode.commands.executeCommand('setContext', 'taskade.hasToken', token != null);
    tree.refresh();
    await syncMcp();
  };

  const setToken = async (): Promise<boolean> => {
    const input = await vscode.window.showInputBox({
      title: 'Taskade personal access token',
      prompt: `Paste a personal access token. Create one at ${TOKEN_URL}`,
      password: true,
      ignoreFocusOut: true,
      validateInput: (value) => (value.trim() === '' ? 'Enter a token.' : undefined),
    });
    const token = input?.trim();
    if (!token) {
      return false;
    }
    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Checking the token with Taskade' },
        () => new TaskadeClient(token).listWorkspaces(),
      );
    } catch (error) {
      void showError(error);
      return false;
    }
    await secrets.store(TOKEN_KEY, token);
    await onTokenChange();
    void vscode.window.showInformationMessage('Taskade token saved.');
    return true;
  };

  const ensureClient = async (): Promise<TaskadeClient | undefined> => {
    const client = await getClient();
    if (client != null) {
      return client;
    }
    return (await setToken()) ? getClient() : undefined;
  };

  const addMcpServer = async () => {
    if (mcpHost === 'none') {
      await vscode.env.clipboard.writeText(TASKADE_MCP_URL);
      const choice = await vscode.window.showInformationMessage(
        `This editor has no extension API for MCP servers. The server URL ${TASKADE_MCP_URL} is on the clipboard. Add it in the MCP settings of the editor.`,
        'Open setup guide',
      );
      if (choice != null) {
        await vscode.env.openExternal(vscode.Uri.parse(TASKADE_MCP_URL));
      }
      return;
    }
    // Cursor sends the token as a header, so it needs a token first.
    if (mcpHost === 'cursor' && (await getToken()) == null && !(await setToken())) {
      return;
    }
    await vscode.workspace
      .getConfiguration('taskade')
      .update('mcp.enabled', true, vscode.ConfigurationTarget.Global);
    await syncMcp();

    if (mcpHost === 'cursor') {
      void vscode.window.showInformationMessage(
        'The Taskade MCP server is added. Find it in the MCP section of the Cursor settings.',
      );
      return;
    }
    const signIn = (await getToken()) != null
      ? 'It uses your personal access token.'
      : 'VS Code asks you to sign in to Taskade when the server starts.';
    const choice = await vscode.window.showInformationMessage(
      `The Taskade MCP server is added. ${signIn}`,
      'List MCP servers',
    );
    if (choice != null) {
      await vscode.commands.executeCommand('workbench.mcp.listServer');
    }
  };

  const pickProject = async (client: TaskadeClient): Promise<Project | undefined> => {
    const last = context.globalState.get<Project>(LAST_PROJECT_KEY);
    const projects = vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: 'Loading Taskade projects' },
      () => client.listRecentProjects(),
    );
    const items = projects.then((list) => {
      const ordered = last == null ? list : [last, ...list.filter((project) => project.id !== last.id)];
      return ordered.map((project) => ({
        label: project.name || 'Untitled',
        description: project.id === last?.id ? 'last used' : undefined,
        project,
      }));
    });
    const picked = await vscode.window.showQuickPick(items, {
      title: 'Create a Taskade task',
      placeHolder: 'Choose a project (recently opened projects)',
      matchOnDescription: true,
    });
    return picked?.project;
  };

  const createTaskFromSelection = async () => {
    const editor = vscode.window.activeTextEditor;
    if (editor == null) {
      void vscode.window.showWarningMessage('Open a file and select some text first.');
      return;
    }
    const result = taskContentFromSelection(editor.document.getText(editor.selection));
    if ('error' in result) {
      void vscode.window.showWarningMessage(result.error);
      return;
    }
    try {
      const client = await ensureClient();
      if (client == null) {
        return;
      }
      const project = await pickProject(client);
      if (project == null) {
        return;
      }
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Creating the Taskade task' },
        () => client.createTask(project.id, result.content),
      );
      await context.globalState.update(LAST_PROJECT_KEY, { id: project.id, name: project.name });
      const choice = await vscode.window.showInformationMessage(
        `Task created in ${project.name || 'Untitled'}.`,
        'Open in Taskade',
      );
      if (choice != null) {
        await vscode.env.openExternal(vscode.Uri.parse(projectUrl(project.id)));
      }
    } catch (error) {
      void showError(error);
    }
  };

  const removeToken = async () => {
    await secrets.delete(TOKEN_KEY);
    await context.globalState.update(LAST_PROJECT_KEY, undefined);
    await onTokenChange();
    void vscode.window.showInformationMessage('Taskade token removed.');
  };

  context.subscriptions.push(
    tree,
    mcpChanged,
    vscode.window.registerTreeDataProvider('taskade.projects', tree),
    vscode.commands.registerCommand('taskade.addMcpServer', addMcpServer),
    vscode.commands.registerCommand('taskade.createTaskFromSelection', createTaskFromSelection),
    vscode.commands.registerCommand('taskade.setToken', setToken),
    vscode.commands.registerCommand('taskade.removeToken', removeToken),
    vscode.commands.registerCommand('taskade.refresh', () => tree.refresh()),
    vscode.commands.registerCommand('taskade.openProject', (node?: TreeNode) => {
      if (node?.kind === 'project') {
        return vscode.env.openExternal(vscode.Uri.parse(projectUrl(node.project.id)));
      }
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('taskade.mcp.enabled')) {
        void syncMcp();
      }
    }),
    secrets.onDidChange((event) => {
      if (event.key === TOKEN_KEY) {
        void onTokenChange();
      }
    }),
  );

  if (mcpHost === 'vscode') {
    context.subscriptions.push(
      vscode.lm.registerMcpServerDefinitionProvider(MCP_PROVIDER_ID, {
        onDidChangeMcpServerDefinitions: mcpChanged.event,
        provideMcpServerDefinitions: () =>
          mcpEnabled()
            ? [new vscode.McpHttpServerDefinition(MCP_SERVER_LABEL, vscode.Uri.parse(TASKADE_MCP_URL))]
            : [],
        // The token stays in SecretStorage. It goes into the headers only when the server starts.
        resolveMcpServerDefinition: async (server) => {
          if (server instanceof vscode.McpHttpServerDefinition) {
            server.headers = mcpHeaders(await getToken());
          }
          return server;
        },
      }),
    );
  }

  void (async () => {
    knownToken = await getToken();
    await vscode.commands.executeCommand('setContext', 'taskade.hasToken', knownToken != null);
    await syncMcp();
  })();
}

async function showError(error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof TaskadeApiError && error.status === 401) {
    const choice = await vscode.window.showErrorMessage(message, 'Set token');
    if (choice != null) {
      await vscode.commands.executeCommand('taskade.setToken');
    }
    return;
  }
  await vscode.window.showErrorMessage(message);
}

export function deactivate(): void {}
