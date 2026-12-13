import {
  action,
  SingletonAction,
  type Action,
  type DialDownEvent,
  type DialRotateEvent,
  type KeyDownEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { themeManager, type CockpitTheme } from "../ui/theme.js";

function toDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function renderThemeIcon(t: CockpitTheme, cx: number, cy: number): string {
  if (t.id === "day-cyan") {
    return `<circle cx="${cx}" cy="${cy}" r="9" fill="${t.secondary}"/>
    <g stroke="${t.secondary}" stroke-width="2.5" stroke-linecap="round">
      <line x1="${cx}" y1="${cy - 16}" x2="${cx}" y2="${cy - 13}"/>
      <line x1="${cx}" y1="${cy + 13}" x2="${cx}" y2="${cy + 16}"/>
      <line x1="${cx - 16}" y1="${cy}" x2="${cx - 13}" y2="${cy}"/>
      <line x1="${cx + 13}" y1="${cy}" x2="${cx + 16}" y2="${cy}"/>
      <line x1="${cx - 11}" y1="${cy - 11}" x2="${cx - 9}" y2="${cy - 9}"/>
      <line x1="${cx + 9}" y1="${cy + 9}" x2="${cx + 11}" y2="${cy + 11}"/>
      <line x1="${cx + 11}" y1="${cy - 11}" x2="${cx + 9}" y2="${cy - 9}"/>
      <line x1="${cx - 9}" y1="${cy + 9}" x2="${cx - 11}" y2="${cy + 11}"/>
    </g>`;
  }
  return `<path d="M${cx + 5},${cy - 12} A12,12 0 1,0 ${cx + 5},${cy + 12} A9,9 0 1,1 ${cx + 5},${cy - 12} Z" fill="${t.primary}"/>`;
}

function renderThemeKeySvg(t: CockpitTheme): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="6" y="6" width="132" height="132" rx="12" fill="none" stroke="${t.primary}" stroke-width="3"/>
  <text x="72" y="34" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">THEME</text>
  ${renderThemeIcon(t, 72, 68)}
  <text x="72" y="118" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOn}">${t.shortLabel}</text>
</svg>`;
  return toDataUri(svg);
}

function renderThemeStripSvg(t: CockpitTheme): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="10" y="30" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">THEME</text>
  <line x1="10" y1="38" x2="190" y2="38" stroke="${t.border}" stroke-width="1"/>
  ${renderThemeIcon(t, 36, 66)}
  <text x="190" y="75" text-anchor="end" font-family="Consolas, monospace" font-size="28" font-weight="700" fill="${t.primary}">${t.shortLabel}</text>
</svg>`;
  return toDataUri(svg);
}

type ThemeSettings = { theme?: string; disableTouchTap?: boolean };

@action({ UUID: "ca.qfan.msfs2024.theme" })
export class MsfsThemeAction extends SingletonAction<ThemeSettings> {
  private readonly instances = new Map<string, Action<ThemeSettings>>();

  constructor() {
    super();
    themeManager.on("change", () => {
      for (const act of this.instances.values()) {
        void this.render(act);
      }
    });
  }

  override async onWillAppear(ev: WillAppearEvent<ThemeSettings>): Promise<void> {
    this.instances.set(ev.action.id, ev.action);
    if (ev.action.isDial()) {
      await ev.action.setFeedbackLayout("layouts/canvas.json");
    }
    await this.render(ev.action);
  }

  override onWillDisappear(ev: WillDisappearEvent<ThemeSettings>): void {
    this.instances.delete(ev.action.id);
  }

  override async onKeyDown(_ev: KeyDownEvent<ThemeSettings>): Promise<void> {
    await themeManager.cycle(1);
  }

  override async onDialDown(_ev: DialDownEvent<ThemeSettings>): Promise<void> {
    await themeManager.cycle(1);
  }

  override async onTouchTap(ev: TouchTapEvent<ThemeSettings>): Promise<void> {
    if (ev.payload.settings.disableTouchTap !== false) return;
    await themeManager.cycle(1);
  }

  override async onDialRotate(ev: DialRotateEvent<ThemeSettings>): Promise<void> {
    if (ev.payload.ticks !== 0) {
      await themeManager.cycle(ev.payload.ticks > 0 ? 1 : -1);
    }
  }

  private async render(act: Action<ThemeSettings>): Promise<void> {
    const t = themeManager.current;
    if (act.isDial()) {
      await act.setFeedback({ canvas: renderThemeStripSvg(t) });
    } else if (act.isKey()) {
      await act.setImage(renderThemeKeySvg(t));
    }
  }
}
