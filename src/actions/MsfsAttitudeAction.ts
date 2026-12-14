import {
  action,
  SingletonAction,
  type Action,
  type DialRotateEvent,
  type DidReceiveSettingsEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { renderAdiKeySvg, renderAdiStripSvg } from "../ui/instrumentRenderer.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsAttitudeSettings = {
  adiStyle?: "western" | "russian";
  adiTheme?: "wireframe" | "filled";
  showGuidance?: boolean;
  showWarnings?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsAttitudeSettings>;
  settings: MsfsAttitudeSettings;
}

@action({ UUID: "ca.qfan.msfs2024.attitude" })
export class MsfsAttitudeAction extends SingletonAction<MsfsAttitudeSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly flashTimers = new Map<string, NodeJS.Timeout>();
  private readonly accel = new DialAccelerator({ maxGain: 4 });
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

  override async onWillAppear(ev: WillAppearEvent<MsfsAttitudeSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsAttitudeSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsAttitudeSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onDialRotate(ev: DialRotateEvent<MsfsAttitudeSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    const eventName = ticks > 0 ? "ELEV_TRIM_DN" : "ELEV_TRIM_UP";
    const steps = ev.payload.pressed
      ? Math.min(16, Math.abs(ticks) * 4)
      : this.accel.computeSteps(ev.action.id, ticks, { maxGain: 4 });
    const count = Math.min(16, steps);
    for (let i = 0; i < count; i++) {
      simConnectClient.sendEvent(eventName, 0);
    }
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
    act: Action<MsfsAttitudeSettings>,
    s: MsfsAttitudeSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let pitchDeg = simConnectClient.readNumber("ATTITUDE INDICATOR PITCH DEGREES", "Degrees") ?? 0;
    let bankDeg = simConnectClient.readNumber("ATTITUDE INDICATOR BANK DEGREES", "Degrees") ?? 0;
    let slipNorm = simConnectClient.readNumber("TURN COORDINATOR BALL", "Position") ?? 0;
    let fdActive =
      (simConnectClient.readNumber("AUTOPILOT FLIGHT DIRECTOR ACTIVE", "Bool", "bool") ?? 0) >= 1;
    let fdPitch =
      simConnectClient.readNumber("AUTOPILOT FLIGHT DIRECTOR PITCH", "Degrees") ?? 0;
    let fdBank =
      simConnectClient.readNumber("AUTOPILOT FLIGHT DIRECTOR BANK", "Degrees") ?? 0;
    let stallWarn = (simConnectClient.readNumber("STALL WARNING", "Bool", "bool") ?? 0) >= 1;
    let overspeedWarn =
      (simConnectClient.readNumber("OVERSPEED WARNING", "Bool", "bool") ?? 0) >= 1;

    let flashPhase = false;
    let warnActive = false;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const showGuide = s.showGuidance !== false && fdActive && !disconnected;
      const showWarn = s.showWarnings !== false && !disconnected;

      const locNorm = showGuide ? Math.max(-1, Math.min(1, (fdBank - bankDeg) / 25)) : null;
      const gsNorm = showGuide ? Math.max(-1, Math.min(1, (fdPitch - pitchDeg) / 15)) : null;
      const warnLabel = showWarn
        ? stallWarn
          ? "STALL"
          : overspeedWarn
            ? "OVERSPEED"
            : undefined
        : undefined;

      const opts = {
        pitchDeg: -pitchDeg,
        bankDeg: -bankDeg,
        slipNorm,
        locNorm,
        gsNorm,
        style: s.adiStyle ?? "western",
        theme: s.adiTheme ?? "wireframe",
        warnLabel,
        warnFlashOn: flashPhase,
        disconnected,
      };
      if (act.isDial()) return renderAdiStripSvg(opts);
      if (act.isKey()) return renderAdiKeySvg(opts);
      return null;
    };

    const sendSvg = (svg: string): void => {
      if (act.isDial()) void act.setFeedback({ canvas: svg });
      else if (act.isKey()) void act.setImage(svg);
    };

    const render = (immediate = false): void => scheduler.schedule(buildSvg, sendSvg, immediate);

    const syncWarnFlash = (): void => {
      const next =
        simConnectClient.connected && s.showWarnings !== false && (stallWarn || overspeedWarn);
      if (next !== warnActive) {
        warnActive = next;
        this.stopFlash(act.id);
        if (next) {
          flashPhase = true;
          render(true);
          this.flashTimers.set(
            act.id,
            setInterval(() => {
              flashPhase = !flashPhase;
              render(true);
            }, 380)
          );
        } else {
          flashPhase = false;
          render(true);
        }
      } else {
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

    syncWarnFlash();

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        { name: "ATTITUDE INDICATOR PITCH DEGREES", unit: "Degrees", valueType: "float64", epsilon: 0.2 },
        (val) => {
          pitchDeg = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ATTITUDE INDICATOR BANK DEGREES", unit: "Degrees", valueType: "float64", epsilon: 0.3 },
        (val) => {
          bankDeg = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "TURN COORDINATOR BALL", unit: "Position", valueType: "float64", epsilon: 0.03 },
        (val) => {
          slipNorm = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT FLIGHT DIRECTOR ACTIVE", unit: "Bool", valueType: "bool" },
        (val) => {
          fdActive = Number(val) >= 1;
          render(true);
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT FLIGHT DIRECTOR PITCH", unit: "Degrees", valueType: "float64", epsilon: 0.3 },
        (val) => {
          fdPitch = Number(val) || 0;
          if (fdActive) render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT FLIGHT DIRECTOR BANK", unit: "Degrees", valueType: "float64", epsilon: 0.3 },
        (val) => {
          fdBank = Number(val) || 0;
          if (fdActive) render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "STALL WARNING", unit: "Bool", valueType: "bool" },
        (val) => {
          stallWarn = Number(val) >= 1;
          syncWarnFlash();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "OVERSPEED WARNING", unit: "Bool", valueType: "bool" },
        (val) => {
          overspeedWarn = Number(val) >= 1;
          syncWarnFlash();
        }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
