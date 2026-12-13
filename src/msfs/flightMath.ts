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
 * Formats a 4-digit octal transponder squawk code (0000-7777).
 */
export function formatSquawkCode(code: number): string {
  if (!Number.isFinite(code) || code < 0) {
    return "----";
  }
  return String(Math.round(code)).padStart(4, "0").slice(-4);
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
