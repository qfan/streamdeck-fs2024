import type { SimVarSpec } from "./types.js";

export type AirbusFcuKnob = "SPD" | "HDG" | "ALT" | "VS";

export type AirbusCompatMode = "auto" | "input_events" | "fbw" | "fenix" | "slot";

export type AirbusResolvedProfile = "input_events" | "fbw" | "fenix" | "slot";

export type AirbusPressAction = "push" | "pull" | "toggle" | "alt_step" | "none";

export interface AirbusClientLike {
  sendEvent(eventName: string, data?: number): boolean;
  setInputEvent(name: string, value: number | string): boolean;
  setSimVar(spec: SimVarSpec, value: number | string): boolean;
  readNumber(name: string, unit?: string, valueType?: "float64" | "int32" | "bool"): number | undefined;
}

interface SlotKnobSpec {
  slotEvent: string;
  incEvent: string;
  decEvent: string;
  slotSimVar: string;
  targetSimVar: string;
  targetUnit: string;
  fbwPush: string;
  fbwPull: string;
  fbwInc: string;
  fbwDec: string;
  fbwValueLvar: string;
  fbwManagedLvar?: string;
  fbwManagedLegacyLvar?: string;
  fbwDashesLvar?: string;
  fenixPushPullLvar: string;
  fenixEncoderLvar: string;
  fenixManagedLvar?: string;
  fenixNumericLvar: string;
  iePushCandidates: string[];
  iePullCandidates: string[];
  ieIncCandidates: string[];
  ieDecCandidates: string[];
}

