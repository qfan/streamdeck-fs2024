import { describe, expect, it } from "vitest";
import { getSimCatalogCategories, getSimCatalogControl, SIM_CATALOG } from "../SimCatalog.js";

describe("SimCatalog", () => {
  it("has unique control IDs and non-empty categories", () => {
    const ids = new Set<string>();
    for (const entry of SIM_CATALOG) {
      expect(entry.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(entry.label.trim().length).toBeGreaterThan(0);
    }

    const categories = getSimCatalogCategories();
    expect(categories).toContain("Autopilot");
    expect(categories).toContain("Comms & Nav");
    expect(categories).toContain("Instruments");
  });

  it("resolves core autopilot, comms, and instrument presets", () => {
    const apMaster = getSimCatalogControl("AP_MASTER");
    expect(apMaster?.pressEvent).toBe("AP_MASTER");
    expect(apMaster?.feedbackVar?.name).toBe("AUTOPILOT MASTER");

    const com1 = getSimCatalogControl("COM1_STBY_WHOLE");
    expect(com1?.incEvent).toBe("COM_RADIO_WHOLE_INC");
    expect(com1?.decEvent).toBe("COM_RADIO_WHOLE_DEC");

    const baro = getSimCatalogControl("BARO_KNOB");
    expect(baro?.feedbackVar?.unit).toBe("inHg");

    const ident = getSimCatalogControl("XPDR_IDENT");
    expect(ident?.pressEvent).toBe("XPNDR_IDENT_TOGGLE");
    expect(ident?.feedbackVar?.name).toBe("TRANSPONDER IDENT:1");

    const dme1 = getSimCatalogControl("NAV1_DME");
    expect(dme1?.feedbackVar?.name).toBe("NAV DME:1");
    expect(dme1?.feedbackVar?.unit).toBe("Nautical miles");
    expect(dme1?.decimals).toBe(1);
  });
});
