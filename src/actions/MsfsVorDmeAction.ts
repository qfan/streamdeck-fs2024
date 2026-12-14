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
import { formatHeading3, formatNavFreqMHz } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { DialAccelerator } from "../ui/dialAccelerator.js";
import { renderVorDmeKeySvg, renderVorDmeStripSvg } from "../ui/instrumentRenderer.js";
import { PressHandler } from "../ui/pressHandler.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

export type NavReceiverMode = "NAV1" | "NAV2" | "ADF";
export type VorDmePressAction = "cycle_nav" | "toggle_sub" | "swap_nav" | "none";

export type MsfsVorDmeSettings = {
  navSource?: NavReceiverMode;
  navIndex?: 1 | 2;
  subMetric?: "obs" | "speed";
  shortPressAction?: VorDmePressAction;
  longPressAction?: VorDmePressAction;
  disableTouchTap?: boolean;
};

interface ActiveInstance {
  action: Action<MsfsVorDmeSettings>;
  settings: MsfsVorDmeSettings;
}

const NAV_CYCLE_ORDER: NavReceiverMode[] = ["NAV1", "NAV2", "ADF"];

function resolveNavSource(s: MsfsVorDmeSettings): NavReceiverMode {
  if (s.navSource === "NAV1" || s.navSource === "NAV2" || s.navSource === "ADF") {
    return s.navSource;
  }
  return s.navIndex === 2 ? "NAV2" : "NAV1";
}

function formatToFrom(raw: number): "TO" | "FROM" | "---" {
  const code = Math.round(raw);
  if (code === 1) return "TO";
  if (code === 2) return "FROM";
  return "---";
}

function formatAdfKhz(khz: number): string {
  if (!Number.isFinite(khz) || khz <= 0) return "--- kHz";
  const roundedHalf = Math.round(khz * 10) / 10;
  const val = Math.abs(roundedHalf % 1) > 0.05 ? roundedHalf.toFixed(1) : String(Math.round(roundedHalf));
  return `${val} kHz`;
}

@action({ UUID: "ca.qfan.msfs2024.vordme" })
export class MsfsVorDmeAction extends SingletonAction<MsfsVorDmeSettings> {
  private readonly instances = new Map<string, ActiveInstance>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly accel = new DialAccelerator({ maxGain: 6 });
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

