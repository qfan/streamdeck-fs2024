export type TrendDirection = "up" | "down" | "steady";

/**
 * Computes approximate Mach number from Indicated Airspeed (knots) and
 * Altitude MSL (feet) using the standard ISA compressible-flow equation.
 */
export function computeMachFromIasAndAlt(iasKnots: number, altFeet: number): number {
  if (!Number.isFinite(iasKnots) || iasKnots <= 5) {
    return 0;
  }

  const a0 = 661.4788; // knots at sea level ISA
  const altM = Math.max(0, altFeet) * 0.3048;

  let delta: number;
  if (altM <= 11000) {
    delta = Math.pow(1 - (0.0065 * altM) / 288.15, 5.255877);
  } else {
    const delta11 = Math.pow(1 - (0.0065 * 11000) / 288.15, 5.255877);
    delta = delta11 * Math.exp((-9.80665 * (altM - 11000)) / (287.05 * 216.65));
  }

  const qcOverP0 = Math.pow(1 + 0.2 * Math.pow(iasKnots / a0, 2), 3.5) - 1;
  const qcOverP = qcOverP0 / Math.max(1e-6, delta);

  const mach = Math.sqrt(5 * (Math.pow(qcOverP + 1, 2 / 7) - 1));
  return Number.isFinite(mach) ? Math.max(0, Math.min(4.0, mach)) : 0;
}

/**
 * Computes approximate ISA True Airspeed (knots) from IAS (knots) and Altitude MSL (feet).
 */
export function computeTasFromIasAndAlt(iasKnots: number, altFeet: number): number {
  const mach = computeMachFromIasAndAlt(iasKnots, altFeet);
  if (mach <= 0) {
    return 0;
  }
  const altM = Math.max(0, altFeet) * 0.3048;
  const tempK = altM <= 11000 ? 288.15 - 0.0065 * altM : 216.65;
  const localSpeedOfSoundKts = 661.4788 * Math.sqrt(tempK / 288.15);
  return Math.round(mach * localSpeedOfSoundKts);
}

export function inHgToHpa(inHg: number): number {
  if (!Number.isFinite(inHg) || inHg <= 0) {
    return 0;
  }
  return Math.round(inHg * 33.8639);
}

export function formatInHg(inHg: number): string {
  if (!Number.isFinite(inHg) || inHg <= 0) {
    return "--.--";
  }
  return inHg.toFixed(2);
}

export function feetToMeters(feet: number): number {
  return Math.round(feet * 0.3048);
}

/**
 * Normalizes a heading in degrees to [0, 360) integer degrees,
 * returning 360 for 000 if desired or 0..359.
 */
export function normalizeHeadingDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = ((Math.round(deg) % 360) + 360) % 360;
  return wrapped;
}

export function formatHeading3(deg: number): string {
  const h = normalizeHeadingDeg(deg);
  return String(h === 0 ? 360 : h).padStart(3, "0");
}

/**
 * Formats a COM frequency (in MHz or Hz) for cockpit display (8.33 kHz / 25 kHz aware).
 */
export function formatComFreqMHz(freqMHz: number): string {
  if (!Number.isFinite(freqMHz) || freqMHz < 100) {
    return "---.---";
  }
  return freqMHz.toFixed(3);
}

/**
 * Formats a NAV frequency in MHz (e.g. 110.30).
 */
export function formatNavFreqMHz(freqMHz: number): string {
  if (!Number.isFinite(freqMHz) || freqMHz < 100) {
    return "---.--";
  }
  return freqMHz.toFixed(2);
}

/**
 * Decodes a 16-bit Binary Coded Octal (`Bco16`) transponder integer from SimConnect
 * (e.g., 0x1200 = 4608 -> "1200").
 */
export function decodeBco16Squawk(raw: number): string {
  if (!Number.isFinite(raw) || raw < 0) {
    return "----";
  }
  const v = Math.round(raw);
  const d1 = (v >> 12) & 0x0f;
  const d2 = (v >> 8) & 0x0f;
  const d3 = (v >> 4) & 0x0f;
  const d4 = v & 0x0f;
  return `${d1}${d2}${d3}${d4}`;
}

/**
 * Encodes a 4-digit squawk string/number (e.g., "1200") into `Bco16` integer (0x1200 = 4608).
 */
export function encodeBco16Squawk(code: string | number): number {
  const clean = String(code).replace(/[^0-7]/g, "").padStart(4, "0").slice(-4);
  return Number.parseInt(clean, 16);
}

/**
 * Formats a 4-digit decimal transponder squawk code (0000-7777).
 */
export function formatSquawkCode(code: number): string {
  if (!Number.isFinite(code) || code < 0) {
    return "----";
  }
  return String(Math.round(code)).padStart(4, "0").slice(-4);
}

/**
 * Formats vertical speed in feet per minute (e.g. "+1,200", "-500", "0").
 */
export function formatVerticalSpeed(fpm: number): string {
  if (!Number.isFinite(fpm)) return "---";
  const rounded = Math.round(fpm / 50) * 50;
  if (rounded === 0) return "0";
  const prefix = rounded > 0 ? "+" : "-";
  return `${prefix}${Math.abs(rounded).toLocaleString("en-US")}`;
}

/**
 * Formats remaining fuel endurance as H:MM from total quantity and hourly burn rate.
 */
