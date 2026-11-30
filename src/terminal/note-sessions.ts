export const SESSION_IDLE_MS = 18 * 60 * 60 * 1000;

/** File object identity survives renames without retaining notes that only got browsed. */
export class NoteSessions<K, S extends { dispose(): void }> {
  private entries = new Map<K, { session: S; used: number }>();
  constructor(private now = Date.now) {}

  get(key: K): S | undefined {
    const entry = this.entries.get(key);
    if (entry && this.now() - entry.used >= SESSION_IDLE_MS) { this.remove(key); return; }
    return entry?.session;
  }
  open(key: K, create: (touch: () => void) => S): S {
    const existing = this.get(key);
    if (existing) { this.touch(key); return existing; }
    const session = create(() => this.touch(key));
    this.entries.set(key, { session, used: this.now() });
    return session;
  }
  touch(key: K): void { const entry = this.entries.get(key); if (entry) entry.used = this.now(); }
  remove(key: K): void {
    const entry = this.entries.get(key);
    this.entries.delete(key);
    entry?.session.dispose();
  }
  sweep(): void { for (const key of this.entries.keys()) this.get(key); }
  dispose(): void { for (const key of this.entries.keys()) this.remove(key); }
}
