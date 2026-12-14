import streamDeck from "@elgato/streamdeck";
import { MsfsAirbusFcuAction } from "./actions/MsfsAirbusFcuAction.js";
import { MsfsAirspeedAction } from "./actions/MsfsAirspeedAction.js";
import { MsfsAltitudeAction } from "./actions/MsfsAltitudeAction.js";
import { MsfsAttitudeAction } from "./actions/MsfsAttitudeAction.js";
import { MsfsAutopilotAction } from "./actions/MsfsAutopilotAction.js";
import { MsfsButtonAction } from "./actions/MsfsButtonAction.js";
import { MsfsCommsAction } from "./actions/MsfsCommsAction.js";
import { MsfsConfigAction } from "./actions/MsfsConfigAction.js";
import { MsfsDialAction } from "./actions/MsfsDialAction.js";
import { MsfsEngineAction } from "./actions/MsfsEngineAction.js";
import { MsfsExtLightsAction } from "./actions/MsfsExtLightsAction.js";
import { MsfsFuelAction } from "./actions/MsfsFuelAction.js";
import { MsfsHeadingAction } from "./actions/MsfsHeadingAction.js";
import { MsfsIdentAction } from "./actions/MsfsIdentAction.js";
import { MsfsLightsAction } from "./actions/MsfsLightsAction.js";
import { MsfsThemeAction } from "./actions/MsfsThemeAction.js";
import { MsfsVorDmeAction } from "./actions/MsfsVorDmeAction.js";
import { initPiBridge } from "./msfs/piBridge.js";
import { simConnectClient } from "./msfs/SimConnectClient.js";
import { themeManager } from "./ui/theme.js";

streamDeck.logger.setLevel("info");

simConnectClient.setLogger(streamDeck.logger);
simConnectClient.start();

initPiBridge();

streamDeck.actions.registerAction(new MsfsButtonAction());
streamDeck.actions.registerAction(new MsfsDialAction());
streamDeck.actions.registerAction(new MsfsAirspeedAction());
streamDeck.actions.registerAction(new MsfsAltitudeAction());
streamDeck.actions.registerAction(new MsfsHeadingAction());
streamDeck.actions.registerAction(new MsfsAttitudeAction());
streamDeck.actions.registerAction(new MsfsAutopilotAction());
streamDeck.actions.registerAction(new MsfsAirbusFcuAction());
streamDeck.actions.registerAction(new MsfsCommsAction());
streamDeck.actions.registerAction(new MsfsIdentAction());
streamDeck.actions.registerAction(new MsfsVorDmeAction());
streamDeck.actions.registerAction(new MsfsEngineAction());
streamDeck.actions.registerAction(new MsfsFuelAction());
streamDeck.actions.registerAction(new MsfsConfigAction());
streamDeck.actions.registerAction(new MsfsExtLightsAction());
streamDeck.actions.registerAction(new MsfsLightsAction());
streamDeck.actions.registerAction(new MsfsThemeAction());

await streamDeck.connect();
await themeManager.init();
