// Client for the public Taskade API.
// REST API v1 spec: https://www.taskade.com/api/documentation/v1/json
// Action API v2 spec: https://www.taskade.com/api/documentation/v2/json
// This file does not import `vscode`, so the unit tests can run it in Node.

export const TASKADE_API_URL = 'https://www.taskade.com/api';
export const TASKADE_APP_URL = 'https://www.taskade.com';

// The tasks endpoint returns at most 1000 tasks in one page.
export const TASK_PAGE_LIMIT = 1000;

export interface Workspace {
  id: string;
  name: string;
}

export interface Folder {
  id: string;
  name: string;
  archived?: boolean;
}

export interface Project {
  id: string;
  name?: string;
  completed?: boolean;
}

export interface Task {
  id: string;
  text?: string;
  parentId?: string;
  completed?: boolean;
}

export interface TaskPage {
  tasks: Task[];
  hasMore: boolean;
}

export class TaskadeApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'TaskadeApiError';
  }
}

export function projectUrl(projectId: string): string {
  return `${TASKADE_APP_URL}/d/${encodeURIComponent(projectId)}`;
}

type FetchFn = typeof fetch;

export class TaskadeClient {
  constructor(
    private readonly token: string,
    private readonly fetchFn: FetchFn = fetch,
    private readonly baseUrl: string = TASKADE_API_URL,
  ) {}

  async listWorkspaces(): Promise<Workspace[]> {
    return this.items<Workspace>('GET', '/v1/workspaces');
  }

  // The first folder is "Home", the workspace itself. The v2 list marks
  // archived folders, and this method leaves them out.
  async listFolders(workspaceId: string): Promise<Folder[]> {
    const folders = await this.items<Folder>('POST', '/v2/listFolders', { spaceId: workspaceId });
    return folders.filter((folder) => folder.archived !== true);
  }

  // The v2 list leaves out archived projects. The v1 folder list includes them.
  async listProjects(folderId: string): Promise<Project[]> {
    return this.items<Project>('POST', '/v2/listProjects', { spaceId: folderId });
  }

  // Projects that the user opened, the most recent first.
  async listRecentProjects(): Promise<Project[]> {
    return this.items<Project>('GET', '/v1/me/projects?limit=100&sort=viewed-desc');
  }

  async listTasks(projectId: string): Promise<TaskPage> {
    const data = await this.request<{ items?: (Task | null)[]; hasMore?: boolean }>(
      'GET',
      `/v1/projects/${encodeURIComponent(projectId)}/tasks?limit=${TASK_PAGE_LIMIT}`,
    );
    return { tasks: withoutNulls(data.items), hasMore: data.hasMore === true };
  }

  // Adds one plain-text task at the top of the project.
  async createTask(projectId: string, content: string): Promise<Task | undefined> {
    const data = await this.request<{ item?: (Task | null)[] }>(
      'POST',
      `/v1/projects/${encodeURIComponent(projectId)}/tasks/`,
      { tasks: [{ contentType: 'text/plain', content, placement: 'afterbegin' }] },
    );
    return withoutNulls(data.item)[0];
  }

  private async items<T>(method: string, path: string, body?: unknown): Promise<T[]> {
    const data = await this.request<{ items?: (T | null)[] }>(method, path, body);
    return withoutNulls(data.items);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.token}`,
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new TaskadeApiError(0, 'Could not reach Taskade. Check your network connection.', {
        cause: error,
      });
    }

    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok || !isOk(data)) {
      throw new TaskadeApiError(response.status, errorMessage(response.status, data));
    }
    return data as T;
  }
}

function isOk(data: unknown): boolean {
  return typeof data === 'object' && data != null && (data as { ok?: unknown }).ok === true;
}

function withoutNulls<T>(items: (T | null)[] | undefined): T[] {
  return (items ?? []).filter((item): item is T => item != null);
}

export function errorMessage(status: number, data: unknown): string {
  if (status === 401) {
    return 'Taskade did not accept the personal access token.';
  }
  if (status === 429) {
    return 'Too many requests to Taskade. Wait one minute, then try again.';
  }
  const message =
    typeof data === 'object' && data != null ? (data as { message?: unknown }).message : undefined;
  if (typeof message === 'string' && message.trim() !== '') {
    return `Taskade: ${message}`;
  }
  return `Taskade returned HTTP ${status}.`;
}
