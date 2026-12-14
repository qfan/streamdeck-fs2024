import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type DialUpEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { renderConfigKeySvg, renderConfigStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

type ConfigSettings = { disableTouchTap?: boolean };

@action({ UUID: "ca.qfan.msfs2024.config" })
export class MsfsConfigAction extends SingletonAction<ConfigSettings> {
  private readonly instances = new Map<string, Action<ConfigSettings>>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly press = new PressHandler(450);
  private readonly guard = new ConfigureGuard();

  constructor() {
    super();
    const refreshAll = (): void => {
      for (const act of this.instances.values()) {
        void this.configure(act);
      }
    };
    simConnectClient.on("connectionChange", refreshAll);
    simConnectClient.on("aircraftChange", refreshAll);
    themeManager.on("change", refreshAll);
  }

  override async onWillAppear(ev: WillAppearEvent<ConfigSettings>): Promise<void> {
    this.instances.set(ev.action.id, ev.action);
    await this.configure(ev.action);
  }

  override onWillDisappear(ev: WillDisappearEvent<ConfigSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<ConfigSettings>): void {
    this.press.onDown(ev.action.id, () => this.toggleParkingBrake());
  }

  override onKeyUp(ev: KeyUpEvent<ConfigSettings>): void {
    this.press.onUp(ev.action.id, () => this.toggleGear());
  }

  override onDialDown(ev: DialDownEvent<ConfigSettings>): void {
    this.press.onDown(ev.action.id, () => this.toggleParkingBrake());
  }

  override onDialUp(ev: DialUpEvent<ConfigSettings>): void {
    this.press.onUp(ev.action.id, () => this.toggleGear());
  }

  override onTouchTap(ev: TouchTapEvent<ConfigSettings>): void {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      this.toggleParkingBrake();
    } else {
      this.toggleGear();
    }
  }

  private toggleGear(): void {
    simConnectClient.sendEvent("GEAR_TOGGLE", 0);
  }

  private toggleParkingBrake(): void {
    simConnectClient.sendEvent("PARKING_BRAKES", 0);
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

  private async configure(act: Action<ConfigSettings>): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let gearNosePct = simConnectClient.readNumber("GEAR CENTER POSITION", "Percent") ?? 100;
    let gearLeftPct = simConnectClient.readNumber("GEAR LEFT POSITION", "Percent") ?? 100;
    let gearRightPct = simConnectClient.readNumber("GEAR RIGHT POSITION", "Percent") ?? 100;
    let flapsPct = simConnectClient.readNumber("FLAPS HANDLE PERCENT", "Percent") ?? 0;
    let spoilersPct = simConnectClient.readNumber("SPOILERS HANDLE POSITION", "Percent") ?? 0;
    let parkingBrake =
      (simConnectClient.readNumber("BRAKE PARKING INDICATOR", "Bool", "bool") ?? 0) >= 1;

    const buildSvg = (): string | null => {
      const opts = {
        gearNose: gearNosePct >= 95,
        gearLeft: gearLeftPct >= 95,
        gearRight: gearRightPct >= 95,
        flapsPercent: flapsPct,
        spoilersPercent: spoilersPct,
        parkingBrake,
        disconnected: !simConnectClient.connected,
      };
      if (act.isDial()) return renderConfigStripSvg(opts);
      if (act.isKey()) return renderConfigKeySvg(opts);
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
        { name: "GEAR CENTER POSITION", unit: "Percent", valueType: "float64", epsilon: 2 },
        (v) => { gearNosePct = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GEAR LEFT POSITION", unit: "Percent", valueType: "float64", epsilon: 2 },
        (v) => { gearLeftPct = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GEAR RIGHT POSITION", unit: "Percent", valueType: "float64", epsilon: 2 },
        (v) => { gearRightPct = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "FLAPS HANDLE PERCENT", unit: "Percent", valueType: "float64", epsilon: 1 },
        (v) => { flapsPct = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "SPOILERS HANDLE POSITION", unit: "Percent", valueType: "float64", epsilon: 1 },
        (v) => { spoilersPct = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "BRAKE PARKING INDICATOR", unit: "Bool", valueType: "bool" },
        (v) => { parkingBrake = Number(v) >= 1; render(true); }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
