/**
 * Velocity-sensitive ballistic rotary encoder accelerator modeled on HCI
 * Control-Display (C:D) gain transfer functions and avionics HMI guidelines:
 *
 * 1. Consecutive-detent gate: first 1–2 ticks remain strictly 1x for surgical edits.
 * 2. EMA-smoothed tick rate + hysteresis tiers: ramps smoothly on sustained spin
 *    without jittering between multiplier levels.
 * 3. Asymmetric braking: instantly resets to 1x on idle pause, slow deceleration
 *    ("landing zone"), or direction reversal to eliminate overshoot.
 */

export interface DialAccelOptions {
  /** Maximum acceleration multiplier (default: 6). */
  maxGain?: number;
  /** Minimum consecutive same-direction ticks before gain > 1 engages (default: 3). */
  minStreak?: number;
  /** Pause duration (ms) that immediately resets acceleration to 1x (default: 180). */
  idleResetMs?: number;
  /** EMA smoothing factor in (0, 1] for tick-rate estimation (default: 0.45). */
  alpha?: number;
  /** Minimum instantaneous tick rate (ticks/sec) below which braking snaps to 1x (default: 5.5). */
  brakeRate?: number;
}

interface DialChannelState {
  lastTimeMs: number;
  dir: 1 | -1;
  streak: number;
  emaRate: number;
  tier: 0 | 1 | 2 | 3;
}

interface TierSpec {
  tier: 1 | 2 | 3;
  upRate: number;
  downRate: number;
  gain: number;
}

const TIERS: readonly TierSpec[] = [
  { tier: 1, upRate: 7.5, downRate: 5.5, gain: 2 },
  { tier: 2, upRate: 12.5, downRate: 9.5, gain: 4 },
  { tier: 3, upRate: 19.0, downRate: 15.0, gain: 8 },
];

export class DialAccelerator {
  private readonly channels = new Map<string, DialChannelState>();
  private readonly maxGain: number;
  private readonly minStreak: number;
  private readonly idleResetMs: number;
  private readonly alpha: number;
  private readonly brakeRate: number;

  constructor(options: DialAccelOptions = {}) {
    this.maxGain = Math.max(1, options.maxGain ?? 6);
    this.minStreak = Math.max(1, options.minStreak ?? 3);
    this.idleResetMs = Math.max(50, options.idleResetMs ?? 180);
    this.alpha = Math.min(1, Math.max(0.05, options.alpha ?? 0.45));
    this.brakeRate = Math.max(1, options.brakeRate ?? 5.5);
  }

  /**
   * Compute scaled step count for a `dialRotate` event.
   * Always preserves sign and returns at least `|ticks|` (never drops detents).
   */
  public computeSteps(
    channelId: string,
    ticks: number,
    options?: { maxGain?: number; nowMs?: number }
  ): number {
    if (ticks === 0) return 0;

    const dir: 1 | -1 = ticks > 0 ? 1 : -1;
    const absTicks = Math.abs(ticks);
    const now = options?.nowMs ?? Date.now();
    const effectiveMaxGain = Math.max(1, options?.maxGain ?? this.maxGain);

    const prev = this.channels.get(channelId);
    if (!prev || prev.dir !== dir || now - prev.lastTimeMs > this.idleResetMs) {
      // Fresh start, idle pause, or direction reversal -> instant 1x reset
      this.channels.set(channelId, {
        lastTimeMs: now,
        dir,
        streak: absTicks,
        emaRate: 0,
        tier: 0,
      });
      return absTicks;
    }

    const dt = Math.max(12, now - prev.lastTimeMs);
    const perTickDt = dt / absTicks;
    const instRate = Math.min(60, 1000 / perTickDt);
    const emaRate =
      prev.emaRate === 0
        ? instRate
        : this.alpha * instRate + (1 - this.alpha) * prev.emaRate;
    const streak = prev.streak + absTicks;

    let nextTier: 0 | 1 | 2 | 3 = prev.tier;

    if (instRate < this.brakeRate || streak < this.minStreak) {
      // Asymmetric landing-zone brake: slow down snaps back to 1x immediately
      nextTier = 0;
    } else {
      // Apply hysteresis thresholds cleanly up/down
      while (nextTier < 3) {
        const higher = TIERS[nextTier]!;
        if (emaRate >= higher.upRate) {
          nextTier = higher.tier;
        } else {
          break;
        }
      }
      while (nextTier > 0) {
        const currentSpec = TIERS[nextTier - 1]!;
        if (emaRate < currentSpec.downRate) {
          nextTier = (nextTier - 1) as 0 | 1 | 2;
        } else {
          break;
        }
      }
    }

    this.channels.set(channelId, {
      lastTimeMs: now,
      dir,
      streak,
      emaRate,
      tier: nextTier,
    });

    const rawGain = nextTier === 0 ? 1 : TIERS[nextTier - 1]!.gain;
    const gain = Math.min(effectiveMaxGain, rawGain);
    return absTicks * gain;
  }

  /**
   * Same as `computeSteps`, preserving rotation sign and optional total step cap.
   */
  public computeSignedSteps(
    channelId: string,
    ticks: number,
    options?: { maxGain?: number; maxOutput?: number; nowMs?: number }
  ): number {
    if (ticks === 0) return 0;
    const mag = this.computeSteps(channelId, ticks, options);
    const capped = options?.maxOutput ? Math.min(options.maxOutput, mag) : mag;
    return ticks > 0 ? capped : -capped;
  }

  public reset(channelId: string): void {
    this.channels.delete(channelId);
  }
}
