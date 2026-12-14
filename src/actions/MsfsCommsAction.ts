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
  decodeBco16Squawk,
  formatComFreqMHz,
  formatNavFreqMHz,
  formatXpdrMode,
  getXpdrDigitEvent,
  type XpdrCursorIndex,
  type XpdrDigitIndex,
} from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { renderCommsKeySvg, renderCommsStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type RadioId = "COM1" | "COM2" | "NAV1" | "NAV2" | "XPDR";
export type CommsPressAction =
  | "none"
  | "swap"
  | "cursor"
  | "cycle_radio"
  | "xpdr_vfr"
  | "xpdr_ident";

export type MsfsCommsSettings = {
  radioId?: RadioId;
  defaultBand?: "kHz" | "MHz";
  shortPressAction?: CommsPressAction;
  longPressAction?: CommsPressAction;
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsCommsSettings>;
  settings: MsfsCommsSettings;
}

interface RadioSpec {
  label: string;
  activeVar: string;
  standbyVar?: string;
  swapEvent?: string;
  wholeInc?: string;
  wholeDec?: string;
  fractInc?: string;
  fractDec?: string;
  isCom?: boolean;
  isXpdr?: boolean;
}

const RADIO_SPECS: Record<RadioId, RadioSpec> = {
  COM1: {
    label: "COM 1",
    activeVar: "COM ACTIVE FREQUENCY:1",
    standbyVar: "COM STANDBY FREQUENCY:1",
    swapEvent: "COM_STBY_RADIO_SWAP",
    wholeInc: "COM_RADIO_WHOLE_INC",
    wholeDec: "COM_RADIO_WHOLE_DEC",
    fractInc: "COM_RADIO_FRACT_INC",
    fractDec: "COM_RADIO_FRACT_DEC",
    isCom: true,
  },
  COM2: {
    label: "COM 2",
    activeVar: "COM ACTIVE FREQUENCY:2",
    standbyVar: "COM STANDBY FREQUENCY:2",
    swapEvent: "COM2_RADIO_SWAP",
    wholeInc: "COM2_RADIO_WHOLE_INC",
    wholeDec: "COM2_RADIO_WHOLE_DEC",
    fractInc: "COM2_RADIO_FRACT_INC",
    fractDec: "COM2_RADIO_FRACT_DEC",
    isCom: true,
  },
  NAV1: {
    label: "NAV 1",
    activeVar: "NAV ACTIVE FREQUENCY:1",
    standbyVar: "NAV STANDBY FREQUENCY:1",
    swapEvent: "NAV1_RADIO_SWAP",
    wholeInc: "NAV1_RADIO_WHOLE_INC",
    wholeDec: "NAV1_RADIO_WHOLE_DEC",
    fractInc: "NAV1_RADIO_FRACT_INC",
    fractDec: "NAV1_RADIO_FRACT_DEC",
  },
  NAV2: {
    label: "NAV 2",
    activeVar: "NAV ACTIVE FREQUENCY:2",
    standbyVar: "NAV STANDBY FREQUENCY:2",
    swapEvent: "NAV2_RADIO_SWAP",
    wholeInc: "NAV2_RADIO_WHOLE_INC",
    wholeDec: "NAV2_RADIO_WHOLE_DEC",
    fractInc: "NAV2_RADIO_FRACT_INC",
    fractDec: "NAV2_RADIO_FRACT_DEC",
  },
  XPDR: {
    label: "XPDR",
    activeVar: "TRANSPONDER CODE:1",
    isXpdr: true,
  },
};

const RADIO_ORDER: RadioId[] = ["COM1", "COM2", "NAV1", "NAV2", "XPDR"];
const STBY_FOCUS_HOLD_MS = 4000;

@action({ UUID: "ca.qfan.msfs2024.comms" })
export class MsfsCommsAction extends SingletonAction<MsfsCommsSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly rerenderFns = new Map<string, () => void>();
  private readonly xpdrCursors = new Map<string, XpdrCursorIndex>();
  private readonly xpdrStates = new Map<string, number>();
  private readonly activeBands = new Map<string, "kHz" | "MHz">();
  private readonly knobPressed = new Map<string, boolean>();
  private readonly stbyFocusUntil = new Map<string, number>();
  private readonly stbyFocusTimers = new Map<string, NodeJS.Timeout>();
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

  override async onWillAppear(ev: WillAppearEvent<MsfsCommsSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    this.activeBands.set(ev.action.id, ev.payload.settings.defaultBand ?? "kHz");
    if (!this.xpdrCursors.has(ev.action.id)) {
      this.xpdrCursors.set(ev.action.id, 0);
    }
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsCommsSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    this.activeBands.set(ev.action.id, ev.payload.settings.defaultBand ?? "kHz");
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsCommsSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.xpdrCursors.delete(ev.action.id);
    this.xpdrStates.delete(ev.action.id);
    this.activeBands.delete(ev.action.id);
    this.knobPressed.delete(ev.action.id);
    this.clearStbyFocus(ev.action.id);
    this.accel.reset(`${ev.action.id}:mhz`);
    this.accel.reset(`${ev.action.id}:khz`);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsCommsSettings>): void {
    this.press.onDown(ev.action.id, () => {
      void this.runPressAction(
        ev.action,
        ev.payload.settings,
        ev.payload.settings.longPressAction ?? "cycle_radio"
      );
    });
  }

  override onKeyUp(ev: KeyUpEvent<MsfsCommsSettings>): void {
    this.press.onUp(ev.action.id, () => {
      void this.runPressAction(
        ev.action,
        ev.payload.settings,
        ev.payload.settings.shortPressAction ?? "swap"
      );
    });
  }

  override onDialDown(ev: DialDownEvent<MsfsCommsSettings>): void {
    this.knobPressed.set(ev.action.id, true);
    this.rerenderFns.get(ev.action.id)?.();
    this.press.onDown(ev.action.id, () => {
      void this.runPressAction(
        ev.action,
        ev.payload.settings,
        ev.payload.settings.longPressAction ?? "cycle_radio"
      );
    });
  }

  override onDialUp(ev: DialUpEvent<MsfsCommsSettings>): void {
    this.knobPressed.set(ev.action.id, false);
    this.press.onUp(ev.action.id, () => {
      void this.runPressAction(
        ev.action,
        ev.payload.settings,
        ev.payload.settings.shortPressAction ?? "swap"
      );
    });
    this.rerenderFns.get(ev.action.id)?.();
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsCommsSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    const actionKind = ev.payload.hold
      ? ev.payload.settings.longPressAction ?? "cycle_radio"
      : ev.payload.settings.shortPressAction ?? "swap";
    await this.runPressAction(ev.action, ev.payload.settings, actionKind);
  }

  override onDialRotate(ev: DialRotateEvent<MsfsCommsSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);
    this.knobPressed.set(ev.action.id, Boolean(ev.payload.pressed));

    const radioId = ev.payload.settings.radioId ?? "COM1";
    const spec = RADIO_SPECS[radioId];
    const inc = ticks > 0;
    const steps = Math.min(12, Math.abs(ticks));

    if (spec.isXpdr) {
      const baseCursor = this.xpdrCursors.get(ev.action.id) ?? 0;
      if (baseCursor === 4) {
        const curState =
          this.xpdrStates.get(ev.action.id) ??
          simConnectClient.readNumber("TRANSPONDER STATE:1", "Enum", "int32") ??
          4;
        const nextState = Math.max(0, Math.min(5, Math.round(curState) + (inc ? 1 : -1)));
        this.xpdrStates.set(ev.action.id, nextState);
        simConnectClient.setSimVar(
          { name: "TRANSPONDER STATE:1", unit: "Enum", valueType: "int32" },
          nextState
        );
        this.rerenderFns.get(ev.action.id)?.();
        return;
      }

      const targetCursor = (
        ev.payload.pressed ? (baseCursor + 1) % 4 : baseCursor
      ) as XpdrDigitIndex;
      const evName = getXpdrDigitEvent(targetCursor, inc);
      for (let i = 0; i < steps; i++) simConnectClient.sendEvent(evName, 0);
      return;
    }

    this.bumpStbyFocus(ev.action.id);

    const baseMhz = (this.activeBands.get(ev.action.id) ?? ev.payload.settings.defaultBand ?? "kHz") === "MHz";
    const tuneMhz = ev.payload.pressed ? !baseMhz : baseMhz;
    const evName = tuneMhz
      ? inc ? spec.wholeInc : spec.wholeDec
      : inc ? spec.fractInc : spec.fractDec;

    if (evName) {
      const accelSteps = Math.min(
        16,
        this.accel.computeSteps(`${ev.action.id}:${tuneMhz ? "mhz" : "khz"}`, ticks, {
          maxGain: tuneMhz ? 3 : 5,
        })
      );
      for (let i = 0; i < accelSteps; i++) {
        simConnectClient.sendEvent(evName, 0);
      }
    }
  }

  private bumpStbyFocus(id: string): void {
    this.stbyFocusUntil.set(id, Date.now() + STBY_FOCUS_HOLD_MS);
    const existing = this.stbyFocusTimers.get(id);
    if (existing) {
      clearTimeout(existing);
    }
    this.stbyFocusTimers.set(
      id,
      setTimeout(() => {
        this.stbyFocusTimers.delete(id);
        this.stbyFocusUntil.delete(id);
        this.rerenderFns.get(id)?.();
      }, STBY_FOCUS_HOLD_MS)
    );
    this.rerenderFns.get(id)?.();
  }

  private clearStbyFocus(id: string): void {
    const timer = this.stbyFocusTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.stbyFocusTimers.delete(id);
    }
    this.stbyFocusUntil.delete(id);
  }

  private async runPressAction(
    act: Action<MsfsCommsSettings>,
    s: MsfsCommsSettings,
    pressAction: CommsPressAction
  ): Promise<void> {
    const radioId = s.radioId ?? "COM1";
    const spec = RADIO_SPECS[radioId];

    switch (pressAction) {
      case "none":
        return;

      case "swap":
        if (spec.swapEvent) {
          simConnectClient.sendEvent(spec.swapEvent, 0);
        }
        this.knobPressed.set(act.id, false);
        this.clearStbyFocus(act.id);
        this.rerenderFns.get(act.id)?.();
        return;

      case "xpdr_vfr":
        simConnectClient.sendEvent("XPNDR_SET", 0x1200);
        return;

      case "xpdr_ident":
        simConnectClient.sendEvent("XPNDR_IDENT_TOGGLE", 0);
        return;

      case "cursor":
        if (spec.isXpdr) {
          const cur = this.xpdrCursors.get(act.id) ?? 0;
          this.xpdrCursors.set(act.id, ((cur + 1) % 5) as XpdrCursorIndex);
        } else {
          const cur = this.activeBands.get(act.id) ?? s.defaultBand ?? "kHz";
          this.activeBands.set(act.id, cur === "kHz" ? "MHz" : "kHz");
          this.bumpStbyFocus(act.id);
        }
        this.rerenderFns.get(act.id)?.();
        return;

      case "cycle_radio":
        this.clearStbyFocus(act.id);
        await this.cycleRadio(act, s);
        return;
    }
  }

  private async cycleRadio(act: Action<MsfsCommsSettings>, s: MsfsCommsSettings): Promise<void> {
    const cur = s.radioId ?? "COM1";
    const next = RADIO_ORDER[(RADIO_ORDER.indexOf(cur) + 1) % RADIO_ORDER.length]!;
    const updated = { ...s, radioId: next };
    this.instances.set(act.id, { action: act, settings: updated });
    await act.setSettings(updated);
    await this.configure(act, updated);
  }

  private cleanup(id: string): void {
    this.rerenderFns.delete(id);
    this.schedulers.get(id)?.dispose();
    this.schedulers.delete(id);
    const list = this.unsubscribers.get(id);
    if (list) {
      for (const unsub of list) unsub();
      this.unsubscribers.delete(id);
    }
  }

  private async configure(act: Action<MsfsCommsSettings>, s: MsfsCommsSettings): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const radioId = s.radioId ?? "COM1";
    const spec = RADIO_SPECS[radioId];

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let activeNum = spec.isXpdr
      ? (simConnectClient.readNumber(spec.activeVar, "Bco16", "int32") ?? 0x1200)
      : (simConnectClient.readNumber(spec.activeVar, "MHz") ?? 0);
    let standbyNum = spec.standbyVar
      ? (simConnectClient.readNumber(spec.standbyVar, "MHz") ?? 0)
      : 0;
    let xpdrState =
      this.xpdrStates.get(act.id) ??
      simConnectClient.readNumber("TRANSPONDER STATE:1", "Enum", "int32") ??
      4;
    let xpdrIdent =
      (simConnectClient.readNumber("TRANSPONDER IDENT:1", "Bool", "bool") ?? 0) >= 1;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const xpdrCursor = spec.isXpdr ? (this.xpdrCursors.get(act.id) ?? 0) : undefined;
      const isHeld = Boolean(this.knobPressed.get(act.id));
      const baseMhz = (this.activeBands.get(act.id) ?? s.defaultBand ?? "kHz") === "MHz";
      const stbyFocus = !spec.isXpdr && (isHeld || Date.now() < (this.stbyFocusUntil.get(act.id) ?? 0));
      const highlightPart: "mhz" | "khz" | undefined =
        !spec.isXpdr && isHeld ? (!baseMhz ? "mhz" : "khz") : undefined;

      const activeText = spec.isXpdr
        ? decodeBco16Squawk(activeNum)
        : spec.isCom
          ? formatComFreqMHz(activeNum)
          : formatNavFreqMHz(activeNum);
      const standbyText = spec.standbyVar
        ? spec.isCom
          ? formatComFreqMHz(standbyNum)
          : formatNavFreqMHz(standbyNum)
        : undefined;

      const opts = {
        radioLabel: spec.label,
        activeText,
        standbyText,
        stbyFocus,
        highlightPart,
        xpdrCursor,
        xpdrModeLabel: spec.isXpdr
          ? formatXpdrMode(this.xpdrStates.get(act.id) ?? xpdrState)
          : undefined,
        xpdrIdent: spec.isXpdr ? xpdrIdent : undefined,
        disconnected,
      };
      if (act.isDial()) return renderCommsStripSvg(opts);
      if (act.isKey()) return renderCommsKeySvg(opts);
      return null;
    };

    const sendSvg = (svg: string): void => {
      if (act.isDial()) void act.setFeedback({ canvas: svg });
      else if (act.isKey()) void act.setImage(svg);
    };

    const render = (immediate = false): void => scheduler.schedule(buildSvg, sendSvg, immediate);
    this.rerenderFns.set(act.id, () => render(true));

    if (act.isDial()) {
      await act.setFeedbackLayout("layouts/canvas.json");
      if (!this.guard.isCurrent(act.id, gen)) {
        scheduler.dispose();
        return;
      }
    }

    render(true);

    const unsubs: Array<() => void> = [];
    if (spec.isXpdr) {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: spec.activeVar, unit: "Bco16", valueType: "int32" },
          (val) => {
            activeNum = Number(val) || 0;
            render(true);
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: "TRANSPONDER STATE:1", unit: "Enum", valueType: "int32" },
          (val) => {
            xpdrState = Number(val) || 0;
            this.xpdrStates.set(act.id, xpdrState);
            render(true);
          }
        ),
        simConnectClient.subscribeSimVar(
          { name: "TRANSPONDER IDENT:1", unit: "Bool", valueType: "bool" },
          (val) => {
            xpdrIdent = Number(val) >= 1;
            render(true);
          }
        )
      );
    } else {
      unsubs.push(
        simConnectClient.subscribeSimVar(
          { name: spec.activeVar, unit: "MHz", valueType: "float64", epsilon: 0.001 },
          (val) => {
            activeNum = Number(val) || 0;
            render(true);
          }
        )
      );
      if (spec.standbyVar) {
        unsubs.push(
          simConnectClient.subscribeSimVar(
            { name: spec.standbyVar, unit: "MHz", valueType: "float64", epsilon: 0.001 },
            (val) => {
              standbyNum = Number(val) || 0;
              render(true);
            }
          )
        );
      }
    }

    this.unsubscribers.set(act.id, unsubs);
  }
}
