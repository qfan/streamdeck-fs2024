import { describe, expect, it } from "vitest";
import {
  computeFuelMetrics,
  computeMachFromIasAndAlt,
  computeTasFromIasAndAlt,
  decodeBco16Squawk,
  encodeBco16Squawk,
  feetToMeters,
  formatComFreqMHz,
  formatEndurance,
  formatHeading3,
  formatInHg,
  formatNavFreqMHz,
  formatSquawkCode,
  formatVerticalSpeed,
  formatXpdrMode,
  getXpdrDigitEvent,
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
    expect(decodeBco16Squawk(0x1200)).toBe("1200");
    expect(decodeBco16Squawk(0x0457)).toBe("0457");
    expect(encodeBco16Squawk("1200")).toBe(0x1200);
    expect(encodeBco16Squawk("7000")).toBe(0x7000);
    expect(getXpdrDigitEvent(0, true)).toBe("XPNDR_1000_INC");
    expect(getXpdrDigitEvent(1, false)).toBe("XPNDR_100_DEC");
    expect(getXpdrDigitEvent(2, true)).toBe("XPNDR_10_INC");
    expect(getXpdrDigitEvent(3, false)).toBe("XPNDR_1_DEC");
    expect(formatXpdrMode(0)).toBe("OFF");
    expect(formatXpdrMode(1)).toBe("STBY");
    expect(formatXpdrMode(4)).toBe("ALT");
    expect(formatXpdrMode(5)).toBe("GND");
    expect(formatVerticalSpeed(1240)).toBe("+1,250");
    expect(formatVerticalSpeed(-510)).toBe("-500");
    expect(formatVerticalSpeed(10)).toBe("0");
    expect(formatEndurance(120, 40)).toBe("3:00");
    expect(formatEndurance(45, 30)).toBe("1:30");
    expect(formatEndurance(10, 0)).toBe("--:--");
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

  it("computes fuel metrics for LBS, KG, and GAL with FBW and turbine fallbacks", () => {
    // FBW A32NX_ENGINE_FF (kg/h) converted cleanly in both KG and LBS
    const kgFbw = computeFuelMetrics({
      unitMode: "kg",
      totalLbs: 10000,
      totalGal: 1492,
      engPphTotal: 0,
      turbPphTotal: 0,
      engGphTotal: 0,
      fbwKgHTotal: 2400,
    });
    expect(kgFbw.unitLabel).toBe("KG");
    expect(kgFbw.totalText).toBe("4,536");
    expect(kgFbw.flowText).toBe("2,400");
    expect(kgFbw.enduranceText).toBe("1:53");

    const lbsFbw = computeFuelMetrics({
      unitMode: "lbs",
      totalLbs: 10000,
      totalGal: 1492,
      engPphTotal: 0,
      turbPphTotal: 0,
      engGphTotal: 0,
      fbwKgHTotal: 2400,
    });
    expect(lbsFbw.unitLabel).toBe("LBS");
    expect(lbsFbw.totalText).toBe("10,000");
    expect(lbsFbw.flowText).toBe("5,291");

    // Turbine fallback when ENG FUEL FLOW PPH is 0
    const turbFallback = computeFuelMetrics({
      unitMode: "gal",
      totalLbs: 6700,
      totalGal: 1000,
      engPphTotal: 0,
      turbPphTotal: 3350,
      engGphTotal: 0,
    });
    expect(turbFallback.unitLabel).toBe("GAL");
    expect(turbFallback.flowText).toBe("500.0");
    expect(turbFallback.enduranceText).toBe("2:00");
  });
});
