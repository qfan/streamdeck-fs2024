import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { buildSimVarKey, SimConnectClient } from "../SimConnectClient.js";
import type { SimVarSpec } from "../types.js";

const mockHandles: Array<{
  addToDataDefinition: ReturnType<typeof vi.fn>;
  requestDataOnSimObject: ReturnType<typeof vi.fn>;
  clearDataDefinition: ReturnType<typeof vi.fn>;
}> = [];

vi.mock("node-simconnect", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node-simconnect")>();
  return {
    ...actual,
    open: vi.fn(async () => {
      const handle = Object.assign(new EventEmitter(), {
        addToDataDefinition: vi.fn(),
        requestDataOnSimObject: vi.fn(),
        clearDataDefinition: vi.fn(),
        subscribeToSystemEvent: vi.fn(),
        enumerateInputEvents: vi.fn(),
        close: vi.fn(),
      });
      mockHandles.push(handle);
      return {
        handle,
        recvOpen: {
          applicationName: "KittyHawk",
          applicationVersionMajor: 12,
          applicationVersionMinor: 0,
        },
      };
    }),
  };
});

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

  it("re-registers an active SimVar with a smaller epsilon when a tighter subscriber joins", async () => {
    mockHandles.length = 0;
    const client = new SimConnectClient();
    client.start();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const handle = mockHandles[0];
    expect(handle).toBeDefined();

    // First subscriber requests a coarse 200-ft epsilon
    const unsubCoarse = client.subscribeSimVar(
      { name: "INDICATED ALTITUDE", unit: "Feet", valueType: "float64", epsilon: 200 },
      vi.fn()
    );
    expect(handle.addToDataDefinition).toHaveBeenCalledWith(
      expect.any(Number),
      "INDICATED ALTITUDE",
      "Feet",
      expect.any(Number),
      200,
      0
    );

    const addCallsBefore = handle.addToDataDefinition.mock.calls.length;
    const clearCallsBefore = handle.clearDataDefinition.mock.calls.length;

    // Second subscriber needs 1-ft precision -> must clear & re-register with epsilon 1
    const unsubTight = client.subscribeSimVar(
      { name: "INDICATED ALTITUDE", unit: "Feet", valueType: "float64", epsilon: 1 },
      vi.fn()
    );
    expect(handle.clearDataDefinition).toHaveBeenCalledTimes(clearCallsBefore + 1);
    expect(handle.addToDataDefinition).toHaveBeenCalledTimes(addCallsBefore + 1);
    expect(handle.addToDataDefinition).toHaveBeenLastCalledWith(
      expect.any(Number),
      "INDICATED ALTITUDE",
      "Feet",
      expect.any(Number),
      1,
      0
    );

    // Later coarse subscriber must not loosen epsilon back to 200
    const unsubCoarse2 = client.subscribeSimVar(
      { name: "INDICATED ALTITUDE", unit: "Feet", valueType: "float64", epsilon: 200 },
      vi.fn()
    );
    expect(handle.addToDataDefinition).toHaveBeenCalledTimes(addCallsBefore + 1);

    unsubCoarse();
    unsubTight();
    unsubCoarse2();
    client.stop();
  });
});
