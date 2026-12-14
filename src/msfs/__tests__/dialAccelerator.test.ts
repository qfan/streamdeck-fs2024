import { describe, expect, it } from "vitest";
import { DialAccelerator } from "../../ui/dialAccelerator.js";

describe("DialAccelerator", () => {
  it("keeps slow turns and initial detents strictly at 1x", () => {
    const accel = new DialAccelerator({ maxGain: 8 });

    // Slow deliberate turns (250 ms apart) always stay 1x
    expect(accel.computeSteps("a", 1, { nowMs: 1000 })).toBe(1);
    expect(accel.computeSteps("a", 1, { nowMs: 1250 })).toBe(1);
    expect(accel.computeSteps("a", 1, { nowMs: 1500 })).toBe(1);
    expect(accel.computeSteps("a", 1, { nowMs: 1750 })).toBe(1);

    // First 2 fast clicks (< minStreak 3) remain 1x to protect surgical tweaks
    expect(accel.computeSteps("b", 1, { nowMs: 2000 })).toBe(1);
    expect(accel.computeSteps("b", 1, { nowMs: 2040 })).toBe(1);
  });

  it("ramps smoothly during sustained fast spin and respects maxGain", () => {
    const accel = new DialAccelerator({ maxGain: 8 });

    let t = 1000;
    const outputs: number[] = [];
    // 10 consecutive rapid ticks at 40 ms interval (25 ticks/sec)
    for (let i = 0; i < 10; i++) {
      outputs.push(accel.computeSteps("dial1", 1, { nowMs: t }));
      t += 40;
    }

    // First 2 ticks = 1x, then smoothly escalates up to 8x
    expect(outputs[0]).toBe(1);
    expect(outputs[1]).toBe(1);
    expect(outputs[2]).toBeGreaterThanOrEqual(2);
    expect(outputs[outputs.length - 1]).toBe(8);

    // Per-call maxGain cap (e.g. Mach mode cap = 3)
    expect(accel.computeSteps("dial1", 1, { nowMs: t, maxGain: 3 })).toBe(3);
  });

  it("applies asymmetric braking on slow-down, pause, and direction reversal", () => {
    const accel = new DialAccelerator({ maxGain: 8 });

    // Build up to high tier at 25 ticks/sec
    let t = 1000;
    for (let i = 0; i < 8; i++) {
      accel.computeSteps("d", 1, { nowMs: t });
      t += 40;
    }
    expect(accel.computeSteps("d", 1, { nowMs: t })).toBe(8);

    // User slows down near target (220 ms > idleResetMs OR slow 200ms < brakeRate) -> instant 1x brake
    t += 200;
    expect(accel.computeSteps("d", 1, { nowMs: t })).toBe(1);

    // Ramp up again, then reverse direction -> immediate 1x reset
    for (let i = 0; i < 8; i++) {
      t += 40;
      accel.computeSteps("d", 1, { nowMs: t });
    }
    expect(accel.computeSteps("d", 1, { nowMs: t + 40 })).toBe(8);
    expect(accel.computeSignedSteps("d", -1, { nowMs: t + 70 })).toBe(-1);
  });

  it("preserves direction sign and respects maxOutput cap", () => {
    const accel = new DialAccelerator({ maxGain: 8 });
    let t = 1000;
    let last = 0;
    for (let i = 0; i < 8; i++) {
      last = accel.computeSignedSteps("s", -2, { nowMs: t, maxOutput: 12 });
      t += 40;
    }
    expect(last).toBe(-12);
    expect(accel.computeSignedSteps("s", 0, { nowMs: t })).toBe(0);
  });
});
