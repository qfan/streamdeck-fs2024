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
  executeAirbusPushPull,
  executeAirbusRotate,
  formatAirbusSpeedValue,
  formatResolvedProfileLabel,
  resolveAirbusProfile,
  syncAltStepToSim,
  type AirbusCompatMode,
  type AirbusFcuKnob,
  type AirbusPressAction,
  type AirbusResolvedProfile,
} from "../msfs/airbusFcu.js";
import { formatHeading3, formatVerticalSpeed } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { renderAirbusFcuKeySvg, renderAirbusFcuStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsAirbusFcuSettings = {
  knob?: AirbusFcuKnob;
  compatMode?: AirbusCompatMode;
  shortPressAction?: AirbusPressAction;
  longPressAction?: AirbusPressAction;
  touchTapAction?: AirbusPressAction;
  altStep?: 100 | 1000;
};

interface ActiveInstance {
  action: Action<MsfsAirbusFcuSettings>;
  settings: MsfsAirbusFcuSettings;
}

function formatActionHint(shortAct: AirbusPressAction, longAct: AirbusPressAction): string {
  const shortCode = (a: AirbusPressAction): string | null => {
    switch (a) {
      case "push":
        return "PUSH";
      case "pull":
        return "PULL";
      case "toggle":
        return "M/S";
      case "alt_step":
        return "STEP";
      case "none":
        return null;
    }
  };
  const parts: string[] = [];
  const sLabel = shortCode(shortAct);
  const lLabel = shortCode(longAct);
  if (sLabel) parts.push(`S:${sLabel}`);
  if (lLabel) parts.push(`L:${lLabel}`);
  return parts.join(" ");
}

@action({ UUID: "ca.qfan.msfs2024.airbusfcu" })
export class MsfsAirbusFcuAction extends SingletonAction<MsfsAirbusFcuSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly rerenderFns = new Map<string, () => void>();
  private readonly resolvedProfiles = new Map<string, AirbusResolvedProfile>();
  private readonly managedStates = new Map<string, boolean>();
  private readonly machStates = new Map<string, boolean>();
  private readonly liveAltSteps = new Map<string, 100 | 1000>();
  private readonly flashLabels = new Map<string, string>();
  private readonly flashTimers = new Map<string, NodeJS.Timeout>();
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
    simConnectClient.on("inputEventsChange", refreshAll);
    themeManager.on("change", refreshAll);
  }

  override async onWillAppear(ev: WillAppearEvent<MsfsAirbusFcuSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsAirbusFcuSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsAirbusFcuSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.resolvedProfiles.delete(ev.action.id);
    this.managedStates.delete(ev.action.id);
    this.machStates.delete(ev.action.id);
    this.liveAltSteps.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.clearFlash(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsAirbusFcuSettings>): void {
    const longAct = ev.payload.settings.longPressAction ?? "pull";
    this.press.onDown(ev.action.id, () => {
      void this.executeConfiguredAction(ev.action, ev.payload.settings, longAct);
    });
  }

  override onKeyUp(ev: KeyUpEvent<MsfsAirbusFcuSettings>): void {
    const shortAct = ev.payload.settings.shortPressAction ?? "push";
    this.press.onUp(ev.action.id, () => {
      void this.executeConfiguredAction(ev.action, ev.payload.settings, shortAct);
    });
  }

  override onDialDown(ev: DialDownEvent<MsfsAirbusFcuSettings>): void {
    const longAct = ev.payload.settings.longPressAction ?? "pull";
    this.press.onDown(ev.action.id, () => {
      void this.executeConfiguredAction(ev.action, ev.payload.settings, longAct);
    });
  }

  override onDialUp(ev: DialUpEvent<MsfsAirbusFcuSettings>): void {
    const shortAct = ev.payload.settings.shortPressAction ?? "push";
    this.press.onUp(ev.action.id, () => {
      void this.executeConfiguredAction(ev.action, ev.payload.settings, shortAct);
    });
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsAirbusFcuSettings>): Promise<void> {
    const touchAct = ev.payload.settings.touchTapAction ?? "none";
    if (touchAct === "none") return;
    await this.executeConfiguredAction(ev.action, ev.payload.settings, touchAct);
  }

  override onDialRotate(ev: DialRotateEvent<MsfsAirbusFcuSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);

    const s = ev.payload.settings;
    const knob = s.knob ?? "ALT";
    const profile = this.getResolvedProfile(ev.action.id, s);
    const altStep = this.liveAltSteps.get(ev.action.id) ?? (s.altStep === 1000 ? 1000 : 100);
    const ieNames = simConnectClient.listInputEvents().map((evItem) => evItem.name);
    const isMach = this.machStates.get(ev.action.id) ?? false;
    const maxGain =
      ev.payload.pressed || (knob === "ALT" && altStep === 1000)
        ? 1
        : knob === "SPD" && isMach
          ? 3
          : knob === "HDG" || knob === "ALT"
            ? 8
            : 6;
    const scaledTicks = this.accel.computeSignedSteps(ev.action.id, ticks, { maxGain });

    executeAirbusRotate(
      simConnectClient,
      knob,
      profile,
      scaledTicks,
      altStep,
      Boolean(ev.payload.pressed),
      ieNames,
      this.fenixEncoders,
      isMach
    );
  }

  private getResolvedProfile(
    actionId: string,
    s: MsfsAirbusFcuSettings
  ): AirbusResolvedProfile {
    const cached = this.resolvedProfiles.get(actionId);
    if (cached) return cached;
    const ieNames = simConnectClient.listInputEvents().map((evItem) => evItem.name);
    const resolved = resolveAirbusProfile(
      s.compatMode,
      simConnectClient.activeAircraft,
      simConnectClient.atcModel,
      ieNames
    );
    this.resolvedProfiles.set(actionId, resolved);
    return resolved;
  }

  private setFlash(actionId: string, label: string): void {
    this.clearFlash(actionId);
    this.flashLabels.set(actionId, label);
    this.rerenderFns.get(actionId)?.();
    const timer = setTimeout(() => {
      this.flashTimers.delete(actionId);
      this.flashLabels.delete(actionId);
      this.rerenderFns.get(actionId)?.();
    }, 1200);
    this.flashTimers.set(actionId, timer);
  }

  private clearFlash(actionId: string): void {
    const t = this.flashTimers.get(actionId);
    if (t) {
      clearTimeout(t);
      this.flashTimers.delete(actionId);
    }
    this.flashLabels.delete(actionId);
  }

  private async executeConfiguredAction(
    act: Action<MsfsAirbusFcuSettings>,
    s: MsfsAirbusFcuSettings,
    choice: AirbusPressAction
  ): Promise<void> {
    if (choice === "none") return;

    const knob = s.knob ?? "ALT";
    const profile = this.getResolvedProfile(act.id, s);
    const ieNames = simConnectClient.listInputEvents().map((evItem) => evItem.name);

    if (choice === "alt_step") {
      const curStep = this.liveAltSteps.get(act.id) ?? (s.altStep === 1000 ? 1000 : 100);
      const nextStep: 100 | 1000 = curStep === 1000 ? 100 : 1000;
      const updated = { ...s, altStep: nextStep };
      this.instances.set(act.id, { action: act, settings: updated });
      this.liveAltSteps.set(act.id, nextStep);
      await act.setSettings(updated);
      syncAltStepToSim(simConnectClient, profile, nextStep);
      this.setFlash(act.id, `STEP ${nextStep}`);
      void this.configure(act, updated);
      return;
    }

    const currentManaged = this.managedStates.get(act.id) ?? false;
    const resolvedPushPull: "push" | "pull" =
      choice === "toggle" ? (currentManaged ? "pull" : "push") : choice;

    executeAirbusPushPull(simConnectClient, knob, profile, resolvedPushPull, ieNames);
    this.managedStates.set(act.id, resolvedPushPull === "push");
    this.setFlash(act.id, resolvedPushPull === "push" ? "PUSH → MGD" : "PULL → SEL");
  }

  private async configure(
    act: Action<MsfsAirbusFcuSettings>,
    s: MsfsAirbusFcuSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const knob = s.knob ?? "ALT";
    const spec = AIRBUS_KNOB_SPECS[knob];
    const ieNames = simConnectClient.listInputEvents().map((evItem) => evItem.name);
    const profile = resolveAirbusProfile(
      s.compatMode,
      simConnectClient.activeAircraft,
      simConnectClient.atcModel,
      ieNames
    );
    this.resolvedProfiles.set(act.id, profile);

    const altStep: 100 | 1000 = s.altStep === 1000 ? 1000 : 100;
    const shortAct = s.shortPressAction ?? "push";
    const longAct = s.longPressAction ?? "pull";
    const hintText = formatActionHint(shortAct, longAct);

    let stdTarget = simConnectClient.readNumber(spec.targetSimVar, spec.targetUnit) ?? 0;
    let stdAltSlot3: number | undefined =
      knob === "ALT"
        ? simConnectClient.readNumber("AUTOPILOT ALTITUDE LOCK VAR:3", "Feet")
        : undefined;
    let xmlAltStep: number | undefined =
      knob === "ALT"
        ? simConnectClient.readNumber("L:XMLVAR_Autopilot_Altitude_Increment", "Number")
        : undefined;
    let fbwAlt1000: boolean | undefined =
      knob === "ALT" && profile === "fbw"
        ? (() => {
            const v = simConnectClient.readNumber("L:A32NX_FCU_ALT_INCREMENT_1000", "Number");
            return v === undefined ? undefined : v >= 1;
          })()
        : undefined;
    let fenixAlt1000: boolean | undefined =
      knob === "ALT" && profile === "fenix"
        ? (() => {
            const v = simConnectClient.readNumber("L:S_FCU_ALTITUDE_SCALE", "Number");
            return v === undefined ? undefined : v >= 1;
          })()
        : undefined;
    let stdIsMach =
      knob === "SPD" &&
      (simConnectClient.readNumber("AUTOPILOT MANAGED SPEED IN MACH", "Bool", "bool") ?? 0) >= 1;
    let stdMachTarget =
      knob === "SPD" ? (simConnectClient.readNumber("AUTOPILOT MACH HOLD VAR", "Number") ?? 0) : 0;
    let slotIndex = simConnectClient.readNumber(spec.slotSimVar, "Number") ?? 0;

    let fbwNumeric: number | undefined =
      profile === "fbw" ? simConnectClient.readNumber(spec.fbwValueLvar, "Number") : undefined;
    let fbwIsMach =
      knob === "SPD" && profile === "fbw"
        ? (simConnectClient.readNumber("L:A32NX_FCU_AFS_DISPLAY_MACH_MODE", "Number") ?? 0) >= 1
        : false;
    let fbwManaged =
      profile === "fbw" && spec.fbwManagedLvar
        ? (simConnectClient.readNumber(spec.fbwManagedLvar, "Number") ?? 0) >= 1
        : false;
    let fbwLegacyManaged =
      profile === "fbw" && spec.fbwManagedLegacyLvar
        ? (simConnectClient.readNumber(spec.fbwManagedLegacyLvar, "Number") ?? 0) >= 1
        : false;
    let fbwDashes =
      profile === "fbw" && spec.fbwDashesLvar
        ? (simConnectClient.readNumber(spec.fbwDashesLvar, "Number") ?? 0) >= 1
        : false;

    let fenixManaged =
      profile === "fenix" && spec.fenixManagedLvar
        ? (simConnectClient.readNumber(spec.fenixManagedLvar, "Number") ?? 0) >= 1
        : false;
    let fenixNumeric: number | undefined =
      profile === "fenix"
        ? simConnectClient.readNumber(spec.fenixNumericLvar, "Number")
        : undefined;

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    const isManaged = (): boolean => {
      if (profile === "fenix" && spec.fenixManagedLvar) {
        return fenixManaged || slotIndex === 2;
      }
      if (profile === "fbw" && spec.fbwManagedLvar) {
        return fbwManaged || fbwLegacyManaged || slotIndex === 2;
      }
      if (slotIndex === 2) return true;
      if (slotIndex === 1) return false;
      return this.managedStates.get(act.id) ?? false;
    };

    const isMachActive = (): boolean => {
      if (knob !== "SPD") return false;
      if (profile === "fbw") return fbwIsMach || stdIsMach;
      if (profile === "fenix" && fenixNumeric !== undefined) {
        return stdIsMach || (fenixNumeric > 0 && fenixNumeric < 100);
      }
      return stdIsMach;
    };

    const resolveNumericValue = (isMach: boolean): number => {
      if (profile === "fenix" && fenixNumeric !== undefined) return fenixNumeric;
      if (profile === "fbw" && fbwNumeric !== undefined) return fbwNumeric;
      if (knob === "ALT" && stdAltSlot3 !== undefined && stdAltSlot3 > 0) return stdAltSlot3;
      if (knob === "SPD" && isMach) return stdMachTarget;
      return stdTarget;
    };

    const formatTarget = (isMach: boolean): string => {
      if (profile === "fbw" && fbwDashes) {
        return knob === "VS" ? "-----" : "---";
      }
      const val = resolveNumericValue(isMach);
      switch (knob) {
        case "SPD":
          return formatAirbusSpeedValue(val, isMach);
        case "HDG":
          return formatHeading3(val);
        case "ALT":
          return String(Math.round(val));
        case "VS":
          if (profile === "fbw" && Math.abs(val) > 0 && Math.abs(val) < 15) {
            return `${val >= 0 ? "+" : ""}${val.toFixed(1)}`;
          }
          return formatVerticalSpeed(val);
      }
    };

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const managed = isManaged();
      const isMach = isMachActive();
      this.managedStates.set(act.id, managed);
      this.machStates.set(act.id, isMach);

      const effectiveAltStep: 100 | 1000 =
        knob !== "ALT"
          ? altStep
          : profile === "fenix" && fenixAlt1000 !== undefined
            ? fenixAlt1000
              ? 1000
              : 100
            : profile === "fbw" && fbwAlt1000 !== undefined
              ? fbwAlt1000
                ? 1000
                : 100
              : xmlAltStep !== undefined && xmlAltStep > 0
                ? xmlAltStep >= 500
                  ? 1000
                  : 100
                : altStep;
      this.liveAltSteps.set(act.id, effectiveAltStep);

      const managedKnown =
        slotIndex === 1 ||
        slotIndex === 2 ||
        (profile === "fbw" && Boolean(spec.fbwManagedLvar)) ||
        (profile === "fenix" && Boolean(spec.fenixManagedLvar));

      const opts = {
        knobLabel: knob === "VS" ? "V/S" : knob === "SPD" && isMach ? "MACH" : knob,
        valueText: disconnected ? "---" : formatTarget(isMach),
        managed: !disconnected && managed,
        managedUnknown: !disconnected && !managedKnown && !this.flashLabels.has(act.id),
        profileBadge: formatResolvedProfileLabel(profile),
        stepBadge: knob === "ALT" ? String(effectiveAltStep) : undefined,
        flashLabel: this.flashLabels.get(act.id),
        hintText,
        disconnected,
      };

      if (act.isDial()) return renderAirbusFcuStripSvg(opts);
      if (act.isKey()) return renderAirbusFcuKeySvg(opts);
      return null;
    };

    const sendSvg = (svg: string): void => {
      if (act.isDial()) {
        void act.setFeedback({ canvas: svg });
      } else if (act.isKey()) {
        void act.setImage(svg);
      }
    };

    const render = (immediate = false): void => {
      scheduler.schedule(buildSvg, sendSvg, immediate);
    };

    this.rerenderFns.set(act.id, () => render(true));

    if (act.isDial()) {
      await act.setFeedbackLayout("layouts/canvas.json");
      if (!this.guard.isCurrent(act.id, gen)) {
        scheduler.dispose();
        return;
      }
    }

    render(true);

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        {
          name: spec.targetSimVar,
          unit: spec.targetUnit,
          valueType: "float64",
          epsilon: knob === "VS" ? 10 : knob === "SPD" ? 0.5 : knob === "HDG" ? 0.5 : 1,
        },
        (val) => {
          stdTarget = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: spec.slotSimVar, unit: "Number", valueType: "int32" },
        (val) => {
          slotIndex = Math.round(Number(val) || 0);
          render(true);
        }
      ),
    ];

    if (knob === "ALT") {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: "AUTOPILOT ALTITUDE LOCK VAR:3", unit: "Feet", valueType: "float64", epsilon: 1 },
          (val) => {
            stdAltSlot3 = Number(val) || 0;
            render();
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: "L:XMLVAR_Autopilot_Altitude_Increment", unit: "Number", valueType: "float64" },
          (val) => {
            xmlAltStep = Number(val) || 0;
            render(true);
          }
        )
      );
      if (profile === "fbw") {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: "L:A32NX_FCU_ALT_INCREMENT_1000", unit: "Number", valueType: "int32" },
            (val) => {
              fbwAlt1000 = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
      if (profile === "fenix") {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: "L:S_FCU_ALTITUDE_SCALE", unit: "Number", valueType: "int32" },
            (val) => {
              fenixAlt1000 = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
    }

    if (knob === "SPD") {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: "AUTOPILOT MANAGED SPEED IN MACH", unit: "Bool", valueType: "bool" },
          (val) => {
            stdIsMach = Number(val) >= 1;
            render(true);
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: "AUTOPILOT MACH HOLD VAR", unit: "Number", valueType: "float64", epsilon: 0.005 },
          (val) => {
            stdMachTarget = Number(val) || 0;
            render();
          }
        )
      );
    }

    if (profile === "fbw") {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          {
            name: spec.fbwValueLvar,
            unit: "Number",
            valueType: "float64",
            epsilon: knob === "SPD" ? 0.005 : knob === "HDG" ? 0.5 : knob === "VS" ? 0.1 : 1,
          },
          (val) => {
            fbwNumeric = Number(val) || 0;
            render();
          }
        )
      );
      if (knob === "SPD") {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: "L:A32NX_FCU_AFS_DISPLAY_MACH_MODE", unit: "Number", valueType: "int32" },
            (val) => {
              fbwIsMach = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
      if (spec.fbwManagedLvar) {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: spec.fbwManagedLvar, unit: "Number", valueType: "int32" },
            (val) => {
              fbwManaged = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
      if (spec.fbwManagedLegacyLvar) {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: spec.fbwManagedLegacyLvar, unit: "Number", valueType: "int32" },
            (val) => {
              fbwLegacyManaged = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
      if (spec.fbwDashesLvar) {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: spec.fbwDashesLvar, unit: "Number", valueType: "int32" },
            (val) => {
              fbwDashes = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
    }

    if (profile === "fenix") {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: spec.fenixNumericLvar, unit: "Number", valueType: "float64", epsilon: 0.005 },
          (val) => {
            fenixNumeric = Number(val) || 0;
            render();
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: spec.fenixPushPullLvar, unit: "Number", valueType: "float64" },
          () => {
            // Keep cached push/pull LVar counter warm for relative increments/decrements
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: spec.fenixEncoderLvar, unit: "Number", valueType: "float64" },
          (val) => {
            this.fenixEncoders.set(spec.fenixEncoderLvar, Number(val) || 0);
          }
        )
      );
      if (spec.fenixManagedLvar) {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: spec.fenixManagedLvar, unit: "Number", valueType: "int32" },
            (val) => {
              fenixManaged = Number(val) >= 1;
              render(true);
            }
          )
        );
      }
    }

    if (!this.guard.isCurrent(act.id, gen)) {
      for (const u of unsubs) u();
      scheduler.dispose();
      return;
    }

    this.unsubscribers.set(act.id, unsubs);
  }

  private cleanup(actionId: string): void {
    this.rerenderFns.delete(actionId);
    const unsubs = this.unsubscribers.get(actionId);
    if (unsubs) {
      for (const u of unsubs) u();
      this.unsubscribers.delete(actionId);
    }
    const scheduler = this.schedulers.get(actionId);
    if (scheduler) {
      scheduler.dispose();
      this.schedulers.delete(actionId);
    }
  }
}
