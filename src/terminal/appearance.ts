import type { ITerminalOptions, ITheme } from '@xterm/xterm';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

function entries(path: string): [string, string][] {
  try {
    return readFileSync(path, 'utf8').split(/\r?\n/).flatMap(line => {
      const match = /^\s*([\w-]+)\s*=\s*(.*?)\s*$/.exec(line);
      return match ? [[match[1], match[2]] as [string, string]] : [];
    });
  } catch { return []; }
}

export function obsidianTheme(surface: HTMLElement): ITheme {
  const probe = surface.ownerDocument.createElement('span');
  probe.hidden = true;
  surface.appendChild(probe);
  const computed = surface.ownerDocument.defaultView.getComputedStyle(probe);
  const color = (token: string) => {
    probe.style.color = `var(--${token})`;
    return computed.color;
  };
  try {
    const theme: ITheme = { background: color('background-secondary'), foreground: color('text-normal'),
      cursor: color('interactive-accent'), cursorAccent: color('text-on-accent'), selectionBackground: color('text-selection'),
      black: color('color-base-100'), brightBlack: color('text-muted'), white: color('color-base-00'), brightWhite: color('color-base-10') };
    for (const [key, bright, token] of [['red', 'brightRed', 'red'], ['green', 'brightGreen', 'green'],
      ['yellow', 'brightYellow', 'yellow'], ['blue', 'brightBlue', 'blue'], ['magenta', 'brightMagenta', 'purple'],
      ['cyan', 'brightCyan', 'cyan']] as const) theme[key] = theme[bright] = color(`color-${token}`);
    return theme;
  } finally { probe.remove(); }
}

// Only import display settings; Ghostty config can also contain executable commands.
export function terminalAppearance(surface: HTMLElement): ITerminalOptions {
  const config = entries(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'ghostty/config'));
  const settings = Object.fromEntries(config);
  const size = parseFloat(surface.ownerDocument.defaultView.getComputedStyle(surface).fontSize);
  return { theme: obsidianTheme(surface), fontFamily: `${JSON.stringify(settings['font-family'] || 'Menlo')}, monospace`,
    fontSize: size > 0 ? size : 14,
    lineHeight: 1.15,
    cursorBlink: settings['cursor-style-blink'] !== 'false',
    cursorStyle: settings['cursor-style'] === 'bar' ? 'bar' : settings['cursor-style'] === 'underline' ? 'underline' : 'block',
    macOptionIsMeta: settings['macos-option-as-alt'] !== 'false', scrollback: 10000 };
}
