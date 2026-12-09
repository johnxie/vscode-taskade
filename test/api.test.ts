import assert from 'node:assert/strict';
import { test } from 'node:test';

import { errorMessage, projectUrl, TaskadeApiError, TaskadeClient } from '../src/api';

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

test('listWorkspaces sends the token as a Bearer header and drops null items', async () => {
  const calls: Call[] = [];
  const client = new TaskadeClient(
    'tskdp_test',
    fakeFetch(200, { ok: true, items: [{ id: 'w1', name: 'Team' }, null] }, calls),
  );
  assert.deepEqual(await client.listWorkspaces(), [{ id: 'w1', name: 'Team' }]);
  assert.equal(calls[0].url, 'https://www.taskade.com/api/v1/workspaces');
  assert.equal(calls[0].init.method, 'GET');
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer tskdp_test');
  assert.equal(headers['Content-Type'], undefined);
});

test('list calls use the documented operations', async () => {
  const calls: Call[] = [];
  const client = new TaskadeClient('t', fakeFetch(200, { ok: true, items: [] }, calls));
  await client.listFolders('w1');
  await client.listProjects('f1');
  await client.listRecentProjects();
  assert.deepEqual(
    calls.map((call) => [call.init.method, call.url, call.init.body]),
    [
      ['POST', 'https://www.taskade.com/api/v2/listFolders', '{"spaceId":"w1"}'],
      ['POST', 'https://www.taskade.com/api/v2/listProjects', '{"spaceId":"f1"}'],
      ['GET', 'https://www.taskade.com/api/v1/me/projects?limit=100&sort=viewed-desc', undefined],
    ],
  );
});

test('listFolders leaves out archived folders', async () => {
  const items = [
    { id: 'w1', name: 'Home', archived: false },
    { id: 'f1', name: 'Old', archived: true },
    { id: 'f2', name: 'Team' },
  ];
  const client = new TaskadeClient('t', fakeFetch(200, { ok: true, items }));
  assert.deepEqual(
    (await client.listFolders('w1')).map((folder) => folder.name),
    ['Home', 'Team'],
  );
});

test('ids in v1 paths are URL-encoded', async () => {
  const calls: Call[] = [];
  const client = new TaskadeClient('t', fakeFetch(200, { ok: true, items: [], hasMore: false }, calls));
  await client.listTasks('p/1');
  assert.equal(calls[0].url, 'https://www.taskade.com/api/v1/projects/p%2F1/tasks?limit=1000');
});

test('listTasks asks for 1000 tasks and reports hasMore', async () => {
  const calls: Call[] = [];
  const items = [{ id: 't1', text: 'One', completed: false }];
  const client = new TaskadeClient(
    't',
    fakeFetch(200, { ok: true, items, hasMore: true, nextCursor: 't1' }, calls),
  );
  assert.deepEqual(await client.listTasks('p1'), { tasks: items, hasMore: true });
  assert.equal(calls[0].url, 'https://www.taskade.com/api/v1/projects/p1/tasks?limit=1000');
});

test('createTask posts one plain-text task at the top of the project', async () => {
  const calls: Call[] = [];
  const client = new TaskadeClient(
    't',
    fakeFetch(200, { ok: true, item: [{ id: 'n1', text: 'Fix the bug' }] }, calls),
  );
  assert.deepEqual(await client.createTask('p1', 'Fix the bug'), { id: 'n1', text: 'Fix the bug' });
  assert.equal(calls[0].url, 'https://www.taskade.com/api/v1/projects/p1/tasks/');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal((calls[0].init.headers as Record<string, string>)['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    tasks: [{ contentType: 'text/plain', content: 'Fix the bug', placement: 'afterbegin' }],
  });
});

test('a 401 becomes a TaskadeApiError with status 401', async () => {
  const client = new TaskadeClient(
    'bad',
    fakeFetch(401, { ok: false, code: 'UNAUTHORIZED', message: 'Unauthorized', statusMessage: '' }),
  );
  await assert.rejects(client.listWorkspaces(), (error: unknown) => {
    if (!(error instanceof TaskadeApiError)) {
      return false;
    }
    assert.equal(error.status, 401);
    assert.equal(error.message, 'Taskade did not accept the personal access token.');
    return true;
  });
});

test('a 200 without ok: true is an error', async () => {
  const client = new TaskadeClient('t', fakeFetch(200, { items: [] }));
  await assert.rejects(client.listWorkspaces(), TaskadeApiError);
});

test('a network failure becomes a TaskadeApiError with status 0', async () => {
  const failing = (async () => {
    throw new TypeError('fetch failed');
  }) as unknown as typeof fetch;
  await assert.rejects(new TaskadeClient('t', failing).listWorkspaces(), (error: unknown) => {
    if (!(error instanceof TaskadeApiError)) {
      return false;
    }
    assert.equal(error.status, 0);
    return true;
  });
});

test('errorMessage uses the API message, and a fixed text for 401 and 429', () => {
  assert.equal(errorMessage(403, { message: 'Can’t list projects.' }), 'Taskade: Can’t list projects.');
  assert.equal(errorMessage(429, {}), 'Too many requests to Taskade. Wait one minute, then try again.');
  assert.equal(errorMessage(500, undefined), 'Taskade returned HTTP 500.');
});

test('projectUrl links to the project page', () => {
  assert.equal(projectUrl('abc123'), 'https://www.taskade.com/d/abc123');
});
