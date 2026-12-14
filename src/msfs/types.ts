export type SimVarValueType = "float64" | "int32" | "bool" | "string64" | "string256";

export type SimControlKind = "toggle" | "momentary" | "dial" | "readout";

export interface SimVarSpec {
  /** Exact MSFS SimVar name, e.g. "AIRSPEED INDICATED" or "AUTOPILOT MASTER" */
  name: string;
  /** SimConnect unit string, e.g. "knots", "feet", "Bool", "inHg", "MHz" */
  unit: string;
  /** Value representation used for SimConnect data definitions & decoding */
  valueType: SimVarValueType;
  /** Optional epsilon threshold for DATA_REQUEST_FLAG_CHANGED */
  epsilon?: number;
}

export interface SimCatalogControl {
  /** Stable identifier in the catalog, e.g. "AP_MASTER" or "COM1_ACTIVE" */
  id: string;
  /** Human-friendly label for UI & default button titles */
  label: string;
  /** Category grouping in Property Inspector */
  category:
    | "Autopilot"
    | "Comms & Nav"
    | "Instruments"
    | "Engine & Fuel"
    | "Flight Controls"
    | "Lights"
    | "Electrical";
  kind: SimControlKind;
  description: string;
  /** SimVar used for readout / indicator feedback */
  feedbackVar?: SimVarSpec;
  /** K-Event for single press / toggle */
  pressEvent?: string;
  /** Value passed with pressEvent (defaults to 0) */
  pressData?: number;
  /** K-Event for dial clockwise / increment */
  incEvent?: string;
  /** K-Event for dial counter-clockwise / decrement */
  decEvent?: string;
  /** Optional MSFS 2024 InputEvent (B-var) name hint */
  inputEventHint?: string;
  /** Optional unit suffix for generic readouts */
  unitSuffix?: string;
  /** Optional decimal places for float64 generic readouts */
  decimals?: number;
  /** Optional comma-separated labels for discrete integer states */
  valueLabels?: string;
}

export interface DiscoveredInputEvent {
  name: string;
  hash: string;
  type: "number" | "string";
}
