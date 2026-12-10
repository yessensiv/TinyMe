export const backgroundGapMs = 90000;
const cloudHeartbeatMs = 30_000;
const rewardIntervalMs = 60_000;
export type ActivitySnapshot = { activeMs: number; balance: number; balanceRevision: number; seq: number };
type Action = "start" | "beat" | "pause" | "cancel";
type Options = {
  cloud: boolean;
  now: () => number;
  id: () => string;
  request: (action: Action, session: string, seq: number) => Promise<ActivitySnapshot>;
  elapsed: (ms: number) => void;
  snapshot: (data: ActivitySnapshot) => void;
  status: (message: string, running: boolean) => void;
};

/** Tracks bounded intervals between start and pause. The caller controls when a session can run. */
export class BackgroundSession {
  private running = false;
  private disposed = false;
  private previous = 0;
  private confirmedActiveMs = 0;
  private session: string | null = null;
  private seq = 0;
  private pending: Promise<void> = Promise.resolve();
  private queued = 0;
  constructor(private options: Options) {}
  get isRunning() {
    return this.running;
  }
  private report(message: string) {
    if (!this.disposed) this.options.status(message, this.running && (!this.options.cloud || this.session !== null));
  }
  start() {
    if (this.running || this.disposed) return this.pending;
    this.running = true;
    this.previous = this.options.now();
    this.report(this.options.cloud ? "Подключаем таймер…" : "Время сессии учитывается");
    return this.options.cloud ? this.enqueue("beat") : Promise.resolve();
  }
  tick() {
    if (!this.running || this.disposed) return this.pending;
    if (this.options.cloud) {
      if (this.queued) return this.pending;
      const elapsed = this.options.now() - this.previous;
      const untilReward = rewardIntervalMs - this.confirmedActiveMs % rewardIntervalMs;
      // Check at the next reward boundary or send a heartbeat before the session expires.
      if (this.session && elapsed < Math.min(cloudHeartbeatMs, untilReward)) return this.pending;
      return this.enqueue("beat");
    }
    const now = this.options.now();
    const delta = Math.floor(now - this.previous);
    if (delta < 0 || delta > backgroundGapMs) {
      this.previous = now; // Sleep/frozen pages do not become retroactive earnings.
      this.report("Отсчёт продолжен · время сна не учтено");
    } else if (delta > 0) {
      this.previous += delta;
      this.options.elapsed(delta);
    }
    return Promise.resolve();
  }
  pause(discard = false) {
    if (!this.running) return this.pending;
    if (!this.options.cloud && !discard) void this.tick();
    this.running = false;
    this.report(discard ? "Нет связи · таймер на паузе" : "Таймер на паузе");
    return this.options.cloud ? this.enqueue(discard ? "cancel" : "pause") : Promise.resolve();
  }
  private enqueue(action: "beat" | "pause" | "cancel") {
    ++this.queued;
    this.pending = this.pending.then(async () => {
      if (action === "beat" && (!this.running || this.disposed)) return;
      if (action !== "beat" && !this.session) return;
      const actual = action === "beat" && !this.session ? "start" : action;
      const id = this.session ?? this.options.id();
      try {
        const sentAt = this.options.now();
        const data = await this.options.request(actual, id, actual === "start" ? 0 : this.seq + 1);
        this.previous = sentAt;
        this.confirmedActiveMs = data.activeMs;
        this.session = actual === "pause" || actual === "cancel" ? null : id;
        this.seq = data.seq;
        if (!this.disposed) this.options.snapshot(data);
        if (action === "beat" && this.running) this.report("Время сессии учитывается");
      } catch (error) {
        this.session = null;
        if (this.running) this.report((error as Error).message);
      }
    }).finally(() => { --this.queued; });
    return this.pending;
  }
  dispose() {
    const pending = this.pause();
    this.disposed = true;
    return pending;
  }
}