export function formatEndurance(fuelQty: number, fuelFlowPerHr: number): string {
  if (!Number.isFinite(fuelQty) || !Number.isFinite(fuelFlowPerHr) || fuelFlowPerHr <= 0.5 || fuelQty <= 0) {
    return "--:--";
  }
  const totalMinutes = Math.min(99 * 60 + 59, Math.round((fuelQty / fuelFlowPerHr) * 60));
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}:${String(mins).padStart(2, "0")}`;
}

export type XpdrDigitIndex = 0 | 1 | 2 | 3;
export type XpdrCursorIndex = XpdrDigitIndex | 4;

const XPDR_PLACES = ["1000", "100", "10", "1"] as const;

export const XPDR_MODE_LABELS = ["OFF", "STBY", "TEST", "ON", "ALT", "GND"] as const;

export function formatXpdrMode(state: number): string {
  const idx = Math.round(state);
  if (idx >= 0 && idx < XPDR_MODE_LABELS.length) {
    return XPDR_MODE_LABELS[idx]!;
  }
  return "---";
}

export function getXpdrDigitEvent(cursor: XpdrDigitIndex, inc: boolean): string {
  return `XPNDR_${XPDR_PLACES[cursor]}_${inc ? "INC" : "DEC"}`;
}

/**
 * Converts a frequency in Hz (e.g. 122_800_000) to legacy SimConnect BCD16
 * or Hz parameter; MSFS K:COM_STBY_RADIO_SET_HZ accepts direct Hz integers.
 */
export function mhzToHz(freqMHz: number): number {
  return Math.round(freqMHz * 1_000_000);
}

/**
 * Lightweight deadband trend tracker so instruments show ▲ / ▼ / — without jitter.
 */
export class TrendTracker {
  private anchorValue: number | null = null;
  private anchorTime = 0;
  private direction: TrendDirection = "steady";
  private readonly threshold: number;
  private readonly windowMs: number;

  constructor(threshold: number, windowMs = 600) {
    this.threshold = threshold;
    this.windowMs = windowMs;
  }

  public update(value: number, now = Date.now()): TrendDirection {
    if (!Number.isFinite(value)) {
      return this.direction;
    }
    if (this.anchorValue === null) {
      this.anchorValue = value;
      this.anchorTime = now;
      this.direction = "steady";
      return this.direction;
    }

    const diff = value - this.anchorValue;
    if (Math.abs(diff) >= this.threshold) {
      this.direction = diff > 0 ? "up" : "down";
      this.anchorValue = value;
      this.anchorTime = now;
    } else if (now - this.anchorTime >= this.windowMs) {
      this.direction = "steady";
      this.anchorValue = value;
      this.anchorTime = now;
    }

    return this.direction;
  }

  public reset(): void {
    this.anchorValue = null;
    this.anchorTime = 0;
    this.direction = "steady";
  }
}

export type FuelUnitMode = "lbs" | "kg" | "gal";

const LBS_TO_KG = 0.45359237;
const KG_TO_LBS = 1 / LBS_TO_KG;
const JET_A_LBS_PER_GAL = 6.7;

export interface FuelMetricsInput {
  unitMode: FuelUnitMode;
  totalLbs: number;
  totalGal: number;
  engPphTotal: number;
  turbPphTotal: number;
  engGphTotal: number;
  fbwKgHTotal?: number;
}

export interface FuelMetricsResult {
  totalVal: number;
  flowVal: number;
  totalText: string;
  flowText: string;
  enduranceText: string;
  unitLabel: "LBS" | "KG" | "GAL";
}

/**
 * Compute formatted fuel quantity, fuel flow, and endurance across LBS / KG / GAL.
 * Prioritizes FBW A32NX_ENGINE_FF (kg/h) when active, then ENG FUEL FLOW PPH,
 * then TURB ENG FUEL FLOW PPH fallback.
 */
export function computeFuelMetrics(input: FuelMetricsInput): FuelMetricsResult {
  const fbwKgH = Math.max(0, input.fbwKgHTotal ?? 0);
  const engPph = Math.max(0, input.engPphTotal);
  const turbPph = Math.max(0, input.turbPphTotal);
  const engGph = Math.max(0, input.engGphTotal);

  let flowPph = 0;
  let flowKgh = 0;
  if (fbwKgH > 0) {
    flowKgh = fbwKgH;
    flowPph = fbwKgH * KG_TO_LBS;
  } else if (engPph > 0) {
    flowPph = engPph;
    flowKgh = engPph * LBS_TO_KG;
  } else if (turbPph > 0) {
    flowPph = turbPph;
    flowKgh = turbPph * LBS_TO_KG;
  }

  if (input.unitMode === "gal") {
    const totalVal = Math.max(0, input.totalGal);
    const flowVal = engGph > 0 ? engGph : flowPph / JET_A_LBS_PER_GAL;
    return {
      totalVal,
      flowVal,
      totalText: totalVal.toFixed(1),
      flowText: flowVal.toFixed(1),
      enduranceText: formatEndurance(totalVal, flowVal),
      unitLabel: "GAL",
    };
  }

  if (input.unitMode === "kg") {
    const totalVal = Math.max(0, input.totalLbs * LBS_TO_KG);
    const flowVal = flowKgh;
    return {
      totalVal,
      flowVal,
      totalText: Math.round(totalVal).toLocaleString("en-US"),
      flowText: Math.round(flowVal).toLocaleString("en-US"),
      enduranceText: formatEndurance(totalVal, flowVal),
      unitLabel: "KG",
    };
  }

  const totalVal = Math.max(0, input.totalLbs);
  const flowVal = flowPph;
  return {
    totalVal,
    flowVal,
    totalText: Math.round(totalVal).toLocaleString("en-US"),
    flowText: Math.round(flowVal).toLocaleString("en-US"),
    enduranceText: formatEndurance(totalVal, flowVal),
    unitLabel: "LBS",
  };
}
