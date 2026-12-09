# Taskade for VS Code

Taskade is an AI-native workspace where Taskade Genesis turns one prompt into a live, hosted app with AI agents and automations. This extension connects your editor to your Taskade workspace.

The extension works in VS Code. It also works in editors that install extensions from Open VSX, such as Cursor, Windsurf and VSCodium.

## Features

### Add the Taskade MCP server

Run **Taskade: Add MCP server** from the Command Palette. The extension adds the hosted Taskade MCP server (`https://www.taskade.com/mcp`) to the editor. Then the agent mode of the editor can read and change your projects, tasks, agents and automations.

![The Taskade MCP server in the MCP server list of VS Code](images/screenshot-mcp.png)

### Create a task from selected text

Select text in an editor. Then run **Taskade: Create task from selection** from the Command Palette or from the editor context menu. Choose a project. The extension adds the text as a new task at the top of the project.

![Create a Taskade task from selected text](images/screenshot-create-task.png)

### See your projects and open tasks

The **Taskade** view in the Explorer shows your workspaces, folders, projects and open tasks. The view is read-only. Click **Refresh** in the view title to load it again. Click the link icon on a project to open it in Taskade.

![The Taskade view with projects and open tasks](images/screenshot-tree.png)

## Get started

1. In Taskade, open **Settings > API** (<https://www.taskade.com/settings/api>) and create a personal access token.
2. In the editor, run **Taskade: Set personal access token** and paste the token.
3. Open the **Taskade** view in the Explorer.

## MCP server

- **VS Code 1.101 and later:** the server shows as "Taskade" in the MCP server list. Start it from the list. If you set a personal access token, the extension sends it to the server when the server starts. If you did not set a token, VS Code asks you to sign in to Taskade.
- **Cursor:** the extension uses the Cursor MCP extension API. Cursor needs a personal access token, and the command asks for one.
- **Other editors:** the command copies the server URL to the clipboard. Add the URL in the MCP settings of the editor.

To remove the server, turn off the `taskade.mcp.enabled` setting. For plans and limits of the MCP server, see <https://www.taskade.com/mcp>.

## Commands

| Command | What it does |
| --- | --- |
| Taskade: Add MCP server | Adds the hosted Taskade MCP server to the editor. |
| Taskade: Create task from selection | Sends the selected text as a new task to a project that you choose. |
| Taskade: Set personal access token | Saves a token in the secret storage of the editor. |
| Taskade: Remove personal access token | Deletes the saved token. |
| Taskade: Refresh | Loads the Taskade view again. |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `taskade.mcp.enabled` | `false` | Offers the hosted Taskade MCP server to the editor. **Taskade: Add MCP server** sets it to `true`. |

## Privacy and security

- The extension keeps the token in the secret storage of the editor. It does not write the token to settings or files.
- The extension sends the token only to `https://www.taskade.com`.
- The extension sends no telemetry.

## Limits

- A task holds 2,000 characters or fewer. Taskade makes one task from each line of plain text, so the extension joins the lines of a multi-line selection into one line.
- The project list of **Create task from selection** shows the projects that you opened most recently, and the project that you used last. To add a project to the list, open it in Taskade one time. The list can include a project that you archived after you opened it.
- For each project, the view reads the first 1,000 tasks.
- The Taskade API accepts about 40 requests per minute from one IP address. The view loads each level only when you expand it.

## Development

```sh
npm install
npm test             # compile and run the unit tests
npm run package      # build the .vsix file
```

To run the extension in an Extension Development Host, open this folder in VS Code and press F5.

## Links

- Taskade: <https://www.taskade.com>
- API documentation: <https://www.taskade.com/docs>
- MCP server: <https://www.taskade.com/mcp>

## License

[MIT](LICENSE)
