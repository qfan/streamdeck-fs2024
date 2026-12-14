import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type DialRotateEvent,
  type DidReceiveSettingsEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { getSimCatalogControl } from "../msfs/SimCatalog.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import type { SimVarValueType } from "../msfs/types.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { formatSimValue } from "../ui/valueFormatter.js";

export type MsfsDialSettings = {
  presetId?: string;
  rotateType?: "k_event" | "input_event";
  incEvent?: string;
  decEvent?: string;
  inputEventName?: string;
  inputEventStep?: number;
  pressEvent?: string;
  pressData?: number;
  feedbackVarName?: string;
  feedbackVarUnit?: string;
  feedbackVarType?: SimVarValueType;
  feedbackMaxValue?: number;
  touchLayout?: "$B1" | "$A1";
  label?: string;
  valueLabels?: string;
  unitSuffix?: string;
  decimals?: number;
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsDialSettings>;
  settings: MsfsDialSettings;
}

@action({ UUID: "ca.qfan.msfs2024.dial" })
export class MsfsDialAction extends SingletonAction<MsfsDialSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, () => void>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly accel = new DialAccelerator({ maxGain: 5 });
  private readonly guard = new ConfigureGuard();

  constructor() {
    super();
    const refreshAll = (): void => {
      for (const inst of this.instances.values()) {
        void this.configureFeedback(inst.action, inst.settings);
      }
    };
    simConnectClient.on("connectionChange", refreshAll);
    simConnectClient.on("aircraftChange", refreshAll);
  }

  override async onWillAppear(ev: WillAppearEvent<MsfsDialSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configureFeedback(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsDialSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configureFeedback(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsDialSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onDialRotate(ev: DialRotateEvent<MsfsDialSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    const s = ev.payload.settings;
    const preset = s.presetId ? getSimCatalogControl(s.presetId) : undefined;

    if ((s.rotateType ?? "k_event") === "input_event" && s.inputEventName) {
      const step = Number(s.inputEventStep ?? 1);
      const scaled = this.accel.computeSignedSteps(ev.action.id, ticks, {
        maxGain: ev.payload.pressed ? 1 : 5,
      });
      simConnectClient.setInputEvent(s.inputEventName.trim(), scaled * step);
      return;
    }

    const evName =
      ticks > 0
        ? (s.incEvent ?? preset?.incEvent ?? "").trim()
        : (s.decEvent ?? preset?.decEvent ?? "").trim();
    if (!evName) return;

    const steps = ev.payload.pressed
      ? Math.min(25, Math.abs(ticks) * 5)
      : this.accel.computeSteps(ev.action.id, ticks, { maxGain: 5 });
    const count = Math.min(25, steps);
    for (let i = 0; i < count; i++) {
      simConnectClient.sendEvent(evName, 0);
    }
  }

  override onDialDown(ev: DialDownEvent<MsfsDialSettings>): void {
    this.triggerPress(ev.payload.settings);
  }

  override onTouchTap(ev: TouchTapEvent<MsfsDialSettings>): void {
    if (ev.payload.settings.disableTouchTap !== false) return;
    this.triggerPress(ev.payload.settings);
  }

  private triggerPress(s: MsfsDialSettings): void {
    const preset = s.presetId ? getSimCatalogControl(s.presetId) : undefined;
    const evName = (s.pressEvent ?? preset?.pressEvent ?? "").trim();
    if (!evName) return;
    const data = Number(s.pressData ?? preset?.pressData ?? 0);
    simConnectClient.sendEvent(evName, data);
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

  private async configureFeedback(
    act: Action<MsfsDialSettings>,
    s: MsfsDialSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    if (!act.isDial()) return;

    const preset = s.presetId ? getSimCatalogControl(s.presetId) : undefined;
    const layout = s.touchLayout ?? "$B1";
    const title = s.label || preset?.label || s.incEvent || "MSFS Dial";
    const varName = (s.feedbackVarName ?? preset?.feedbackVar?.name ?? "").trim();
    const varUnit = (s.feedbackVarUnit ?? preset?.feedbackVar?.unit ?? "Number").trim();
    const varType: SimVarValueType =
      s.feedbackVarType ?? preset?.feedbackVar?.valueType ?? "float64";
    const suffix = s.unitSuffix ?? preset?.unitSuffix ?? "";
    const valueLabels = s.valueLabels ?? preset?.valueLabels;
    const maxVal = Math.max(1, Number(s.feedbackMaxValue ?? 100));

    await act.setFeedbackLayout(layout);
    if (!this.guard.isCurrent(act.id, gen)) return;

    if (!varName) {
      await act.setFeedback({
        title,
        value: simConnectClient.connected ? "--" : "NO SIM",
      });
      return;
    }

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);
    let latestVal: number | string = varType.startsWith("string") ? "---" : 0;

    const renderNow = (immediate = false): void => {
      scheduler.schedule(
        () => {
          if (!simConnectClient.connected) return "NO_SIM";
          const formatted = formatSimValue(latestVal, {
            valueLabels,
            suffix,
            decimals: s.decimals,
            isBool: varType === "bool",
          });
          return formatted.text;
        },
        (valStr) => {
          if (valStr === "NO_SIM") {
            void act.setFeedback({ title, value: "NO SIM" });
            return;
          }
          if (layout === "$B1" && typeof latestVal === "number") {
            const pct = Math.max(0, Math.min(100, Math.round((latestVal / maxVal) * 100)));
            void act.setFeedback({
              title,
              value: valStr,
              indicator: { value: pct },
            });
          } else {
            void act.setFeedback({ title, value: valStr });
          }
        },
        immediate
      );
    };

    renderNow(true);

    const unsub = simConnectClient.subscribeSimVar(
      {
        name: varName,
        unit: varType.startsWith("string") ? "" : varUnit,
        valueType: varType,
        epsilon: preset?.feedbackVar?.epsilon ?? (varType === "float64" ? 0.1 : 0),
      },
      (val) => {
        latestVal = val;
        renderNow();
      }
    );
    this.unsubscribers.set(act.id, unsub);
  }
}
