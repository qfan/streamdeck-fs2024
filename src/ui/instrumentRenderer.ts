import type { TrendDirection } from "../msfs/flightMath.js";
import { themeManager } from "./theme.js";

function resolveAccent(custom?: string): string {
  return custom || themeManager.current.primary;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function renderTrendGlyph(trend: TrendDirection, cx: number, cy: number): string {
  const t = themeManager.current;
  if (trend === "up") {
    return `<polygon points="${cx},${cy - 13} ${cx + 10},${cy + 6} ${cx - 10},${cy + 6}" fill="${t.trendUp}"/>`;
  }
  if (trend === "down") {
    return `<polygon points="${cx},${cy + 13} ${cx + 10},${cy - 6} ${cx - 10},${cy - 6}" fill="${t.trendDown}"/>`;
  }
  return `<rect x="${cx - 8}" y="${cy - 2.5}" width="16" height="5" rx="2.5" fill="${t.trendSteady}"/>`;
}

function renderMachTspans(machText: string, machValue: number | undefined, normalColor: string): string {
  const m = machText.match(/^(M)(.*)$/);
  if (!m) {
    return escapeXml(machText);
  }
  const rest = escapeXml(m[2]);
  const val = machValue ?? 0;
  const warn = val > 0.8;
  const superBold = val > 0.9;
  const mColor = warn ? "#ff5733" : normalColor;
  const mWeight = superBold
    ? ' font-weight="900" stroke="#ff5733" stroke-width="0.9"'
    : ' font-weight="400"';
  return `<tspan fill="${mColor}"${mWeight}>M</tspan><tspan fill="${normalColor}" font-weight="700">${rest}</tspan>`;
}

function renderSplitLastTwoDigits(text: string, fontSize: number, split: boolean): string {
  if (!split) {
    return escapeXml(text);
  }
  const match = text.match(/^(.+?)(\d{2})$/);
  if (!match) {
    return escapeXml(text);
  }
  const smallSize = Math.round(fontSize * 0.67);
  return `${escapeXml(match[1])}<tspan font-size="${smallSize}">${escapeXml(match[2])}</tspan>`;
}

export interface AirspeedDisplayOptions {
  speedText: string;
  speedLabel: string; // "IAS" | "TAS" | "GS"
  unitLabel: string; // "KTS" | "KM/H"
  machText: string;
  machValue?: number;
  trend: TrendDirection;
  stallWarn?: boolean;
  overspeedWarn?: boolean;
  disconnected?: boolean;
  accentColor?: string;
}

export function renderAirspeedStripSvg(opt: AirspeedDisplayOptions): string {
  const t = themeManager.current;
  const accent = opt.disconnected ? t.textOff : escapeXml(resolveAccent(opt.accentColor));
  const speed = escapeXml(opt.speedText || "---");
  const fontSize = speed.length <= 3 ? 46 : speed.length === 4 ? 42 : 34;
  const shortUnit = opt.unitLabel === "KM/H" ? "KMH" : "KTS";
  const headerLeft = `${escapeXml(opt.speedLabel)} ${escapeXml(shortUnit)}`;
  const headerRight = opt.disconnected
    ? `<text x="192" y="34" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.textOff}">NO SIM</text>`
    : `<text x="192" y="35" text-anchor="end" font-family="Consolas, monospace" font-size="24">${renderMachTspans(opt.machText, opt.machValue, t.secondary)}</text>`;

  const warnText = opt.stallWarn ? "STALL" : opt.overspeedWarn ? "OVSPD" : "";
  const warnBadge = warnText
    ? `<rect x="8" y="47" width="54" height="22" rx="4" fill="#ff5733"/><text x="35" y="63" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="800" fill="#ffffff">${warnText}</text>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="34" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">${headerLeft}</text>
  ${headerRight}
  <line x1="8" y1="40" x2="192" y2="40" stroke="${t.border}" stroke-width="1"/>
  ${warnBadge}
  <text x="164" y="78" text-anchor="end" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${accent}">${speed}</text>
  ${renderTrendGlyph(opt.trend, 181, 62)}
</svg>`;
  return toDataUri(svg);
}

export function renderAirspeedKeySvg(opt: AirspeedDisplayOptions): string {
  const t = themeManager.current;
  const accent = opt.disconnected ? t.textOff : escapeXml(resolveAccent(opt.accentColor));
  const speed = escapeXml(opt.speedText || "---");
  const fontSize = speed.length <= 3 ? 42 : 34;
  const machContent = opt.disconnected
    ? `<tspan fill="${t.textOff}" font-weight="700">NO SIM</tspan>`
    : renderMachTspans(opt.machText, opt.machValue, t.secondary);

  const warnText = opt.stallWarn ? "STALL" : opt.overspeedWarn ? "OVERSPEED" : "";
  const warnBar = warnText
    ? `<rect x="10" y="118" width="124" height="16" rx="4" fill="#ff5733"/><text x="72" y="130" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="800" fill="#ffffff">${warnText}</text>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="40" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">${escapeXml(opt.speedLabel)} ${escapeXml(opt.unitLabel)}</text>
  <text x="110" y="80" text-anchor="end" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${accent}">${speed}</text>
  ${renderTrendGlyph(opt.trend, 126, 65)}
  <text x="72" y="109" text-anchor="middle" font-family="Consolas, monospace" font-size="22">${machContent}</text>
  ${warnBar}
</svg>`;
  return toDataUri(svg);
}

export interface AltitudeDisplayOptions {
  altText: string;
  unitLabel?: string;
  baroText?: string;
  apAltHold?: boolean;
  trend: TrendDirection;
  lowAltFlash?: boolean;
  disconnected?: boolean;
  accentColor?: string;
}

export function renderAltitudeStripSvg(opt: AltitudeDisplayOptions): string {
  const t = themeManager.current;
  const accent = opt.disconnected ? t.textOff : escapeXml(resolveAccent(opt.accentColor));
  const rawAlt = opt.altText || "---";
  const unit = escapeXml(opt.unitLabel || "FT");
  const isFeet = (opt.unitLabel || "FT") === "FT";
  const fontSize =
    rawAlt.length <= 4 ? 46 : rawAlt.length === 5 ? 42 : rawAlt.length === 6 ? 38 : 32;
  const altContent = opt.disconnected
    ? escapeXml(rawAlt)
    : renderSplitLastTwoDigits(rawAlt, fontSize, isFeet);

  const baroEl = opt.disconnected
    ? `<text x="192" y="34" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.textOff}">NO SIM</text>`
    : opt.baroText
      ? `<text x="192" y="35" text-anchor="end" font-family="Consolas, monospace" font-size="24" font-weight="700" fill="${t.secondary}">${escapeXml(opt.baroText)}</text>`
      : `<text x="192" y="34" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.textOff}">${unit}</text>`;

  const apBadge =
    opt.apAltHold && !opt.disconnected
      ? `<rect x="8" y="47" width="38" height="20" rx="4" fill="${t.primary}" fill-opacity="0.22" stroke="${t.primary}" stroke-width="1.5"/><text x="27" y="61" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="${t.primary}">ALT</text>`
      : "";

  const warnBar = opt.lowAltFlash
    ? `<rect x="4" y="85" width="192" height="13" rx="3" fill="#ff5733"/>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="34" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">ALT ${unit}</text>
  ${baroEl}
  <line x1="8" y1="40" x2="192" y2="40" stroke="${t.border}" stroke-width="1"/>
  ${apBadge}
  <text x="164" y="78" text-anchor="end" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${accent}">${altContent}</text>
  ${renderTrendGlyph(opt.trend, 181, 62)}
  ${warnBar}
</svg>`;
  return toDataUri(svg);
}

export function renderAltitudeKeySvg(opt: AltitudeDisplayOptions): string {
  const t = themeManager.current;
  const accent = opt.disconnected ? t.textOff : escapeXml(resolveAccent(opt.accentColor));
  const rawAlt = opt.altText || "---";
  const unit = escapeXml(opt.unitLabel || "FT");
  const isFeet = (opt.unitLabel || "FT") === "FT";
  const fontSize = rawAlt.length <= 5 ? 36 : 30;
  const altContent = opt.disconnected
    ? escapeXml(rawAlt)
    : renderSplitLastTwoDigits(rawAlt, fontSize, isFeet);

  const sub = opt.disconnected
    ? "NO SIM"
    : opt.baroText
      ? escapeXml(opt.baroText)
      : unit === "M"
        ? "METERS"
        : "FEET";
  const subColor = opt.disconnected ? t.textOff : t.secondary;

  const apBadge =
    opt.apAltHold && !opt.disconnected
      ? `<rect x="12" y="18" width="32" height="16" rx="3" fill="${t.primary}" fill-opacity="0.2" stroke="${t.primary}" stroke-width="1.2"/><text x="28" y="30" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10" font-weight="700" fill="${t.primary}">ALT</text>`
      : "";

  const warnBar = opt.lowAltFlash
    ? `<rect x="10" y="122" width="124" height="14" rx="4" fill="#ff5733"/>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  ${apBadge}
  <text x="72" y="42" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">ALT ${unit}</text>
  <text x="110" y="79" text-anchor="end" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${accent}">${altContent}</text>
  ${renderTrendGlyph(opt.trend, 126, 67)}
  <text x="72" y="109" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${subColor}">${sub}</text>
  ${warnBar}
</svg>`;
  return toDataUri(svg);
}

// --- Shared Small SVG Primitives ---

function renderPill(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  active: boolean,
  activeBg: string,
  fontSize = 13,
  selected = false
): string {
  const t = themeManager.current;
  const fill = active ? activeBg : t.surface;
  const stroke = active ? activeBg : t.border;
  const fg = active ? t.bg : t.textOff;
  const textY = Math.round(y + h * 0.7);
  const selectedStroke = active && activeBg === t.secondary ? t.label : t.secondary;
  const selectedRing = selected
    ? `\n  <rect x="${x - 1.5}" y="${y - 1.5}" width="${w + 3}" height="${h + 3}" rx="5" fill="none" stroke="${selectedStroke}" stroke-width="1.5" stroke-dasharray="2.5 2"/>`
    : "";
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>
  <text x="${x + w / 2}" y="${textY}" text-anchor="middle" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${fg}">${escapeXml(text)}</text>${selectedRing}`;
}

// --- Heading ---

export interface HeadingDisplayOptions {
  headingDeg: number;
  headingText: string;
  modeLabel: string; // "HDG MAG" | "HDG TRUE"
  bugDeg?: number;
  bugText?: string;
  apHdgActive?: boolean;
  disconnected?: boolean;
  accentColor?: string;
}

function renderCompassRing(
  cx: number,
  cy: number,
  r: number,
  headingDeg: number,
  bugDeg: number | undefined,
  digits: string,
  fontSize: number,
  accent: string
): string {
  const t = themeManager.current;
  const angle = ((headingDeg % 360) + 360) % 360;
  const textY = Math.round(cy + fontSize * 0.35);
  const bugEl =
    typeof bugDeg === "number"
      ? `<g transform="rotate(${(((bugDeg - angle) % 360) + 360) % 360} ${cx} ${cy})">
    <polygon points="${cx},${cy - r + 2} ${cx + 5},${cy - r - 6} ${cx - 5},${cy - r - 6}" fill="${t.primary}"/>
  </g>`
      : "";
  return `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="${t.surface}" stroke="${t.borderDim}" stroke-width="2.5"/>
  <line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy - r + 5}" stroke="${t.label}" stroke-width="2"/>
  <line x1="${cx}" y1="${cy + r}" x2="${cx}" y2="${cy + r - 5}" stroke="${t.trendSteady}" stroke-width="1.5"/>
  <line x1="${cx - r}" y1="${cy}" x2="${cx - r + 5}" y2="${cy}" stroke="${t.trendSteady}" stroke-width="1.5"/>
  <line x1="${cx + r}" y1="${cy}" x2="${cx + r - 5}" y2="${cy}" stroke="${t.trendSteady}" stroke-width="1.5"/>
  <g transform="rotate(${angle} ${cx} ${cy})">
    <polygon points="${cx},${cy - r - 1} ${cx + 7},${cy - r - 11} ${cx - 7},${cy - r - 11}" fill="${t.secondary}"/>
  </g>
  ${bugEl}
  <text x="${cx}" y="${textY}" text-anchor="middle" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${accent}">${digits}</text>`;
}

export function renderHeadingStripSvg(opt: HeadingDisplayOptions): string {
  const t = themeManager.current;
  const accent = opt.disconnected ? t.textOff : escapeXml(resolveAccent(opt.accentColor));
  const digits = opt.disconnected ? "---" : escapeXml(opt.headingText.replace(/°$/, ""));
  const refBadge = opt.modeLabel.includes("TRUE") ? "T" : "M";

  const bugEl = opt.disconnected
    ? `<text x="150" y="76" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="${t.textOff}">NO SIM</text>`
    : opt.bugText
      ? `<text x="150" y="76" font-family="Consolas, monospace" font-size="16" font-weight="700" fill="${t.secondary}">${escapeXml(opt.bugText)}</text>`
      : "";

  const apBadge =
    opt.apHdgActive && !opt.disconnected
      ? renderPill(8, 56, 40, 20, "HDG", true, t.primary, 12)
      : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="48" y="34" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">HDG</text>
  <text x="150" y="34" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${t.label}">${refBadge}</text>
  ${apBadge}
  ${renderCompassRing(100, 50, 34, opt.headingDeg, opt.disconnected ? undefined : opt.bugDeg, digits, 32, accent)}
  ${bugEl}
</svg>`;
  return toDataUri(svg);
}

export function renderHeadingKeySvg(opt: HeadingDisplayOptions): string {
  const t = themeManager.current;
  const accent = opt.disconnected ? t.textOff : escapeXml(resolveAccent(opt.accentColor));
  const digits = opt.disconnected ? "---" : escapeXml(opt.headingText.replace(/°$/, ""));
  const refBadge = opt.modeLabel.includes("TRUE") ? "T" : "M";
  const bottomBadge = opt.disconnected
    ? `<text x="72" y="133" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="${t.textOff}">NO SIM</text>`
    : opt.bugText
      ? `<text x="72" y="133" text-anchor="middle" font-family="Consolas, monospace" font-size="14" font-weight="700" fill="${t.secondary}">BUG ${escapeXml(opt.bugText)}</text>`
      : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${opt.apHdgActive && !opt.disconnected ? t.primary : t.border}" stroke-width="2"/>
  <text x="12" y="26" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">HDG</text>
  <text x="132" y="26" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">${refBadge}</text>
  ${renderCompassRing(72, 70, 41, opt.headingDeg, opt.disconnected ? undefined : opt.bugDeg, digits, 34, accent)}
  ${bottomBadge}
</svg>`;
  return toDataUri(svg);
}

// --- Attitude (ADI) ---

export interface AdiDisplayOptions {
  /** Aircraft pitch in degrees (+ nose up, - nose down) */
  pitchDeg: number;
  /** Aircraft bank in degrees (+ right wing down, - left wing down) */
  bankDeg: number;
  /** Normalized slip ball: -1 (left) .. +1 (right) */
  slipNorm: number;
  /** Optional ILS/FD vertical needle (-1 left .. +1 right) */
  locNorm?: number | null;
  /** Optional ILS/FD horizontal needle (-1 down .. +1 up) */
  gsNorm?: number | null;
  style?: "western" | "russian";
  theme?: "wireframe" | "filled";
  warnLabel?: string;
  warnFlashOn?: boolean;
  disconnected?: boolean;
}

function renderAdiHorizonGroup(
  cx: number,
  cy: number,
  pitchDeg: number,
  bankDeg: number,
  pxPer10Deg: number,
  style: "western" | "russian",
  theme: "wireframe" | "filled"
): string {
  const clampedPitch = Math.max(-85, Math.min(85, pitchDeg));
  const pitchOffsetY = (clampedPitch / 10) * pxPer10Deg;
  const horizonRotation = style === "russian" ? 0 : -bankDeg;

  const t = themeManager.current;
  const isWireframe = theme === "wireframe";
  const lineColor = isWireframe ? t.primary : "#e2e8f0";
  const horizonColor = isWireframe ? t.primary : "#ffffff";

  const pitchLines: string[] = [];
  for (const deg of [-30, -20, -10, 10, 20, 30]) {
    const y = cy - (deg / 10) * pxPer10Deg;
    const halfW = Math.abs(deg) === 10 ? 26 : 16;
    const innerGap = isWireframe ? 8 : 0;
    const dash = deg < 0 ? ' stroke-dasharray="5,4"' : "";
    const tickDir = deg > 0 ? 4 : -4;

    if (isWireframe) {
      pitchLines.push(
        `<path d="M${cx - halfW},${(y + tickDir).toFixed(1)} L${cx - halfW},${y.toFixed(1)} L${cx - innerGap},${y.toFixed(1)} M${cx + innerGap},${y.toFixed(1)} L${cx + halfW},${y.toFixed(1)} L${cx + halfW},${(y + tickDir).toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="2" stroke-opacity="${deg < 0 ? "0.75" : "0.95"}"${dash}/>`
      );
    } else {
      pitchLines.push(
        `<line x1="${cx - halfW}" y1="${y.toFixed(1)}" x2="${cx + halfW}" y2="${y.toFixed(1)}" stroke="${lineColor}" stroke-width="2"${dash}/>`
      );
    }
  }

  const skyGround = isWireframe
    ? ""
    : `
    <rect x="${cx - 220}" y="${cy - 260}" width="440" height="260" fill="#1d4ed8"/>
    <rect x="${cx - 220}" y="${cy}" width="440" height="260" fill="#5c3a1e"/>`;

  return `
  <g transform="rotate(${horizonRotation.toFixed(1)} ${cx} ${cy}) translate(0 ${pitchOffsetY.toFixed(1)})">${skyGround}
    <line x1="${cx - 220}" y1="${cy}" x2="${cx + 220}" y2="${cy}" stroke="${horizonColor}" stroke-width="${isWireframe ? "2.5" : "3"}"/>
    ${pitchLines.join("\n    ")}
  </g>`;
}

function renderAdiAircraftSymbol(
  cx: number,
  cy: number,
  bankDeg: number,
  style: "western" | "russian"
): string {
  const wingColor = themeManager.current.secondary;
  if (style === "russian") {
    const path = `M${cx - 34},${cy} L${cx - 14},${cy} L${cx - 7},${cy + 8} L${cx},${cy - 2} L${cx + 7},${cy + 8} L${cx + 14},${cy} L${cx + 34},${cy} M${cx},${cy - 2} L${cx},${cy - 11}`;
    return `
  <g transform="rotate(${bankDeg.toFixed(1)} ${cx} ${cy})">
    <path d="${path}" fill="none" stroke="#000000" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${path}" fill="none" stroke="${wingColor}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
  }

  return `
  <path d="M${cx - 34},${cy} L${cx - 11},${cy} L${cx - 11},${cy + 7} M${cx + 34},${cy} L${cx + 11},${cy} L${cx + 11},${cy + 7}" fill="none" stroke="#000000" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M${cx - 34},${cy} L${cx - 11},${cy} L${cx - 11},${cy + 7} M${cx + 34},${cy} L${cx + 11},${cy} L${cx + 11},${cy + 7}" fill="none" stroke="${wingColor}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="${cx}" cy="${cy}" r="3.5" fill="${wingColor}" stroke="#000000" stroke-width="1.5"/>`;
}

function renderFlightDirectorNeedles(
  cx: number,
  cy: number,
  maxDeflectX: number,
  maxDeflectY: number,
  barHalfLen: number,
  locNorm?: number | null,
  gsNorm?: number | null
): string {
  const parts: string[] = [];
  if (typeof locNorm === "number") {
    const x = cx + Math.max(-1, Math.min(1, locNorm)) * maxDeflectX;
    parts.push(
      `<line x1="${x.toFixed(1)}" y1="${cy - barHalfLen}" x2="${x.toFixed(1)}" y2="${cy + barHalfLen}" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>`,
      `<line x1="${x.toFixed(1)}" y1="${cy - barHalfLen}" x2="${x.toFixed(1)}" y2="${cy + barHalfLen}" stroke="#e879f9" stroke-width="2.5" stroke-linecap="round"/>`
    );
  }
  if (typeof gsNorm === "number") {
    const y = cy - Math.max(-1, Math.min(1, gsNorm)) * maxDeflectY;
    parts.push(
      `<line x1="${cx - barHalfLen}" y1="${y.toFixed(1)}" x2="${cx + barHalfLen}" y2="${y.toFixed(1)}" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>`,
      `<line x1="${cx - barHalfLen}" y1="${y.toFixed(1)}" x2="${cx + barHalfLen}" y2="${y.toFixed(1)}" stroke="#e879f9" stroke-width="2.5" stroke-linecap="round"/>`
    );
  }
  return parts.join("\n    ");
}

export function renderAdiStripSvg(opt: AdiDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">ATTITUDE</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const cx = 100;
  const cy = 47;
  const slipX = cx + Math.max(-1, Math.min(1, opt.slipNorm)) * 22;

  let bottomOverlay = `
  <rect x="68" y="83" width="64" height="11" rx="5.5" fill="#0b0f17" fill-opacity="0.8" stroke="#475569" stroke-width="1"/>
  <line x1="94" y1="83" x2="94" y2="94" stroke="#64748b" stroke-width="1"/>
  <line x1="106" y1="83" x2="106" y2="94" stroke="#64748b" stroke-width="1"/>
  <circle cx="${slipX.toFixed(1)}" cy="88.5" r="4" fill="#e2e8f0"/>`;

  if (opt.warnLabel) {
    bottomOverlay = opt.warnFlashOn
      ? `<rect x="6" y="75" width="188" height="21" rx="4" fill="#ff5733"/>
  <text x="100" y="91" text-anchor="middle" font-family="Consolas, monospace" font-size="16" font-weight="800" fill="#ffffff">${escapeXml(opt.warnLabel)}</text>`
      : "";
  }

  const style = opt.style ?? "western";
  const theme = opt.theme ?? "wireframe";
  const borderColor = theme === "wireframe" ? t.border : t.borderDim;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <defs>
    <clipPath id="adiClip"><rect x="6" y="6" width="188" height="88" rx="10"/></clipPath>
  </defs>
  <rect width="200" height="100" fill="${t.bg}"/>
  <g clip-path="url(#adiClip)">
    ${renderAdiHorizonGroup(cx, cy, opt.pitchDeg, opt.bankDeg, 14, style, theme)}
    ${renderFlightDirectorNeedles(cx, cy, 46, 28, 30, opt.locNorm, opt.gsNorm)}
    ${renderAdiAircraftSymbol(cx, cy, opt.bankDeg, style)}
    <polygon points="${cx},8 ${cx - 5},16 ${cx + 5},16" fill="${t.label}" fill-opacity="0.9"/>
  </g>
  <rect x="6" y="6" width="188" height="88" rx="10" fill="none" stroke="${borderColor}" stroke-width="2"/>
  ${bottomOverlay}
</svg>`;
  return toDataUri(svg);
}

export function renderAdiKeySvg(opt: AdiDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="60" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${t.label}">ADI</text>
  <text x="72" y="94" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const cx = 72;
  const cy = 68;
  const slipX = cx + Math.max(-1, Math.min(1, opt.slipNorm)) * 22;

  let bottomOverlay = `
  <rect x="40" y="122" width="64" height="12" rx="6" fill="#0b0f17" fill-opacity="0.85" stroke="#475569" stroke-width="1"/>
  <line x1="66" y1="122" x2="66" y2="134" stroke="#64748b" stroke-width="1"/>
  <line x1="78" y1="122" x2="78" y2="134" stroke="#64748b" stroke-width="1"/>
  <circle cx="${slipX.toFixed(1)}" cy="128" r="4.2" fill="#e2e8f0"/>`;

  if (opt.warnLabel) {
    bottomOverlay = opt.warnFlashOn
      ? `<rect x="10" y="114" width="124" height="22" rx="5" fill="#ff5733"/>
  <text x="72" y="131" text-anchor="middle" font-family="Consolas, monospace" font-size="16" font-weight="800" fill="#ffffff">${escapeXml(opt.warnLabel)}</text>`
      : "";
  }

  const style = opt.style ?? "western";
  const theme = opt.theme ?? "wireframe";
  const borderColor = theme === "wireframe" ? t.border : t.borderDim;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs>
    <clipPath id="adiKeyClip"><circle cx="${cx}" cy="${cy}" r="56"/></clipPath>
  </defs>
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <g clip-path="url(#adiKeyClip)">
    ${renderAdiHorizonGroup(cx, cy, opt.pitchDeg, opt.bankDeg, 16, style, theme)}
    ${renderFlightDirectorNeedles(cx, cy, 34, 34, 34, opt.locNorm, opt.gsNorm)}
    ${renderAdiAircraftSymbol(cx, cy, opt.bankDeg, style)}
    <polygon points="${cx},14 ${cx - 5},22 ${cx + 5},22" fill="${t.label}" fill-opacity="0.9"/>
  </g>
  <circle cx="${cx}" cy="${cy}" r="56" fill="none" stroke="${borderColor}" stroke-width="2.5"/>
  ${bottomOverlay}
</svg>`;
  return toDataUri(svg);
}

// --- Autopilot ---

export type AutopilotTarget = "ALT" | "VS" | "HDG" | "SPD";

export interface AutopilotDisplayOptions {
  apMaster: boolean;
  fdActive: boolean;
  hdgActive: boolean;
  navActive: boolean;
  aprActive: boolean;
  altActive: boolean;
  vsActive: boolean;
  flcActive: boolean;
  activeTarget: AutopilotTarget;
  targetText: string;
  disconnected?: boolean;
}

export function renderAutopilotStripSvg(opt: AutopilotDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="42" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">AUTOPILOT</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const apFill = opt.apMaster ? t.primary : t.surface;
  const apText = opt.apMaster ? t.bg : t.textOff;
  const apStroke = opt.apMaster ? t.primary : t.border;
  const fdFill = opt.fdActive ? t.secondary : t.surface;
  const fdText = opt.fdActive ? t.bg : t.textOff;

  const targetVal = escapeXml(opt.targetText || "---");
  const targetSize = targetVal.length <= 6 ? 26 : 21;

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <rect x="8" y="10" width="44" height="26" rx="5" fill="${apFill}" stroke="${apStroke}" stroke-width="1.4"/>
  <text x="30" y="29" text-anchor="middle" font-family="Consolas, monospace" font-size="16" font-weight="900" fill="${apText}">AP</text>
  <rect x="56" y="10" width="32" height="26" rx="5" fill="${fdFill}" stroke="${opt.fdActive ? t.secondary : t.border}" stroke-width="1.1"/>
  <text x="72" y="28" text-anchor="middle" font-family="Consolas, monospace" font-size="13" font-weight="800" fill="${fdText}">FD</text>
  <text x="192" y="29" text-anchor="end" font-family="Consolas, monospace" font-size="${targetSize}" font-weight="700" fill="${t.primary}">${targetVal}</text>
  <text x="192" y="42" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="10" font-weight="700" fill="${t.secondary}">SEL ${opt.activeTarget}</text>
  <line x1="8" y1="47" x2="192" y2="47" stroke="${t.border}" stroke-width="1"/>
  ${renderPill(8, 55, 28, 30, "HDG", opt.hdgActive, opt.activeTarget === "HDG" ? t.secondary : t.primary, 11, opt.activeTarget === "HDG")}
  ${renderPill(39, 55, 28, 30, "NAV", opt.navActive, t.primary, 11)}
  ${renderPill(70, 55, 28, 30, "APR", opt.aprActive, t.secondary, 11)}
  ${renderPill(101, 55, 28, 30, "ALT", opt.altActive, opt.activeTarget === "ALT" ? t.secondary : t.primary, 11, opt.activeTarget === "ALT")}
  ${renderPill(132, 55, 28, 30, "VS", opt.vsActive, opt.activeTarget === "VS" ? t.secondary : t.primary, 11, opt.activeTarget === "VS")}
  ${renderPill(163, 55, 29, 30, "FLC", opt.flcActive, opt.activeTarget === "SPD" ? t.secondary : t.primary, 11, opt.activeTarget === "SPD")}
</svg>`);
}

export function renderAutopilotKeySvg(opt: AutopilotDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="58" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">AUTOPILOT</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const apFill = opt.apMaster ? t.primary : t.surface;
  const apText = opt.apMaster ? t.bg : t.textOff;

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${opt.apMaster ? t.primary : t.border}" stroke-width="2.5"/>
  <rect x="14" y="14" width="66" height="30" rx="6" fill="${apFill}" stroke="${opt.apMaster ? t.primary : t.border}" stroke-width="1.3"/>
  <text x="47" y="35" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="900" fill="${apText}">AP ${opt.apMaster ? "ON" : "OFF"}</text>
  ${renderPill(86, 14, 44, 30, "FD", opt.fdActive, t.secondary, 14)}
  <text x="72" y="64" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="${t.secondary}">${opt.activeTarget} ${escapeXml(opt.targetText)}</text>
  ${renderPill(14, 76, 36, 22, "HDG", opt.hdgActive, t.primary, 12, opt.activeTarget === "HDG")}
  ${renderPill(54, 76, 36, 22, "NAV", opt.navActive, t.primary, 12)}
  ${renderPill(94, 76, 36, 22, "APR", opt.aprActive, t.secondary, 12)}
  ${renderPill(14, 104, 36, 22, "ALT", opt.altActive, t.primary, 12, opt.activeTarget === "ALT")}
  ${renderPill(54, 104, 36, 22, "VS", opt.vsActive, t.primary, 12, opt.activeTarget === "VS")}
  ${renderPill(94, 104, 36, 22, "FLC", opt.flcActive, t.primary, 12, opt.activeTarget === "SPD")}
</svg>`);
}

// --- Comms / Nav / Transponder ---

export interface CommsDisplayOptions {
  radioLabel: string; // "COM 1" | "COM 2" | "NAV 1" | "NAV 2" | "XPDR"
  activeText: string;
  standbyText?: string;
  /** True when STBY was recently tuned or knob is held down (makes STBY larger than ACTIVE) */
  stbyFocus?: boolean;
  /** Which portion of STBY to highlight while knob is held down */
  highlightPart?: "mhz" | "khz";
  /** XPDR active cursor: 0..3 = squawk digits, 4 = mode selector */
  xpdrCursor?: 0 | 1 | 2 | 3 | 4;
  /** XPDR mode text ("OFF" | "STBY" | "TEST" | "ON" | "ALT" | "GND") */
  xpdrModeLabel?: string;
  /** True when TRANSPONDER IDENT is active */
  xpdrIdent?: boolean;
  disconnected?: boolean;
}

function renderXpdrDigits(
  code: string,
  cursor: 0 | 1 | 2 | 3 | 4,
  cx: number,
  y: number,
  fontSize: number,
  anchor: "end" | "middle"
): string {
  const t = themeManager.current;
  const digits = code.padStart(4, "-").slice(-4).split("");
  const step = Math.round(fontSize * 0.72);
  const startX = anchor === "end" ? cx - step * 3.5 : cx - step * 1.5;

  return digits
    .map((ch, idx) => {
      const x = Math.round(startX + idx * step);
      const selected = idx === cursor;
      const fill = selected ? t.secondary : t.primary;
      const box = selected
        ? `<rect x="${x - Math.round(step * 0.45)}" y="${y - fontSize + 5}" width="${Math.round(step * 0.9)}" height="${fontSize + 4}" rx="5" fill="${t.secondary}" fill-opacity="0.16" stroke="${t.secondary}" stroke-width="1.6"/>`
        : "";
      return `${box}<text x="${x}" y="${y}" text-anchor="middle" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${fill}">${escapeXml(ch)}</text>`;
    })
    .join("");
}