export const AIRBUS_KNOB_SPECS: Record<AirbusFcuKnob, SlotKnobSpec> = {
  SPD: {
    slotEvent: "SPEED_SLOT_INDEX_SET",
    incEvent: "AP_SPD_VAR_INC",
    decEvent: "AP_SPD_VAR_DEC",
    slotSimVar: "AUTOPILOT SPEED SLOT INDEX",
    targetSimVar: "AUTOPILOT AIRSPEED HOLD VAR",
    targetUnit: "Knots",
    fbwPush: "A32NX.FCU_SPD_PUSH",
    fbwPull: "A32NX.FCU_SPD_PULL",
    fbwInc: "A32NX.FCU_SPD_INC",
    fbwDec: "A32NX.FCU_SPD_DEC",
    fbwValueLvar: "L:A32NX_FCU_AFS_DISPLAY_SPD_MACH_VALUE",
    fbwManagedLvar: "L:A32NX_FCU_AFS_DISPLAY_SPD_MACH_MANAGED",
    fbwManagedLegacyLvar: "L:A32NX_FCU_SPD_MANAGED_DOT",
    fbwDashesLvar: "L:A32NX_FCU_AFS_DISPLAY_SPD_MACH_DASHES",
    fenixPushPullLvar: "L:S_FCU_SPEED",
    fenixEncoderLvar: "L:E_FCU_SPEED",
    fenixManagedLvar: "L:I_FCU_SPEED_MANAGED",
    fenixNumericLvar: "L:N_FCU_SPEED",
    iePushCandidates: [
      "AIRLINER_MCU_SPD_PUSH",
      "FCU_SPD_PUSH",
      "AIRBUS_FCU_SPD_PUSH",
      "AUTOPILOT_SPEED_PUSH",
      "FNX320_FCU_SPEED_KNOB_PUSH",
    ],
    iePullCandidates: [
      "AIRLINER_MCU_SPD_PULL",
      "FCU_SPD_PULL",
      "AIRBUS_FCU_SPD_PULL",
      "AUTOPILOT_SPEED_PULL",
      "FNX320_FCU_SPEED_KNOB_PULL",
    ],
    ieIncCandidates: [
      "AIRLINER_MCU_SPD_INC",
      "FCU_SPD_INC",
      "AIRBUS_FCU_SPD_INC",
      "FNX320_FCU_SPEED_KNOB_INC",
    ],
    ieDecCandidates: [
      "AIRLINER_MCU_SPD_DEC",
      "FCU_SPD_DEC",
      "AIRBUS_FCU_SPD_DEC",
      "FNX320_FCU_SPEED_KNOB_DEC",
    ],
  },
  HDG: {
    slotEvent: "HEADING_SLOT_INDEX_SET",
    incEvent: "HEADING_BUG_INC",
    decEvent: "HEADING_BUG_DEC",
    slotSimVar: "AUTOPILOT HEADING SLOT INDEX",
    targetSimVar: "AUTOPILOT HEADING LOCK DIR",
    targetUnit: "Degrees",
    fbwPush: "A32NX.FCU_HDG_PUSH",
    fbwPull: "A32NX.FCU_HDG_PULL",
    fbwInc: "A32NX.FCU_HDG_INC",
    fbwDec: "A32NX.FCU_HDG_DEC",
    fbwValueLvar: "L:A32NX_FCU_AFS_DISPLAY_HDG_TRK_VALUE",
    fbwManagedLvar: "L:A32NX_FCU_AFS_DISPLAY_HDG_TRK_MANAGED",
    fbwManagedLegacyLvar: "L:A32NX_FCU_HDG_MANAGED_DOT",
    fbwDashesLvar: "L:A32NX_FCU_AFS_DISPLAY_HDG_TRK_DASHES",
    fenixPushPullLvar: "L:S_FCU_HEADING",
    fenixEncoderLvar: "L:E_FCU_HEADING",
    fenixManagedLvar: "L:I_FCU_HEADING_MANAGED",
    fenixNumericLvar: "L:N_FCU_HEADING",
    iePushCandidates: [
      "AIRLINER_MCU_HDG_PUSH",
      "FCU_HDG_PUSH",
      "AIRBUS_FCU_HDG_PUSH",
      "AUTOPILOT_HEADING_PUSH",
      "FNX320_FCU_HEADING_KNOB_PUSH",
    ],
    iePullCandidates: [
      "AIRLINER_MCU_HDG_PULL",
      "FCU_HDG_PULL",
      "AIRBUS_FCU_HDG_PULL",
      "AUTOPILOT_HEADING_PULL",
      "FNX320_FCU_HEADING_KNOB_PULL",
    ],
    ieIncCandidates: [
      "AIRLINER_MCU_HDG_INC",
      "FCU_HDG_INC",
      "AIRBUS_FCU_HDG_INC",
      "FNX320_FCU_HEADING_KNOB_INC",
    ],
    ieDecCandidates: [
      "AIRLINER_MCU_HDG_DEC",
      "FCU_HDG_DEC",
      "AIRBUS_FCU_HDG_DEC",
      "FNX320_FCU_HEADING_KNOB_DEC",
    ],
  },
  ALT: {
    slotEvent: "ALTITUDE_SLOT_INDEX_SET",
    incEvent: "AP_ALT_VAR_INC",
    decEvent: "AP_ALT_VAR_DEC",
    slotSimVar: "AUTOPILOT ALTITUDE SLOT INDEX",
    targetSimVar: "AUTOPILOT ALTITUDE LOCK VAR",
    targetUnit: "Feet",
    fbwPush: "A32NX.FCU_ALT_PUSH",
    fbwPull: "A32NX.FCU_ALT_PULL",
    fbwInc: "A32NX.FCU_ALT_INC",
    fbwDec: "A32NX.FCU_ALT_DEC",
    fbwValueLvar: "L:A32NX_FCU_AFS_DISPLAY_ALT_VALUE",
    fbwManagedLvar: "L:A32NX_FCU_AFS_DISPLAY_ALT_MANAGED",
    fbwManagedLegacyLvar: "L:A32NX_FCU_ALT_MANAGED",
    fenixPushPullLvar: "L:S_FCU_ALTITUDE",
    fenixEncoderLvar: "L:E_FCU_ALTITUDE",
    fenixManagedLvar: "L:I_FCU_ALTITUDE_MANAGED",
    fenixNumericLvar: "L:N_FCU_ALTITUDE",
    iePushCandidates: [
      "AIRLINER_MCU_ALT_PUSH",
      "FCU_ALT_PUSH",
      "AIRBUS_FCU_ALT_PUSH",
      "AUTOPILOT_ALTITUDE_PUSH",
      "FNX320_FCU_ALTITUDE_KNOB_PUSH",
    ],
    iePullCandidates: [
      "AIRLINER_MCU_ALT_PULL",
      "FCU_ALT_PULL",
      "AIRBUS_FCU_ALT_PULL",
      "AUTOPILOT_ALTITUDE_PULL",
      "FNX320_FCU_ALTITUDE_KNOB_PULL",
    ],
    ieIncCandidates: [
      "AIRLINER_MCU_ALT_INC",
      "FCU_ALT_INC",
      "AIRBUS_FCU_ALT_INC",
      "FNX320_FCU_ALTITUDE_KNOB_INC",
    ],
    ieDecCandidates: [
      "AIRLINER_MCU_ALT_DEC",
      "FCU_ALT_DEC",
      "AIRBUS_FCU_ALT_DEC",
      "FNX320_FCU_ALTITUDE_KNOB_DEC",
    ],
  },
  VS: {
    slotEvent: "VS_SLOT_INDEX_SET",
    incEvent: "AP_VS_VAR_INC",
    decEvent: "AP_VS_VAR_DEC",
    slotSimVar: "AUTOPILOT VS SLOT INDEX",
    targetSimVar: "AUTOPILOT VERTICAL HOLD VAR",
    targetUnit: "Feet/minute",
    fbwPush: "A32NX.FCU_VS_PUSH",
    fbwPull: "A32NX.FCU_VS_PULL",
    fbwInc: "A32NX.FCU_VS_INC",
    fbwDec: "A32NX.FCU_VS_DEC",
    fbwValueLvar: "L:A32NX_FCU_AFS_DISPLAY_VS_FPA_VALUE",
    fbwDashesLvar: "L:A32NX_FCU_AFS_DISPLAY_VS_FPA_DASHES",
    fenixPushPullLvar: "L:S_FCU_VERTICAL_SPEED",
    fenixEncoderLvar: "L:E_FCU_VS",
    fenixNumericLvar: "L:N_FCU_VS",
    iePushCandidates: [
      "AIRLINER_MCU_VS_PUSH",
      "FCU_VS_PUSH",
      "AIRBUS_FCU_VS_PUSH",
      "AUTOPILOT_VS_PUSH",
      "FNX320_FCU_VS_KNOB_PUSH",
    ],
    iePullCandidates: [
      "AIRLINER_MCU_VS_PULL",
      "FCU_VS_PULL",
      "AIRBUS_FCU_VS_PULL",
      "AUTOPILOT_VS_PULL",
      "FNX320_FCU_VS_KNOB_PULL",
    ],
    ieIncCandidates: [
      "AIRLINER_MCU_VS_INC",
      "FCU_VS_INC",
      "AIRBUS_FCU_VS_INC",
      "FNX320_FCU_VS_KNOB_INC",
    ],
    ieDecCandidates: [
      "AIRLINER_MCU_VS_DEC",
      "FCU_VS_DEC",
      "AIRBUS_FCU_VS_DEC",
      "FNX320_FCU_VS_KNOB_DEC",
    ],
  },
};

