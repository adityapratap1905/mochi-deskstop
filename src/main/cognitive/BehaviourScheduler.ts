export class BehaviourScheduler {
  private timer: NodeJS.Timeout | null = null
  private busy = false
  constructor(private readonly cycle: () => Promise<unknown>) {}
  start(intervalSeconds: number): void { this.stop(); this.timer = setInterval(() => { if (this.busy) return; this.busy = true; void this.cycle().catch((error: unknown) => console.error('[Mochi brain cycle]', error)).finally(() => { this.busy = false }) }, Math.max(30, Math.min(3600, intervalSeconds)) * 1000) }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null }
}
