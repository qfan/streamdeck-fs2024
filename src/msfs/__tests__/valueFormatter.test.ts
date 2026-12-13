import { describe, expect, it } from "vitest";
import { formatSimValue } from "../../ui/valueFormatter.js";

describe("valueFormatter", () => {
  it("formats booleans, custom labels, decimals, and strings", () => {
    expect(formatSimValue(1, { isBool: true })).toEqual({ text: "ON", isOffLabel: false });
    expect(formatSimValue(0, { isBool: true })).toEqual({ text: "OFF", isOffLabel: true });
    expect(formatSimValue(0, { valueLabels: "UP, DOWN" })).toEqual({
      text: "UP",
      isOffLabel: true,
    });
    expect(formatSimValue(1, { valueLabels: "UP, DOWN" })).toEqual({
      text: "DOWN",
      isOffLabel: false,
    });
    expect(formatSimValue(29.921, { decimals: 2 })).toEqual({
      text: "29.92",
      isOffLabel: false,
    });
    expect(formatSimValue(250, { suffix: " KT" })).toEqual({
      text: "250 KT",
      isOffLabel: false,
    });
    expect(formatSimValue("  NAV  ")).toEqual({
      text: "NAV",
      isOffLabel: false,
    });
  });
});
