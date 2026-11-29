import { MarkdownView, Plugin, TFile, type View } from 'obsidian';

/** Adapter for Obsidian's built-in (virtualized) file explorer. */
interface ExplorerView extends View {
  fileItems?: Record<string, { selfEl: HTMLElement }>;
  revealActiveFile?: () => void;
}

/** Reveal the active note without activating the explorer or moving editor focus. */
export class ZenFileRevealFeature {
  private frame = 0;
  private disposed = false;

  constructor(private plugin: Plugin) {}

  load(): void {
    const { workspace } = this.plugin.app;
    const schedule = () => this.schedule();
    this.plugin.registerEvent(workspace.on('file-open', schedule));
    this.plugin.registerEvent(workspace.on('active-leaf-change', (leaf) => {
      if (leaf?.view instanceof MarkdownView) schedule();
    }));
    // Also reveal once a previously hidden sidebar becomes visible.
    this.plugin.registerEvent(workspace.on('layout-change', schedule));
    workspace.onLayoutReady(schedule);
    this.plugin.register(() => {
      this.disposed = true;
      cancelAnimationFrame(this.frame);
    });
  }

  private schedule(): void {
    if (this.disposed) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.reveal());
  }

  private reveal(): void {
    if (this.disposed) return;
    const { workspace } = this.plugin.app;
    const file = workspace.getActiveFile();
    if (!(file instanceof TFile)) return;
    for (const leaf of workspace.getLeavesOfType('file-explorer')) {
      const view = leaf.view as ExplorerView;
      if (!view.containerEl.isShown()) continue;
      const row = view.fileItems?.[file.path]?.selfEl;
      const scroller = view.containerEl.querySelector<HTMLElement>('.nav-files-container');
      if (!row || !scroller?.clientHeight) continue;
      if (scroller.contains(row)) {
        const rect = row.getBoundingClientRect();
        const top = scroller.getBoundingClientRect().top + scroller.clientTop;
        if (rect.height > 0 && rect.top >= top && rect.bottom <= top + scroller.clientHeight) continue;
      }
      // A folded or virtualized row has no usable DOM bounds. Native reveal
      // expands its ancestors and scrolls the nearest edge without taking focus.
      view.revealActiveFile?.();
    }
  }
}
