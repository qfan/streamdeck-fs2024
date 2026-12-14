import { EventEmitter } from "node:events";
import {
  DataRequestFlag,
  EventFlag,
  open,
  Protocol,
  RawBuffer,
  SimConnectConstants,
  SimConnectDataType,
  SimConnectPeriod,
  type SimConnectConnection,
} from "node-simconnect";
import type { DiscoveredInputEvent, SimVarSpec, SimVarValueType } from "./types.js";

export type SimConnectValue = number | string;
export type SimVarCallback = (value: SimConnectValue) => void;

interface LoggerLike {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
  debug(msg: string): void;
}

interface ActiveSub {
  key: string;
  spec: SimVarSpec;
  defId: number;
  reqId: number;
  registered: boolean;
  callbacks: Set<SimVarCallback>;
}

const NOTIFICATION_PRIORITY_HIGHEST = 1;
const RECONNECT_MIN_MS = 2500;
const RECONNECT_MAX_MS = 10000;
const INPUT_EVENT_ENUM_REQ_ID = 900001;
const SYSTEM_EVENT_AIRCRAFT_LOADED = 1;
const SYSTEM_EVENT_PAUSE = 2;

export function buildSimVarKey(name: string, unit: string, valueType: SimVarValueType): string {
  return `${name.trim().toUpperCase()}|${unit.trim().toLowerCase()}|${valueType}`;
}

function toSimConnectDataType(valueType: SimVarValueType): SimConnectDataType {
  switch (valueType) {
    case "float64":
      return SimConnectDataType.FLOAT64;
    case "int32":
    case "bool":
      return SimConnectDataType.INT32;
    case "string64":
      return SimConnectDataType.STRING64;
    case "string256":
      return SimConnectDataType.STRING256;
  }
}

function isStringValueType(valueType: SimVarValueType): boolean {
  return valueType === "string64" || valueType === "string256";
}

function readBufferValue(buf: RawBuffer, valueType: SimVarValueType): SimConnectValue {
  switch (valueType) {
    case "float64":
      return buf.readFloat64();
    case "int32":
    case "bool":
      return buf.readInt32();
    case "string64":
      return buf.readString64().replace(/\0.*$/, "").trim();
    case "string256":
      return buf.readString256().replace(/\0.*$/, "").trim();
  }
}

export class SimConnectClient extends EventEmitter {
  private handle: SimConnectConnection | null = null;
  private running = false;
  private connecting = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectDelayMs = RECONNECT_MIN_MS;
  private logger: LoggerLike | null = null;

  private nextId = 100;
  private readonly subsByKey = new Map<string, ActiveSub>();
  private readonly subsByReqId = new Map<number, ActiveSub>();
  private readonly values = new Map<string, SimConnectValue>();
  private readonly eventIds = new Map<string, number>();
  private readonly inputEvents = new Map<string, { hash: bigint; type: "number" | "string" }>();
  private readonly internalUnsubs: Array<() => void> = [];

  private _connected = false;
  private _activeAircraft = "";
  private _atcModel = "";
  private _paused = false;

  public get connected(): boolean {
    return this._connected;
  }

  public get activeAircraft(): string {
    return this._activeAircraft;
  }

  public get atcModel(): string {
    return this._atcModel;
  }

  public get paused(): boolean {
    return this._paused;
  }

  public setLogger(logger: LoggerLike): void {
    this.logger = logger;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.ensureCoreSubscriptions();
    void this.tryConnect();
  }

  public stop(): void {
    this.running = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    for (const unsub of this.internalUnsubs) {
      unsub();
    }
    this.internalUnsubs.length = 0;
    this.teardownHandle(false);
  }

