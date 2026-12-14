import { describe, expect, it } from "vitest";
import {
  renderAdiKeySvg,
  renderAdiStripSvg,
  renderAirbusFcuKeySvg,
  renderAirbusFcuStripSvg,
  renderAirspeedKeySvg,
  renderAirspeedStripSvg,
  renderAltitudeKeySvg,
  renderAltitudeStripSvg,
  renderAutopilotKeySvg,
  renderAutopilotStripSvg,
  renderCommsKeySvg,
  renderCommsStripSvg,
  renderConfigKeySvg,
  renderConfigStripSvg,
  renderEngineKeySvg,
  renderEngineStripSvg,
  renderExtLightsKeySvg,
  renderExtLightsStripSvg,
  renderFuelKeySvg,
  renderFuelStripSvg,
  renderHeadingKeySvg,
  renderHeadingStripSvg,
  renderLightsKeySvg,
  renderLightsStripSvg,
  renderVorDmeKeySvg,
  renderVorDmeStripSvg,
} from "../../ui/instrumentRenderer.js";

function decodeSvg(dataUri: string): string {
  expect(dataUri.startsWith("data:image/svg+xml;base64,")).toBe(true);
  const b64 = dataUri.slice("data:image/svg+xml;base64,".length);
  return Buffer.from(b64, "base64").toString("utf8");
}

