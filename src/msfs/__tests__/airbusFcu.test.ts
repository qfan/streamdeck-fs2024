import { describe, expect, it, vi } from "vitest";
import {
  AIRBUS_KNOB_SPECS,
  executeAirbusPushPull,
  executeAirbusRotate,
  formatAirbusSpeedValue,
  matchInputEventName,
  resolveAirbusProfile,
  syncAltStepToSim,
  type AirbusClientLike,
} from "../airbusFcu.js";

function createMockClient(initialNumbers: Record<string, number> = {}): AirbusClientLike & {
  sendEvent: ReturnType<typeof vi.fn>;
  setInputEvent: ReturnType<typeof vi.fn>;
  setSimVar: ReturnType<typeof vi.fn>;
} {
  return {
    sendEvent: vi.fn(() => true),
    setInputEvent: vi.fn(() => true),
    setSimVar: vi.fn(() => true),
    readNumber: vi.fn((name: string) => initialNumbers[name]),
  };
}

describe("airbusFcu", () => {
  it("resolves Airbus compatibility profiles automatically and respects overrides", () => {
    expect(resolveAirbusProfile("auto", "FlyByWire A32NX", "A320", [])).toBe("fbw");
    expect(
      resolveAirbusProfile("auto", "Airbus A320neo", "A320", ["airliner_mcu_alt_push"])
    ).toBe("input_events");
    expect(resolveAirbusProfile("auto", "Fenix A320 CFM", "A320", [])).toBe("fenix");
    expect(resolveAirbusProfile("auto", "Generic A320", "A320", [])).toBe("slot");
    expect(resolveAirbusProfile("fenix", "FlyByWire A32NX", "A320", [])).toBe("fenix");
  });

  it("matches discovered Input Events case-insensitively", () => {
    expect(
      matchInputEventName(["airliner_mcu_spd_pull", "AIRLINER_MCU_ALT_PUSH"], [
        "MISSING",
        "AIRLINER_MCU_SPD_PULL",
      ])
    ).toBe("airliner_mcu_spd_pull");
  });

  it("executes Push and Pull across Input Events, FBW, Fenix, and Standard Slot Index", () => {
    // Input Events with live match
    const ieClient = createMockClient();
    executeAirbusPushPull(ieClient, "ALT", "input_events", "push", ["AIRLINER_MCU_ALT_PUSH"]);
    expect(ieClient.setInputEvent).toHaveBeenCalledWith("AIRLINER_MCU_ALT_PUSH", 1);

    // Input Events fallback to standard slot when IE missing
    executeAirbusPushPull(ieClient, "HDG", "input_events", "pull", ["AIRLINER_MCU_ALT_PUSH"]);
    expect(ieClient.sendEvent).toHaveBeenCalledWith("HEADING_SLOT_INDEX_SET", 1);

    // FBW A32NX
    const fbwClient = createMockClient();
    executeAirbusPushPull(fbwClient, "SPD", "fbw", "push", []);
    executeAirbusPushPull(fbwClient, "VS", "fbw", "pull", []);
    expect(fbwClient.sendEvent).toHaveBeenNthCalledWith(1, "A32NX.FCU_SPD_PUSH", 0);
    expect(fbwClient.sendEvent).toHaveBeenNthCalledWith(2, "A32NX.FCU_VS_PULL", 0);

    // Fenix L:Vars
    const fnxClient = createMockClient({ "L:S_FCU_HEADING": 4 });
    executeAirbusPushPull(fnxClient, "HDG", "fenix", "push", []);
    executeAirbusPushPull(fnxClient, "HDG", "fenix", "pull", []);
    expect(fnxClient.setSimVar).toHaveBeenNthCalledWith(
      1,
      { name: "L:S_FCU_HEADING", unit: "Number", valueType: "float64" },
      3
    );
    expect(fnxClient.setSimVar).toHaveBeenNthCalledWith(
      2,
      { name: "L:S_FCU_HEADING", unit: "Number", valueType: "float64" },
      5
    );

    // Standard Slot Index
    const slotClient = createMockClient();
    executeAirbusPushPull(slotClient, "ALT", "slot", "push", []);
    executeAirbusPushPull(slotClient, "ALT", "slot", "pull", []);
    expect(slotClient.sendEvent).toHaveBeenNthCalledWith(1, "ALTITUDE_SLOT_INDEX_SET", 2);
    expect(slotClient.sendEvent).toHaveBeenNthCalledWith(2, "ALTITUDE_SLOT_INDEX_SET", 1);
  });

  it("rotates FCU knobs with 100/1000 ft ALT steps and accumulates Fenix encoder counts", () => {
    const slotClient = createMockClient();
    executeAirbusRotate(slotClient, "ALT", "slot", 1, 1000, false, []);
    expect(slotClient.sendEvent).toHaveBeenCalledTimes(10);
    expect(slotClient.sendEvent).toHaveBeenCalledWith("AP_ALT_VAR_INC", 0);

    const fnxClient = createMockClient({ "L:E_FCU_ALTITUDE": 10 });
    const cache = new Map<string, number>();
    executeAirbusRotate(fnxClient, "ALT", "fenix", 2, 1000, false, [], cache);
    expect(fnxClient.setSimVar).toHaveBeenNthCalledWith(
      1,
      { name: "L:S_FCU_ALTITUDE_SCALE", unit: "Number", valueType: "float64" },
      1
    );
    expect(fnxClient.setSimVar).toHaveBeenNthCalledWith(
      2,
      { name: "L:E_FCU_ALTITUDE", unit: "Number", valueType: "float64" },
      12
    );
  });

  it("formats IAS knots and Mach (.78 / 78) and sends AP_MACH_VAR events when in Mach mode", () => {
    expect(formatAirbusSpeedValue(250, false)).toBe("250");
    expect(formatAirbusSpeedValue(0.78, true)).toBe(".78");
    expect(formatAirbusSpeedValue(78, true)).toBe(".78");
    expect(formatAirbusSpeedValue(0.8, false)).toBe(".80");
    expect(formatAirbusSpeedValue(0, false)).toBe("---");

    const slotClient = createMockClient();
    executeAirbusRotate(slotClient, "SPD", "slot", 1, 100, false, [], undefined, true);
    expect(slotClient.sendEvent).toHaveBeenCalledWith("AP_MACH_VAR_INC", 0);
  });

  it("maps FBW AFS display LVars across all 4 FCU knobs", () => {
    expect(AIRBUS_KNOB_SPECS.SPD.fbwValueLvar).toBe("L:A32NX_FCU_AFS_DISPLAY_SPD_MACH_VALUE");
    expect(AIRBUS_KNOB_SPECS.HDG.fbwValueLvar).toBe("L:A32NX_FCU_AFS_DISPLAY_HDG_TRK_VALUE");
    expect(AIRBUS_KNOB_SPECS.ALT.fbwValueLvar).toBe("L:A32NX_FCU_AFS_DISPLAY_ALT_VALUE");
    expect(AIRBUS_KNOB_SPECS.VS.fbwValueLvar).toBe("L:A32NX_FCU_AFS_DISPLAY_VS_FPA_VALUE");
  });

  it("syncs 100/1000 ALT step to FBW, Fenix, and standard XMLVAR profiles", () => {
    const fbwClient = createMockClient();
    syncAltStepToSim(fbwClient, "fbw", 1000);
    expect(fbwClient.sendEvent).toHaveBeenCalledWith("A32NX.FCU_ALT_INCREMENT_SET", 1000);

    const fnxClient = createMockClient();
    syncAltStepToSim(fnxClient, "fenix", 1000);
    expect(fnxClient.setSimVar).toHaveBeenCalledWith(
      { name: "L:S_FCU_ALTITUDE_SCALE", unit: "Number", valueType: "float64" },
      1
    );

    const slotClient = createMockClient();
    syncAltStepToSim(slotClient, "slot", 100);
    expect(slotClient.setSimVar).toHaveBeenCalledWith(
      { name: "L:XMLVAR_Autopilot_Altitude_Increment", unit: "Number", valueType: "float64" },
      100
    );
  });
});
