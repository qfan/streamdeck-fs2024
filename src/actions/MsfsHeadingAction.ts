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
import { formatHeading3, normalizeHeadingDeg } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { renderHeadingKeySvg, renderHeadingStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsHeadingSettings = {
  headingMode?: "mag" | "true";
  pressAction?: "ap_hdg" | "hdg_sync";
  followTheme?: boolean;
  accentColor?: string;
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsHeadingSettings>;
  settings: MsfsHeadingSettings;
}

@action({ UUID: "ca.qfan.msfs2024.heading" })
export class MsfsHeadingAction extends SingletonAction<MsfsHeadingSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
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

  override async onWillAppear(ev: WillAppearEvent<MsfsHeadingSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsHeadingSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsHeadingSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsHeadingSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.toggleMode(ev.action, ev.payload.settings);
    });
  }

  override onKeyUp(ev: KeyUpEvent<MsfsHeadingSettings>): void {
    this.press.onUp(ev.action.id, () => {
      this.triggerShortPress(ev.payload.settings);
    });
  }

  override onDialDown(ev: DialDownEvent<MsfsHeadingSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.toggleMode(ev.action, ev.payload.settings);
    });
  }

  override onDialUp(ev: DialUpEvent<MsfsHeadingSettings>): void {
    this.press.onUp(ev.action.id, () => {
      this.triggerShortPress(ev.payload.settings);
    });
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsHeadingSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      await this.toggleMode(ev.action, ev.payload.settings);
    } else {
      this.triggerShortPress(ev.payload.settings);
    }
  }

  override onDialRotate(ev: DialRotateEvent<MsfsHeadingSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);

    const eventName = ticks > 0 ? "HEADING_BUG_INC" : "HEADING_BUG_DEC";
    const steps = ev.payload.pressed
      ? Math.min(30, Math.abs(ticks) * 5)
      : this.accel.computeSteps(ev.action.id, ticks, { maxGain: 8 });
    const count = Math.min(30, steps);
    for (let i = 0; i < count; i++) {
      simConnectClient.sendEvent(eventName, 0);
    }
  }

  private triggerShortPress(s: MsfsHeadingSettings): void {
    if ((s.pressAction ?? "ap_hdg") === "hdg_sync") {
      const magHdg = simConnectClient.readNumber("HEADING INDICATOR", "Degrees") ?? 0;
      const synced = normalizeHeadingDeg(magHdg);
      simConnectClient.sendEvent("HEADING_BUG_SET", synced);
    } else {
      simConnectClient.sendEvent("AP_HDG_HOLD", 0);
    }
  }

  private async toggleMode(
    act: Action<MsfsHeadingSettings>,
    s: MsfsHeadingSettings
  ): Promise<void> {
    const next: "mag" | "true" = (s.headingMode ?? "mag") === "mag" ? "true" : "mag";
    const updated = { ...s, headingMode: next };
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
    act: Action<MsfsHeadingSettings>,
    s: MsfsHeadingSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const isTrue = (s.headingMode ?? "mag") === "true";
    const hdgVar = isTrue ? "PLANE HEADING DEGREES TRUE" : "HEADING INDICATOR";
    const accent = s.followTheme === false ? s.accentColor : undefined;
    const modeLabel = isTrue ? "HDG TRUE" : "HDG MAG";

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let currentDeg = simConnectClient.readNumber(hdgVar, "Degrees") ?? 0;
    let bugDeg = simConnectClient.readNumber("AUTOPILOT HEADING LOCK DIR", "Degrees") ?? 0;
    let apHdgActive =
      (simConnectClient.readNumber("AUTOPILOT HEADING LOCK", "Bool", "bool") ?? 0) >= 1;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const hdgText = `${formatHeading3(currentDeg)}°`;
      const bugText = `${formatHeading3(bugDeg)}°`;
      const opts = {
        headingDeg: normalizeHeadingDeg(currentDeg),
        headingText: hdgText,
        modeLabel,
        bugDeg: normalizeHeadingDeg(bugDeg),
        bugText,
        apHdgActive,
        disconnected,
        accentColor: accent,
      };
      if (act.isDial()) return renderHeadingStripSvg(opts);
      if (act.isKey()) return renderHeadingKeySvg(opts);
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

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        { name: hdgVar, unit: "Degrees", valueType: "float64", epsilon: 0.3 },
        (val) => {
          currentDeg = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT HEADING LOCK DIR", unit: "Degrees", valueType: "float64", epsilon: 0.5 },
        (val) => {
          bugDeg = Number(val) || 0;
          render();
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "AUTOPILOT HEADING LOCK", unit: "Bool", valueType: "bool" },
        (val) => {
          apHdgActive = Number(val) >= 1;
          render(true);
        }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