function renderXpdrModeBadge(
  x: number,
  y: number,
  w: number,
  h: number,
  modeLabel: string,
  focused: boolean
): string {
  const t = themeManager.current;
  const isActiveMode = modeLabel === "ON" || modeLabel === "ALT" || modeLabel === "GND";
  const textFill = focused
    ? t.secondary
    : isActiveMode
      ? t.primary
      : modeLabel === "OFF"
        ? t.textOff
        : t.label;
  const rectFill = focused ? t.secondary : t.surface;
  const rectOpacity = focused ? ' fill-opacity="0.16"' : "";
  const stroke = focused ? t.secondary : t.border;
  const strokeW = focused ? "1.6" : "1";
  const textY = Math.round(y + h * 0.72);
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${rectFill}"${rectOpacity} stroke="${stroke}" stroke-width="${strokeW}"/>
  <text x="${x + w / 2}" y="${textY}" text-anchor="middle" font-family="Consolas, monospace" font-size="14" font-weight="800" fill="${textFill}">${escapeXml(modeLabel)}</text>`;
}

function renderComNavHighlightedFreq(
  freq: string,
  highlightPart: "mhz" | "khz" | undefined,
  x: number,
  y: number,
  fontSize: number,
  anchor: "end" | "middle"
): string {
  const t = themeManager.current;
  const dotIdx = freq.indexOf(".");
  if (!highlightPart || dotIdx <= 0) {
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${t.secondary}">${escapeXml(freq)}</text>`;
  }

  const whole = escapeXml(freq.slice(0, dotIdx));
  const frac = escapeXml(freq.slice(dotIdx + 1));
  const charW = fontSize * 0.55;
  const totalLen = freq.length;
  const rightEdge = anchor === "end" ? x : x + (totalLen * charW) / 2;

  const underlineX =
    highlightPart === "mhz"
      ? rightEdge - totalLen * charW
      : rightEdge - frac.length * charW;
  const underlineW =
    highlightPart === "mhz" ? whole.length * charW : frac.length * charW;

  const wholeEl =
    highlightPart === "mhz"
      ? `<tspan fill="${t.textOn}" font-weight="900">${whole}</tspan>`
      : `<tspan fill="${t.secondary}" fill-opacity="0.5">${whole}</tspan>`;
  const dotEl = `<tspan fill="${t.secondary}" fill-opacity="0.5">.</tspan>`;
  const fracEl =
    highlightPart === "khz"
      ? `<tspan fill="${t.textOn}" font-weight="900">${frac}</tspan>`
      : `<tspan fill="${t.secondary}" fill-opacity="0.5">${frac}</tspan>`;

  return `<rect x="${underlineX.toFixed(1)}" y="${y + 4}" width="${underlineW.toFixed(1)}" height="3.5" rx="1.5" fill="${t.textOn}"/>
  <text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700">${wholeEl}${dotEl}${fracEl}</text>`;
}

