import { spawn } from 'child_process';
import type { Writable } from 'stream';

interface PtyOptions {
  helper: string;
  cwd: string;
  notePath: string;
  cols: number;
  rows: number;
  output: (data: Buffer, done: () => void) => void;
  exit: (message: string) => void;
}

function dimension(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new RangeError('PTY dimensions must be integers from 1 to 65535');
  }
  return value;
}

export class PtySession {
  private readonly child;
  private readonly control: Writable;
  private disposed = false;
  private pendingSize?: Buffer;
  private resizing = false;

  constructor(options: PtyOptions) {
    const child = this.child = spawn('/usr/bin/python3', [
      '-I', '-u', options.helper, String(dimension(options.cols)), String(dimension(options.rows)),
    ], { cwd: options.cwd, env: { ...process.env, ZEN_NOTE_PATH: options.notePath }, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] as const });
    this.control = child.stdio[3] as Writable;
    let diagnostic = '';
    child.stderr.on('data', (chunk: Buffer) => {
      diagnostic = (diagnostic + chunk.toString()).slice(-4096);
    });
    let failure: string | undefined;
    child.on('error', (error) => { failure = error.message; });
    // The helper can close these while the last input or resize is in flight.
    for (const pipe of [child.stdin, this.control]) pipe.on('error', () => this.dispose());
    // Small terminal queries and their replies must flow independently of paint callbacks.
    // Apply backpressure only when xterm has a sizeable backlog.
    let queued = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      if (this.disposed) return;
      queued += chunk.length;
      if (queued >= 256 * 1024) child.stdout.pause();
      try {
        options.output(chunk, () => {
          queued -= chunk.length;
          if (!this.disposed && queued < 64 * 1024 && child.stdout.isPaused()) child.stdout.resume();
        });
      } catch (error) { failure = String(error); this.dispose(); }
    });
    child.stdout.on('error', (error) => { failure = error.message; this.dispose(); });
    child.once('close', (code, signal) => {
      this.disposed = true;
      options.exit(failure || diagnostic.trim() || (signal ? `Shell terminated by ${signal}` : `Shell exited with code ${code}`));
    });
  }

  write(data: string | Buffer): void {
    if (this.disposed || !data.length || this.child.stdin.destroyed) return;
    // The API has no drain callback. Reject an oversized paste atomically rather
    // than silently losing keystrokes or allowing an unbounded writable queue.
    if (Buffer.byteLength(data) + this.child.stdin.writableLength > 1024 * 1024) {
      throw new RangeError('PTY input buffer limit exceeded');
    }
    this.child.stdin.write(data);
  }

  resize(cols: number, rows: number): void {
    if (this.disposed || this.control.destroyed) return;
    const frame = Buffer.alloc(4);
    frame.writeUInt16BE(dimension(cols), 0);
    frame.writeUInt16BE(dimension(rows), 2);
    this.pendingSize = frame;
    this.flushSize();
  }

  private flushSize(): void {
    if (!this.pendingSize || this.resizing || this.disposed) return;
    const frame = this.pendingSize;
    this.pendingSize = undefined;
    this.resizing = true;
    this.control.write(frame, () => { this.resizing = false; this.flushSize(); });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.control.destroy(); // EOF on fd 3 requests shutdown even if the PTY is blocked.
    this.child.stdin.destroy();
    this.child.stdout.destroy();
  }
}
