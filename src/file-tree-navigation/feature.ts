import { Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { MarkdownView, Notice, Platform, Plugin, TFile, type App, type Command, type WorkspaceLeaf } from 'obsidian';
import { adjacentNote, type ExplorerRow } from './adjacent-note';
import { TERMINAL_VIEW } from '../terminal/view-type';

export class FileTreeNavigation {
  private queue: Promise<void> = Promise.resolve();
  private disposed = false;
  constructor(private plugin: Plugin) {}

  load(): void {
    const { workspace } = this.plugin.app;
    this.plugin.register(() => { this.disposed = true; });
    for (const direction of [-1, 1] as const) {
      this.plugin.addCommand({
        id: direction === -1 ? 'previous-note-in-list' : 'next-note-in-list',
        name: direction === -1 ? '按展开的文件树顺序切换到上一篇笔记' : '按展开的文件树顺序切换到下一篇笔记',
        hotkeys: [{ modifiers: ['Alt'], key: direction === -1 ? 'ArrowUp' : 'ArrowDown' }],
        callback: () => this.navigate(direction),
      });
    }
    // xterm consumes Option+arrows before Obsidian's bubbling keymap.
    this.plugin.registerDomEvent(window, 'keydown', event => {
      if (event.defaultPrevented || event.isComposing || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey
        || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      if (!(event.target instanceof Element) || !event.target.closest('.zen-terminal-host')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.navigate(event.key === 'ArrowUp' ? -1 : 1);
    }, true);
    // CodeMirror normally reserves Option+arrows for cursor movement. Consume
    // these before its default keymap; a native command that already handled an
    // event sets defaultPrevented, so the same key never navigates twice.
    this.plugin.registerEditorExtension(Prec.highest(EditorView.domEventHandlers({
      keydown: (event) => {
        if (event.isComposing || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
          || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return false;
        if (!event.defaultPrevented) this.navigate(event.key === 'ArrowUp' ? -1 : 1);
        event.preventDefault();
        event.stopImmediatePropagation();
        return true;
      },
    })));
    workspace.onLayoutReady(() => {
      if (this.disposed) return;
      workspace.detachLeavesOfType('zen-note-switcher');
      for (const name of ['zen.note-switcher.sessions', 'zen.note-positions']) {
        const old = Reflect.get(globalThis, Symbol.for(name));
        if (old instanceof WeakMap) old.delete(this.plugin.app);
      }
      if (Platform.isMacOS) this.bindNativeCloseCommand();
    });
  }

  private bindNativeCloseCommand(): void {
    // The macOS menu dispatches workspace:close directly, without a DOM keydown.
    const app = this.plugin.app as App & { commands?: { findCommand?(id: string): Command | undefined } };
    const command = app.commands?.findCommand?.('workspace:close');
    const original = command?.checkCallback;
    if (!command || !original) {
      console.warn('[zen] Native close-tab command unavailable');
      return;
    }
    const close: typeof original = (checking) => {
      const { workspace } = app;
      const active = workspace.activeLeaf;
      const fromTerminal = active?.getViewState().type === TERMINAL_VIEW;
      const root = active?.getRoot();
      const leaf = fromTerminal || root === workspace.leftSplit || root === workspace.rightSplit
        ? workspace.getMostRecentLeaf(workspace.rootSplit) : active;
      const file = leaf?.view instanceof MarkdownView ? leaf.view.file : null;
      if (!file && fromTerminal) return false;
      if (this.disposed || !file) return original.call(command, checking);
      if (!checking) {
        this.enqueue(async () => {
          if (!(leaf.view instanceof MarkdownView) || !leaf.view.file) return;
          const next = this.target(leaf.view.file.path, 1);
          if (next) await leaf.openFile(next, { active: true });
          else leaf.detach();
        });
      }
      return true;
    };
    command.checkCallback = close;
    this.plugin.register(() => {
      if (command.checkCallback === close) command.checkCallback = original;
    });
  }

  private navigate(direction: -1 | 1): void {
    this.enqueue(async () => {
      const { workspace } = this.plugin.app;
      const leaf = workspace.getMostRecentLeaf(workspace.rootSplit);
      const path = leaf?.view instanceof MarkdownView ? leaf.view.file?.path : undefined;
      const target = this.target(path, direction);
      if (target) await (leaf?.view instanceof MarkdownView ? leaf : workspace.getLeaf('tab')).openFile(target, { active: true });
    });
  }

  private target(path: string | undefined, direction: -1 | 1): TFile | undefined {
    const { workspace, vault } = this.plugin.app;
    const explorer = workspace.getLeavesOfType('file-explorer').find(leaf => leaf.getRoot() === workspace.leftSplit);
    const view = explorer?.view as { tree?: { root: { vChildren: { children: ExplorerRow[] } } } } | undefined;
    const rows = view?.tree?.root?.vChildren?.children;
    const next = rows && adjacentNote(rows, path, direction);
    const file = next && vault.getAbstractFileByPath(next);
    return file instanceof TFile ? file : undefined;
  }

  private enqueue(action: () => Promise<void>): void {
    this.queue = this.queue.then(async () => {
      if (!this.disposed) await action();
    }).catch((error) => {
      console.error('[zen] note switch failed', error);
      if (!this.disposed) new Notice('无法打开笔记，请检查文件是否仍存在。');
    });
  }

}