export function renderCommsStripSvg(opt: CommsDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="42" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">${escapeXml(opt.radioLabel)}</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  // XPDR mode
  if (typeof opt.xpdrCursor === "number") {
    const identPill = opt.xpdrIdent
      ? renderPill(134, 9, 58, 22, "IDENT", true, t.secondary, 13)
      : "";
    const modeLabel = opt.xpdrModeLabel || "ALT";
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="10" y="29" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="${t.textOn}">${escapeXml(opt.radioLabel)}</text>
  ${identPill}
  <line x1="8" y1="36" x2="192" y2="36" stroke="${t.border}" stroke-width="1"/>
  ${renderXpdrDigits(opt.activeText || "----", opt.xpdrCursor, 188, 68, 34, "end")}
  ${renderXpdrModeBadge(10, 73, 66, 21, modeLabel, opt.xpdrCursor === 4)}
  <text x="190" y="88" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="${t.label}">SQUAWK</text>
</svg>`);
  }

  const active = escapeXml(opt.activeText || "---");
  const stby = opt.standbyText || "---";

  // STBY-focused layout: compact Active on top row, large Standby below
  if (opt.stbyFocus) {
    const stbySize = stby.length <= 6 ? 38 : 34;
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="26" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="800" fill="${t.label}">${escapeXml(opt.radioLabel)}</text>
  <text x="192" y="27" text-anchor="end" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.primary}">${active}</text>
  <line x1="8" y1="35" x2="192" y2="35" stroke="${t.border}" stroke-width="1"/>
  <text x="8" y="75" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="${t.secondary}">STBY</text>
  ${renderComNavHighlightedFreq(stby, opt.highlightPart, 192, 79, stbySize, "end")}
</svg>`);
  }

  // Calm layout: large Active frequency, compact Standby at bottom
  const activeSize = active.length <= 6 ? 40 : 36;
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="23" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="800" fill="${t.textOn}">${escapeXml(opt.radioLabel)}</text>
  <text x="192" y="59" text-anchor="end" font-family="Consolas, monospace" font-size="${activeSize}" font-weight="700" fill="${t.primary}">${active}</text>
  <line x1="8" y1="67" x2="192" y2="67" stroke="${t.border}" stroke-width="1"/>
  <text x="8" y="88" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="${t.label}">STBY</text>
  <text x="192" y="89" text-anchor="end" font-family="Consolas, monospace" font-size="21" font-weight="700" fill="${t.secondary}">${escapeXml(stby)}</text>
