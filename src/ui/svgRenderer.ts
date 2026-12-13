import { themeManager } from "./theme.js";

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

function splitLines(label: string, maxCharsPerLine = 10, maxLines = 3): string[] {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word.slice(0, maxCharsPerLine);
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) {
        return lines;
      }
      current = word.slice(0, maxCharsPerLine);
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function resolveOnColor(custom?: string): string {
  return custom || themeManager.current.primary;
}

function resolveOffColor(custom?: string): string {
  return custom || themeManager.current.bg;
}

export interface IndicatorKeyOptions {
  label: string;
  isOn: boolean;
  onColor?: string;
  offColor?: string;
  subtext?: string;
}

export function renderIndicatorKeySvg(options: IndicatorKeyOptions): string {
  const t = themeManager.current;
  const onColor = resolveOnColor(options.onColor);
  const offColor = resolveOffColor(options.offColor);

  const lines = splitLines(options.label, 10, 2);
  const startY = options.subtext ? 70 : lines.length > 1 ? 74 : 86;
  const textColor = options.isOn ? t.textOn : t.textOff;

  const labelSpans = lines
    .map(
      (line, idx) =>
        `<text x="72" y="${startY + idx * 24}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="${textColor}">${escapeXml(line)}</text>`
    )
    .join("");

  const subtextEl = options.subtext
    ? `<text x="72" y="122" text-anchor="middle" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="${options.isOn ? escapeXml(onColor) : t.textOff}">${escapeXml(options.subtext.slice(0, 10))}</text>`
    : "";

  const onLayers = options.isOn
    ? `
  <rect x="6" y="6" width="132" height="132" rx="14" fill="${escapeXml(onColor)}" fill-opacity="0.16"/>
  <rect x="7" y="7" width="130" height="130" rx="13" fill="none" stroke="${escapeXml(onColor)}" stroke-width="7"/>
  <rect x="24" y="18" width="96" height="13" rx="6" fill="${escapeXml(onColor)}"/>`
    : `
  <rect x="6" y="6" width="132" height="132" rx="13" fill="none" stroke="${t.borderDim}" stroke-width="2.5"/>
  <rect x="36" y="20" width="72" height="9" rx="4" fill="${t.ledOff}"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${escapeXml(offColor)}"/>${onLayers}
  ${labelSpans}
  ${subtextEl}
</svg>`;

  return toDataUri(svg);
}

export interface ReadoutKeyOptions {
  label: string;
  value: string;
  accentColor?: string;
}

export function renderReadoutKeySvg(options: ReadoutKeyOptions): string {
  const t = themeManager.current;
  const accent = resolveOnColor(options.accentColor);
  const displayVal = (options.value || "---").trim().slice(0, 10);
  const fontSize = displayVal.length <= 5 ? 36 : displayVal.length <= 7 ? 28 : 22;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="6" y="6" width="132" height="132" rx="12" fill="none" stroke="${t.border}" stroke-width="2.5"/>
  <text x="72" y="34" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="600" fill="${t.label}">${escapeXml(options.label.slice(0, 14))}</text>
  <line x1="20" y1="46" x2="124" y2="46" stroke="${t.border}" stroke-width="1.5"/>
  <text x="72" y="96" text-anchor="middle" font-family="Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${escapeXml(accent)}">${escapeXml(displayVal)}</text>
</svg>`;

  return toDataUri(svg);
}
