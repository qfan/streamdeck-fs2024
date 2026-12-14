import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type DialRotateEvent,
  type DialUpEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import {
  renderExtLightsKeySvg,
  renderExtLightsStripSvg,
} from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

type ExtLightsSettings = { disableTouchTap?: boolean };

const ROTATE_LIGHT_EVENTS = [
  "TOGGLE_NAV_LIGHTS",
  "TOGGLE_BEACON_LIGHTS",
  "STROBES_TOGGLE",
  "TOGGLE_TAXI_LIGHTS",
  "LANDING_LIGHTS_TOGGLE",
] as const;

@action({ UUID: "ca.qfan.msfs2024.extlights" })
export class MsfsExtLightsAction extends SingletonAction<ExtLightsSettings> {
  private readonly instances = new Map<string, Action<ExtLightsSettings>>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly rotateIdx = new Map<string, number>();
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

  override async onWillAppear(ev: WillAppearEvent<ExtLightsSettings>): Promise<void> {
    this.instances.set(ev.action.id, ev.action);
    await this.configure(ev.action);
  }

  override onWillDisappear(ev: WillDisappearEvent<ExtLightsSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.rotateIdx.delete(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<ExtLightsSettings>): void {
    this.press.onDown(ev.action.id, () => simConnectClient.sendEvent("STROBES_TOGGLE", 0));
  }

  override onKeyUp(ev: KeyUpEvent<ExtLightsSettings>): void {
    this.press.onUp(ev.action.id, () => simConnectClient.sendEvent("LANDING_LIGHTS_TOGGLE", 0));
  }

  override onDialDown(ev: DialDownEvent<ExtLightsSettings>): void {
    this.press.onDown(ev.action.id, () => simConnectClient.sendEvent("STROBES_TOGGLE", 0));
  }

  override onDialUp(ev: DialUpEvent<ExtLightsSettings>): void {
    this.press.onUp(ev.action.id, () => simConnectClient.sendEvent("LANDING_LIGHTS_TOGGLE", 0));
  }

  override onTouchTap(ev: TouchTapEvent<ExtLightsSettings>): void {
    if (ev.payload.settings.disableTouchTap !== false) return;
    if (ev.payload.hold) {
      simConnectClient.sendEvent("STROBES_TOGGLE", 0);
    } else {
      simConnectClient.sendEvent("LANDING_LIGHTS_TOGGLE", 0);
    }
  }

  override onDialRotate(ev: DialRotateEvent<ExtLightsSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);

    if (ev.payload.pressed) {
      simConnectClient.sendEvent("TOGGLE_TAXI_LIGHTS", 0);
      return;
    }

    const cur = this.rotateIdx.get(ev.action.id) ?? 0;
    const next = (cur + (ticks > 0 ? 1 : -1) + ROTATE_LIGHT_EVENTS.length) % ROTATE_LIGHT_EVENTS.length;
    this.rotateIdx.set(ev.action.id, next);
    simConnectClient.sendEvent(ROTATE_LIGHT_EVENTS[next]!, 0);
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

  private async configure(act: Action<ExtLightsSettings>): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let nav = (simConnectClient.readNumber("LIGHT NAV", "Bool", "bool") ?? 0) >= 1;
    let beacon = (simConnectClient.readNumber("LIGHT BEACON", "Bool", "bool") ?? 0) >= 1;
    let strobe = (simConnectClient.readNumber("LIGHT STROBE", "Bool", "bool") ?? 0) >= 1;
    let landing = (simConnectClient.readNumber("LIGHT LANDING", "Bool", "bool") ?? 0) >= 1;
    let taxi = (simConnectClient.readNumber("LIGHT TAXI", "Bool", "bool") ?? 0) >= 1;

    const buildSvg = (): string | null => {
      const opts = {
        nav,
        beacon,
        strobe,
        landing,
        taxi,
        disconnected: !simConnectClient.connected,
      };
      if (act.isDial()) return renderExtLightsStripSvg(opts);
      if (act.isKey()) return renderExtLightsKeySvg(opts);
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

    const bind = (name: string, setter: (v: boolean) => void) =>
      simConnectClient.subscribeSimVar({ name, unit: "Bool", valueType: "bool" }, (val) => {
        setter(Number(val) >= 1);
        render(true);
      });

    const unsubs: Array<() => void> = [
      bind("LIGHT NAV", (v) => { nav = v; }),
      bind("LIGHT BEACON", (v) => { beacon = v; }),
      bind("LIGHT STROBE", (v) => { strobe = v; }),
      bind("LIGHT LANDING", (v) => { landing = v; }),
      bind("LIGHT TAXI", (v) => { taxi = v; }),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
