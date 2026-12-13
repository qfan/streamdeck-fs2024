interface PressState {
  timer: NodeJS.Timeout | null;
  longTriggered: boolean;
  cancelled: boolean;
}

/**
 * Reusable Short-Press vs. Long-Press detector for Stream Deck keys and dials.
 * Calling `cancel(id)` (e.g. during push+turn dial rotation) suppresses both
 * long-press and short-press for that press cycle.
 */
export class PressHandler {
  private readonly states = new Map<string, PressState>();
  private readonly longPressMs: number;

  constructor(longPressMs = 450) {
    this.longPressMs = longPressMs;
  }

  public onDown(id: string, onLongPress: () => void): void {
    this.cleanup(id);
    const state: PressState = {
      timer: null,
      longTriggered: false,
      cancelled: false,
    };
    state.timer = setTimeout(() => {
      state.timer = null;
      if (!state.cancelled) {
        state.longTriggered = true;
        onLongPress();
      }
    }, this.longPressMs);
    this.states.set(id, state);
  }

  public cancel(id: string): void {
    const state = this.states.get(id);
    if (!state) return;
    state.cancelled = true;
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  public onUp(id: string, onShortPress: () => void): void {
    const state = this.states.get(id);
    if (!state) return;
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    const shouldFireShort = !state.longTriggered && !state.cancelled;
    this.states.delete(id);
    if (shouldFireShort) {
      onShortPress();
    }
  }

  public cleanup(id: string): void {
    const state = this.states.get(id);
    if (state?.timer) {
      clearTimeout(state.timer);
    }
    this.states.delete(id);
  }
}
