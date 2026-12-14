import { describe, expect, it } from "vitest";
import {
  renderIndicatorKeySvg,
  renderReadoutKeySvg,
  resolveNativeTitleAlignment,
} from "../../ui/svgRenderer.js";

function decodeSvg(dataUri: string): string {
  const b64 = dataUri.slice("data:image/svg+xml;base64,".length);
  return Buffer.from(b64, "base64").toString("utf8");
}

describe("svgRenderer native title conflict avoidance", () => {
  it("resolves native title alignment only when visible and non-empty", () => {
    expect(resolveNativeTitleAlignment("", true, "middle")).toBeUndefined();
    expect(resolveNativeTitleAlignment("   ", true, "middle")).toBeUndefined();
    expect(resolveNativeTitleAlignment("a", false, "middle")).toBeUndefined();
    expect(resolveNativeTitleAlignment("a", true, "middle")).toBe("middle");
    expect(resolveNativeTitleAlignment("a", true, "top")).toBe("top");
    expect(resolveNativeTitleAlignment("a", true, "bottom")).toBe("bottom");
  });

  it("keeps centered indicator layout when no native title, and shifts when conflicting", () => {
    const normal = decodeSvg(renderIndicatorKeySvg({ label: "MSFS", isOn: false }));
    expect(normal).toContain('y="86"');

    const midConflict = decodeSvg(
      renderIndicatorKeySvg({ label: "MSFS", isOn: false, nativeTitleAlignment: "middle" })
    );
    expect(midConflict).toContain('y="120"');
    expect(midConflict).not.toContain('y="86"');

    const topConflict = decodeSvg(
      renderIndicatorKeySvg({ label: "AP MASTER", isOn: true, nativeTitleAlignment: "top" })
    );
    expect(topConflict).toContain('y="96"');

    const topConflictTwoLine = decodeSvg(
      renderIndicatorKeySvg({ label: "MASTER BATTERY", isOn: true, nativeTitleAlignment: "top" })
    );
    expect(topConflictTwoLine).toContain('y="84"');

    const botConflict = decodeSvg(
      renderIndicatorKeySvg({
        label: "IDENT",
        isOn: true,
        subtext: "ACTIVE",
        nativeTitleAlignment: "bottom",
      })
    );
    expect(botConflict).toContain('y="58"');
    expect(botConflict).toContain('y="94"');
  });

  it("shifts readout key text clear of native title when conflicting", () => {
    const normal = decodeSvg(renderReadoutKeySvg({ label: "IAS", value: "250" }));
    expect(normal).toContain('y="96"');

    const midConflict = decodeSvg(
      renderReadoutKeySvg({ label: "IAS", value: "250", nativeTitleAlignment: "middle" })
    );
    expect(midConflict).toContain('y="120"');

    const topConflict = decodeSvg(
      renderReadoutKeySvg({ label: "IAS", value: "250", nativeTitleAlignment: "top" })
    );
    expect(topConflict).toContain('y="64"');
  });
});
