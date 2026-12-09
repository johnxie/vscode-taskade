// Pure helpers for task text and the open-task tree.
// This file does not import `vscode`, so the unit tests can run it in Node.

import type { Task } from './api';

// The task create endpoint accepts at most 2000 characters of content.
export const MAX_TASK_LENGTH = 2000;

export type SelectionResult = { content: string } | { error: string };

// Taskade makes one task from each line of plain text, so the lines of a
// multi-line selection are joined into one line to make one task.
export function taskContentFromSelection(text: string): SelectionResult {
  const content = text.replace(/\s+/g, ' ').trim();
  if (content === '') {
    return { error: 'Select some text first.' };
  }
  if (content.length > MAX_TASK_LENGTH) {
    return {
      error: `The selection has ${content.length} characters. A Taskade task can hold ${MAX_TASK_LENGTH}.`,
    };
  }
  return { content };
}

// The first line of the task text, for a one-line tree label.
export function taskLabel(text: string | undefined): string {
  const firstLine = (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '');
  return firstLine ?? '(empty task)';
}

export interface TaskNode {
  task: Task;
  children: TaskNode[];
}

// Builds the tree of open tasks. The API lists tasks in document order, so a
// parent comes before its children. The first item is the root node of the
// project, which holds the title and has no parent: it is not shown, and its
// children are the top level. A completed task hides its subtree.
export function openTaskTree(tasks: Task[]): TaskNode[] {
  const ids = new Set(tasks.map((task) => task.id));
  const rootIds = new Set<string>();
  const nodes = new Map<string, TaskNode>();
  const roots: TaskNode[] = [];
  for (const task of tasks) {
    if (task.parentId == null) {
      rootIds.add(task.id);
      continue;
    }
    if (task.completed === true) {
      continue;
    }
    const node: TaskNode = { task, children: [] };
    nodes.set(task.id, node);
    // A parent that is not in the list is on an earlier page.
    if (rootIds.has(task.parentId) || !ids.has(task.parentId)) {
      roots.push(node);
      continue;
    }
    // When the parent is completed, it is not in `nodes`, and the task stays hidden.
    nodes.get(task.parentId)?.children.push(node);
  }
  return roots;
}
