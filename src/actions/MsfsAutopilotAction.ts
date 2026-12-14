import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type DialRotateEvent,
  type DialUpEvent,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import {
  AIRBUS_KNOB_SPECS,
  executeAirbusRotate,
  formatAirbusSpeedValue,
  resolveAirbusProfile,
} from "../msfs/airbusFcu.js";
import { formatHeading3, formatVerticalSpeed } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import {
  renderAutopilotKeySvg,
  renderAutopilotStripSvg,
  type AutopilotTarget,
} from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsAutopilotSettings = {
  activeTarget?: AutopilotTarget;
  pressMode?: "cycle_target" | "toggle_ap" | "toggle_mode";
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsAutopilotSettings>;
  settings: MsfsAutopilotSettings;
}

const TARGET_ORDER: AutopilotTarget[] = ["ALT", "VS", "HDG", "SPD"];

@action({ UUID: "ca.qfan.msfs2024.autopilot" })
export class MsfsAutopilotAction extends SingletonAction<MsfsAutopilotSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly fenixEncoders = new Map<string, number>();
  private readonly accel = new DialAccelerator({ maxGain: 8 });
  private readonly press = new PressHandler(450);
  private readonly guard = new ConfigureGuard();

  constructor() {
    super();
    const refreshAll = (): void => {
      for (const inst of this.instances.values()) {
        void this.configure(inst.action, inst.settings);
      }
    };
    simConnectClient.on("connectionChange", refreshAll);
    simConnectClient.on("aircraftChange", refreshAll);
    themeManager.on("change", refreshAll);
  }

  override async onWillAppear(ev: WillAppearEvent<MsfsAutopilotSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsAutopilotSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsAutopilotSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsAutopilotSettings>): void {
    this.press.onDown(ev.action.id, () => this.toggleApMaster());
  }

  override onKeyUp(ev: KeyUpEvent<MsfsAutopilotSettings>): void {
    this.press.onUp(ev.action.id, () => void this.handleShortPress(ev.action, ev.payload.settings));
  }

  override onDialDown(ev: DialDownEvent<MsfsAutopilotSettings>): void {
    this.press.onDown(ev.action.id, () => this.toggleApMaster());
  }

  override onDialUp(ev: DialUpEvent<MsfsAutopilotSettings>): void {
    this.press.onUp(ev.action.id, () => void this.handleShortPress(ev.action, ev.payload.settings));
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsAutopilotSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      this.toggleApMaster();
    } else {
      await this.handleShortPress(ev.action, ev.payload.settings);
    }
  }

  override onDialRotate(ev: DialRotateEvent<MsfsAutopilotSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);

    const target = ev.payload.settings.activeTarget ?? "ALT";
    const inc = ticks > 0;
    const coarse = ev.payload.pressed;
    const maxGain = coarse ? 1 : target === "ALT" || target === "HDG" ? 8 : 5;
    const scaledTicks = this.accel.computeSignedSteps(ev.action.id, ticks, { maxGain });
    const ieNames = simConnectClient.listInputEvents().map((item) => item.name);
    const profile = resolveAirbusProfile(
      "auto",
      simConnectClient.activeAircraft,
      simConnectClient.atcModel,
      ieNames
    );

    if (profile === "fbw" || profile === "fenix") {
      executeAirbusRotate(
        simConnectClient,
        target,
        profile,
        scaledTicks,
        100,
        coarse,
        ieNames,
        this.fenixEncoders
      );
      return;
    }

    if (target === "ALT") {
      const steps = Math.min(20, Math.abs(scaledTicks) * (coarse ? 10 : 1));
      const evName = inc ? "AP_ALT_VAR_INC" : "AP_ALT_VAR_DEC";
      for (let i = 0; i < steps; i++) simConnectClient.sendEvent(evName, 0);
    } else if (target === "VS") {
      const steps = Math.min(15, Math.abs(scaledTicks) * (coarse ? 5 : 1));
      const evName = inc ? "AP_VS_VAR_INC" : "AP_VS_VAR_DEC";
      for (let i = 0; i < steps; i++) simConnectClient.sendEvent(evName, 0);
    } else if (target === "HDG") {
      const steps = Math.min(25, Math.abs(scaledTicks) * (coarse ? 5 : 1));
      const evName = inc ? "HEADING_BUG_INC" : "HEADING_BUG_DEC";
      for (let i = 0; i < steps; i++) simConnectClient.sendEvent(evName, 0);
    } else {
      const inMach =
        (simConnectClient.readNumber("AUTOPILOT MANAGED SPEED IN MACH", "Bool", "bool") ?? 0) >= 1;
      const steps = Math.min(20, Math.abs(scaledTicks) * (coarse ? 5 : 1));
      const evName = inMach
        ? inc
          ? "AP_MACH_VAR_INC"
          : "AP_MACH_VAR_DEC"
        : inc
          ? "AP_SPD_VAR_INC"
          : "AP_SPD_VAR_DEC";
      for (let i = 0; i < steps; i++) simConnectClient.sendEvent(evName, 0);
    }
  }

  private toggleApMaster(): void {
    simConnectClient.sendEvent("AP_MASTER", 0);
  }

  private async handleShortPress(
    act: Action<MsfsAutopilotSettings>,
    s: MsfsAutopilotSettings
  ): Promise<void> {
    const mode = s.pressMode ?? "cycle_target";
    if (mode === "toggle_ap") {
      this.toggleApMaster();
      return;
    }
    if (mode === "toggle_mode") {
      const target = s.activeTarget ?? "ALT";
      const evName =
        target === "ALT"
          ? "AP_ALT_HOLD"
          : target === "VS"
            ? "AP_VS_HOLD"
            : target === "HDG"
              ? "AP_HDG_HOLD"
              : "FLIGHT_LEVEL_CHANGE";
      simConnectClient.sendEvent(evName, 0);
      return;
    }

    const current = s.activeTarget ?? "ALT";
    const next = TARGET_ORDER[(TARGET_ORDER.indexOf(current) + 1) % TARGET_ORDER.length]!;
    const updated = { ...s, activeTarget: next };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private cleanup(id: string): void {
    this.schedulers.get(id)?.dispose();
    this.schedulers.delete(id);
    const list = this.unsubscribers.get(id);
    if (list) {
      for (const unsub of list) unsub();
      this.unsubscribers.delete(id);
    }
  }

  private async configure(
    act: Action<MsfsAutopilotSettings>,
    s: MsfsAutopilotSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const activeTarget = s.activeTarget ?? "ALT";
    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let apMaster = (simConnectClient.readNumber("AUTOPILOT MASTER", "Bool", "bool") ?? 0) >= 1;
    let fdActive =
      (simConnectClient.readNumber("AUTOPILOT FLIGHT DIRECTOR ACTIVE", "Bool", "bool") ?? 0) >= 1;
    let hdgActive =
      (simConnectClient.readNumber("AUTOPILOT HEADING LOCK", "Bool", "bool") ?? 0) >= 1;
    let navActive =
      (simConnectClient.readNumber("AUTOPILOT NAV1 LOCK", "Bool", "bool") ?? 0) >= 1;
    let aprActive =
      (simConnectClient.readNumber("AUTOPILOT APPROACH HOLD", "Bool", "bool") ?? 0) >= 1;
    let altActive =
      (simConnectClient.readNumber("AUTOPILOT ALTITUDE LOCK", "Bool", "bool") ?? 0) >= 1;
    let vsActive =
      (simConnectClient.readNumber("AUTOPILOT VERTICAL HOLD", "Bool", "bool") ?? 0) >= 1;
    let flcActive =
      (simConnectClient.readNumber("AUTOPILOT FLIGHT LEVEL CHANGE", "Bool", "bool") ?? 0) >= 1;

    let selAlt = simConnectClient.readNumber("AUTOPILOT ALTITUDE LOCK VAR", "Feet") ?? 0;
    let selAltSlot3 = simConnectClient.readNumber("AUTOPILOT ALTITUDE LOCK VAR:3", "Feet");
    let selVs = simConnectClient.readNumber("AUTOPILOT VERTICAL HOLD VAR", "Feet/minute") ?? 0;
    let selHdg = simConnectClient.readNumber("AUTOPILOT HEADING LOCK DIR", "Degrees") ?? 0;
    let selSpd = simConnectClient.readNumber("AUTOPILOT AIRSPEED HOLD VAR", "Knots") ?? 0;
    let selMach = simConnectClient.readNumber("AUTOPILOT MACH HOLD VAR", "Number") ?? 0;
    let spdInMach =
      (simConnectClient.readNumber("AUTOPILOT MANAGED SPEED IN MACH", "Bool", "bool") ?? 0) >= 1;

    const acftProfile = resolveAirbusProfile(
      "auto",
      simConnectClient.activeAircraft,
      simConnectClient.atcModel,
      simConnectClient.listInputEvents().map((item) => item.name)
    );
    const isFbw = acftProfile === "fbw";
    const isFenix = acftProfile === "fenix";

    let fbwAp1 = isFbw
      ? (simConnectClient.readNumber("L:A32NX_AUTOPILOT_1_ACTIVE", "Number") ?? 0) >= 1
      : false;
    let fbwAp2 = isFbw
      ? (simConnectClient.readNumber("L:A32NX_AUTOPILOT_2_ACTIVE", "Number") ?? 0) >= 1
      : false;
    let fbwIsMach = isFbw
      ? (simConnectClient.readNumber("L:A32NX_FCU_AFS_DISPLAY_MACH_MODE", "Number") ?? 0) >= 1
      : false;
    const fbwVals: Record<AutopilotTarget, number | undefined> = {
      SPD: isFbw ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.SPD.fbwValueLvar, "Number") : undefined,
      HDG: isFbw ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.HDG.fbwValueLvar, "Number") : undefined,
      ALT: isFbw ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.ALT.fbwValueLvar, "Number") : undefined,
      VS: isFbw ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.VS.fbwValueLvar, "Number") : undefined,
    };
    const fbwDashes: Record<AutopilotTarget, boolean> = {
      SPD: isFbw && (simConnectClient.readNumber("L:A32NX_FCU_AFS_DISPLAY_SPD_MACH_DASHES", "Number") ?? 0) >= 1,
      HDG: isFbw && (simConnectClient.readNumber("L:A32NX_FCU_AFS_DISPLAY_HDG_TRK_DASHES", "Number") ?? 0) >= 1,
      ALT: false,
      VS: isFbw && (simConnectClient.readNumber("L:A32NX_FCU_AFS_DISPLAY_VS_FPA_DASHES", "Number") ?? 0) >= 1,
    };
    const fenixVals: Record<AutopilotTarget, number | undefined> = {
      SPD: isFenix ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.SPD.fenixNumericLvar, "Number") : undefined,
      HDG: isFenix ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.HDG.fenixNumericLvar, "Number") : undefined,
      ALT: isFenix ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.ALT.fenixNumericLvar, "Number") : undefined,
      VS: isFenix ? simConnectClient.readNumber(AIRBUS_KNOB_SPECS.VS.fenixNumericLvar, "Number") : undefined,
    };

    const buildSvg = (): string | null => {
      const fbwVal = isFbw ? fbwVals[activeTarget] : undefined;
      const fnxVal = isFenix ? fenixVals[activeTarget] : undefined;
      const effMach = isFbw ? fbwIsMach || spdInMach : spdInMach;

      let targetText: string;
      if (isFbw && fbwDashes[activeTarget]) {
        targetText = "---";
      } else if (activeTarget === "ALT") {
        const altVal =
          fnxVal !== undefined
            ? fnxVal
            : fbwVal !== undefined
              ? fbwVal
              : selAltSlot3 !== undefined && selAltSlot3 > 0
                ? selAltSlot3
                : selAlt;
        targetText = Math.round(altVal).toLocaleString("en-US");
      } else if (activeTarget === "VS") {
        const vsVal = fnxVal !== undefined ? fnxVal : fbwVal !== undefined ? fbwVal : selVs;
        targetText =
          isFbw && Math.abs(vsVal) > 0 && Math.abs(vsVal) < 15
            ? `${vsVal >= 0 ? "+" : ""}${vsVal.toFixed(1)}`
            : formatVerticalSpeed(vsVal);
      } else if (activeTarget === "HDG") {
        const hdgVal = fnxVal !== undefined ? fnxVal : fbwVal !== undefined ? fbwVal : selHdg;
        targetText = `${formatHeading3(hdgVal)}°`;
      } else {
        const rawSpd =
          fnxVal !== undefined
            ? fnxVal
            : fbwVal !== undefined && fbwVal > 0
              ? fbwVal
              : effMach
                ? selMach
                : selSpd;
        const speedInMach = effMach || (rawSpd > 0 && rawSpd < 100 && (isFenix || isFbw));
        targetText = speedInMach
          ? `M ${formatAirbusSpeedValue(rawSpd, true)}`
          : `${Math.round(rawSpd)} KT`;
      }

      const opts = {
        apMaster: apMaster || fbwAp1 || fbwAp2,
        fdActive,
        hdgActive,
        navActive,
        aprActive,
        altActive,
        vsActive,
        flcActive,
        activeTarget,
        targetText,
        disconnected: !simConnectClient.connected,
      };
      if (act.isDial()) return renderAutopilotStripSvg(opts);
      if (act.isKey()) return renderAutopilotKeySvg(opts);
      return null;
    };

    const sendSvg = (svg: string): void => {
      if (act.isDial()) void act.setFeedback({ canvas: svg });
      else if (act.isKey()) void act.setImage(svg);
    };

    const render = (immediate = false): void => scheduler.schedule(buildSvg, sendSvg, immediate);

    if (act.isDial()) {
      await act.setFeedbackLayout("layouts/canvas.json");
      if (!this.guard.isCurrent(act.id, gen)) {
        scheduler.dispose();
        return;
      }
    }

    render(true);

    const bindBool = (name: string, onChange: (v: boolean) => void) =>
      simConnectClient.subscribeSimVar({ name, unit: "Bool", valueType: "bool" }, (val) => {
        onChange(Number(val) >= 1);
        render(true);
      });

    const unsubs: Array<() => void> = [
      bindBool("AUTOPILOT MASTER", (v) => { apMaster = v; }),
      bindBool("AUTOPILOT FLIGHT DIRECTOR ACTIVE", (v) => { fdActive = v; }),
      bindBool("AUTOPILOT HEADING LOCK", (v) => { hdgActive = v; }),
      bindBool("AUTOPILOT NAV1 LOCK", (v) => { navActive = v; }),
      bindBool("AUTOPILOT APPROACH HOLD", (v) => { aprActive = v; }),
      bindBool("AUTOPILOT ALTITUDE LOCK", (v) => { altActive = v; }),
      bindBool("AUTOPILOT VERTICAL HOLD", (v) => { vsActive = v; }),
      bindBool("AUTOPILOT FLIGHT LEVEL CHANGE", (v) => { flcActive = v; }),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT ALTITUDE LOCK VAR", unit: "Feet", valueType: "float64", epsilon: 1 },
        (val) => {
          selAlt = Number(val) || 0;
          if (activeTarget === "ALT") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT ALTITUDE LOCK VAR:3", unit: "Feet", valueType: "float64", epsilon: 1 },
        (val) => {
          selAltSlot3 = Number(val) || 0;
          if (activeTarget === "ALT") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT VERTICAL HOLD VAR", unit: "Feet/minute", valueType: "float64", epsilon: 10 },
        (val) => {
          selVs = Number(val) || 0;
          if (activeTarget === "VS") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT HEADING LOCK DIR", unit: "Degrees", valueType: "float64", epsilon: 0.5 },
        (val) => {
          selHdg = Number(val) || 0;
          if (activeTarget === "HDG") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT AIRSPEED HOLD VAR", unit: "Knots", valueType: "float64", epsilon: 0.5 },
        (val) => {
          selSpd = Number(val) || 0;
          if (activeTarget === "SPD" && !spdInMach) render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT MACH HOLD VAR", unit: "Number", valueType: "float64", epsilon: 0.005 },
        (val) => {
          selMach = Number(val) || 0;
          if (activeTarget === "SPD" && spdInMach) render();
        }
      ),
      bindBool("AUTOPILOT MANAGED SPEED IN MACH", (v) => {
        spdInMach = v;
      }),
    ];

    if (isFbw) {
      for (const t of TARGET_ORDER) {
        const spec = AIRBUS_KNOB_SPECS[t];
        unsubs.push(
          simConnectClient.subscribeSimVar(
            {
              name: spec.fbwValueLvar,
              unit: "Number",
              valueType: "float64",
              epsilon: t === "SPD" ? 0.005 : t === "HDG" ? 0.5 : t === "VS" ? 0.1 : 1,
            },
            (val) => {
              fbwVals[t] = Number(val) || 0;
              if (activeTarget === t) render();
            }
          )
        );
        if (spec.fbwDashesLvar) {
          unsubs.push(
            simConnectClient.subscribeSimVar(
              { name: spec.fbwDashesLvar, unit: "Number", valueType: "int32" },
              (val) => {
                fbwDashes[t] = Number(val) >= 1;
                if (activeTarget === t) render(true);
              }
            )
          );
        }
      }
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: "L:A32NX_FCU_AFS_DISPLAY_MACH_MODE", unit: "Number", valueType: "int32" },
          (val) => {
            fbwIsMach = Number(val) >= 1;
            if (activeTarget === "SPD") render(true);
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: "L:A32NX_AUTOPILOT_1_ACTIVE", unit: "Number", valueType: "int32" },
          (val) => {
            fbwAp1 = Number(val) >= 1;
            render(true);
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: "L:A32NX_AUTOPILOT_2_ACTIVE", unit: "Number", valueType: "int32" },
          (val) => {
            fbwAp2 = Number(val) >= 1;
            render(true);
          }
        )
      );
    }

    if (isFenix) {
      for (const t of TARGET_ORDER) {
        const spec = AIRBUS_KNOB_SPECS[t];
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: spec.fenixNumericLvar, unit: "Number", valueType: "float64", epsilon: 0.005 },
            (val) => {
              fenixVals[t] = Number(val) || 0;
              if (activeTarget === t) render();
            }
          ),
          simConnectClient.subscribeSimVar(
            { name: spec.fenixEncoderLvar, unit: "Number", valueType: "float64" },
            (val) => {
              this.fenixEncoders.set(spec.fenixEncoderLvar, Number(val) || 0);
            }
          )
        );
      }
    }

    this.unsubscribers.set(act.id, unsubs);
  }
}
