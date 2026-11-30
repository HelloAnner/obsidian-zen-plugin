export interface ExplorerRow {
  file?: { path: string; extension?: string };
  collapsed?: boolean;
  el?: { classList: Pick<DOMTokenList, 'contains'> };
  vChildren?: { children: ExplorerRow[] };
  shouldDisplay?: () => boolean;
}

/** Virtual rows include scrolled-off notes, unlike querying the rendered DOM. */
export function adjacentNote(rows: ExplorerRow[], current: string | undefined, direction: -1 | 1): string | undefined {
  const notes: string[] = [];
  let boundary: number | undefined;
  function collect(children: ExplorerRow[]) {
    for (const row of children) {
      const file = row.file;
      if (!file) continue;
      if (file.path === current || current?.startsWith(file.path + '/')) boundary = notes.length;
      if (row.el?.classList.contains('is-filtered-out') || row.shouldDisplay?.() === false) continue;
      if (row.vChildren) {
        if (!row.collapsed) collect(row.vChildren.children);
      } else if (file.extension?.toLowerCase() === 'md') notes.push(file.path);
    }
  }
  collect(rows);
  if (!notes.length) return;
  const index = current ? notes.indexOf(current) : -1;
  const target = index >= 0 ? index + direction : (boundary ?? (direction === 1 ? 0 : notes.length)) + (direction === 1 ? 0 : -1);
  const path = notes[(target + notes.length) % notes.length];
  return path !== current ? path : undefined;
}
