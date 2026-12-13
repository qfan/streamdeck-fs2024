import { describe, expect, it, vi } from "vitest";
import { buildSimVarKey, SimConnectClient } from "../SimConnectClient.js";
import type { SimVarSpec } from "../types.js";

describe("SimConnectClient", () => {
  it("normalizes SimVar keys consistently", () => {
    expect(buildSimVarKey(" airspeed indicated ", "Knots", "float64")).toBe(
      "AIRSPEED INDICATED|knots|float64"
    );
  });

  it("multiplexes subscriptions and cleans up unsubscribed listeners", () => {
    const client = new SimConnectClient();
    const spec: SimVarSpec = { name: "INDICATED ALTITUDE", unit: "Feet", valueType: "float64" };

    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const unsub1 = client.subscribeSimVar(spec, cb1);
    const unsub2 = client.subscribeSimVar(spec, cb2);

    client.injectTestSimVar(spec, 12500);
    expect(cb1).toHaveBeenCalledWith(12500);
    expect(cb2).toHaveBeenCalledWith(12500);
    expect(client.readNumber("INDICATED ALTITUDE", "Feet", "float64")).toBe(12500);

    unsub1();
    client.injectTestSimVar(spec, 13000);
    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledWith(13000);

    // New subscriber immediately receives cached value
    const cb3 = vi.fn();
    const unsub3 = client.subscribeSimVar(spec, cb3);
    expect(cb3).toHaveBeenCalledWith(13000);

    unsub2();
    unsub3();
  });

  it("emits connectionChange and aircraftChange on state updates", () => {
    const client = new SimConnectClient();
    const onConn = vi.fn();
    const onAcft = vi.fn();
    client.on("connectionChange", onConn);
    client.on("aircraftChange", onAcft);

    client.setTestState({ connected: true, activeAircraft: "Cessna Skyhawk G1000" });
    expect(onConn).toHaveBeenCalledWith(true);
    expect(onAcft).toHaveBeenCalledWith("Cessna Skyhawk G1000");
    expect(client.connected).toBe(true);
    expect(client.activeAircraft).toBe("Cessna Skyhawk G1000");
  });
});
