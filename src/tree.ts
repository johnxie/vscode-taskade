import * as vscode from 'vscode';

import { Folder, Project, projectUrl, TaskadeClient, TASK_PAGE_LIMIT, Workspace } from './api';
import { openTaskTree, taskLabel, TaskNode } from './tasks';

export type TreeNode =
  | { kind: 'workspace'; workspace: Workspace }
  | { kind: 'folder'; folder: Folder }
  | { kind: 'project'; project: Project }
  | { kind: 'task'; node: TaskNode }
  | { kind: 'message'; text: string };

// A read-only tree: workspace > folder > project > open tasks.
// It loads each level when the user expands it, and again on refresh.
export class TaskadeTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  constructor(private readonly getClient: () => Promise<TaskadeClient | undefined>) {}

  refresh(): void {
    this.changed.fire();
  }

  dispose(): void {
    this.changed.dispose();
  }

  getTreeItem(node: TreeNode): vscode.TreeItem {
    const collapsed = vscode.TreeItemCollapsibleState.Collapsed;
    switch (node.kind) {
      case 'workspace': {
        const item = new vscode.TreeItem(node.workspace.name, collapsed);
        item.iconPath = new vscode.ThemeIcon('organization');
        return item;
      }
      case 'folder': {
        const item = new vscode.TreeItem(node.folder.name, collapsed);
        item.iconPath = new vscode.ThemeIcon('folder');
        return item;
      }
      case 'project': {
        const item = new vscode.TreeItem(node.project.name || 'Untitled', collapsed);
        item.iconPath = new vscode.ThemeIcon('checklist');
        item.contextValue = 'project';
        item.tooltip = projectUrl(node.project.id);
        if (node.project.completed === true) {
          item.description = 'completed';
        }
        return item;
      }
      case 'task': {
        const hasChildren = node.node.children.length > 0;
        const item = new vscode.TreeItem(
          taskLabel(node.node.task.text),
          hasChildren ? collapsed : vscode.TreeItemCollapsibleState.None,
        );
        item.iconPath = new vscode.ThemeIcon('circle-large-outline');
        item.tooltip = node.node.task.text;
        return item;
      }
      case 'message': {
        const item = new vscode.TreeItem(node.text, vscode.TreeItemCollapsibleState.None);
        item.iconPath = new vscode.ThemeIcon('info');
        return item;
      }
    }
  }

  async getChildren(node?: TreeNode): Promise<TreeNode[]> {
    if (node?.kind === 'task') {
      return node.node.children.map((child) => ({ kind: 'task', node: child }));
    }
    if (node?.kind === 'message') {
      return [];
    }

    const client = await this.getClient();
    if (client == null) {
      // The welcome view asks for a token.
      return [];
    }

    try {
      if (node == null) {
        const workspaces = await client.listWorkspaces();
        return workspaces.map((workspace) => ({ kind: 'workspace', workspace }));
      }
      switch (node.kind) {
        case 'workspace': {
          const folders = await client.listFolders(node.workspace.id);
          return folders.map((folder) => ({ kind: 'folder', folder }));
        }
        case 'folder': {
          const projects = await client.listProjects(node.folder.id);
          if (projects.length === 0) {
            return [{ kind: 'message', text: 'No projects' }];
          }
          return projects.map((project) => ({ kind: 'project', project }));
        }
        case 'project': {
          const page = await client.listTasks(node.project.id);
          const children: TreeNode[] = openTaskTree(page.tasks).map((child) => ({
            kind: 'task',
            node: child,
          }));
          if (page.hasMore) {
            children.push({
              kind: 'message',
              text: `Shows open tasks from the first ${TASK_PAGE_LIMIT} tasks only`,
            });
          }
          return children.length > 0 ? children : [{ kind: 'message', text: 'No open tasks' }];
        }
      }
    } catch (error) {
      return [{ kind: 'message', text: error instanceof Error ? error.message : String(error) }];
    }
  }
}