  public subscribeSimVar(spec: SimVarSpec, callback: SimVarCallback): () => void {
    const key = buildSimVarKey(spec.name, spec.unit, spec.valueType);
    let sub = this.subsByKey.get(key);
    if (!sub) {
      const id = this.nextId++;
      sub = {
        key,
        spec: { ...spec },
        defId: id,
        reqId: id,
        registered: false,
        callbacks: new Set(),
      };
      this.subsByKey.set(key, sub);
      this.subsByReqId.set(sub.reqId, sub);
      if (this.handle && this._connected) {
        this.registerSubOnHandle(this.handle, sub);
      }
    } else {
      const nextEpsilon = spec.epsilon ?? 0;
      const curEpsilon = sub.spec.epsilon ?? 0;
      if (nextEpsilon < curEpsilon) {
        sub.spec.epsilon = nextEpsilon;
        if (this.handle && this._connected && sub.registered) {
          this.unregisterSubOnHandle(this.handle, sub);
          this.registerSubOnHandle(this.handle, sub);
        }
      }
    }

    sub.callbacks.add(callback);

    if (this.values.has(key)) {
      callback(this.values.get(key)!);
    }

    return () => {
      const current = this.subsByKey.get(key);
      if (!current) return;
      current.callbacks.delete(callback);
      if (current.callbacks.size === 0) {
        if (this.handle && current.registered) {
          this.unregisterSubOnHandle(this.handle, current);
        }
        this.subsByKey.delete(key);
        this.subsByReqId.delete(current.reqId);
      }
    };
  }

  public readNumber(name: string, unit: string, valueType: "float64" | "int32" | "bool" = "float64"): number | undefined {
    const val = this.values.get(buildSimVarKey(name, unit, valueType));
    return typeof val === "number" ? val : undefined;
  }

  public readString(name: string, valueType: "string64" | "string256" = "string256"): string {
    const val = this.values.get(buildSimVarKey(name, "", valueType));
    return typeof val === "string" ? val : "";
  }

  public sendEvent(eventName: string, data = 0): boolean {
    if (!this.handle || !this._connected || !eventName.trim()) {
      return false;
    }
    const clean = eventName.trim();
    let eventId = this.eventIds.get(clean);
    if (eventId === undefined) {
      eventId = this.nextId++;
      this.eventIds.set(clean, eventId);
      this.handle.mapClientEventToSimEvent(eventId, clean);
    }
    this.handle.transmitClientEvent(
      SimConnectConstants.OBJECT_ID_USER,
      eventId,
      data,
      NOTIFICATION_PRIORITY_HIGHEST,
      EventFlag.EVENT_FLAG_GROUPID_IS_PRIORITY
    );
    return true;
  }

  public sendEventEx(
    eventName: string,
    data0 = 0,
    data1 = 0,
    data2 = 0,
    data3 = 0,
    data4 = 0
  ): boolean {
    if (!this.handle || !this._connected || !eventName.trim()) {
      return false;
    }
    const clean = eventName.trim();
    let eventId = this.eventIds.get(clean);
    if (eventId === undefined) {
      eventId = this.nextId++;
      this.eventIds.set(clean, eventId);
      this.handle.mapClientEventToSimEvent(eventId, clean);
    }
    this.handle.transmitClientEventEx(
      SimConnectConstants.OBJECT_ID_USER,
      eventId,
      NOTIFICATION_PRIORITY_HIGHEST,
      EventFlag.EVENT_FLAG_GROUPID_IS_PRIORITY,
      data0,
      data1,
      data2,
      data3,
      data4
    );
    return true;
  }

  public setSimVar(spec: SimVarSpec, value: number | string): boolean {
    if (!this.handle || !this._connected) {
      return false;
    }
    const defId = this.nextId++;
    const scType = toSimConnectDataType(spec.valueType);
    const units = isStringValueType(spec.valueType) ? null : spec.unit || null;
    this.handle.addToDataDefinition(defId, spec.name, units, scType, 0, 0);

    const buf = new RawBuffer(260);
    if (spec.valueType === "float64") {
      buf.writeFloat64(Number(value));
    } else if (spec.valueType === "int32" || spec.valueType === "bool") {
      buf.writeInt32(Math.round(Number(value)));
    } else if (spec.valueType === "string64") {
      buf.writeString64(String(value));
    } else {
      buf.writeString256(String(value));
    }

    this.handle.setDataOnSimObject(defId, SimConnectConstants.OBJECT_ID_USER, {
      buffer: buf,
      arrayCount: 1,
      tagged: false,
    });
    this.handle.clearDataDefinition(defId);
    return true;
  }

