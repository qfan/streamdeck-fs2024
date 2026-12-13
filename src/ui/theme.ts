import { EventEmitter } from "node:events";
import streamDeck from "@elgato/streamdeck";

export type CockpitThemeId = "day-cyan" | "night-amber" | "night-dim";

export interface CockpitTheme {
  id: CockpitThemeId;
  name: string;
  shortLabel: string;
  bg: string;
  surface: string;
  border: string;
  borderDim: string;
  primary: string;
  secondary: string;
  label: string;
  textOn: string;
  textOff: string;
  ledOff: string;
  trendUp: string;
  trendDown: string;
  trendSteady: string;
}

export const COCKPIT_THEMES: Record<CockpitThemeId, CockpitTheme> = {
  "day-cyan": {
    id: "day-cyan",
    name: "Daylight (Cyan)",
    shortLabel: "DAY CYAN",
    bg: "#0b0f17",
    surface: "#111827",
    border: "#1e293b",
    borderDim: "#26303f",
    primary: "#38bdf8",
    secondary: "#facc15",
    label: "#94a3b8",
    textOn: "#ffffff",
    textOff: "#64748b",
    ledOff: "#1a2230",
    trendUp: "#38bdf8",
    trendDown: "#f59e0b",
    trendSteady: "#475569",
  },
  "night-amber": {
    id: "night-amber",
    name: "Night (Amber)",
    shortLabel: "NGT AMB",
    bg: "#050608",
    surface: "#0b0d10",
    border: "#291d0a",
    borderDim: "#241909",
    primary: "#d97706",
    secondary: "#f59e0b",
    label: "#92622a",
    textOn: "#fde68a",
    textOff: "#6b4c24",
    ledOff: "#1c1408",
    trendUp: "#f59e0b",
    trendDown: "#b45309",
    trendSteady: "#452d10",
  },
  "night-dim": {
    id: "night-dim",
    name: "Night (Dim Blue)",
    shortLabel: "NGT DIM",
    bg: "#040609",
    surface: "#090e16",
    border: "#132236",
    borderDim: "#111d2e",
    primary: "#0284c7",
    secondary: "#ca8a04",
    label: "#4e6a85",
    textOn: "#bae6fd",
    textOff: "#3b5166",
    ledOff: "#0f1a29",
    trendUp: "#0284c7",
    trendDown: "#a16207",
    trendSteady: "#26384d",
  },
};

export const THEME_ORDER: CockpitThemeId[] = ["day-cyan", "night-amber", "night-dim"];

function isValidThemeId(val: unknown): val is CockpitThemeId {
  return typeof val === "string" && val in COCKPIT_THEMES;
}

class ThemeManager extends EventEmitter {
  private currentId: CockpitThemeId = "day-cyan";

  public get current(): CockpitTheme {
    return COCKPIT_THEMES[this.currentId];
  }

  public get themeId(): CockpitThemeId {
    return this.currentId;
  }

  public async init(): Promise<void> {
    try {
      const global = await streamDeck.settings.getGlobalSettings<{ themeId?: string }>();
      if (isValidThemeId(global?.themeId) && global.themeId !== this.currentId) {
        this.currentId = global.themeId;
        this.emit("change", this.current);
      }
    } catch {
      // ignore before connect or in unit tests
    }

    streamDeck.settings.onDidReceiveGlobalSettings<{ themeId?: string }>((ev) => {
      const next = ev.settings?.themeId;
      if (isValidThemeId(next) && next !== this.currentId) {
        this.currentId = next;
        this.emit("change", this.current);
      }
    });
  }

  public async setTheme(id: CockpitThemeId): Promise<void> {
    if (!isValidThemeId(id) || id === this.currentId) {
      return;
    }
    this.currentId = id;
    this.emit("change", this.current);
    try {
      const existing = await streamDeck.settings.getGlobalSettings<{ themeId?: string }>();
      await streamDeck.settings.setGlobalSettings({ ...existing, themeId: id });
    } catch {
      // ignore in offline tests
    }
  }

  public async cycle(delta = 1): Promise<CockpitTheme> {
    const idx = THEME_ORDER.indexOf(this.currentId);
    const step = delta >= 0 ? 1 : -1;
    const nextIdx = (idx + step + THEME_ORDER.length) % THEME_ORDER.length;
    await this.setTheme(THEME_ORDER[nextIdx]);
    return this.current;
  }
}

export const themeManager = new ThemeManager();
