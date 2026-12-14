import {
  action,
  SingletonAction,
  type Action,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { simConnectClient } from "../msfs/SimConnectClient.js";
import { ConfigureGuard } from "../ui/configureGuard.js";
import { renderEngineKeySvg, renderEngineStripSvg } from "../ui/instrumentRenderer.js";
import { RenderScheduler } from "../ui/renderScheduler.js";
import { themeManager } from "../ui/theme.js";

type EngineSettings = { placeholder?: string };

@action({ UUID: "ca.qfan.msfs2024.engine" })
export class MsfsEngineAction extends SingletonAction<EngineSettings> {
  private readonly instances = new Map<string, Action<EngineSettings>>();
  private readonly unsubscribers = new Map<string, Array<() => void>>();
  private readonly schedulers = new Map<string, RenderScheduler>();
  private readonly guard = new ConfigureGuard();

  constructor() {
    super();
    const refreshAll = (): void => {
      for (const act of this.instances.values()) {
        void this.configure(act);
      }
    };
    simConnectClient.on("connectionChange", refreshAll);
    simConnectClient.on("aircraftChange", refreshAll);
    themeManager.on("change", refreshAll);
  }

  override async onWillAppear(ev: WillAppearEvent<EngineSettings>): Promise<void> {
    this.instances.set(ev.action.id, ev.action);
    await this.configure(ev.action);
  }

  override onWillDisappear(ev: WillDisappearEvent<EngineSettings>): void {
    this.guard.invalidate(ev.action.id);
    this.instances.delete(ev.action.id);
    this.cleanup(ev.action.id);
  }

  private cleanup(id: string): void {
    this.schedulers.get(id)?.dispose();
    this.schedulers.delete(id);
    const list = this.unsubscribers.get(id);
    if (list) {
      for (const unsub of list) unsub();
      this.unsubscribers.delete(id);
    }
  }

  private async configure(act: Action<EngineSettings>): Promise<void> {
    const gen = this.guard.next(act.id);
    this.cleanup(act.id);

    const scheduler = new RenderScheduler(66);
    this.schedulers.set(act.id, scheduler);

    let numEngines = simConnectClient.readNumber("NUMBER OF ENGINES", "Number", "int32") ?? 1;
    let engineType = simConnectClient.readNumber("ENGINE TYPE", "Enum", "int32") ?? 0;
    let n1_1 = simConnectClient.readNumber("TURB ENG N1:1", "Percent") ?? 0;
    let n1_2 = simConnectClient.readNumber("TURB ENG N1:2", "Percent") ?? 0;
    let trq_1 = simConnectClient.readNumber("ENG TORQUE PERCENT:1", "Percent") ?? 0;
    let trq_2 = simConnectClient.readNumber("ENG TORQUE PERCENT:2", "Percent") ?? 0;
    let rpm_1 = simConnectClient.readNumber("GENERAL ENG RPM:1", "Rpm") ?? 0;
    let rpm_2 = simConnectClient.readNumber("GENERAL ENG RPM:2", "Rpm") ?? 0;
    let pctRpm_1 = simConnectClient.readNumber("GENERAL ENG PCT MAX RPM:1", "Percent") ?? 0;
    let pctRpm_2 = simConnectClient.readNumber("GENERAL ENG PCT MAX RPM:2", "Percent") ?? 0;

    const buildSvg = (): string | null => {
      const disconnected = !simConnectClient.connected;
      const dual = numEngines >= 2;
      let metricLabel = "RPM";
      let leftText = "---";
      let rightText = "---";
      let leftPercent = 0;
      let rightPercent = 0;

      if (engineType === 1) {
        // Jet
        metricLabel = "N1";
        leftPercent = n1_1;
        rightPercent = n1_2;
        leftText = `${Math.round(n1_1)}%`;
        rightText = `${Math.round(n1_2)}%`;
      } else if (engineType === 3 || engineType === 5) {
        // Turboprop / Helo turbine
        metricLabel = "TRQ";
        leftPercent = trq_1 > 0.5 ? trq_1 : n1_1;
        rightPercent = trq_2 > 0.5 ? trq_2 : n1_2;
        leftText = `${Math.round(leftPercent)}%`;
        rightText = `${Math.round(rightPercent)}%`;
      } else {
        // Piston
        metricLabel = "RPM";
        leftPercent = pctRpm_1;
        rightPercent = pctRpm_2;
        leftText = String(Math.round(rpm_1));
        rightText = String(Math.round(rpm_2));
      }

      const opts = {
        dual,
        metricLabel,
        leftText,
        rightText,
        leftPercent,
        rightPercent,
        disconnected,
      };
      if (act.isDial()) return renderEngineStripSvg(opts);
      if (act.isKey()) return renderEngineKeySvg(opts);
      return null;
    };

    const sendSvg = (svg: string): void => {
      if (act.isDial()) void act.setFeedback({ canvas: svg });
      else if (act.isKey()) void act.setImage(svg);
    };

    const render = (immediate = false): void => scheduler.schedule(buildSvg, sendSvg, immediate);

    if (act.isDial()) {
      await act.setFeedbackLayout("layouts/canvas.json");
      if (!this.guard.isCurrent(act.id, gen)) {
        scheduler.dispose();
        return;
      }
    }

    render(true);

    const unsubs: Array<() => void> = [
      simConnectClient.subscribeSimVar(
        { name: "NUMBER OF ENGINES", unit: "Number", valueType: "int32" },
        (v) => {
          numEngines = Number(v) || 1;
          render(true);
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ENGINE TYPE", unit: "Enum", valueType: "int32" },
        (v) => {
          engineType = Number(v) || 0;
          render(true);
        }
      ),
      simConnectClient.subscribeSimVar(
        { name: "TURB ENG N1:1", unit: "Percent", valueType: "float64", epsilon: 0.2 },
        (v) => { n1_1 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "TURB ENG N1:2", unit: "Percent", valueType: "float64", epsilon: 0.2 },
        (v) => { n1_2 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ENG TORQUE PERCENT:1", unit: "Percent", valueType: "float64", epsilon: 0.2 },
        (v) => { trq_1 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "ENG TORQUE PERCENT:2", unit: "Percent", valueType: "float64", epsilon: 0.2 },
        (v) => { trq_2 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GENERAL ENG RPM:1", unit: "Rpm", valueType: "float64", epsilon: 10 },
        (v) => { rpm_1 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GENERAL ENG RPM:2", unit: "Rpm", valueType: "float64", epsilon: 10 },
        (v) => { rpm_2 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GENERAL ENG PCT MAX RPM:1", unit: "Percent", valueType: "float64", epsilon: 0.5 },
        (v) => { pctRpm_1 = Number(v) || 0; render(); }
      ),
      simConnectClient.subscribeSimVar(
        { name: "GENERAL ENG PCT MAX RPM:2", unit: "Percent", valueType: "float64", epsilon: 0.5 },
        (v) => { pctRpm_2 = Number(v) || 0; render(); }
      ),
    ];

    this.unsubscribers.set(act.id, unsubs);
  }
}
