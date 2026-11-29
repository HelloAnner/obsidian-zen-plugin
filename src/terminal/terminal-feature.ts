import { ItemView, Notice, Platform, Plugin, Scope, WorkspaceLeaf } from 'obsidian';
import { TerminalSession } from './session';
import { TERMINAL_VIEW } from './view-type';

class TerminalView extends ItemView {
  // Terminal key chords belong to the shell, not to Obsidian's global keymap.
  scope = new Scope();
  private frame = 0;
  constructor(leaf: WorkspaceLeaf, private terminal: (host: HTMLElement) => TerminalSession) { super(leaf); }
  getViewType() { return TERMINAL_VIEW; }
  getDisplayText() { return '终端'; }
  getIcon() { return 'terminal'; }

  async onOpen(): Promise<void> {
    this.contentEl.addClass('zen-terminal-host');
    const observer = new ResizeObserver(() => this.schedule());
    observer.observe(this.contentEl);
    this.register(() => observer.disconnect());
    this.schedule();
  }
  private schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (!this.contentEl.clientWidth || !this.contentEl.clientHeight) return;
      const terminal = this.terminal(this.contentEl);
      if (this.app.workspace.activeLeaf === this.leaf && !this.contentEl.contains(this.contentEl.ownerDocument.activeElement)) terminal.focus();
    });
  }
  async onClose(): Promise<void> { cancelAnimationFrame(this.frame); }
}

export class ZenTerminalFeature {
  private session?: TerminalSession;
  private opening?: Promise<WorkspaceLeaf>;
  private disposed = false;
  constructor(private plugin: Plugin) {}
  load(): void {
    if (!Platform.isMacOS) return;
    const { workspace } = this.plugin.app;
    this.plugin.registerView(TERMINAL_VIEW, leaf => new TerminalView(leaf, host => {
      if (!this.session) this.session = new TerminalSession(this.plugin, host);
      else this.session.mount(host);
      return this.session;
    }));
    this.plugin.addCommand({
      id: 'open-terminal', name: '打开侧栏终端',
      hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'j' }],
      callback: () => { void this.show(true); },
    });
    workspace.onLayoutReady(() => {
      if (this.disposed) return;
      this.plugin.registerEvent(workspace.on('layout-change', () => this.singleLeaf()));
      void this.show(false);
    });
    this.plugin.register(() => { this.disposed = true; this.session?.dispose(); });
  }
  private singleLeaf(): WorkspaceLeaf | undefined {
    const { workspace } = this.plugin.app;
    const leaves: WorkspaceLeaf[] = [];
    workspace.iterateAllLeaves(leaf => {
      if (leaf.getViewState().type === TERMINAL_VIEW) leaves.push(leaf);
    });
    const keep = leaves.find(leaf => leaf.getRoot() === workspace.rightSplit) ?? leaves[0];
    for (const leaf of leaves) if (leaf !== keep) leaf.detach();
    return keep;
  }
  private async show(focus: boolean): Promise<void> {
    const { workspace } = this.plugin.app;
    try {
      this.opening ??= (async () => {
        const existing = this.singleLeaf();
        if (existing) return existing;
        const leaf = workspace.getRightLeaf(false);
        if (!leaf) throw new Error('找不到右侧边栏');
        await leaf.setViewState({ type: TERMINAL_VIEW, active: false });
        return leaf;
      })();
      const leaf = await this.opening;
      if (focus && !this.disposed) {
        await workspace.revealLeaf(leaf);
        workspace.setActiveLeaf(leaf, { focus: true });
        this.session?.focus();
      }
    } catch (error) { if (!this.disposed) new Notice(`无法打开侧栏终端：${error}`); }
    finally { this.opening = undefined; }
  }
}
