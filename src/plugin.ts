import streamDeck from "@elgato/streamdeck";
import { MsfsThemeAction } from "./actions/MsfsThemeAction.js";
import { initPiBridge } from "./msfs/piBridge.js";
import { simConnectClient } from "./msfs/SimConnectClient.js";
import { themeManager } from "./ui/theme.js";

streamDeck.logger.setLevel("info");

simConnectClient.setLogger(streamDeck.logger);
simConnectClient.start();

initPiBridge();

streamDeck.actions.registerAction(new MsfsThemeAction());

await streamDeck.connect();
await themeManager.init();
