import { ItemView, MarkdownView, TFile, Notice, Platform, Plugin, Scope, WorkspaceLeaf } from 'obsidian';
import { NoteSessions } from './note-sessions';
import { TerminalSession } from './session';
import { TERMINAL_VIEW } from './view-type';

class TerminalView extends ItemView {
  // Terminal key chords belong to the shell, not to Obsidian's global keymap.
  scope = new Scope();
  private frame = 0;
  constructor(leaf: WorkspaceLeaf, private render: (host: HTMLElement, start: boolean) => void) { super(leaf); }
  getViewType() { return TERMINAL_VIEW; }
  getDisplayText() { return '终端'; }
  getIcon() { return 'terminal'; }
  refresh(start = false): void {
    if (this.contentEl.clientWidth && this.contentEl.clientHeight) this.render(this.contentEl, start);
  }
  async onOpen(): Promise<void> {
    this.contentEl.addClass('zen-terminal-host');
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.refresh());
    });
    observer.observe(this.contentEl);
    this.register(() => observer.disconnect());
  }
  async onClose(): Promise<void> { cancelAnimationFrame(this.frame); }
}

export class ZenTerminalFeature {
  private sessions = new NoteSessions<TFile, TerminalSession>();
  private mounted?: TerminalSession;
  private opening?: Promise<WorkspaceLeaf>;
  private disposed = false;
  constructor(private plugin: Plugin) {}
  load(): void {
    if (!Platform.isMacOS) return;
    const { workspace } = this.plugin.app;
    this.plugin.registerView(TERMINAL_VIEW, leaf => new TerminalView(leaf, (host, start) => this.render(host, start)));
    this.plugin.registerEvent(workspace.on('file-open', () => this.refresh()));
    this.plugin.registerEvent(workspace.on('active-leaf-change', leaf => this.refresh(leaf?.view instanceof TerminalView)));
    this.plugin.registerEvent(workspace.on('css-change', () => this.mounted?.themeChanged()));
    this.plugin.registerEvent(this.plugin.app.vault.on('delete', file => {
      if (file instanceof TFile) { this.sessions.remove(file); this.refresh(); }
    }));
    this.plugin.registerInterval(window.setInterval(() => { this.sessions.sweep(); this.refresh(); }, 60_000));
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
    this.plugin.register(() => { this.disposed = true; this.sessions.dispose(); this.mounted = undefined; });
  }
  private refresh(start = false): void {
    if (this.disposed) return;
    const view = this.plugin.app.workspace.getLeavesOfType(TERMINAL_VIEW)[0]?.view;
    if (view instanceof TerminalView) view.refresh(start);
  }
  private render(host: HTMLElement, start: boolean): void {
    if (this.disposed) return;
    const { workspace } = this.plugin.app;
    const root = workspace.getMostRecentLeaf(workspace.rootSplit)?.view;
    const file = root instanceof MarkdownView ? root.file : null;
    const session = file && this.sessions.get(file);
    if (this.mounted && this.mounted !== session) { this.mounted.unmount(); this.mounted = undefined; }
    if (file && (session || start)) {
      host.querySelector('.zen-terminal-launch')?.remove();
      const current = session ?? this.sessions.open(file, touch => new TerminalSession(this.plugin, host, file, touch));
      current.mount(host);
      if (this.mounted !== current || start) this.sessions.touch(file);
      this.mounted = current;
      if (start) current.focus();
    } else {
      let button = host.querySelector<HTMLButtonElement>('.zen-terminal-launch');
      if (!button) {
        button = host.createEl('button', { cls: 'zen-terminal-launch' });
        button.onclick = () => this.refresh(true);
      }
      button.disabled = !file;
      button.textContent = file ? `打开「${file.basename}」的终端` : '请先打开一篇笔记';
    }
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
        if (leaf.view instanceof TerminalView) leaf.view.refresh(true);
      }
    } catch (error) { if (!this.disposed) new Notice(`无法打开侧栏终端：${error}`); }
    finally { this.opening = undefined; }
  }
}