const ALL_FCU_IE_CANDIDATES: string[] = Array.from(
  new Set(
    Object.values(AIRBUS_KNOB_SPECS).flatMap((spec) => [
      ...spec.iePushCandidates,
      ...spec.iePullCandidates,
    ])
  )
);

/** Match the first available discovered Input Event name case-insensitively. */
export function matchInputEventName(
  availableInputEvents: readonly string[],
  candidates: readonly string[]
): string | undefined {
  if (availableInputEvents.length === 0) return undefined;
  const lookup = new Map<string, string>();
  for (const name of availableInputEvents) {
    lookup.set(name.trim().toUpperCase(), name);
  }
  for (const cand of candidates) {
    const found = lookup.get(cand.toUpperCase());
    if (found) return found;
  }
  return undefined;
}

/**
 * Determine which Airbus FCU protocol profile to use based on user preference,
 * loaded aircraft metadata, and dynamically discovered MSFS 2024 Input Events.
 */
export function resolveAirbusProfile(
  compatMode: AirbusCompatMode | undefined,
  activeAircraft: string,
  atcModel: string,
  availableInputEvents: readonly string[]
): AirbusResolvedProfile {
  if (compatMode && compatMode !== "auto") {
    return compatMode;
  }

  const hay = `${activeAircraft} ${atcModel}`.toLowerCase();

  // FlyByWire A32NX / A380X custom SimConnect event API
  if (
    hay.includes("flybywire") ||
    hay.includes("a32nx") ||
    hay.includes("a380x") ||
    hay.includes("fbw")
  ) {
    return "fbw";
  }

  // Live MSFS 2024 Input Events (iniBuilds A320v2/A321/A330 or Fenix B-events)
  if (matchInputEventName(availableInputEvents, ALL_FCU_IE_CANDIDATES)) {
    return "input_events";
  }

  // Fenix A319/A320/A321 fallback to L:Var control when Fenix Input Events are absent
  if (hay.includes("fenix") || hay.includes("fnx")) {
    return "fenix";
  }

  // Default fallback: native MSFS *_SLOT_INDEX_SET
  return "slot";
}