describe("instrumentRenderer (all MSFS 2024 widgets)", () => {
  it("renders Airspeed and Altitude SVGs", () => {
    const aspd = decodeSvg(
      renderAirspeedStripSvg({
        speedText: "250",
        speedLabel: "IAS",
        unitLabel: "KTS",
        machText: "M 0.48",
        machValue: 0.48,
        trend: "up",
      })
    );
    expect(aspd).toContain("IAS KTS");
    expect(aspd).toContain("250");

    const aspdKey = decodeSvg(
      renderAirspeedKeySvg({
        speedText: "---",
        speedLabel: "TAS",
        unitLabel: "KTS",
        machText: "M ---",
        trend: "steady",
        disconnected: true,
        stallWarn: true,
      })
    );
    expect(aspdKey).toContain("NO SIM");

    const alt = decodeSvg(
      renderAltitudeStripSvg({
        altText: "10,500",
        unitLabel: "FT",
        baroText: '29.92"',
        apAltHold: true,
        trend: "steady",
      })
    );
    expect(alt).toContain("ALT FT");
    expect(alt).toContain(">ALT<");

    const altKey = decodeSvg(
      renderAltitudeKeySvg({
        altText: "---",
        unitLabel: "M",
        trend: "down",
        disconnected: true,
        lowAltFlash: true,
      })
    );
    expect(altKey).toContain("ALT M");
    expect(altKey).toContain("NO SIM");
  });

  it("renders Heading and Attitude SVGs", () => {
    const hdgStrip = decodeSvg(
      renderHeadingStripSvg({
        headingDeg: 270,
        headingText: "270°",
        modeLabel: "HDG MAG",
        bugDeg: 280,
        bugText: "280°",
        apHdgActive: true,
      })
    );
    expect(hdgStrip).toContain("270");
    expect(hdgStrip).toContain("280°");

    const hdgKey = decodeSvg(
      renderHeadingKeySvg({
        headingDeg: 90,
        headingText: "090°",
        modeLabel: "HDG TRUE",
        bugText: "100°",
      })
    );
    expect(hdgKey).toContain("BUG 100°");

    const adiStrip = decodeSvg(
      renderAdiStripSvg({
        pitchDeg: -5,
        bankDeg: 15,
        slipNorm: 0.1,
        locNorm: 0.2,
        gsNorm: -0.3,
        theme: "filled",
      })
    );
    expect(adiStrip).toContain("#1d4ed8");

    const adiKey = decodeSvg(
      renderAdiKeySvg({
        pitchDeg: 0,
        bankDeg: 0,
        slipNorm: 0,
        warnLabel: "STALL",
        warnFlashOn: true,
      })
    );
    expect(adiKey).toContain("STALL");
  });

  it("renders Autopilot and Comms SVGs", () => {
    const apStrip = decodeSvg(
      renderAutopilotStripSvg({
        apMaster: true,
        fdActive: true,
        hdgActive: true,
        navActive: false,
        aprActive: false,
        altActive: true,
        vsActive: false,
        flcActive: false,
        activeTarget: "ALT",
        targetText: "12,000",
      })
    );
    expect(apStrip).toContain("12,000");
    expect(apStrip).toContain("SEL ALT");
    expect(apStrip).toContain('stroke-dasharray="2.5 2"');

    const apKey = decodeSvg(
      renderAutopilotKeySvg({
        apMaster: false,
        fdActive: false,
        hdgActive: false,
        navActive: true,
        aprActive: false,
        altActive: false,
        vsActive: true,
        flcActive: false,
        activeTarget: "VS",
        targetText: "+1,200",
      })
    );
    expect(apKey).toContain("AP OFF");
    expect(apKey).toContain("VS +1,200");

    const comStrip = decodeSvg(
      renderCommsStripSvg({
        radioLabel: "COM 1",
        activeText: "122.800",
        standbyText: "118.500",
      })
    );
    expect(comStrip).toContain("COM 1");
    expect(comStrip).toContain("122.800");
    expect(comStrip).toContain("118.500");
    expect(comStrip).not.toContain(">kHz<");
    expect(comStrip).not.toContain(">MHz<");

    const comStbyHeld = decodeSvg(
      renderCommsStripSvg({
        radioLabel: "COM 1",
        activeText: "122.800",
        standbyText: "118.500",
        stbyFocus: true,
        highlightPart: "mhz",
      })
    );
    expect(comStbyHeld).toContain("118</tspan>");
    expect(comStbyHeld).toContain("500</tspan>");

    const xpdrStrip = decodeSvg(
      renderCommsStripSvg({
        radioLabel: "XPDR",
        activeText: "1200",
        xpdrCursor: 4,
        xpdrModeLabel: "ALT",
        xpdrIdent: true,
      })
    );
    expect(xpdrStrip).toContain("IDENT");
    expect(xpdrStrip).toContain("ALT");
    expect(xpdrStrip).not.toContain(">D1<");

    const comKey = decodeSvg(
      renderCommsKeySvg({
        radioLabel: "XPDR",
        activeText: "1200",
        xpdrCursor: 1,
        xpdrModeLabel: "STBY",
        xpdrIdent: false,
      })
    );
    expect(comKey).toContain("STBY");
    expect(comKey).not.toContain(">ID<");
  });

  it("renders Engine, Fuel, Config, and Lights SVGs", () => {
    const engStrip = decodeSvg(
      renderEngineStripSvg({
        dual: true,
        metricLabel: "N1",
        leftText: "85%",
        rightText: "86%",
        leftPercent: 85,
        rightPercent: 86,
      })
    );
    expect(engStrip).toContain("ENGINE N1");
    expect(engStrip).toContain("85%");
    expect(decodeSvg(renderEngineKeySvg({ dual: false, metricLabel: "RPM", leftText: "2400", leftPercent: 90 }))).toContain("2400");

    const fuelStrip = decodeSvg(
      renderFuelStripSvg({
        totalText: "4,200",
        unitLabel: "LBS",
        secondaryLabel: "END",
        secondaryText: "3:15",
        lowFuelFlash: true,
      })
    );
    expect(fuelStrip).toContain("LOW FUEL");
    expect(decodeSvg(renderFuelKeySvg({ totalText: "48.0", unitLabel: "GAL", secondaryLabel: "FF", secondaryText: "10.5" }))).toContain("FUEL GAL");
    expect(decodeSvg(renderFuelStripSvg({ totalText: "4,536", unitLabel: "KG", secondaryLabel: "FF", secondaryText: "2,400" }))).toContain("FUEL KG");

    const cfgStrip = decodeSvg(
      renderConfigStripSvg({
        gearNose: true,
        gearLeft: true,
        gearRight: true,
        flapsPercent: 30,
        spoilersPercent: 0,
        parkingBrake: true,
      })
    );
    expect(cfgStrip).toContain("FLP 30%");
    expect(cfgStrip).toContain("BRK SET");
    expect(decodeSvg(renderConfigKeySvg({ gearNose: false, gearLeft: false, gearRight: false, flapsPercent: 0, spoilersPercent: 50, parkingBrake: false }))).toContain("S 50%");

    const extStrip = decodeSvg(
      renderExtLightsStripSvg({ nav: true, beacon: true, strobe: false, landing: true, taxi: false })
    );
    expect(extStrip).toContain("LANDING");
    expect(decodeSvg(renderExtLightsKeySvg({ nav: true, beacon: false, strobe: true, landing: false, taxi: true }))).toContain("TAXI");

    const ltsStrip = decodeSvg(
      renderLightsStripSvg({ busLabel: "PANEL", busIndex: 0, busCount: 4, isOn: true })
    );
    expect(ltsStrip).toContain("PANEL");
    expect(ltsStrip).toContain("ON");
    expect(decodeSvg(renderLightsKeySvg({ busLabel: "CABIN", busIndex: 3, busCount: 4, isOn: false }))).toContain("CABIN");

    const fcuStrip = decodeSvg(
      renderAirbusFcuStripSvg({
        knobLabel: "ALT",
        valueText: "12000",
        managed: true,
        profileBadge: "FBW",
        stepBadge: "100",
        hintText: "S:PUSH L:PULL",
      })
    );
    expect(fcuStrip).toContain("FCU ALT");
    expect(fcuStrip).toContain("12000");
    expect(fcuStrip).toContain("MANAGED");
    expect(fcuStrip).toContain("FBW");
    expect(
      decodeSvg(
        renderAirbusFcuKeySvg({
          knobLabel: "HDG",
          valueText: "270",
          managed: false,
          profileBadge: "IE",
        })
      )
    ).toContain("SELECTED");

    const vorStrip = decodeSvg(
      renderVorDmeStripSvg({
        sourceLabel: "VOR1",
        identText: "SEA",
        freqText: "116.80",
        primaryText: "24.5",
        primaryUnit: "NM",
        hasSignal: true,
        hasPrimary: true,
        secondaryLeftText: "R274°",
        badgeText: "TO",
        badgeActive: true,
        obsText: "OBS 270°",
        speedText: "185 KT",
        subMetric: "obs",
      })
    );
    expect(vorStrip).toContain("VOR1");
    expect(vorStrip).toContain("SEA");
    expect(vorStrip).toContain("24.5");
    expect(vorStrip).toContain("TO");

    const vorKey = decodeSvg(
      renderVorDmeKeySvg({
        sourceLabel: "VOR2",
        identText: "---",
        freqText: "110.30",
        primaryText: "--.-",
        primaryUnit: "NM",
        hasSignal: false,
        hasPrimary: false,
        secondaryLeftText: "R---°",
        badgeText: "---",
        badgeActive: false,
        obsText: "OBS 090°",
        speedText: "--- KT",
        subMetric: "speed",
      })
    );
    expect(vorKey).toContain("VOR2");
    expect(vorKey).toContain("--.-");

    const adfKey = decodeSvg(
      renderVorDmeKeySvg({
        sourceLabel: "ADF1",
        isAdf: true,
        identText: "NDB",
        freqText: "345 kHz",
        primaryText: "274°",
        primaryUnit: "TO",
        hasSignal: true,
        hasPrimary: true,
        secondaryLeftText: "R094°",
        badgeText: "",
        badgeActive: false,
        obsText: "CRD 232°",
        speedText: "SIG 100",
        subMetric: "obs",
      })
    );
    expect(adfKey).toContain("ADF1");
    expect(adfKey).toContain("345 kHz");
    expect(adfKey).toContain("274°");
    expect(adfKey).toContain("R094°");

    const adfLongIdent = decodeSvg(
      renderVorDmeKeySvg({
        sourceLabel: "ADF1",
        isAdf: true,
        identText: "VERYLONGSTATIONID",
        freqText: "380 kHz",
        primaryText: "026°",
        primaryUnit: "TO",
        hasSignal: true,
        hasPrimary: true,
        secondaryLeftText: "R206°",
        badgeText: "",
        badgeActive: false,
        obsText: "CRD 000°",
        speedText: "SIG 100",
        subMetric: "speed",
      })
    );
    expect(adfLongIdent).toContain("VERYLONGSTA…");
    expect(adfLongIdent).not.toContain("VERYLONGSTATIONID");
  });
});
