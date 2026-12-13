import streamDeck from "@elgato/streamdeck";
import { getSimCatalogCategories, SIM_CATALOG } from "./SimCatalog.js";
import { simConnectClient } from "./SimConnectClient.js";

type PiMessage = {
  type?: string;
};

function isPiMessage(value: unknown): value is PiMessage {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildStatusPayload() {
  return {
    type: "statusUpdate",
    connected: simConnectClient.connected,
    activeAircraft: simConnectClient.activeAircraft,
    atcModel: simConnectClient.atcModel,
  };
}

export function initPiBridge(): void {
  streamDeck.ui.onSendToPlugin(async (ev) => {
    const payload = ev.payload;
    if (!isPiMessage(payload)) {
      return;
    }

    switch (payload.type) {
      case "getCatalogInit": {
        await streamDeck.ui.sendToPropertyInspector({
          type: "catalogInit",
          connected: simConnectClient.connected,
          activeAircraft: simConnectClient.activeAircraft,
          atcModel: simConnectClient.atcModel,
          categories: getSimCatalogCategories(),
          controls: JSON.parse(JSON.stringify(SIM_CATALOG)),
          inputEvents: JSON.parse(JSON.stringify(simConnectClient.listInputEvents())),
        });
        break;
      }

      case "refreshInputEvents": {
        simConnectClient.refreshInputEvents();
        break;
      }

      default:
        break;
    }
  });

  const pushStatus = (): void => {
    if (streamDeck.ui.action) {
      void streamDeck.ui.sendToPropertyInspector(buildStatusPayload());
    }
  };

  simConnectClient.on("aircraftChange", pushStatus);
  simConnectClient.on("connectionChange", pushStatus);
  simConnectClient.on("inputEventsChange", (inputEvents) => {
    if (streamDeck.ui.action) {
      void streamDeck.ui.sendToPropertyInspector({
        type: "inputEventsUpdate",
        inputEvents: JSON.parse(JSON.stringify(inputEvents)),
      });
    }
  });
}
