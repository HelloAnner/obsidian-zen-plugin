import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjacentNote, type ExplorerRow } from '../src/file-tree-navigation/adjacent-note';

const note = (path: string): ExplorerRow => ({ file: { path, extension: path.split('.').pop() } });
const folder = (path: string, collapsed: boolean, ...children: ExplorerRow[]): ExplorerRow => ({ file: { path }, collapsed, vChildren: { children } });

test('crosses expanded folders in native order, skipping attachments and filtered rows', () => {
  const rows = [folder('z', false, note('z/b.md'), note('z/a.png')), folder('c', true, note('c/x.md')),
    folder('a', false, { ...note('a/hidden.md'), el: { classList: { contains: () => true } } }, note('a/end.MD'))];
  assert.equal(adjacentNote(rows, 'z/b.md', 1), 'a/end.MD');
  assert.equal(adjacentNote(rows, 'a/end.MD', -1), 'z/b.md');
  assert.equal(adjacentNote(rows, 'a/end.MD', 1), 'z/b.md');
  assert.equal(adjacentNote(rows, 'z/b.md', -1), 'a/end.MD');
  assert.equal(adjacentNote(rows, 'c/x.md', 1), 'a/end.MD');
  assert.equal(adjacentNote(rows, 'c/x.md', -1), 'z/b.md');
  rows[1].collapsed = false;
  assert.equal(adjacentNote(rows, 'z/b.md', 1), 'c/x.md');
});

test('never returns the same note as its own replacement', () => {
  assert.equal(adjacentNote([], 'a.md', 1), undefined);
  assert.equal(adjacentNote([note('a.md')], 'a.md', 1), undefined);
  assert.equal(adjacentNote([note('a.md')], undefined, 1), 'a.md');
});
