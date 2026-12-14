import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type KeyDownEvent,
  type TitleParametersDidChangeEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { decodeBco16Squawk } from "../msfs/flightMath.js";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import {
  renderIndicatorKeySvg,
  resolveNativeTitleAlignment,
  type NativeTitleAlignment,
} from "../ui/svgRenderer.js";
import { themeManager } from "../ui/theme.js";

type IdentSettings = { disableTouchTap?: boolean };

function toDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function renderIdentStripSvg(identActive: boolean, squawkText: string, disconnected: boolean): string {
  const t = themeManager.current;
  if (disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="42" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">XPDR IDENT</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const badgeFill = identActive ? t.secondary : t.surface;
  const badgeStroke = identActive ? t.secondary : t.border;
  const badgeText = identActive ? t.bg : t.textOff;

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="10" y="29" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="800" fill="${t.label}">XPDR</text>
  <text x="190" y="30" text-anchor="end" font-family="Consolas, monospace" font-size="20" font-weight="700" fill="${t.primary}">${squawkText}</text>
  <line x1="8" y1="38" x2="192" y2="38" stroke="${t.border}" stroke-width="1"/>
  <rect x="14" y="48" width="172" height="40" rx="8" fill="${badgeFill}" stroke="${badgeStroke}" stroke-width="1.8"/>
  <text x="100" y="75" text-anchor="middle" font-family="Consolas, monospace" font-size="24" font-weight="900" fill="${badgeText}">IDENT</text>
</svg>`);
}

@action({ UUID: "ca.qfan.msfs2024.ident" })
export class MsfsIdentAction extends SingletonAction<IdentSettings> {
  private readonly instances = new Map<string, Action<IdentSettings>>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly rerenderFns = new Map<string, () => void>();
  private readonly nativeTitles = new Map<string, NativeTitleAlignment | undefined>();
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

  override async onWillAppear(ev: WillAppearEvent<IdentSettings>): Promise<void> {
    this.instances.set(ev.action.id, ev.action);
    await this.configure(ev.action);
  }

  override onTitleParametersDidChange(ev: TitleParametersDidChangeEvent<IdentSettings>): void {
    const next = resolveNativeTitleAlignment(
      ev.payload.title,
      ev.payload.titleParameters?.showTitle,
      ev.payload.titleParameters?.titleAlignment
    );
    if (next === this.nativeTitles.get(ev.action.id)) return;
    this.nativeTitles.set(ev.action.id, next);
    this.rerenderFns.get(ev.action.id)?.();
  }

  override onWillDisappear(ev: WillDisappearEvent<IdentSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.nativeTitles.delete(ev.action.id);
    this.cleanup(ev.action.id);
  }

  override onKeyDown(_ev: KeyDownEvent<IdentSettings>): void {
    simConnectClient.sendEvent("XPNDR_IDENT_TOGGLE", 0);
  }

  override onDialDown(_ev: DialDownEvent<IdentSettings>): void {
    simConnectClient.sendEvent("XPNDR_IDENT_TOGGLE", 0);
  }

  override onTouchTap(ev: TouchTapEvent<IdentSettings>): void {
    if (ev.payload.settings.disableTouchTap !== false) return;
    simConnectClient.sendEvent("XPNDR_IDENT_TOGGLE", 0);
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

  private async configure(act: Action<IdentSettings>): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let identActive =
      (simConnectClient.readNumber("TRANSPONDER IDENT:1", "Bool", "bool") ?? 0) >= 1;
    let codeRaw = simConnectClient.readNumber("TRANSPONDER CODE:1", "Bco16", "int32") ?? 0x1200;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const squawkText = decodeBco16Squawk(codeRaw);
      if (act.isDial()) {
        return renderIdentStripSvg(identActive, squawkText, disconnected);
      }
      if (act.isKey()) {
        return renderIndicatorKeySvg({
          label: "IDENT",
          isOn: !disconnected && identActive,
          onColor: themeManager.current.secondary,
          subtext: disconnected ? "NO SIM" : identActive ? "ACTIVE" : squawkText,
          nativeTitleAlignment: this.nativeTitles.get(act.id),
        });
      }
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

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        { name: "TRANSPONDER IDENT:1", unit: "Bool", valueType: "bool" },
        (val) => {
          identActive = Number(val) >= 1;
          render(true);
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "TRANSPONDER CODE:1", unit: "Bco16", valueType: "int32" },
        (val) => {
          codeRaw = Number(val) || 0;
          render(true);
        }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
