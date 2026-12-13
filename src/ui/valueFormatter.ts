export function parseValueLabels(raw?: string): string[] | null {
  if (!raw || !raw.trim()) return null;
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts : null;
}

export interface FormatSimValueOptions {
  valueLabels?: string;
  suffix?: string;
  decimals?: number;
  isBool?: boolean;
}

export interface FormattedSimValue {
  text: string;
  isOffLabel: boolean;
}

const OFF_LABEL_RE = /^(OFF|SAFE|NONE|STBY|UP|REL|CLOSED|CLOSE|INHIBIT)$/i;

export function formatSimValue(
  val: number | string,
  opts: FormatSimValueOptions = {}
): FormattedSimValue {
  if (typeof val === "string") {
    const trimmed = val.trim();
    return {
      text: trimmed || "---",
      isOffLabel: !trimmed || OFF_LABEL_RE.test(trimmed),
    };
  }

  const labels = parseValueLabels(opts.valueLabels);
  const rounded = Math.round(val);
  if (labels && rounded >= 0 && rounded < labels.length) {
    const text = labels[rounded]!;
    return {
      text,
      isOffLabel: OFF_LABEL_RE.test(text),
    };
  }

  if (opts.isBool) {
    const on = val >= 0.5;
    return {
      text: on ? "ON" : "OFF",
      isOffLabel: !on,
    };
  }

  const numStr =
    typeof opts.decimals === "number" ? val.toFixed(opts.decimals) : String(Math.round(val));
  return {
    text: `${numStr}${opts.suffix ?? ""}`,
    isOffLabel: Math.abs(val) < 1e-6,
  };
}
