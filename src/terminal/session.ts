import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import xtermCss from '@xterm/xterm/css/xterm.css';
import { FileSystemAdapter, Notice, type Plugin } from 'obsidian';
import { dirname, join } from 'path';
import { terminalAppearance } from './appearance';
import { PtySession } from './pty';

/** One screen buffer and one PTY per plugin, not per note or workspace leaf. */
export class TerminalSession {
  private term: Terminal;
  private fit = new FitAddon();
  private surface: HTMLElement;
  private pty?: PtySession;
  private cwd: string;
  private helper: string;
  private disposed = false;

  constructor(plugin: Plugin, host: HTMLElement) {
    const adapter = plugin.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter) || !plugin.manifest.dir) throw new Error('终端需要本地笔记库');
    const file = plugin.app.workspace.getActiveFile();
    this.cwd = file ? dirname(adapter.getFullPath(file.path)) : adapter.getBasePath();
    this.helper = adapter.getFullPath(join(plugin.manifest.dir, 'zen-pty.py'));
    this.surface = host.createDiv({ cls: 'zen-terminal-surface' });
    this.surface.createEl('style', { text: xtermCss });
    this.term = new Terminal(terminalAppearance());
    this.surface.style.backgroundColor = this.term.options.theme.background;
    this.term.loadAddon(this.fit);
    this.term.open(this.surface);
    try {
      const gpu = new WebglAddon();
      gpu.onContextLoss(() => gpu.dispose());
      this.term.loadAddon(gpu);
    } catch { /* xterm keeps its DOM renderer when WebGL2 is unavailable. */ }
    this.term.onData(data => {
      if (this.pty) this.send(data);
      else if (data === '\r') this.start();
    });
    this.term.onBinary(data => this.send(Buffer.from(data, 'latin1')));
    this.term.onResize(({ cols, rows }) => this.pty?.resize(cols, rows));
    this.term.attachCustomKeyEventHandler(event => {
      // Let the browser/xterm handle typing, IME, paste and Ctrl+C; don't let
      // Obsidian's bubbling hotkeys also interpret Option+arrows as note changes.
      event.stopPropagation();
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
    if (this.surface.parentElement !== host) host.appendChild(this.surface);
    this.fit.fit();
  }
  focus(): void { this.term.focus(); }
  private send(data: string | Buffer): void {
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
