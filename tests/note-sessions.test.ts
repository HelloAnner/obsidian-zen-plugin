import assert from 'node:assert/strict';
import test from 'node:test';
import { NoteSessions, SESSION_IDLE_MS } from '../src/terminal/note-sessions';

test('isolates sessions, reuses them across renames, expires only idle notes', () => {
  let time = 0, closed = 0, count = 0;
  const pool = new NoteSessions<object, { dispose(): void; input(): void }>(() => time);
  const a = { path: 'a.md' }, b = { path: 'b.md' };
  const create = (input: () => void) => { count++; return { input, dispose: () => { closed++; } }; };
  assert.equal(pool.get(a), undefined);
  const first = pool.open(a, create), second = pool.open(b, create);
  assert.notEqual(first, second);
  a.path = 'renamed.md';
  assert.equal(pool.open(a, create), first);
  time += SESSION_IDLE_MS - 1;
  first.input();
  pool.get(b); // inspecting a background session must not keep it alive
  time++;
  pool.sweep();
  assert.equal(pool.get(b), undefined);
  assert.equal(pool.get(a), first);
  assert.equal(count, 2);
  assert.equal(closed, 1);
  pool.dispose(); pool.dispose();
  assert.equal(closed, 2);
});
