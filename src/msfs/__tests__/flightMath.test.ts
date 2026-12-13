import { describe, expect, it } from "vitest";
import {
  computeMachFromIasAndAlt,
  computeTasFromIasAndAlt,
  feetToMeters,
  formatComFreqMHz,
  formatHeading3,
  formatInHg,
  formatNavFreqMHz,
  formatSquawkCode,
  inHgToHpa,
  mhzToHz,
  normalizeHeadingDeg,
  TrendTracker,
} from "../flightMath.js";

describe("flightMath", () => {
  it("computes ISA Mach and TAS from IAS and altitude", () => {
    const machSL = computeMachFromIasAndAlt(330, 0);
    expect(machSL).toBeGreaterThan(0.49);
    expect(machSL).toBeLessThan(0.51);

    const machFL350 = computeMachFromIasAndAlt(270, 35000);
    expect(machFL350).toBeGreaterThan(0.75);
    expect(machFL350).toBeLessThan(0.85);

    const tasFL350 = computeTasFromIasAndAlt(270, 35000);
    expect(tasFL350).toBeGreaterThan(430);
    expect(tasFL350).toBeLessThan(480);

    expect(computeMachFromIasAndAlt(0, 10000)).toBe(0);
    expect(computeTasFromIasAndAlt(0, 10000)).toBe(0);
  });

  it("converts baro inHg to hPa and feet to meters", () => {
    expect(inHgToHpa(29.92)).toBe(1013);
    expect(formatInHg(29.921)).toBe("29.92");
    expect(formatInHg(0)).toBe("--.--");
    expect(feetToMeters(1000)).toBe(305);
  });

  it("formats headings and radio frequencies", () => {
    expect(normalizeHeadingDeg(-10)).toBe(350);
    expect(normalizeHeadingDeg(365)).toBe(5);
    expect(formatHeading3(0)).toBe("360");
    expect(formatHeading3(7)).toBe("007");
    expect(formatComFreqMHz(122.8)).toBe("122.800");
    expect(formatComFreqMHz(118.025)).toBe("118.025");
    expect(formatNavFreqMHz(110.3)).toBe("110.30");
    expect(formatSquawkCode(1200)).toBe("1200");
    expect(formatSquawkCode(70)).toBe("0070");
    expect(mhzToHz(122.8)).toBe(122800000);
  });

  it("tracks deadband trends cleanly", () => {
    const tracker = new TrendTracker(2, 500);
    expect(tracker.update(100, 0)).toBe("steady");
    expect(tracker.update(101, 100)).toBe("steady");
    expect(tracker.update(103, 200)).toBe("up");
    expect(tracker.update(100, 300)).toBe("down");
    expect(tracker.update(100, 900)).toBe("steady");
  });
});