</svg>`);
}

export function renderCommsKeySvg(opt: CommsDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="58" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">${escapeXml(opt.radioLabel)}</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  // XPDR mode
  if (typeof opt.xpdrCursor === "number") {
    const modeLabel = opt.xpdrModeLabel || "ALT";
    const identBadge = opt.xpdrIdent
      ? renderPill(86, 102, 44, 24, "ID", true, t.secondary, 13)
      : "";
    const modeX = opt.xpdrIdent ? 14 : 39;
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${opt.xpdrIdent ? t.secondary : t.border}" stroke-width="2"/>
  <text x="72" y="34" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="800" fill="${t.textOn}">${escapeXml(opt.radioLabel)}</text>
  ${renderXpdrDigits(opt.activeText || "----", opt.xpdrCursor, 72, 78, 34, "middle")}
  ${renderXpdrModeBadge(modeX, 102, 66, 24, modeLabel, opt.xpdrCursor === 4)}
  ${identBadge}
</svg>`);
  }

  const active = escapeXml(opt.activeText || "---");
  const stby = opt.standbyText || "---";

  if (opt.stbyFocus) {
    const stbySize = stby.length <= 6 ? 32 : 28;
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.secondary}" stroke-width="2"/>
  <text x="72" y="28" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="800" fill="${t.label}">${escapeXml(opt.radioLabel)}</text>
  <text x="72" y="54" text-anchor="middle" font-family="Consolas, monospace" font-size="21" font-weight="700" fill="${t.primary}">${active}</text>
  <text x="72" y="75" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="${t.secondary}">STBY</text>
  ${renderComNavHighlightedFreq(stby, opt.highlightPart, 72, 109, stbySize, "middle")}
