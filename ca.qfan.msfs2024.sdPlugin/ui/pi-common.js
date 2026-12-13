(function () {
  let websocket = null;
  let uuid = "";
  let actionUuid = "";
  let settings = {};
  let catalogState = {
    categories: [],
    controls: [],
    inputEvents: [],
    connected: false,
    activeAircraft: "",
    atcModel: "",
  };
  let onStateChangeCallback = null;
  let onSettingsLoadedCallback = null;

  function send(payload) {
    if (websocket && websocket.readyState === WebSocket.OPEN) {
      websocket.send(JSON.stringify(payload));
    }
  }

  function saveSettings(partial) {
    settings = { ...settings, ...partial };
    send({
      event: "setSettings",
      context: uuid,
      payload: settings,
    });
  }

  function sendToPlugin(payload) {
    send({
      action: actionUuid,
      event: "sendToPlugin",
      context: uuid,
      payload,
    });
  }

  function requestCatalogInit() {
    sendToPlugin({ type: "getCatalogInit" });
  }

  function renderStatusBar() {
    const dot = document.getElementById("statusDot");
    const statusText = document.getElementById("statusText");
    const acftText = document.getElementById("activeAircraftText");
    if (dot) {
      dot.classList.toggle("connected", Boolean(catalogState.connected));
    }
    if (statusText) {
      statusText.textContent = catalogState.connected ? "Connected (SimConnect)" : "Waiting for MSFS...";
    }
    if (acftText) {
      acftText.textContent = catalogState.activeAircraft || "None";
    }
  }

  function wireTouchTapCheckbox() {
    const el = document.getElementById("disableTouchTap");
    if (!el) return;
    el.checked = settings.disableTouchTap !== false;
    el.onchange = () => {
      saveSettings({ disableTouchTap: el.checked });
    };
  }

  function connectElgatoStreamDeckSocket(inPort, inPropertyInspectorUUID, inRegisterEvent, inInfo, inActionInfo) {
    uuid = inPropertyInspectorUUID;
    let actionInfo = {};
    try {
      actionInfo = JSON.parse(inActionInfo || "{}");
    } catch {
      actionInfo = {};
    }
    actionUuid = actionInfo.action || "";
    settings = actionInfo?.payload?.settings || {};

    websocket = new WebSocket(`ws://127.0.0.1:${inPort}`);
    websocket.onopen = () => {
      send({
        event: inRegisterEvent,
        uuid: inPropertyInspectorUUID,
      });
      wireTouchTapCheckbox();
      onSettingsLoadedCallback?.(settings);
      requestCatalogInit();
    };

    websocket.onmessage = (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }

      if (msg.event === "didReceiveSettings") {
        settings = msg.payload?.settings || {};
        wireTouchTapCheckbox();
        onSettingsLoadedCallback?.(settings);
      } else if (msg.event === "sendToPropertyInspector") {
        const p = msg.payload || {};
        if (p.type === "catalogInit") {
          catalogState = {
            ...catalogState,
            connected: Boolean(p.connected),
            activeAircraft: p.activeAircraft || "",
            atcModel: p.atcModel || "",
            categories: p.categories || [],
            controls: p.controls || [],
            inputEvents: p.inputEvents || [],
          };
          renderStatusBar();
          onStateChangeCallback?.(catalogState);
        } else if (p.type === "statusUpdate") {
          catalogState.connected = Boolean(p.connected);
          catalogState.activeAircraft = p.activeAircraft || "";
          catalogState.atcModel = p.atcModel || "";
          renderStatusBar();
          onStateChangeCallback?.(catalogState);
        } else if (p.type === "inputEventsUpdate") {
          catalogState.inputEvents = p.inputEvents || [];
          onStateChangeCallback?.(catalogState);
        }
      }
    };
  }

  window.connectElgatoStreamDeckSocket = connectElgatoStreamDeckSocket;
  window.MsfsPi = {
    init(opts) {
      onSettingsLoadedCallback = opts?.onSettingsLoaded || null;
      onStateChangeCallback = opts?.onStateChange || null;
    },
    getSettings: () => settings,
    saveSettings,
    sendToPlugin,
    getCatalogState: () => catalogState,
  };
})();
