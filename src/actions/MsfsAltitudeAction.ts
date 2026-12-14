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
import { feetToMeters, formatInHg, inHgToHpa, TrendTracker } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { renderAltitudeKeySvg, renderAltitudeStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsAltitudeSettings = {
  unitMode?: "ft" | "m";
  pressAction?: "ap_alt" | "std_baro";
  followTheme?: boolean;
  accentColor?: string;
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsAltitudeSettings>;
  settings: MsfsAltitudeSettings;
}

function formatAltitude(val: number): string {
  return Math.round(val).toLocaleString("en-US");
}

@action({ UUID: "ca.qfan.msfs2024.altitude" })
export class MsfsAltitudeAction extends SingletonAction<MsfsAltitudeSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly flashTimers = new Map<string, NodeJS.Timeout>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly accel = new DialAccelerator({ maxGain: 5 });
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

  override async onWillAppear(ev: WillAppearEvent<MsfsAltitudeSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsAltitudeSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsAltitudeSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsAltitudeSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.cycleUnits(ev.action, ev.payload.settings);
    });
  }

  override onKeyUp(ev: KeyUpEvent<MsfsAltitudeSettings>): void {
    this.press.onUp(ev.action.id, () => {
      this.triggerShortPress(ev.payload.settings);
    });
  }

  override onDialDown(ev: DialDownEvent<MsfsAltitudeSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.cycleUnits(ev.action, ev.payload.settings);
    });
  }

  override onDialUp(ev: DialUpEvent<MsfsAltitudeSettings>): void {
    this.press.onUp(ev.action.id, () => {
      this.triggerShortPress(ev.payload.settings);
    });
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsAltitudeSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      await this.cycleUnits(ev.action, ev.payload.settings);
    } else {
      this.triggerShortPress(ev.payload.settings);
    }
  }

  override onDialRotate(ev: DialRotateEvent<MsfsAltitudeSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);

    const eventName = ticks > 0 ? "KOHLSMAN_INC" : "KOHLSMAN_DEC";
    const steps = ev.payload.pressed
      ? Math.min(25, Math.abs(ticks) * 5)
      : this.accel.computeSteps(ev.action.id, ticks, { maxGain: 5 });
    const count = Math.min(25, steps);
    for (let i = 0; i < count; i++) {
      simConnectClient.sendEvent(eventName, 1);
    }
  }

  private triggerShortPress(s: MsfsAltitudeSettings): void {
    if ((s.pressAction ?? "ap_alt") === "std_baro") {
      simConnectClient.sendEvent("BAROMETRIC_STD_PRESSURE", 0);
    } else {
      simConnectClient.sendEvent("AP_ALT_HOLD", 0);
    }
  }

  private async cycleUnits(
    act: Action<MsfsAltitudeSettings>,
    s: MsfsAltitudeSettings
  ): Promise<void> {
    const next: "ft" | "m" = (s.unitMode ?? "ft") === "ft" ? "m" : "ft";
    const updated = { ...s, unitMode: next };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private stopFlash(id: string): void {
    const timer = this.flashTimers.get(id);
    if (timer) {
      clearInterval(timer);
      this.flashTimers.delete(id);
    }
  }

  private cleanup(id: string): void {
    this.stopFlash(id);
    this.schedulers.get(id)?.dispose();
    this.schedulers.delete(id);
    const list = this.unsubscribers.get(id);
    if (list) {
      for (const unsub of list) unsub();
      this.unsubscribers.delete(id);
    }
  }

  private async configure(
    act: Action<MsfsAltitudeSettings>,
    s: MsfsAltitudeSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const useMetric = (s.unitMode ?? "ft") === "m";
    const unitLabel = useMetric ? "M" : "FT";
    const accent = s.followTheme === false ? s.accentColor : undefined;

    const trendTracker = new TrendTracker(useMetric ? 6 : 20, 650);
    let currentAltFeet = simConnectClient.readNumber("INDICATED ALTITUDE", "Feet") ?? 0;
    let currentBaroInHg = simConnectClient.readNumber("KOHLSMAN SETTING HG", "inHg") ?? 29.92;
    let apAltHold = (simConnectClient.readNumber("AUTOPILOT ALTITUDE LOCK", "Bool", "bool") ?? 0) >= 1;
    let radioHeightFeet = simConnectClient.readNumber("RADIO HEIGHT", "Feet") ?? 1000;
    let onGround = (simConnectClient.readNumber("SIM ON GROUND", "Bool", "bool") ?? 1) >= 1;
    let lowAltActive = false;
    let flashPhase = false;

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const displayAlt = useMetric ? feetToMeters(currentAltFeet) : Math.round(currentAltFeet);
      const baroText =
        currentBaroInHg > 0
          ? useMetric
            ? String(inHgToHpa(currentBaroInHg))
            : `${formatInHg(currentBaroInHg)}"`
          : undefined;

      const opts = {
        altText: disconnected ? "---" : formatAltitude(displayAlt),
        unitLabel,
        baroText,
        apAltHold,
        trend: disconnected ? ("steady" as const) : trendTracker.update(displayAlt),
        lowAltFlash: !disconnected && lowAltActive && flashPhase,
        disconnected,
        accentColor: accent,
      };
      if (act.isDial()) return renderAltitudeStripSvg(opts);
      if (act.isKey()) return renderAltitudeKeySvg(opts);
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

    const updateLowAltState = (): void => {
      const active = simConnectClient.connected && !onGround && radioHeightFeet < 200;
      if (active === lowAltActive) return;
      lowAltActive = active;
      this.stopFlash(act.id);
      if (active) {
        flashPhase = true;
        render(true);
        const timer = setInterval(() => {
          flashPhase = !flashPhase;
          render(true);
        }, 400);
        this.flashTimers.set(act.id, timer);
      } else {
        flashPhase = false;
        render(true);
      }
    };

    if (act.isDial()) {
      await act.setFeedbackLayout("layouts/canvas.json");
      if (!this.guard.isCurrent(act.id, gen)) {
        scheduler.dispose();
        return;
      }
    }

    updateLowAltState();
    render(true);

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        { name: "INDICATED ALTITUDE", unit: "Feet", valueType: "float64", epsilon: 1 },
        (val) => {
          currentAltFeet = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "KOHLSMAN SETTING HG", unit: "inHg", valueType: "float64", epsilon: 0.004 },
        (val) => {
          currentBaroInHg = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT ALTITUDE LOCK", unit: "Bool", valueType: "bool" },
        (val) => {
          apAltHold = Number(val) >= 1;
          render(true);
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "RADIO HEIGHT", unit: "Feet", valueType: "float64", epsilon: 5 },
        (val) => {
          radioHeightFeet = Number(val) || 0;
          updateLowAltState();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "SIM ON GROUND", unit: "Bool", valueType: "bool" },
        (val) => {
          onGround = Number(val) >= 1;
          updateLowAltState();
        }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