</svg>`);
  }

  const activeSize = active.length <= 6 ? 34 : 29;
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="32" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="800" fill="${t.textOn}">${escapeXml(opt.radioLabel)}</text>
  <text x="72" y="74" text-anchor="middle" font-family="Consolas, monospace" font-size="${activeSize}" font-weight="700" fill="${t.primary}">${active}</text>
  <text x="72" y="112" text-anchor="middle" font-family="Consolas, monospace" font-size="19" font-weight="700" fill="${t.secondary}">${escapeXml(stby)}</text>
</svg>`);
}

// --- Engine ---

export interface EngineDisplayOptions {
  dual: boolean;
  metricLabel: string; // "N1" | "TRQ" | "RPM"
  leftText: string;
  rightText?: string;
  leftPercent: number;
  rightPercent?: number;
  disconnected?: boolean;
}

export function renderEngineStripSvg(opt: EngineDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">ENGINE</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const bar = (label: string, text: string, pct: number, y: number): string => {
    const clamped = Math.max(0, Math.min(105, Math.round(pct)));
    const w = Math.round((Math.min(100, clamped) / 100) * 102);
    const fill = clamped >= 98 ? t.secondary : t.primary;
    return `
  <text x="8" y="${y + 15}" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">${label}</text>
  <rect x="28" y="${y + 2}" width="102" height="16" rx="4" fill="${t.surface}" stroke="${t.border}" stroke-width="1"/>
  <rect x="28" y="${y + 2}" width="${w}" height="16" rx="4" fill="${fill}"/>
  <text x="192" y="${y + 16}" text-anchor="end" font-family="Consolas, monospace" font-size="19" font-weight="700" fill="${fill}">${escapeXml(text)}</text>`;
  };

  const rows = opt.dual
    ? `${bar("1", opt.leftText, opt.leftPercent, 36)}${bar("2", opt.rightText ?? opt.leftText, opt.rightPercent ?? opt.leftPercent, 64)}`
    : `${bar("E", opt.leftText, opt.leftPercent, 50)}`;

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="24" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">ENGINE ${escapeXml(opt.metricLabel)}</text>
  <line x1="8" y1="30" x2="192" y2="30" stroke="${t.border}" stroke-width="1"/>
  ${rows}
