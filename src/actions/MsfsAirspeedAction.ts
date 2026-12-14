import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type DialUpEvent,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { computeMachFromIasAndAlt, TrendTracker } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { renderAirspeedKeySvg, renderAirspeedStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsAirspeedSettings = {
  speedMode?: "ias" | "tas" | "gs";
  unitMode?: "kts" | "kmh";
  followTheme?: boolean;
  accentColor?: string;
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsAirspeedSettings>;
  settings: MsfsAirspeedSettings;
}

@action({ UUID: "ca.qfan.msfs2024.airspeed" })
export class MsfsAirspeedAction extends SingletonAction<MsfsAirspeedSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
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

  override async onWillAppear(ev: WillAppearEvent<MsfsAirspeedSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsAirspeedSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsAirspeedSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsAirspeedSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.cycleUnits(ev.action, ev.payload.settings);
    });
  }

  override onKeyUp(ev: KeyUpEvent<MsfsAirspeedSettings>): void {
    this.press.onUp(ev.action.id, () => {
      void this.cycleSpeedMode(ev.action, ev.payload.settings);
    });
  }

  override onDialDown(ev: DialDownEvent<MsfsAirspeedSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.cycleUnits(ev.action, ev.payload.settings);
    });
  }

  override onDialUp(ev: DialUpEvent<MsfsAirspeedSettings>): void {
    this.press.onUp(ev.action.id, () => {
      void this.cycleSpeedMode(ev.action, ev.payload.settings);
    });
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsAirspeedSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      await this.cycleUnits(ev.action, ev.payload.settings);
    } else {
      await this.cycleSpeedMode(ev.action, ev.payload.settings);
    }
  }

  private async cycleSpeedMode(
    act: Action<MsfsAirspeedSettings>,
    s: MsfsAirspeedSettings
  ): Promise<void> {
    const current = s.speedMode ?? "ias";
    const next: "ias" | "tas" | "gs" =
      current === "ias" ? "tas" : current === "tas" ? "gs" : "ias";
    const updated = { ...s, speedMode: next };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private async cycleUnits(
    act: Action<MsfsAirspeedSettings>,
    s: MsfsAirspeedSettings
  ): Promise<void> {
    const next: "kts" | "kmh" = (s.unitMode ?? "kts") === "kts" ? "kmh" : "kts";
    const updated = { ...s, unitMode: next };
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
    act: Action<MsfsAirspeedSettings>,
    s: MsfsAirspeedSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const speedMode = s.speedMode ?? "ias";
    const useKmh = (s.unitMode ?? "kts") === "kmh";
    const unitLabel = useKmh ? "KM/H" : "KTS";
    const speedLabel = speedMode.toUpperCase();
    const accent = s.followTheme === false ? s.accentColor : undefined;

    const trendTracker = new TrendTracker(useKmh ? 4 : 2, 650);
    let iasKnots = simConnectClient.readNumber("AIRSPEED INDICATED", "Knots") ?? 0;
    let tasKnots = simConnectClient.readNumber("AIRSPEED TRUE", "Knots") ?? 0;
    let gsKnots = simConnectClient.readNumber("GPS GROUND SPEED", "Knots") ?? 0;
    let machDirect = simConnectClient.readNumber("AIRSPEED MACH", "Mach") ?? 0;
    let altFeet = simConnectClient.readNumber("PRESSURE ALTITUDE", "Feet") ?? 0;
    let stallWarn = (simConnectClient.readNumber("STALL WARNING", "Bool", "bool") ?? 0) >= 1;
    let overspeedWarn =
      (simConnectClient.readNumber("OVERSPEED WARNING", "Bool", "bool") ?? 0) >= 1;

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const rawKnots =
        speedMode === "tas" ? tasKnots : speedMode === "gs" ? gsKnots : iasKnots;
      const numericVal = Math.max(0, Math.round(useKmh ? rawKnots * 1.852 : rawKnots));
      const mach =
        machDirect > 0.01 ? machDirect : computeMachFromIasAndAlt(iasKnots, altFeet);
      const machText = mach >= 0.05 ? `M ${mach.toFixed(2)}` : "M ---";

      const opts = {
        speedText: disconnected ? "---" : String(numericVal),
        speedLabel,
        unitLabel,
        machText,
        machValue: mach,
        trend: disconnected ? ("steady" as const) : trendTracker.update(numericVal),
        stallWarn: !disconnected && stallWarn,
        overspeedWarn: !disconnected && overspeedWarn,
        disconnected,
        accentColor: accent,
      };

      if (act.isDial()) return renderAirspeedStripSvg(opts);
      if (act.isKey()) return renderAirspeedKeySvg(opts);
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
        { name: "AIRSPEED INDICATED", unit: "Knots", valueType: "float64", epsilon: 0.2 },
        (val) => {
          iasKnots = Number(val) || 0;
          if (speedMode === "ias") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AIRSPEED TRUE", unit: "Knots", valueType: "float64", epsilon: 0.2 },
        (val) => {
          tasKnots = Number(val) || 0;
          if (speedMode === "tas") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GPS GROUND SPEED", unit: "Knots", valueType: "float64", epsilon: 0.5 },
        (val) => {
          gsKnots = Number(val) || 0;
          if (speedMode === "gs") render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AIRSPEED MACH", unit: "Mach", valueType: "float64", epsilon: 0.005 },
        (val) => {
          machDirect = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "PRESSURE ALTITUDE", unit: "Feet", valueType: "float64", epsilon: 200 },
        (val) => {
          altFeet = Number(val) || 0;
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "STALL WARNING", unit: "Bool", valueType: "bool" },
        (val) => {
          stallWarn = Number(val) >= 1;
          render(true);
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "OVERSPEED WARNING", unit: "Bool", valueType: "bool" },
        (val) => {
          overspeedWarn = Number(val) >= 1;
          render(true);
        }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
