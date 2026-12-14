/**
 * Throttles and deduplicates SVG renders (~15 Hz max) so high-rate SimConnect
 * frame updates never flood the Stream Deck IPC / USB hardware pipeline.
 */
export class RenderScheduler {
  private readonly minIntervalMs: number;
  private lastRenderTime = 0;
  private pendingTimer: NodeJS.Timeout | null = null;
  private lastPayload: string | null = null;

  constructor(minIntervalMs = 66) {
    this.minIntervalMs = minIntervalMs;
  }

  public schedule(renderFn: () => string | null, sendFn: (svg: string) => void, immediate = false): void {
    const run = (): void => {
      this.lastRenderTime = Date.now();
      const svg = renderFn();
      if (svg && svg !== this.lastPayload) {
        this.lastPayload = svg;
        sendFn(svg);
      }
    };

    if (immediate) {
      if (this.pendingTimer) {
        clearTimeout(this.pendingTimer);
        this.pendingTimer = null;
      }
      run();
      return;
    }

    const elapsed = Date.now() - this.lastRenderTime;
    if (elapsed >= this.minIntervalMs) {
      run();
    } else if (!this.pendingTimer) {
      this.pendingTimer = setTimeout(() => {
        this.pendingTimer = null;
        run();
      }, this.minIntervalMs - elapsed);
    }
  }

  public dispose(): void {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    this.lastPayload = null;
  }
}
