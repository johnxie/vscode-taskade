import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_TASK_LENGTH, openTaskTree, taskContentFromSelection, taskLabel } from '../src/tasks';

test('taskContentFromSelection trims the text', () => {
  assert.deepEqual(taskContentFromSelection('  Fix the login bug \n'), { content: 'Fix the login bug' });
});

test('taskContentFromSelection joins the lines of a multi-line selection', () => {
  assert.deepEqual(taskContentFromSelection('Fix the login timeout\n    in src/auth.ts\r\n'), {
    content: 'Fix the login timeout in src/auth.ts',
  });
});

test('taskContentFromSelection refuses empty and too long text', () => {
  assert.deepEqual(taskContentFromSelection(' \n\t'), { error: 'Select some text first.' });
  assert.ok('content' in taskContentFromSelection('a'.repeat(MAX_TASK_LENGTH)));
  const tooLong = taskContentFromSelection('a'.repeat(MAX_TASK_LENGTH + 1));
  assert.ok('error' in tooLong && /2001 characters/.test(tooLong.error));
});

test('taskLabel shows the first line with text', () => {
  assert.equal(taskLabel('\n  First line \nSecond line'), 'First line');
  assert.equal(taskLabel(''), '(empty task)');
  assert.equal(taskLabel(undefined), '(empty task)');
});

test('openTaskTree hides the project root node and nests open tasks under their parents', () => {
  const tree = openTaskTree([
    { id: 'root', text: 'Project title' },
    { id: 'a', text: 'Plan', parentId: 'root' },
    { id: 'a1', text: 'Draft', parentId: 'a' },
    { id: 'b', text: 'Ship', parentId: 'root' },
  ]);
  assert.deepEqual(
    tree.map((node) => [node.task.id, node.children.map((child) => child.task.id)]),
    [
      ['a', ['a1']],
      ['b', []],
    ],
  );
});

test('openTaskTree hides completed tasks and their subtrees', () => {
  const tree = openTaskTree([
    { id: 'root', text: 'Project title' },
    { id: 'a', text: 'Done', parentId: 'root', completed: true },
    { id: 'a1', text: 'Child of done', parentId: 'a' },
    { id: 'b', text: 'Open', parentId: 'root' },
    { id: 'b1', text: 'Done child', parentId: 'b', completed: true },
  ]);
  assert.deepEqual(
    tree.map((node) => [node.task.id, node.children.length]),
    [['b', 0]],
  );
});

test('openTaskTree puts a task whose parent is on an earlier page at the top level', () => {
  const tree = openTaskTree([{ id: 'c', text: 'Later', parentId: 'not-in-page' }]);
  assert.deepEqual(
    tree.map((node) => node.task.id),
    ['c'],
  );
});
