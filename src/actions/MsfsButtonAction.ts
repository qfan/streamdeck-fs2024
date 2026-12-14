import {
  action,
  SingletonAction,
  type Action,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type TitleParametersDidChangeEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { getSimCatalogControl } from "../msfs/SimCatalog.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import type { SimVarValueType } from "../msfs/types.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import {
  renderIndicatorKeySvg,
  renderReadoutKeySvg,
  resolveNativeTitleAlignment,
  type NativeTitleAlignment,
} from "../ui/svgRenderer.js";
import { themeManager } from "../ui/theme.js";
import { formatSimValue } from "../ui/valueFormatter.js";

export type MsfsButtonSettings = {
  presetId?: string;
  commandType?: "none" | "k_event" | "input_event" | "simvar";
  commandName?: string;
  commandData?: number;
  commandUnit?: string;
  feedbackMode?: "none" | "indicator" | "readout";
  feedbackVarName?: string;
  feedbackVarUnit?: string;
  feedbackVarType?: SimVarValueType;
  label?: string;
  valueLabels?: string;
  unitSuffix?: string;
  decimals?: number;
  indicatorThreshold?: number;
  followTheme?: boolean;
  onColor?: string;
  offColor?: string;
};

interface ActiveInstance {
  action: Action<MsfsButtonSettings>;
  settings: MsfsButtonSettings;
}

@action({ UUID: "ca.qfan.msfs2024.button" })
export class MsfsButtonAction extends SingletonAction<MsfsButtonSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, () => void>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly rerenderFns = new Map<string, () => void>();
  private readonly nativeTitles = new Map<string, NativeTitleAlignment | undefined>();

  constructor() {
    super();
    const refreshAll = (): void => {
      for (const inst of this.instances.values()) {
        void this.configureFeedback(inst.action, inst.settings);
      }
    };
    simConnectClient.on("connectionChange", refreshAll);
    simConnectClient.on("aircraftChange", refreshAll);
    themeManager.on("change", refreshAll);
  }

  override async onWillAppear(ev: WillAppearEvent<MsfsButtonSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configureFeedback(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsButtonSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configureFeedback(ev.action, ev.payload.settings);
  }

  override onTitleParametersDidChange(
    ev: TitleParametersDidChangeEvent<MsfsButtonSettings>
  ): void {
    const next = resolveNativeTitleAlignment(
      ev.payload.title,
      ev.payload.titleParameters?.showTitle,
      ev.payload.titleParameters?.titleAlignment
    );
    const prev = this.nativeTitles.get(ev.action.id);
    if (next === prev) return;
    this.nativeTitles.set(ev.action.id, next);
    const rerender = this.rerenderFns.get(ev.action.id);
    if (rerender) {
      rerender();
    } else {
      void this.configureFeedback(ev.action, ev.payload.settings);
    }
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsButtonSettings>): void {
    this.instances.delete(ev.action.id);
    this.nativeTitles.delete(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsButtonSettings>): void {
    const s = ev.payload.settings;
    const preset = s.presetId ? getSimCatalogControl(s.presetId) : undefined;
    const cmdType = s.commandType ?? "k_event";
    if (cmdType === "none") return;
    const cmdName = (s.commandName ?? preset?.pressEvent ?? "").trim();
    if (!cmdName) return;

    const data = Number(s.commandData ?? preset?.pressData ?? 0);
    if (cmdType === "input_event") {
      simConnectClient.setInputEvent(cmdName, data);
    } else if (cmdType === "simvar") {
      simConnectClient.setSimVar(
        {
          name: cmdName,
          unit: s.commandUnit || "Bool",
          valueType: s.feedbackVarType ?? "float64",
        },
        data
      );
    } else {
      simConnectClient.sendEvent(cmdName, data);
    }
  }

  private cleanup(id: string): void {
    this.rerenderFns.delete(id);
    this.schedulers.get(id)?.dispose();
    this.schedulers.delete(id);
    const unsub = this.unsubscribers.get(id);
    if (unsub) {
      unsub();
      this.unsubscribers.delete(id);
    }
  }

  private async configureFeedback(
    act: Action<MsfsButtonSettings>,
    s: MsfsButtonSettings
  ): Promise<void> {
    this.cleanup(act.id);
    if (!act.isKey()) return;

    const preset = s.presetId ? getSimCatalogControl(s.presetId) : undefined;
    const label = s.label || preset?.label || s.commandName || "MSFS";
    const useTheme = s.followTheme !== false;
    const onColor = useTheme ? undefined : s.onColor;
    const offColor = useTheme ? undefined : s.offColor;

    const varName = (s.feedbackVarName ?? preset?.feedbackVar?.name ?? "").trim();
    const varUnit = (s.feedbackVarUnit ?? preset?.feedbackVar?.unit ?? "Bool").trim();
    const varType: SimVarValueType =
      s.feedbackVarType ?? preset?.feedbackVar?.valueType ?? "bool";
    const feedbackMode = s.feedbackMode ?? (varName ? (preset?.kind === "readout" ? "readout" : "indicator") : "none");

    if (feedbackMode === "none" || !varName) {
      const renderStatic = (): void => {
        void act.setImage(
          renderIndicatorKeySvg({
            label,
            isOn: false,
            onColor,
            offColor,
            subtext: simConnectClient.connected ? undefined : "NO SIM",
            nativeTitleAlignment: this.nativeTitles.get(act.id),
          })
        );
      };
      this.rerenderFns.set(act.id, renderStatic);
      renderStatic();
      return;
    }

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);
    const threshold = Number(s.indicatorThreshold ?? 1);
    const suffix = s.unitSuffix ?? preset?.unitSuffix ?? "";
    const valueLabels = s.valueLabels ?? preset?.valueLabels;

    let latestVal: number | string = varType.startsWith("string") ? "---" : 0;

    const buildSvg = (): string => {
      const nativeTitleAlignment = this.nativeTitles.get(act.id);
      if (!simConnectClient.connected) {
        return renderIndicatorKeySvg({
          label,
          isOn: false,
          onColor,
          offColor,
          subtext: "NO SIM",
          nativeTitleAlignment,
        });
      }
      const formatted = formatSimValue(latestVal, {
        valueLabels,
        suffix,
        decimals: s.decimals ?? preset?.decimals,
        isBool: varType === "bool",
      });

      if (feedbackMode === "readout") {
        return renderReadoutKeySvg({
          label,
          value: formatted.text,
          accentColor: onColor,
          nativeTitleAlignment,
        });
      }

      const numVal = typeof latestVal === "number" ? latestVal : Number.parseFloat(latestVal);
      const isOn = Number.isFinite(numVal) ? numVal >= threshold : !formatted.isOffLabel;
      const subtext = valueLabels ? formatted.text : undefined;
      return renderIndicatorKeySvg({
        label,
        isOn,
        onColor,
        offColor,
        subtext,
        nativeTitleAlignment,
      });
    };

    const sendSvg = (svg: string): void => {
      void act.setImage(svg);
    };

    this.rerenderFns.set(act.id, () => scheduler.schedule(buildSvg, sendSvg, true));
    scheduler.schedule(buildSvg, sendSvg, true);

    const unsub = simConnectClient.subscribeSimVar(
      {
        name: varName,
        unit: varType.startsWith("string") ? "" : varUnit,
        valueType: varType,
        epsilon: preset?.feedbackVar?.epsilon ?? (varType === "float64" ? 0.1 : 0),
      },
      (val) => {
        latestVal = val;
        scheduler.schedule(buildSvg, sendSvg);
      }
    );
    this.unsubscribers.set(act.id, unsub);
  }
}
