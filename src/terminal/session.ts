import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import xtermCss from '@xterm/xterm/css/xterm.css';
import { FileSystemAdapter, Notice, type Plugin, type TFile } from 'obsidian';
import { join } from 'path';
import { obsidianTheme, terminalAppearance } from './appearance';
import { PtySession } from './pty';

/** Detached sessions continue consuming PTY output without occupying the sidebar. */
export class TerminalSession {
  private term: Terminal;
  private fit = new FitAddon();
  private surface: HTMLElement;
  private pty?: PtySession;
  private cwd: string;
  private helper: string;
  private disposed = false;

  constructor(plugin: Plugin, host: HTMLElement, private file: TFile, private touch: () => void) {
    const adapter = plugin.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter) || !plugin.manifest.dir) throw new Error('终端需要本地笔记库');
    this.cwd = adapter.getBasePath();
    this.helper = adapter.getFullPath(join(plugin.manifest.dir, 'zen-pty.py'));
    this.surface = host.createDiv({ cls: 'zen-terminal-surface' });
    this.surface.createEl('style', { text: xtermCss });
    this.term = new Terminal(terminalAppearance(this.surface));
    this.term.loadAddon(this.fit);
    this.term.open(this.surface);
    this.term.onData(data => {
      if (this.pty) this.send(data);
      else if (data === '\r') this.start();
    });
    this.term.onBinary(data => this.send(Buffer.from(data, 'latin1')));
    this.term.onResize(({ cols, rows }) => this.pty?.resize(cols, rows));
    this.term.attachCustomKeyEventHandler(event => {
      // Control chords belong to the PTY, not Obsidian's global hotkeys.
      event.stopPropagation();
      if (event.type === 'keydown' && event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
        && !event.isComposing && event.code === 'KeyC') {
        event.preventDefault();
        this.send('\x03');
        return false;
      }
      if (event.type === 'keydown' && !event.isComposing && event.key === 'Enter'
        && !event.altKey && !event.metaKey && event.ctrlKey !== event.shiftKey) {
        event.preventDefault();
        this.send(event.shiftKey ? '\x1b\r' : '\\\r');
        return false;
      }
      return true;
    });
    this.fit.fit();
    this.start();
  }

  mount(host: HTMLElement): void {
    if (this.surface.parentElement !== host) {
      host.appendChild(this.surface);
      this.term.options.theme = obsidianTheme(this.surface);
    }
    this.fit.fit();
  }
  unmount(): void { if (!this.disposed) { this.term.blur(); this.surface.remove(); } }
  themeChanged(): void { if (!this.disposed && this.surface.isConnected) this.term.options.theme = obsidianTheme(this.surface); }
  focus(): void { this.touch(); this.term.focus(); }
  private send(data: string | Buffer): void {
    this.touch();
    try { this.pty?.write(data); }
    catch (error) { new Notice(`无法发送终端输入：${error}`); }
  }
  private start(): void {
    if (this.disposed || this.pty) return;
    const exit = (message: string) => {
      if (this.disposed) return;
      this.pty = undefined;
      this.term.writeln(`\r\n[${message} · 按 Enter 新建会话]`);
    };
    try {
      this.pty = new PtySession({ helper: this.helper, cwd: this.cwd, cols: this.term.cols, rows: this.term.rows,
        notePath: join(this.cwd, this.file.path),
        output: (data, done) => this.term.write(data, done), exit });
    } catch (error) { exit(String(error)); }
  }
  dispose(): void {
    this.disposed = true;
    this.pty?.dispose();
    this.term.dispose();
    this.surface.remove();
  }
}
