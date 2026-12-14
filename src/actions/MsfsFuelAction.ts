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
import { computeFuelMetrics, type FuelUnitMode } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { renderFuelKeySvg, renderFuelStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsFuelSettings = {
  secondaryMode?: "ff" | "end";
  unitMode?: FuelUnitMode;
  lowFuelThreshold?: number;
  disableTouchTap?: boolean;
};

const FUEL_UNIT_ORDER: FuelUnitMode[] = ["lbs", "kg", "gal"];
const ENGINE_INDICES = [1, 2, 3, 4] as const;

function isFbwAircraft(title: string, model: string): boolean {
  const hay = `${title} ${model}`.toLowerCase();
  return (
    hay.includes("flybywire") ||
    hay.includes("a32nx") ||
    hay.includes("a380x") ||
    hay.includes("fbw")
  );
}

interface ActiveInstance {
  action: Action<MsfsFuelSettings>;
  settings: MsfsFuelSettings;
}

@action({ UUID: "ca.qfan.msfs2024.fuel" })
export class MsfsFuelAction extends SingletonAction<MsfsFuelSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly flashTimers = new Map<string, NodeJS.Timeout>();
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

  override async onWillAppear(ev: WillAppearEvent<MsfsFuelSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsFuelSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsFuelSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsFuelSettings>): void {
    this.press.onDown(ev.action.id, () => void this.toggleUnitMode(ev.action, ev.payload.settings));
  }

  override onKeyUp(ev: KeyUpEvent<MsfsFuelSettings>): void {
    this.press.onUp(ev.action.id, () => void this.toggleSecondary(ev.action, ev.payload.settings));
  }

  override onDialDown(ev: DialDownEvent<MsfsFuelSettings>): void {
    this.press.onDown(ev.action.id, () => void this.toggleUnitMode(ev.action, ev.payload.settings));
  }

  override onDialUp(ev: DialUpEvent<MsfsFuelSettings>): void {
    this.press.onUp(ev.action.id, () => void this.toggleSecondary(ev.action, ev.payload.settings));
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsFuelSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      await this.toggleUnitMode(ev.action, ev.payload.settings);
    } else {
      await this.toggleSecondary(ev.action, ev.payload.settings);
    }
  }

  private async toggleSecondary(
    act: Action<MsfsFuelSettings>,
    s: MsfsFuelSettings
  ): Promise<void> {
    const next: "ff" | "end" = (s.secondaryMode ?? "ff") === "ff" ? "end" : "ff";
    const updated = { ...s, secondaryMode: next };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private async toggleUnitMode(
    act: Action<MsfsFuelSettings>,
    s: MsfsFuelSettings
  ): Promise<void> {
    const cur = s.unitMode ?? "lbs";
    const idx = FUEL_UNIT_ORDER.indexOf(cur);
    const next = FUEL_UNIT_ORDER[(idx + 1) % FUEL_UNIT_ORDER.length] ?? "lbs";
    const updated = { ...s, unitMode: next };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private stopFlash(id: string): void {
    const t = this.flashTimers.get(id);
    if (t) {
      clearInterval(t);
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
    act: Action<MsfsFuelSettings>,
    s: MsfsFuelSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const unitMode: FuelUnitMode =
      s.unitMode === "kg" || s.unitMode === "gal" ? s.unitMode : "lbs";
    const secMode = s.secondaryMode ?? "ff";
    const lowThreshold = Math.max(0, Number(s.lowFuelThreshold ?? 0));
    const fbwActive = isFbwAircraft(simConnectClient.activeAircraft, simConnectClient.atcModel);

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let totalLbs = simConnectClient.readNumber("FUEL TOTAL QUANTITY WEIGHT", "Pounds") ?? 0;
    let totalGal = simConnectClient.readNumber("FUEL TOTAL QUANTITY", "Gallons") ?? 0;
    const engPph = ENGINE_INDICES.map(
      (i) => simConnectClient.readNumber(`ENG FUEL FLOW PPH:${i}`, "Pounds per hour") ?? 0
    );
    const turbPph = ENGINE_INDICES.map(
      (i) => simConnectClient.readNumber(`TURB ENG FUEL FLOW PPH:${i}`, "Pounds per hour") ?? 0
    );
    const engGph = ENGINE_INDICES.map(
      (i) => simConnectClient.readNumber(`ENG FUEL FLOW GPH:${i}`, "Gallons per hour") ?? 0
    );
    const fbwKgH = ENGINE_INDICES.map((i) =>
      fbwActive ? (simConnectClient.readNumber(`L:A32NX_ENGINE_FF:${i}`, "Number") ?? 0) : 0
    );

    const sumValues = (arr: number[]): number => arr.reduce((acc, v) => acc + v, 0);

    const getMetrics = () =>
      computeFuelMetrics({
        unitMode,
        totalLbs,
        totalGal,
        engPphTotal: sumValues(engPph),
        turbPphTotal: sumValues(turbPph),
        engGphTotal: sumValues(engGph),
        fbwKgHTotal: fbwActive ? sumValues(fbwKgH) : 0,
      });

    let lowAlert = false;
    let flashPhase = false;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const metrics = getMetrics();
      const secondaryText = secMode === "end" ? metrics.enduranceText : metrics.flowText;

      const opts = {
        totalText: metrics.totalText,
        unitLabel: metrics.unitLabel,
        secondaryLabel: secMode === "end" ? "END" : "FF",
        secondaryText,
        lowFuelFlash: !disconnected && lowAlert && flashPhase,
        disconnected,
      };
      if (act.isDial()) return renderFuelStripSvg(opts);
      if (act.isKey()) return renderFuelKeySvg(opts);
      return null;
    };

    const sendSvg = (svg: string): void => {
      if (act.isDial()) void act.setFeedback({ canvas: svg });
      else if (act.isKey()) void act.setImage(svg);
    };

    const render = (immediate = false): void => scheduler.schedule(buildSvg, sendSvg, immediate);

    const syncLowFlash = (): void => {
      const { totalVal } = getMetrics();
      const next =
        simConnectClient.connected && lowThreshold > 0 && totalVal > 0 && totalVal <= lowThreshold;
      if (next !== lowAlert) {
        lowAlert = next;
        this.stopFlash(act.id);
        if (next) {
          flashPhase = true;
          render(true);
          this.flashTimers.set(
            act.id,
            setInterval(() => {
              flashPhase = !flashPhase;
              render(true);
            }, 450)
          );
        } else {
          flashPhase = false;
          render(true);
        }
      } else {
        render();
      }
    };

    if (act.isDial()) {
      await act.setFeedbackLayout("layouts/canvas.json");
      if (!this.guard.isCurrent(act.id, gen)) {
        scheduler.dispose();
        return;
      }
    }

    syncLowFlash();

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        { name: "FUEL TOTAL QUANTITY WEIGHT", unit: "Pounds", valueType: "float64", epsilon: 1 },
        (v) => { totalLbs = Number(v) || 0; syncLowFlash(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "FUEL TOTAL QUANTITY", unit: "Gallons", valueType: "float64", epsilon: 0.1 },
        (v) => { totalGal = Number(v) || 0; syncLowFlash(); }
      ),
    ];

    ENGINE_INDICES.forEach((engineNum, idx) => {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: `ENG FUEL FLOW PPH:${engineNum}`, unit: "Pounds per hour", valueType: "float64", epsilon: 2 },
          (v) => { engPph[idx] = Number(v) || 0; render(); }
        ),
        simConnectClient.subscribeSimVar(
          { name: `TURB ENG FUEL FLOW PPH:${engineNum}`, unit: "Pounds per hour", valueType: "float64", epsilon: 2 },
          (v) => { turbPph[idx] = Number(v) || 0; render(); }
        ),
        simConnectClient.subscribeSimVar(
          { name: `ENG FUEL FLOW GPH:${engineNum}`, unit: "Gallons per hour", valueType: "float64", epsilon: 0.1 },
          (v) => { engGph[idx] = Number(v) || 0; render(); }
        )
      );
      if (fbwActive) {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: `L:A32NX_ENGINE_FF:${engineNum}`, unit: "Number", valueType: "float64", epsilon: 2 },
            (v) => { fbwKgH[idx] = Number(v) || 0; render(); }
          )
        );
      }
    });

    if (!this.guard.isCurrent(act.id, gen)) {
      for (const u of unsubs) u();
      scheduler.dispose();
      return;
    }

    this.unsubscribers.set(act.id, unsubs);
  }
}
