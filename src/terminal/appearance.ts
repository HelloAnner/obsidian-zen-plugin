import type { ITerminalOptions, ITheme } from '@xterm/xterm';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { basename, join } from 'path';

function entries(path: string): [string, string][] {
  try {
    return readFileSync(path, 'utf8').split(/\r?\n/).flatMap(line => {
      const match = /^\s*([\w-]+)\s*=\s*(.*?)\s*$/.exec(line);
      return match ? [[match[1], match[2]] as [string, string]] : [];
    });
  } catch { return []; }
}

const palette = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'] as const;
const colors = { background: 'background', foreground: 'foreground', 'cursor-color': 'cursor',
  'cursor-text': 'cursorAccent', 'selection-background': 'selectionBackground', 'selection-foreground': 'selectionForeground' } as const;

// Only import display settings; Ghostty config can also contain executable commands.
export function terminalAppearance(): ITerminalOptions {
  const config = entries(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'ghostty/config'));
  const settings = Object.fromEntries(config);
  const name = settings.theme;
  const theme: ITheme = { background: '#151515', foreground: '#eeeeee' };
  const bundled = name && basename(name) === name ? entries(join('/Applications/Ghostty.app/Contents/Resources/ghostty/themes', name)) : [];
  for (const [key, value] of [...bundled, ...config]) {
    if (key === 'palette') {
      const match = /^(\d+)=(#[a-f\d]{6})$/i.exec(value);
      if (match && palette[+match[1]]) theme[palette[+match[1]]] = match[2];
    } else if (Object.prototype.hasOwnProperty.call(colors, key) && /^#[a-f\d]{6}$/i.test(value)) theme[colors[key]] = value;
  }
  const size = Number(settings['font-size']);
  const height = /^([\d.]+)%$/.exec(settings['adjust-cell-height'] || '');
  return { theme, fontFamily: `${JSON.stringify(settings['font-family'] || 'Menlo')}, monospace`,
    fontSize: size > 0 && size < 80 ? Math.round(size * 96 / 72) : 15,
    lineHeight: height ? Math.min(2, 1 + Number(height[1]) / 100) : 1,
    cursorBlink: settings['cursor-style-blink'] !== 'false',
    cursorStyle: settings['cursor-style'] === 'bar' ? 'bar' : settings['cursor-style'] === 'underline' ? 'underline' : 'block',
    macOptionIsMeta: settings['macos-option-as-alt'] !== 'false', scrollback: 10000 };
}