</svg>`);
}

export function renderEngineKeySvg(opt: EngineDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="60" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${t.label}">ENGINE</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const pL = Math.max(0, Math.min(100, Math.round(opt.leftPercent)));
  const pR = Math.max(0, Math.min(100, Math.round(opt.rightPercent ?? opt.leftPercent)));
  const cL = pL >= 98 ? t.secondary : t.primary;
  const cR = pR >= 98 ? t.secondary : t.primary;

  if (!opt.dual) {
    const h = Math.round((pL / 100) * 62);
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="30" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">${escapeXml(opt.metricLabel)}</text>
  <rect x="52" y="40" width="40" height="62" rx="6" fill="${t.surface}" stroke="${t.border}" stroke-width="1.5"/>
  <rect x="52" y="${102 - h}" width="40" height="${h}" rx="6" fill="${cL}"/>
  <text x="72" y="129" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${cL}">${escapeXml(opt.leftText)}</text>
</svg>`);
  }

  const hL = Math.round((pL / 100) * 60);
  const hR = Math.round((pR / 100) * 60);
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="28" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">${escapeXml(opt.metricLabel)} 1 / 2</text>
  <rect x="24" y="38" width="38" height="60" rx="5" fill="${t.surface}" stroke="${t.border}" stroke-width="1.5"/>
  <rect x="24" y="${98 - hL}" width="38" height="${hL}" rx="5" fill="${cL}"/>
  <rect x="82" y="38" width="38" height="60" rx="5" fill="${t.surface}" stroke="${t.border}" stroke-width="1.5"/>
  <rect x="82" y="${98 - hR}" width="38" height="${hR}" rx="5" fill="${cR}"/>
  <text x="43" y="126" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="${cL}">${escapeXml(opt.leftText)}</text>
  <text x="101" y="126" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="${cR}">${escapeXml(opt.rightText ?? opt.leftText)}</text>
</svg>`);
}

// --- Fuel ---

export interface FuelDisplayOptions {
  totalText: string;
  unitLabel: string; // "LBS" | "KG" | "GAL"
  secondaryLabel: string; // "FF" | "END"
  secondaryText: string;
  lowFuelFlash?: boolean;
  disconnected?: boolean;
}

export function renderFuelStripSvg(opt: FuelDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">FUEL ${escapeXml(opt.unitLabel)}</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const rawTotal = opt.totalText || "---";
  const hasWarnBar = Boolean(opt.lowFuelFlash);
  const fontSize = hasWarnBar
    ? rawTotal.length <= 5 ? 38 : rawTotal.length === 6 ? 34 : 30
    : rawTotal.length <= 5 ? 44 : rawTotal.length === 6 ? 39 : 34;
  const totalY = hasWarnBar ? 71 : 77;
  const totalContent = renderSplitLastTwoDigits(
    rawTotal,
    fontSize,
    opt.unitLabel === "LBS" || opt.unitLabel === "KG"
  );
  const warnBar = opt.lowFuelFlash
    ? `<rect x="6" y="76" width="188" height="18" rx="4" fill="#ff5733"/>
  <text x="100" y="90" text-anchor="middle" font-family="Consolas, monospace" font-size="13" font-weight="800" fill="#ffffff">LOW FUEL</text>`
    : "";

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="30" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">FUEL ${escapeXml(opt.unitLabel)}</text>
  <text x="192" y="31" text-anchor="end" font-family="Consolas, monospace" font-size="20" font-weight="700" fill="${t.secondary}">${escapeXml(opt.secondaryLabel)} ${escapeXml(opt.secondaryText)}</text>
  <line x1="8" y1="37" x2="192" y2="37" stroke="${t.border}" stroke-width="1"/>
  <text x="192" y="${totalY}" text-anchor="end" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${t.primary}">${totalContent}</text>
  ${warnBar}
</svg>`);
}

export function renderFuelKeySvg(opt: FuelDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="60" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${t.label}">FUEL</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const rawTotal = opt.totalText || "---";
  const fontSize = rawTotal.length <= 5 ? 36 : 30;
  const totalContent = renderSplitLastTwoDigits(
    rawTotal,
    fontSize,
    opt.unitLabel === "LBS" || opt.unitLabel === "KG"
  );
  const warnBar = opt.lowFuelFlash
    ? `<rect x="10" y="118" width="124" height="18" rx="4" fill="#ff5733"/>
  <text x="72" y="132" text-anchor="middle" font-family="Consolas, monospace" font-size="13" font-weight="800" fill="#ffffff">LOW FUEL</text>`
    : "";

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="38" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="${t.label}">FUEL ${escapeXml(opt.unitLabel)}</text>
  <text x="72" y="76" text-anchor="middle" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${t.primary}">${totalContent}</text>
  <text x="72" y="106" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="${t.secondary}">${escapeXml(opt.secondaryLabel)} ${escapeXml(opt.secondaryText)}</text>
  ${warnBar}
</svg>`);
}

// --- Landing Config ---

export interface ConfigDisplayOptions {
  gearNose: boolean;
  gearLeft: boolean;
  gearRight: boolean;
  fixedGear?: boolean;
  flapsPercent: number;
  spoilersPercent: number;
  parkingBrake: boolean;
  disconnected?: boolean;
}

function renderGearDot(x: number, y: number, down: boolean, label: string): string {
  const t = themeManager.current;
  const fill = down ? t.primary : t.surface;
  const stroke = down ? t.textOn : t.borderDim;
  const txt = down ? t.bg : t.textOff;
  return `<rect x="${x - 14}" y="${y - 12}" width="28" height="24" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
  <text x="${x}" y="${y + 5}" text-anchor="middle" font-family="Consolas, monospace" font-size="14" font-weight="700" fill="${txt}">${label}</text>`;
}

export function renderConfigStripSvg(opt: ConfigDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">CONFIG</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const flapsPct = Math.max(0, Math.min(100, Math.round(opt.flapsPercent)));
  const splrPct = Math.max(0, Math.min(100, Math.round(opt.spoilersPercent)));
  const flapsText = flapsPct > 2 ? `FLP ${flapsPct}%` : "FLP UP";
  const splrText = splrPct > 2 ? `SPL ${splrPct}%` : "SPL IN";

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  ${renderGearDot(46, 30, opt.gearNose, "N")}
  ${renderGearDot(24, 66, opt.gearLeft, "L")}
  ${renderGearDot(68, 66, opt.gearRight, "R")}
  <line x1="94" y1="14" x2="94" y2="86" stroke="${t.border}" stroke-width="1.5"/>
  ${renderPill(104, 14, 86, 22, flapsText, flapsPct > 2, t.secondary)}
  ${renderPill(104, 41, 86, 22, splrText, splrPct > 2, t.secondary)}
  ${renderPill(104, 68, 86, 22, opt.parkingBrake ? "BRK SET" : "BRK REL", opt.parkingBrake, "#ff5733")}
</svg>`);
}