export function formatResolvedProfileLabel(profile: AirbusResolvedProfile): string {
  switch (profile) {
    case "input_events":
      return "IE";
    case "fbw":
      return "FBW";
    case "fenix":
      return "FNX";
    case "slot":
      return "STD";
  }
}

export function formatResolvedProfileDescription(profile: AirbusResolvedProfile): string {
  switch (profile) {
    case "input_events":
      return "MSFS 2024 Input Events";
    case "fbw":
      return "FlyByWire A32NX";
    case "fenix":
      return "Fenix L:Vars";
    case "slot":
      return "Standard MSFS Slot Index";
  }
}

/** Format FCU SPD/MACH target value cleanly across IAS (knots) and Mach (0.78 or 78). */
export function formatAirbusSpeedValue(val: number, isMach: boolean): string {
  if (!Number.isFinite(val) || val <= 0) {
    return "---";
  }
  if (isMach || val < 100) {
    if (val < 2) {
      return `.${Math.round(val * 100)
        .toString()
        .padStart(2, "0")}`;
    }
    if (val < 100) {
      return `.${Math.round(val).toString().padStart(2, "0")}`;
    }
  }
  return String(Math.round(val)).padStart(3, "0");
}

function triggerSlotPushPull(client: AirbusClientLike, knob: AirbusFcuKnob, action: "push" | "pull"): void {
  const spec = AIRBUS_KNOB_SPECS[knob];
  client.sendEvent(spec.slotEvent, action === "push" ? 2 : 1);
}

/**
 * Send Push (Managed) or Pull (Selected) command for the given Airbus FCU knob.
 * Falls back cleanly to standard MSFS Slot Index events if a live Input Event name is missing.
 */
export function executeAirbusPushPull(
  client: AirbusClientLike,
  knob: AirbusFcuKnob,
  profile: AirbusResolvedProfile,
  action: "push" | "pull",
  availableInputEvents: readonly string[]
): void {
  const spec = AIRBUS_KNOB_SPECS[knob];

  if (profile === "input_events") {
    const candidates = action === "push" ? spec.iePushCandidates : spec.iePullCandidates;
    const matched = matchInputEventName(availableInputEvents, candidates);
    if (matched) {
      client.setInputEvent(matched, 1);
      return;
    }
    triggerSlotPushPull(client, knob, action);
    return;
  }

  if (profile === "fbw") {
    client.sendEvent(action === "push" ? spec.fbwPush : spec.fbwPull, 0);
    return;
  }

  if (profile === "fenix") {
    const fnxEvent = matchInputEventName(
      availableInputEvents,
      action === "push" ? spec.iePushCandidates : spec.iePullCandidates
    );
    if (fnxEvent) {
      client.setInputEvent(fnxEvent, 1);
      return;
    }
    const cur = client.readNumber(spec.fenixPushPullLvar, "Number") ?? 0;
    const next = action === "push" ? cur - 1 : cur + 1;
    client.setSimVar({ name: spec.fenixPushPullLvar, unit: "Number", valueType: "float64" }, next);
    return;
  }

  triggerSlotPushPull(client, knob, action);
}