  override async onWillAppear(ev: WillAppearEvent<MsfsVorDmeSettings>): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<MsfsVorDmeSettings>
  ): Promise<void> {
    this.instances.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
    await this.configure(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<MsfsVorDmeSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.accel.reset(ev.action.id);
    this.press.cleanup(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent<MsfsVorDmeSettings>): void {
    const longAct = ev.payload.settings.longPressAction ?? "toggle_sub";
    this.press.onDown(ev.action.id, () => {
      void this.runPressAction(ev.action, ev.payload.settings, longAct);
    });
  }

  override onKeyUp(ev: KeyUpEvent<MsfsVorDmeSettings>): void {
    const shortAct = ev.payload.settings.shortPressAction ?? "cycle_nav";
    this.press.onUp(ev.action.id, () => {
      void this.runPressAction(ev.action, ev.payload.settings, shortAct);
    });
  }

  override onDialDown(ev: DialDownEvent<MsfsVorDmeSettings>): void {
    const longAct = ev.payload.settings.longPressAction ?? "toggle_sub";
    this.press.onDown(ev.action.id, () => {
      void this.runPressAction(ev.action, ev.payload.settings, longAct);
    });
  }

  override onDialUp(ev: DialUpEvent<MsfsVorDmeSettings>): void {
    const shortAct = ev.payload.settings.shortPressAction ?? "cycle_nav";
    this.press.onUp(ev.action.id, () => {
      void this.runPressAction(ev.action, ev.payload.settings, shortAct);
    });
  }

  override async onTouchTap(ev: TouchTapEvent<MsfsVorDmeSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    const actType = ev.payload.hold
      ? ev.payload.settings.longPressAction ?? "toggle_sub"
      : ev.payload.settings.shortPressAction ?? "cycle_nav";
    await this.runPressAction(ev.action, ev.payload.settings, actType);
  }

  override onDialRotate(ev: DialRotateEvent<MsfsVorDmeSettings>): void {
    const ticks = ev.payload.ticks;
    if (ticks === 0) return;

    this.press.cancel(ev.action.id);

    const navSource = resolveNavSource(ev.payload.settings);
    const eventName =
      navSource === "ADF"
        ? ticks > 0
          ? "ADF_CARD_INC"
          : "ADF_CARD_DEC"
        : navSource === "NAV2"
          ? ticks > 0
            ? "VOR2_OBI_INC"
            : "VOR2_OBI_DEC"
          : ticks > 0
            ? "VOR1_OBI_INC"
            : "VOR1_OBI_DEC";
    const steps = ev.payload.pressed
      ? Math.min(25, Math.abs(ticks) * 5)
      : this.accel.computeSteps(ev.action.id, ticks, { maxGain: 6 });
    const count = Math.min(25, steps);
    for (let i = 0; i < count; i++) {
      simConnectClient.sendEvent(eventName, 0);
    }
  }

  private async runPressAction(
    act: Action<MsfsVorDmeSettings>,
    s: MsfsVorDmeSettings,
    choice: VorDmePressAction
  ): Promise<void> {
    if (choice === "none") return;

    if (choice === "cycle_nav") {
      const cur = resolveNavSource(s);
      const next = NAV_CYCLE_ORDER[(NAV_CYCLE_ORDER.indexOf(cur) + 1) % NAV_CYCLE_ORDER.length] ?? "NAV1";
      const updated: MsfsVorDmeSettings = {
        ...s,
        navSource: next,
        navIndex: next === "NAV2" ? 2 : 1,
      };
      this.instances.set(act.id, { action: act, settings: updated });
      await act.setSettings(updated);
      await this.configure(act, updated);
      return;
    }

    if (choice === "toggle_sub") {
      const nextSub: "obs" | "speed" = (s.subMetric ?? "obs") === "obs" ? "speed" : "obs";
      const updated = { ...s, subMetric: nextSub };
      this.instances.set(act.id, { action: act, settings: updated });
      await act.setSettings(updated);
      await this.configure(act, updated);
      return;
    }

    const navSource = resolveNavSource(s);
    const swapEvent =
      navSource === "ADF"
        ? "ADF1_RADIO_SWAP"
        : navSource === "NAV2"
          ? "NAV2_RADIO_SWAP"
          : "NAV1_RADIO_SWAP";
    simConnectClient.sendEvent(swapEvent, 0);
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
    act: Action<MsfsVorDmeSettings>,
    s: MsfsVorDmeSettings
  ): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const navSource = resolveNavSource(s);
    const subMetric: "obs" | "speed" = s.subMetric === "speed" ? "speed" : "obs";

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    if (navSource === "ADF") {
      await this.configureAdf(act, gen, subMetric, scheduler);
      return;
    }

    const navIndex: 1 | 2 = navSource === "NAV2" ? 2 : 1;
    let ident = simConnectClient.readString(`NAV IDENT:${navIndex}`, "string64") ?? "";
    let freqMHz = simConnectClient.readNumber(`NAV ACTIVE FREQUENCY:${navIndex}`, "MHz") ?? 0;
    let hasNav = (simConnectClient.readNumber(`NAV HAS NAV:${navIndex}`, "Bool", "bool") ?? 0) >= 1;
    let hasDme = (simConnectClient.readNumber(`NAV HAS DME:${navIndex}`, "Bool", "bool") ?? 0) >= 1;
    let dmeNm = simConnectClient.readNumber(`NAV DME:${navIndex}`, "Nautical miles") ?? 0;
    let dmeKt = simConnectClient.readNumber(`NAV DMESPEED:${navIndex}`, "Knots") ?? 0;
    let radialDeg = simConnectClient.readNumber(`NAV RADIAL:${navIndex}`, "Degrees") ?? 0;
    let toFromRaw = simConnectClient.readNumber(`NAV TOFROM:${navIndex}`, "Enum", "int32") ?? 0;
    let obsDeg = simConnectClient.readNumber(`NAV OBS:${navIndex}`, "Degrees") ?? 0;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const validDme = hasDme && dmeNm >= 0 && dmeNm < 999;
      const toFrom = formatToFrom(toFromRaw);
      const opts = {
        sourceLabel: `VOR${navIndex}`,
        isAdf: false,
        identText: ident.trim() || "---",
        freqText: formatNavFreqMHz(freqMHz),
        primaryText: validDme ? dmeNm.toFixed(1) : "--.-",
        primaryUnit: "NM",
        hasSignal: hasNav,
        hasPrimary: validDme,
        secondaryLeftText: `R${hasNav ? formatHeading3(radialDeg) : "---"}°`,
        badgeText: toFrom,
        badgeActive: hasNav && toFrom !== "---",
        obsText: `OBS ${formatHeading3(obsDeg)}°`,
        speedText: validDme ? `${Math.round(Math.abs(dmeKt))} KT` : "--- KT",
        subMetric,
        disconnected,
      };
      if (act.isDial()) return renderVorDmeStripSvg(opts);
      if (act.isKey()) return renderVorDmeKeySvg(opts);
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
        { name: `NAV IDENT:${navIndex}`, unit: "", valueType: "string64" },
        (v) => { ident = String(v || ""); render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV ACTIVE FREQUENCY:${navIndex}`, unit: "MHz", valueType: "float64", epsilon: 0.005 },
        (v) => { freqMHz = Number(v) || 0; render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV HAS NAV:${navIndex}`, unit: "Bool", valueType: "bool" },
        (v) => { hasNav = Number(v) >= 1; render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV HAS DME:${navIndex}`, unit: "Bool", valueType: "bool" },
        (v) => { hasDme = Number(v) >= 1; render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV DME:${navIndex}`, unit: "Nautical miles", valueType: "float64", epsilon: 0.1 },
        (v) => { dmeNm = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV DMESPEED:${navIndex}`, unit: "Knots", valueType: "float64", epsilon: 1 },
        (v) => { dmeKt = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV RADIAL:${navIndex}`, unit: "Degrees", valueType: "float64", epsilon: 0.5 },
        (v) => { radialDeg = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV TOFROM:${navIndex}`, unit: "Enum", valueType: "int32" },
        (v) => { toFromRaw = Number(v) || 0; render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: `NAV OBS:${navIndex}`, unit: "Degrees", valueType: "float64", epsilon: 0.5 },
        (v) => { obsDeg = Number(v) || 0; render(); }
      ),
    ];

    if (!this.guard.isCurrent(act.id, gen)) {
      for (const u of unsubs) u();
      scheduler.dispose();
      return;
    }

    this.unsubscribers.set(act.id, unsubs);
  }

  private async configureAdf(
    act: Action<MsfsVorDmeSettings>,
    gen: number,
    subMetric: "obs" | "speed",
    scheduler: RenderScheduler
  ): Promise<void> {
    let adfIdent = simConnectClient.readString("ADF IDENT:1", "string64") ?? "";
    let adfFreqKhz = simConnectClient.readNumber("ADF ACTIVE FREQUENCY:1", "KHz") ?? 0;
    let adfSignal = simConnectClient.readNumber("ADF SIGNAL:1", "Number") ?? 0;
    let adfMagBrg = simConnectClient.readNumber("ADF RADIAL MAG:1", "Degrees") ?? 0;
    let adfCard = simConnectClient.readNumber("ADF CARD", "Degrees") ?? 0;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const hasSig = adfSignal > 0;
      // In MSFS, ADF RADIAL MAG:1 is the magnetic radial FROM the NDB station (e.g. 018° when NNE of station);
      // the magnetic bearing TO fly toward the station (ADF needle head) is its 180° reciprocal.
      const radialFrom = ((adfMagBrg % 360) + 360) % 360;
      const bearingTo = (radialFrom + 180) % 360;
      const cleanIdent = adfIdent.trim();
      const acftTitle = simConnectClient.activeAircraft.trim();
      const safeIdent =
        cleanIdent &&
        (!acftTitle ||
          (cleanIdent !== acftTitle &&
            !(cleanIdent.length > 5 && acftTitle.startsWith(cleanIdent))))
          ? cleanIdent
          : "---";
      const opts = {
        sourceLabel: "ADF1",
        isAdf: true,
        identText: safeIdent,
        freqText: formatAdfKhz(adfFreqKhz),
        primaryText: hasSig ? `${formatHeading3(bearingTo)}°` : "---°",
        primaryUnit: "TO",
        hasSignal: hasSig,
        hasPrimary: hasSig,
        secondaryLeftText: `R${hasSig ? formatHeading3(radialFrom) : "---"}°`,
        badgeText: "",
        badgeActive: false,
        obsText: `CRD ${formatHeading3(adfCard)}°`,
        speedText: hasSig ? `SIG ${Math.min(100, Math.round(adfSignal))}` : "NO SIG",
        subMetric,
        disconnected,
      };
      if (act.isDial()) return renderVorDmeStripSvg(opts);
      if (act.isKey()) return renderVorDmeKeySvg(opts);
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
        { name: "ADF IDENT:1", unit: "", valueType: "string64" },
        (v) => { adfIdent = String(v || ""); render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ADF ACTIVE FREQUENCY:1", unit: "KHz", valueType: "float64", epsilon: 0.5 },
        (v) => { adfFreqKhz = Number(v) || 0; render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ADF SIGNAL:1", unit: "Number", valueType: "float64", epsilon: 1 },
        (v) => { adfSignal = Number(v) || 0; render(true); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ADF RADIAL MAG:1", unit: "Degrees", valueType: "float64", epsilon: 0.5 },
        (v) => { adfMagBrg = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ADF CARD", unit: "Degrees", valueType: "float64", epsilon: 0.5 },
        (v) => { adfCard = Number(v) || 0; render(); }
      ),
    ];

    if (!this.guard.isCurrent(act.id, gen)) {
      for (const u of unsubs) u();
      scheduler.dispose();
      return;
    }

    this.unsubscribers.set(act.id, unsubs);
  }
}