export function renderConfigKeySvg(opt: ConfigDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="60" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${t.label}">CONFIG</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const flapsPct = Math.max(0, Math.min(100, Math.round(opt.flapsPercent)));
  const splrPct = Math.max(0, Math.min(100, Math.round(opt.spoilersPercent)));

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  ${renderGearDot(72, 30, opt.gearNose, "N")}
  ${renderGearDot(40, 62, opt.gearLeft, "L")}
  ${renderGearDot(104, 62, opt.gearRight, "R")}
  ${renderPill(14, 84, 54, 22, flapsPct > 2 ? `F ${flapsPct}%` : "F UP", flapsPct > 2, t.secondary)}
  ${renderPill(76, 84, 54, 22, splrPct > 2 ? `S ${splrPct}%` : "S IN", splrPct > 2, t.secondary)}
  ${renderPill(14, 110, 116, 22, opt.parkingBrake ? "PARK BRAKE" : "BRK REL", opt.parkingBrake, "#ff5733")}
</svg>`);
}

// --- Exterior Lights ---

export interface ExtLightsDisplayOptions {
  nav: boolean;
  beacon: boolean;
  strobe: boolean;
  landing: boolean;
  taxi: boolean;
  disconnected?: boolean;
}

function renderAirplaneSilhouette(
  cx: number,
  cy: number,
  scale: number,
  opt: ExtLightsDisplayOptions
): string {
  const t = themeManager.current;
  const navFill = opt.nav ? t.primary : t.surface;
  const bcnFill = opt.beacon ? "#ff5733" : t.surface;
  const stbFill = opt.strobe ? t.textOn : t.surface;
  const ldgFill = opt.landing ? t.textOn : t.surface;
  const txiFill = opt.taxi ? t.secondary : t.surface;
  const offStroke = t.borderDim;

  return `<g transform="translate(${cx} ${cy}) scale(${scale})">
    <path d="M0,-28 L4,-10 L28,2 L28,7 L4,4 L4,18 L13,24 L13,28 L0,25 L-13,28 L-13,24 L-4,18 L-4,4 L-28,7 L-28,2 L-4,-10 Z" fill="${t.surface}" stroke="${t.label}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="-5" cy="-16" r="3.2" fill="${ldgFill}" stroke="${opt.landing ? "#ffffff" : offStroke}" stroke-width="1.1"/>
    <circle cx="5" cy="-16" r="3.2" fill="${ldgFill}" stroke="${opt.landing ? "#ffffff" : offStroke}" stroke-width="1.1"/>
    <circle cx="0" cy="-26" r="3.2" fill="${txiFill}" stroke="${opt.taxi ? t.secondary : offStroke}" stroke-width="1.1"/>
    <circle cx="-28" cy="4.5" r="3.5" fill="${navFill}" stroke="${opt.nav ? t.textOn : offStroke}" stroke-width="1.1"/>
    <circle cx="28" cy="4.5" r="3.5" fill="${navFill}" stroke="${opt.nav ? t.textOn : offStroke}" stroke-width="1.1"/>
    <circle cx="0" cy="4" r="3.3" fill="${bcnFill}" stroke="${opt.beacon ? "#ff5733" : offStroke}" stroke-width="1.1"/>
    <circle cx="0" cy="24" r="3.3" fill="${stbFill}" stroke="${opt.strobe ? "#ffffff" : offStroke}" stroke-width="1.1"/>
  </g>`;
}

export function renderExtLightsStripSvg(opt: ExtLightsDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">EXT LIGHTS</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  ${renderAirplaneSilhouette(42, 50, 1.12, opt)}
  <line x1="84" y1="12" x2="84" y2="88" stroke="${t.border}" stroke-width="1.5"/>
  ${renderPill(94, 14, 46, 22, "NAV", opt.nav, t.primary)}
  ${renderPill(146, 14, 46, 22, "BCN", opt.beacon, "#ff5733")}
  ${renderPill(94, 40, 46, 22, "STB", opt.strobe, t.textOn)}
  ${renderPill(146, 40, 46, 22, "TXI", opt.taxi, t.secondary)}
  ${renderPill(94, 66, 98, 22, "LANDING", opt.landing, t.textOn)}
</svg>`);
}

export function renderExtLightsKeySvg(opt: ExtLightsDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="60" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">EXT LT</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  ${renderAirplaneSilhouette(72, 44, 1.0, opt)}
  ${renderPill(14, 82, 36, 22, "NAV", opt.nav, t.primary, 12)}
  ${renderPill(54, 82, 36, 22, "BCN", opt.beacon, "#ff5733", 12)}
  ${renderPill(94, 82, 36, 22, "STB", opt.strobe, t.textOn, 12)}
  ${renderPill(14, 110, 56, 22, "LDG", opt.landing, t.textOn, 12)}
  ${renderPill(74, 110, 56, 22, "TAXI", opt.taxi, t.secondary, 12)}
</svg>`);
}

// --- Cockpit Lights ---

export interface LightsDisplayOptions {
  busLabel: string;
  busIndex: number;
  busCount: number;
  isOn: boolean;
  disconnected?: boolean;
}

export function renderLightsStripSvg(opt: LightsDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">COCKPIT LT</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const dots = Array.from({ length: opt.busCount }, (_, i) => {
    const cx = 192 - (opt.busCount - 1 - i) * 14;
    return `<circle cx="${cx}" cy="24" r="${i === opt.busIndex ? 4.5 : 3}" fill="${i === opt.busIndex ? t.secondary : t.borderDim}"/>`;
  }).join("");

  const stateColor = opt.isOn ? t.primary : t.textOff;
  const stateText = opt.isOn ? "ON" : "OFF";

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="8" y="30" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${t.label}">${escapeXml(opt.busLabel)}</text>
  ${dots}
  <line x1="8" y1="38" x2="192" y2="38" stroke="${t.border}" stroke-width="1"/>
  <rect x="8" y="50" width="96" height="32" rx="6" fill="${opt.isOn ? t.primary : t.surface}" fill-opacity="${opt.isOn ? "0.22" : "1"}" stroke="${opt.isOn ? t.primary : t.border}" stroke-width="1.5"/>
  <text x="56" y="71" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="${stateColor}">${stateText}</text>
  <text x="192" y="72" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="600" fill="${t.label}">PRESS: TOGGLE</text>
</svg>`);
}

export function renderLightsKeySvg(opt: LightsDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="60" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">COCKPIT LT</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const stateColor = opt.isOn ? t.primary : t.textOff;
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="6" y="6" width="132" height="132" rx="12" fill="${opt.isOn ? t.primary : t.bg}" fill-opacity="${opt.isOn ? "0.14" : "1"}" stroke="${opt.isOn ? t.primary : t.border}" stroke-width="${opt.isOn ? "5" : "2"}"/>
  <text x="72" y="42" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">${escapeXml(opt.busLabel)}</text>
  <text x="72" y="88" text-anchor="middle" font-family="Consolas, monospace" font-size="36" font-weight="700" fill="${stateColor}">${opt.isOn ? "ON" : "OFF"}</text>
  <text x="72" y="120" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="600" fill="${t.secondary}">HOLD: BUS ${opt.busIndex + 1}/${opt.busCount}</text>
</svg>`);
}

// --- Airbus FCU Knob ---

export interface AirbusFcuDisplayOptions {
  knobLabel: string; // "SPD" | "HDG" | "ALT" | "V/S"
  valueText: string;
  managed: boolean;
  /** True when managed status comes from an unknown/unverified aircraft state */
  managedUnknown?: boolean;
  profileBadge: string; // "IE" | "FBW" | "FNX" | "STD"
  stepBadge?: string; // e.g. "100" | "1000" for ALT
  flashLabel?: string; // transient feedback e.g. "PUSH" | "PULL"
  hintText?: string;
  disconnected?: boolean;
}

export function renderAirbusFcuStripSvg(opt: AirbusFcuDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">FCU ${escapeXml(opt.knobLabel)}</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const val = escapeXml(opt.valueText || "---");
  const valSize = val.length <= 4 ? 32 : val.length <= 5 ? 28 : 24;
  const valColor = opt.managed ? t.secondary : t.primary;
  const modeText = opt.flashLabel
    ? escapeXml(opt.flashLabel)
    : opt.managedUnknown
      ? "FCU"
      : opt.managed
        ? "MANAGED"
        : "SELECTED";
  const modeColor = opt.flashLabel ? t.secondary : opt.managed ? t.secondary : t.primary;

  const dotSvg = opt.managed
    ? `<circle cx="179" cy="54" r="6" fill="${t.secondary}"/>`
    : `<circle cx="179" cy="54" r="5" fill="none" stroke="${t.border}" stroke-width="1.5"/>`;

  const stepPill = opt.stepBadge
    ? `<rect x="116" y="10" width="38" height="17" rx="3" fill="${t.surface}" stroke="${t.border}" stroke-width="1"/>
  <text x="135" y="22" text-anchor="middle" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="${t.label}">${escapeXml(opt.stepBadge)}</text>`
    : "";

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="10" y="23" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="${t.label}">FCU ${escapeXml(opt.knobLabel)}</text>
  ${stepPill}
  <rect x="158" y="10" width="32" height="17" rx="3" fill="${t.surface}" stroke="${t.border}" stroke-width="1"/>
  <text x="174" y="22" text-anchor="middle" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="${t.secondary}">${escapeXml(opt.profileBadge)}</text>
  <line x1="10" y1="31" x2="190" y2="31" stroke="${t.border}" stroke-width="1"/>
  <text x="164" y="64" text-anchor="end" font-family="Consolas, monospace" font-size="${valSize}" font-weight="700" fill="${valColor}">${val}</text>
  ${dotSvg}
  <text x="10" y="88" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="${modeColor}">${modeText}</text>
  <text x="190" y="88" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="10" font-weight="600" fill="${t.label}">${escapeXml(opt.hintText || "")}</text>
</svg>`);
}