/**
 * Rotate the FCU knob by `ticks` detents, honoring ALT 100/1000 ft step multipliers
 * where applicable and falling back to standard K-events if Input Events lack rotate tokens.
 */
export function executeAirbusRotate(
  client: AirbusClientLike,
  knob: AirbusFcuKnob,
  profile: AirbusResolvedProfile,
  ticks: number,
  altStep: 100 | 1000,
  coarsePressed: boolean,
  availableInputEvents: readonly string[],
  fenixEncoderState?: Map<string, number>,
  isMach = false
): void {
  if (ticks === 0) return;
  const spec = AIRBUS_KNOB_SPECS[knob];
  const inc = ticks > 0;
  const absTicks = Math.abs(ticks);

  const stepMultiplier =
    knob === "ALT"
      ? altStep === 1000 || coarsePressed
        ? 10
        : 1
      : coarsePressed
        ? 5
        : 1;

  if (profile === "input_events") {
    const matched = matchInputEventName(
      availableInputEvents,
      inc ? spec.ieIncCandidates : spec.ieDecCandidates
    );
    if (matched) {
      const repeatCount = Math.min(20, absTicks * (knob === "ALT" ? 1 : stepMultiplier));
      for (let i = 0; i < repeatCount; i++) {
        client.setInputEvent(matched, 1);
      }
      return;
    }
    // Many aircraft expose Input Events only for Push/Pull and still use K-events for turn
  }

  if (profile === "fbw") {
    const ev = inc ? spec.fbwInc : spec.fbwDec;
    const count = Math.min(20, absTicks * (knob === "ALT" ? 1 : stepMultiplier));
    for (let i = 0; i < count; i++) {
      client.sendEvent(ev, 0);
    }
    return;
  }

  if (profile === "fenix") {
    if (knob === "ALT") {
      client.setSimVar(
        { name: "L:S_FCU_ALTITUDE_SCALE", unit: "Number", valueType: "float64" },
        altStep === 1000 || coarsePressed ? 1 : 0
      );
    }
    const base =
      fenixEncoderState?.get(spec.fenixEncoderLvar) ??
      client.readNumber(spec.fenixEncoderLvar, "Number") ??
      0;
    const delta = (inc ? 1 : -1) * Math.min(20, absTicks * (knob === "ALT" ? 1 : stepMultiplier));
    const next = base + delta;
    fenixEncoderState?.set(spec.fenixEncoderLvar, next);
    client.setSimVar({ name: spec.fenixEncoderLvar, unit: "Number", valueType: "float64" }, next);
    return;
  }

  // Standard MSFS K-event fallback
  const ev =
    knob === "SPD" && isMach
      ? inc
        ? "AP_MACH_VAR_INC"
        : "AP_MACH_VAR_DEC"
      : inc
        ? spec.incEvent
        : spec.decEvent;
  const count = Math.min(30, absTicks * stepMultiplier);
  for (let i = 0; i < count; i++) {
    client.sendEvent(ev, 0);
  }
}

export function syncAltStepToSim(
  client: AirbusClientLike,
  profile: AirbusResolvedProfile,
  altStep: 100 | 1000
): void {
  if (profile === "fenix") {
    client.setSimVar(
      { name: "L:S_FCU_ALTITUDE_SCALE", unit: "Number", valueType: "float64" },
      altStep === 1000 ? 1 : 0
    );
  } else if (profile === "fbw") {
    client.sendEvent("A32NX.FCU_ALT_INCREMENT_SET", altStep);
  } else {
    client.setSimVar(
      { name: "L:XMLVAR_Autopilot_Altitude_Increment", unit: "Number", valueType: "float64" },
      altStep
    );
  }
}
