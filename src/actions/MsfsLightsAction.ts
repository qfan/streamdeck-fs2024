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
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { renderLightsKeySvg, renderLightsStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type MsfsLightsSettings = {
  busIndex?: number;
  disableTouchTap?: boolean;
};

interface LightBusDef {
  label: string;
  simVar: string;
  toggleEvent: string;
}

const COCKPIT_LIGHT_BUSES: LightBusDef[] = [
  { label: "PANEL", simVar: "LIGHT PANEL", toggleEvent: "PANEL_LIGHTS_TOGGLE" },
  { label: "GLARESHIELD", simVar: "LIGHT GLARESHIELD", toggleEvent: "GLARESHIELD_LIGHTS_TOGGLE" },
  { label: "PEDESTAL", simVar: "LIGHT PEDESTAL", toggleEvent: "PEDESTAL_LIGHTS_TOGGLE" },
  { label: "CABIN", simVar: "LIGHT CABIN", toggleEvent: "TOGGLE_CABIN_LIGHTS" },
];

interface ActiveInstance {
  action: Action<MsfsLightsSettings>;
  settings: MsfsLightsSettings;
}

@action({ UUID: "ca.qfan.msfs2024.lights" })
export class MsfsLightsAction extends SingletonAction<MsfsLightsSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, () => void>();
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

  override async onWillAppear(ev: WillAppearEvent<MsfsLightsSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsLightsSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsLightsSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsLightsSettings>): void {
    this.press.onDown(ev.action.id, () => void this.cycleBus(ev.action, ev.payload.settings, 1));
  }

  override onKeyUp(ev: KeyUpEvent<MsfsLightsSettings>): void {
    this.press.onUp(ev.action.id, () => this.toggleCurrentBus(ev.payload.settings));
  }

  override onDialDown(ev: DialDownEvent<MsfsLightsSettings>): void {
    this.press.onDown(ev.action.id, () => void this.cycleBus(ev.action, ev.payload.settings, 1));
  }

  override onDialUp(ev: DialUpEvent<MsfsLightsSettings>): void {
    this.press.onUp(ev.action.id, () => this.toggleCurrentBus(ev.payload.settings));
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsLightsSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      await this.cycleBus(ev.action, ev.payload.settings, 1);
    } else {
      this.toggleCurrentBus(ev.payload.settings);
    }
  }

  override onDialRotate(ev: DialRotateEvent<MsfsLightsSettings>): void {
    if (ev.payload.ticks === 0) return;
    this.press.cancel(ev.action.id);
    void this.cycleBus(ev.action, ev.payload.settings, ev.payload.ticks > 0 ? 1 : -1);
  }

  private getBus(s: MsfsLightsSettings): { idx: number; bus: LightBusDef } {
    const len = COCKPIT_LIGHT_BUSES.length;
    const idx = (((s.busIndex ?? 0) % len) + len) % len;
    return { idx, bus: COCKPIT_LIGHT_BUSES[idx]! };
  }

  private toggleCurrentBus(s: MsfsLightsSettings): void {
    const { bus } = this.getBus(s);
    simConnectClient.sendEvent(bus.toggleEvent, 0);
  }

  private async cycleBus(
    act: Action<MsfsLightsSettings>,
    s: MsfsLightsSettings,
    delta: number
  ): Promise<void> {
    const len = COCKPIT_LIGHT_BUSES.length;
    const nextIdx = (((s.busIndex ?? 0) + delta) % len + len) % len;
    const updated = { ...s, busIndex: nextIdx };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private cleanup(id: string): void {
    this.schedulers.get(id)?.dispose();
    this.schedulers.delete(id);
    const unsub = this.unsubscribers.get(id);
    if (unsub) {
      unsub();
      this.unsubscribers.delete(id);
    }
  }

  private async configure(act: Action<MsfsLightsSettings>, s: MsfsLightsSettings): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const { idx, bus } = this.getBus(s);
    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let isOn = (simConnectClient.readNumber(bus.simVar, "Bool", "bool") ?? 0) >= 1;

    const buildSvg = (): string | null => {
      const opts = {
        busLabel: bus.label,
        busIndex: idx,
        busCount: COCKPIT_LIGHT_BUSES.length,
        isOn,
        disconnected: !simConnectClient.connected,
      };
      if (act.isDial()) return renderLightsStripSvg(opts);
      if (act.isKey()) return renderLightsKeySvg(opts);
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

    const unsub = simConnectClient.subscribeSimVar(
      { name: bus.simVar, unit: "Bool", valueType: "bool" },
      (val) => {
        isOn = Number(val) >= 1;
        render(true);
      }
    );
    this.unsubscribers.set(act.id, unsub);
  }
}