export function renderAirbusFcuKeySvg(opt: AirbusFcuDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="58" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">FCU ${escapeXml(opt.knobLabel)}</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const val = escapeXml(opt.valueText || "---");
  const valSize = val.length <= 4 ? 32 : val.length <= 5 ? 27 : 22;
  const valColor = opt.managed ? t.secondary : t.primary;
  const modeText = opt.flashLabel
    ? escapeXml(opt.flashLabel)
    : opt.managedUnknown
      ? "AUTO"
      : opt.managed
        ? "MANAGED"
        : "SELECTED";
  const dotSvg = opt.managed
    ? `<circle cx="118" cy="75" r="6" fill="${t.secondary}"/>`
    : `<circle cx="118" cy="75" r="5" fill="none" stroke="${t.border}" stroke-width="1.5"/>`;

  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="6" y="6" width="132" height="132" rx="12" fill="none" stroke="${opt.managed ? t.secondary : t.border}" stroke-width="${opt.managed ? "3" : "2"}"/>
  <text x="72" y="34" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">FCU ${escapeXml(opt.knobLabel)} (${escapeXml(opt.profileBadge)})</text>
  <text x="106" y="84" text-anchor="end" font-family="Consolas, monospace" font-size="${valSize}" font-weight="700" fill="${valColor}">${val}</text>
  ${dotSvg}
  <text x="72" y="118" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="${opt.managed ? t.secondary : t.primary}">${modeText}</text>
</svg>`);
}

// --- VOR / DME / ADF ---

export interface VorDmeDisplayOptions {
  sourceLabel: string; // "VOR1" | "VOR2" | "ADF1"
  isAdf?: boolean;
  identText: string;
  freqText: string;
  primaryText: string; // DME NM ("24.5") or ADF Mag Bearing ("274°")
  primaryUnit: string; // "NM" | "MAG"
  hasSignal: boolean;
  hasPrimary: boolean;
  secondaryLeftText: string; // e.g. "R274°" or "REL 042°"
  badgeText: string; // "TO" | "FROM" | "SIG" | "---"
  badgeActive: boolean;
  obsText: string; // e.g. "OBS 270°" or "CRD 232°"
  speedText: string; // e.g. "185 KT" or "SIG 100%"
  subMetric: "obs" | "speed";
  disconnected?: boolean;
}

function clampIdentText(ident: string, hasSignal: boolean, maxLen: number): string {
  if (!hasSignal) return "---";
  const clean = (ident || "").trim();
  if (!clean) return "---";
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

export function renderVorDmeStripSvg(opt: VorDmeDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="100" y="44" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="${t.label}">${escapeXml(opt.sourceLabel)}</text>
  <text x="100" y="72" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const primaryColor = opt.hasPrimary ? t.primary : t.textOff;
  const identColor = opt.hasSignal ? t.secondary : t.textOff;
  const identDisplay = clampIdentText(opt.identText, opt.hasSignal, 10);
  const identStripSize = identDisplay.length <= 5 ? 14 : 11;
  const secLeftColor = opt.hasSignal ? t.primary : t.textOff;
  const primVal = escapeXml(opt.hasPrimary ? opt.primaryText : opt.isAdf ? "---°" : "--.-");
  const primSize = primVal.length <= 4 ? 32 : 27;

  const secLeftFontSize = opt.secondaryLeftText.length > 5 ? 14 : 18;
  const badgeSvg = opt.badgeText
    ? renderPill(154, 41, 36, 22, opt.badgeText, opt.badgeActive, t.secondary, 10)
    : "";
  const secLeftX = opt.badgeText ? 148 : 190;
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <rect width="200" height="100" fill="${t.bg}"/>
  <text x="10" y="23" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="${t.label}">${escapeXml(opt.sourceLabel)}</text>
  <text x="62" y="23" font-family="Consolas, monospace" font-size="${identStripSize}" font-weight="700" fill="${identColor}">${escapeXml(identDisplay)}</text>
  <text x="190" y="23" text-anchor="end" font-family="Consolas, monospace" font-size="13" font-weight="700" fill="${t.label}">${escapeXml(opt.freqText)}</text>
  <line x1="10" y1="30" x2="190" y2="30" stroke="${t.border}" stroke-width="1"/>
  <text x="10" y="63" font-family="Consolas, monospace" font-size="${primSize}" font-weight="700" fill="${primaryColor}">${primVal}</text>
  <text x="${14 + primVal.length * (primSize * 0.56)}" y="63" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="${t.label}">${escapeXml(opt.primaryUnit)}</text>
  <text x="${secLeftX}" y="62" text-anchor="end" font-family="Consolas, monospace" font-size="${secLeftFontSize}" font-weight="700" fill="${secLeftColor}">${escapeXml(opt.secondaryLeftText)}</text>
  ${badgeSvg}
  <text x="10" y="88" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${t.label}">${escapeXml(opt.obsText)}</text>
  <text x="190" y="88" text-anchor="end" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${opt.hasPrimary ? t.secondary : t.textOff}">${escapeXml(opt.speedText)}</text>
</svg>`);
}

export function renderVorDmeKeySvg(opt: VorDmeDisplayOptions): string {
  const t = themeManager.current;
  if (opt.disconnected) {
    return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${t.border}" stroke-width="2"/>
  <text x="72" y="58" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="700" fill="${t.label}">${escapeXml(opt.sourceLabel)}</text>
  <text x="72" y="92" text-anchor="middle" font-family="Consolas, monospace" font-size="22" font-weight="700" fill="${t.textOff}">NO SIM</text>
</svg>`);
  }

  const primVal = escapeXml(opt.hasPrimary ? opt.primaryText : opt.isAdf ? "---°" : "--.-");
  const primSize = primVal.length <= 4 ? 34 : 28;
  const primaryColor = opt.hasPrimary ? t.primary : t.textOff;
  const identColor = opt.hasSignal ? t.secondary : t.textOff;
  const identMax = opt.badgeText ? 7 : 12;
  const identDisplay = clampIdentText(opt.identText, opt.hasSignal, identMax);
  const identKeySize = identDisplay.length <= 5 ? 18 : identDisplay.length <= 8 ? 14 : 11;
  const bottomRight = opt.subMetric === "speed" ? opt.speedText : opt.obsText;

  const keyBadgeSvg = opt.badgeText
    ? renderPill(88, 37, 42, 19, opt.badgeText, opt.badgeActive, t.secondary, 11)
    : "";
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${opt.hasSignal ? t.primary : t.border}" stroke-width="2"/>
  <text x="14" y="29" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="${t.label}">${escapeXml(opt.sourceLabel)}</text>
  <text x="130" y="29" text-anchor="end" font-family="Consolas, monospace" font-size="13" font-weight="700" fill="${t.label}">${escapeXml(opt.freqText)}</text>
  <text x="14" y="52" font-family="Consolas, monospace" font-size="${identKeySize}" font-weight="800" fill="${identColor}">${escapeXml(identDisplay)}</text>
  ${keyBadgeSvg}
  <line x1="14" y1="60" x2="130" y2="60" stroke="${t.border}" stroke-width="1"/>
  <text x="102" y="94" text-anchor="end" font-family="Consolas, monospace" font-size="${primSize}" font-weight="700" fill="${primaryColor}">${primVal}</text>
  <text x="106" y="94" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="${t.label}">${escapeXml(opt.primaryUnit)}</text>
  <text x="14" y="121" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${opt.hasSignal ? t.primary : t.textOff}">${escapeXml(opt.secondaryLeftText)}</text>
  <text x="130" y="121" text-anchor="end" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${t.label}">${escapeXml(bottomRight)}</text>
</svg>`);
}