  public setInputEvent(name: string, value: number | string): boolean {
    if (!this.handle || !this._connected) {
      return false;
    }
    const entry = this.inputEvents.get(name);
    if (!entry) {
      return false;
    }
    this.handle.setInputEvent(entry.hash, value);
    return true;
  }

  public listInputEvents(): DiscoveredInputEvent[] {
    return Array.from(this.inputEvents.entries())
      .map(([name, info]) => ({
        name,
        hash: info.hash.toString(),
        type: info.type,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  public refreshInputEvents(): void {
    if (!this.handle || !this._connected) return;
    try {
      this.inputEvents.clear();
      this.handle.enumerateInputEvents(INPUT_EVENT_ENUM_REQ_ID);
    } catch {
      // ignore if sim protocol does not support input event enumeration
    }
  }

  /**
   * Helper for Vitest unit tests to simulate incoming SimVar updates without a live sim.
   */
  public injectTestSimVar(spec: SimVarSpec, value: SimConnectValue): void {
    const key = buildSimVarKey(spec.name, spec.unit, spec.valueType);
    this.values.set(key, value);
    const sub = this.subsByKey.get(key);
    if (sub) {
      for (const cb of sub.callbacks) {
        cb(value);
      }
    }
  }

  public setTestState(state: {
    connected?: boolean;
    activeAircraft?: string;
    atcModel?: string;
    paused?: boolean;
  }): void {
    const prevConnected = this._connected;
    const prevAircraft = this._activeAircraft;
    if (state.connected !== undefined) this._connected = state.connected;
    if (state.activeAircraft !== undefined) this._activeAircraft = state.activeAircraft;
    if (state.atcModel !== undefined) this._atcModel = state.atcModel;
    if (state.paused !== undefined) this._paused = state.paused;

    if (this._connected !== prevConnected) {
      this.emit("connectionChange", this._connected);
    }
    if (this._activeAircraft !== prevAircraft) {
      this.emit("aircraftChange", this._activeAircraft);
    }
  }

  private ensureCoreSubscriptions(): void {
    if (this.internalUnsubs.length > 0) return;

    this.internalUnsubs.push(
      this.subscribeSimVar({ name: "TITLE", unit: "", valueType: "string256" }, (val) => {
        const next = String(val || "").trim();
        if (next && next !== this._activeAircraft) {
          this._activeAircraft = next;
          this.emit("aircraftChange", next);
          this.refreshInputEvents();
        }
      })
    );

    this.internalUnsubs.push(
      this.subscribeSimVar({ name: "ATC MODEL", unit: "", valueType: "string64" }, (val) => {
        this._atcModel = String(val || "").trim();
      })
    );
  }

  private async tryConnect(): Promise<void> {
    if (!this.running || this.connecting || this.handle) return;
    this.connecting = true;

    try {
      const { handle, recvOpen } = await open("MSFS 2024 Bridge", Protocol.SunRise);
      if (!this.running) {
        handle.close();
        return;
      }

      this.handle = handle;
      this.reconnectDelayMs = RECONNECT_MIN_MS;
      this.setConnected(true);
      this.logger?.info(
        `Connected to ${recvOpen.applicationName} (SimConnect v${recvOpen.applicationVersionMajor}.${recvOpen.applicationVersionMinor})`
      );

      this.attachHandleListeners(handle);
      for (const sub of this.subsByKey.values()) {
        this.registerSubOnHandle(handle, sub);
      }

      try {
        handle.subscribeToSystemEvent(SYSTEM_EVENT_AIRCRAFT_LOADED, "AircraftLoaded");
        handle.subscribeToSystemEvent(SYSTEM_EVENT_PAUSE, "Pause");
      } catch {
        // non-fatal
      }
      this.refreshInputEvents();
    } catch {
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private attachHandleListeners(handle: SimConnectConnection): void {
    handle.on("simObjectData", (msg) => {
      const sub = this.subsByReqId.get(msg.requestID);
      if (!sub) return;
      try {
        const val = readBufferValue(msg.data, sub.spec.valueType);
        this.values.set(sub.key, val);
        for (const cb of sub.callbacks) {
          cb(val);
        }
      } catch (err) {
        this.logger?.debug(`Failed decoding ${sub.spec.name}: ${String(err)}`);
      }
    });

    handle.on("event", (ev) => {
      if (ev.clientEventId === SYSTEM_EVENT_PAUSE) {
        const paused = ev.data !== 0;
        if (paused !== this._paused) {
          this._paused = paused;
          this.emit("pauseChange", paused);
        }
      } else if (ev.clientEventId === SYSTEM_EVENT_AIRCRAFT_LOADED) {
        this.refreshInputEvents();
      }
    });

    handle.on("inputEventsList", (msg) => {
      for (const desc of msg.inputEventDescriptors) {
        this.inputEvents.set(desc.name, {
          hash: desc.inputEventIdHash,
          type: Number(desc.type) === 1 ? "string" : "number",
        });
      }
      this.emit("inputEventsChange", this.listInputEvents());
    });

    handle.on("exception", (ex) => {
      this.logger?.debug(
        `SimConnect exception ${ex.exceptionName || ex.exception} (sendId=${ex.sendId}, index=${ex.index})`
      );
    });

    handle.on("quit", () => {
      this.logger?.info("MSFS closed SimConnect session.");
      this.teardownHandle(true);
    });

    handle.on("close", () => {
      this.teardownHandle(true);
    });

    handle.on("error", (err) => {
      this.logger?.warn(`SimConnect socket error: ${err.message}`);
      this.teardownHandle(true);
    });
  }

  private registerSubOnHandle(handle: SimConnectConnection, sub: ActiveSub): void {
    const scType = toSimConnectDataType(sub.spec.valueType);
    const units = isStringValueType(sub.spec.valueType) ? null : sub.spec.unit || null;
    handle.addToDataDefinition(
      sub.defId,
      sub.spec.name,
      units,
      scType,
      sub.spec.epsilon ?? 0,
      0
    );
    handle.requestDataOnSimObject(
      sub.reqId,
      sub.defId,
      SimConnectConstants.OBJECT_ID_USER,
      SimConnectPeriod.VISUAL_FRAME,
      DataRequestFlag.DATA_REQUEST_FLAG_CHANGED
    );
    sub.registered = true;
  }

  private unregisterSubOnHandle(handle: SimConnectConnection, sub: ActiveSub): void {
    try {
      handle.requestDataOnSimObject(
        sub.reqId,
        sub.defId,
        SimConnectConstants.OBJECT_ID_USER,
        SimConnectPeriod.NEVER
      );
      handle.clearDataDefinition(sub.defId);
    } catch {
      // ignore teardown errors
    }
    sub.registered = false;
  }

  private setConnected(next: boolean): void {
    if (this._connected !== next) {
      this._connected = next;
      this.emit("connectionChange", next);
    }
  }

  private teardownHandle(scheduleRetry: boolean): void {
    const h = this.handle;
    this.handle = null;
    this.eventIds.clear();
    this.inputEvents.clear();
    for (const sub of this.subsByKey.values()) {
      sub.registered = false;
    }
    if (h) {
      try {
        EventEmitter.prototype.removeAllListeners.call(h);
        h.close();
      } catch {
        // ignore close errors
      }
    }
    this.setConnected(false);
    if (this._activeAircraft) {
      this._activeAircraft = "";
      this._atcModel = "";
      this.emit("aircraftChange", "");
    }
    if (scheduleRetry && this.running) {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.running || this.reconnectTimer) return;
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(RECONNECT_MAX_MS, Math.round(this.reconnectDelayMs * 1.5));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.tryConnect();
    }, delay);
  }
}

export const simConnectClient = new SimConnectClient();
