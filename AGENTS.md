# Developer & AI Agent Guide (`AGENTS.md`)

This document describes the architecture, tooling, conventions, and roadmap for **MSFS 2024 Bridge** (`ca.qfan.msfs2024.sdPlugin`), a native Elgato Stream Deck+ / Stream Deck Mobile plugin for **Microsoft Flight Simulator 2024** using SimConnect (`node-simconnect`).

---

## 1. Repository Layout

```text
streamdeck-fs2024/
├── .github/workflows/            # CI & tag-triggered GitHub Release automation
├── ca.qfan.msfs2024.sdPlugin/      # Elgato Stream Deck plugin bundle
│   ├── manifest.json               # Plugin metadata, SDK v2, MinimumVersion 7.1, 17 Actions
│   ├── layouts/canvas.json         # Full-bleed 200x100 SVG touch-strip layout
│   ├── imgs/                       # Action icons (SVG) and marketplace icon (PNG)
│   ├── ui/                         # Property Inspector HTML/CSS/JS files
│   ├── bin/                        # Rollup build output (gitignored)
│   └── logs/                       # Runtime logs from Stream Deck (gitignored)
├── src/
│   ├── plugin.ts                   # Entry point: starts SimConnectClient, ThemeManager, registers actions
│   ├── msfs/
│   │   ├── SimConnectClient.ts     # Auto-reconnecting node-simconnect client (Protocol.SunRise)
│   │   ├── SimCatalog.ts           # Curated MSFS 2024 SimVars, K-Events, and B-var hints
│   │   ├── airbusFcu.ts            # Auto/manual Airbus FCU profile resolver & dispatch (IE/FBW/Fenix/Slot)
│   │   ├── flightMath.ts           # ISA Mach/TAS, fuel metrics, baro/radio/XPDR formatters, TrendTracker
│   │   ├── piBridge.ts             # Shared Property Inspector <-> Plugin message handler
│   │   ├── types.ts                # Shared TypeScript interfaces
│   │   └── __tests__/              # Vitest unit tests
│   ├── ui/
│   │   ├── theme.ts                # ThemeManager (day-cyan, night-amber, night-dim) via global settings
│   │   ├── svgRenderer.ts          # Korry-style indicator & telemetry key SVGs
│   │   ├── instrumentRenderer.ts   # 200x100 touch-strip & 144x144 key SVGs for dedicated instruments
│   │   ├── dialAccelerator.ts      # Velocity-sensitive asymmetric ballistic dial accelerator
│   │   ├── pressHandler.ts         # Short-press vs long-press (450ms) detector with push+turn cancel()
│   │   ├── renderScheduler.ts      # Render throttling & SVG payload deduplication
│   │   ├── configureGuard.ts       # Async configure() generation guard
│   │   └── valueFormatter.ts       # Generic SimVar value formatting
│   └── actions/                    # SingletonAction implementations (17 manifest actions)
├── pnpm-workspace.yaml             # Enforces minimumReleaseAge: 4320 (72h supply-chain protection)
├── rollup.config.mjs               # Bundles src/plugin.ts -> ca.qfan.msfs2024.sdPlugin/bin/plugin.js
└── tsconfig.json                   # TypeScript config (pinned to TypeScript 5.x)
```

---

## 2. Build, Test, Validate & Deploy Commands

Use **`pnpm`** exclusively (do not use `npm` to install/modify dependencies so `pnpm-lock.yaml` and `minimumReleaseAge: 4320` in `pnpm-workspace.yaml` are respected).

> **Windows PowerShell note:** If PowerShell ExecutionPolicy blocks `pnpm.ps1`, invoke `pnpm.cmd` instead.

```powershell
# Install dependencies
pnpm install

# Run unit tests (Vitest)
pnpm test

# Type-check without emitting
pnpm run typecheck

# Bundle plugin into ca.qfan.msfs2024.sdPlugin/bin/plugin.js
pnpm run build

# Validate manifest & bundle structure with Elgato CLI
pnpm exec streamdeck validate ca.qfan.msfs2024.sdPlugin

# Symlink plugin into %APPDATA%\Elgato\StreamDeck\Plugins\ (once per machine)
pnpm run link

# Restart live plugin in Elgato Stream Deck after rebuilding
pnpm exec streamdeck restart ca.qfan.msfs2024

# Package distributable .streamDeckPlugin archive
pnpm run pack
```

---

## 3. SimConnect & MSFS 2024 Conventions

- **Transport:** `node-simconnect` (pure TypeScript wire protocol via TCP/named pipe, no native C++ DLLs required). Connects with `Protocol.SunRise` for MSFS 2024.
- **SimVar subscriptions:** Use `simConnectClient.subscribeSimVar(spec, cb)` which deduplicates SimVars by `(name, unit, valueType)` and subscribes using `SimConnectPeriod.VISUAL_FRAME` + `DataRequestFlag.DATA_REQUEST_FLAG_CHANGED`.
- **String SimVars:** String SimVars (e.g. `TITLE`, `ATC MODEL`) must pass `unit: ""` (sent as `null` to SimConnect `addToDataDefinition`).
- **Commands:**
  - Standard simulator commands use **K-Events** (`simConnectClient.sendEvent("AP_MASTER")`).
  - Modern MSFS 2024 glass-cockpit / template aircraft controls can also use **Input Events (`B:` events)** discovered dynamically via `enumerateInputEvents` (`simConnectClient.setInputEvent(name, val)`).
  - Directly writable SimVars use `simConnectClient.setSimVar(spec, value)`.
- **Note on `node-simconnect` ambient `const enum`s:** With `isolatedModules: true`, avoid importing `const enum` symbols (`InputEventType`, `NotificationPriority`) as runtime values; use plain numeric constants instead.

---

## 4. Action Inventory

Focused on civil/general/airliner instrument data, autopilot, comms, and cockpit controls (skipping DCS combat actions like Master Arm / FENCE / CMDS / UFC):

1. `ca.qfan.msfs2024.theme` — **MSFS Theme (Day / Night)** *(Implemented)*
2. `ca.qfan.msfs2024.button` — **MSFS Button / Indicator** *(Implemented)* (SimCatalog + K-Event / B-Event / SimVar)
3. `ca.qfan.msfs2024.dial` — **MSFS Dial / Encoder** *(Implemented)* (SimCatalog + Inc/Dec K-Events / B-Event)
4. `ca.qfan.msfs2024.airspeed` — **MSFS Airspeed** *(Implemented)* (IAS, TAS, GS, Mach, Trend, Stall/Overspeed)
5. `ca.qfan.msfs2024.altitude` — **MSFS Altitude** *(Implemented)* (Indicated Alt, Baro inHg/hPa, Kohlsman dial, STD/AP Alt Hold)
6. `ca.qfan.msfs2024.heading` — **MSFS Heading** *(Implemented)* (360° compass, MAG/TRUE, Heading Bug dial, AP HDG SEL / Sync)
7. `ca.qfan.msfs2024.attitude` — **MSFS Attitude (ADI)** *(Implemented)* (Horizon, Bank, Slip, FD bars, Stall/Overspeed warnings, Pitch Trim dial)
8. `ca.qfan.msfs2024.autopilot` — **MSFS Autopilot** *(Implemented)* (AP Master, FD, HDG/NAV/APR/ALT/VS/FLC modes & selected target dial)
9. `ca.qfan.msfs2024.airbusfcu` — **MSFS Airbus FCU** *(Implemented)* (SPD/MACH, HDG, ALT 100/1000, V/S knob with auto/manual Input Events, FBW, Fenix, and Slot push/pull)
10. `ca.qfan.msfs2024.comms` — **MSFS Comms / Radio** *(Implemented)* (COM1/COM2 & NAV1/NAV2 active/standby tuning + swap, XPDR squawk/mode/IDENT status)
11. `ca.qfan.msfs2024.ident` — **MSFS XPDR Ident** *(Implemented)* (Dedicated Transponder IDENT trigger & live active indicator)
12. `ca.qfan.msfs2024.vordme` — **MSFS VOR / DME / ADF** *(Implemented)* (NAV1/NAV2 ident, frequency, DME NM, radial, TO/FROM, OBS/Speed + ADF TO bearing, radial, card/signal)
13. `ca.qfan.msfs2024.engine` — **MSFS Engine** *(Implemented)* (N1/Torque/RPM bars adapted for Jet, Turboprop, or Piston)
14. `ca.qfan.msfs2024.fuel` — **MSFS Fuel** *(Implemented)* (Total Fuel LBS/KG/GAL, Fuel Flow/Endurance, Low-Fuel alert)
15. `ca.qfan.msfs2024.config` — **MSFS Landing Config** *(Implemented)* (3-gear, Flaps %, Spoilers %, Parking Brake)
16. `ca.qfan.msfs2024.extlights` — **MSFS Exterior Lights** *(Implemented)* (Nav, Beacon, Strobe, Landing, Taxi)
17. `ca.qfan.msfs2024.lights` — **MSFS Cockpit Lights** *(Implemented)* (Panel, Glareshield, Pedestal, Cabin buses)

---

## 5. Design & Engineering Guardrails

- **Colorblind-safe & Day/Night palette:** Always read colors from `themeManager.palette` (`themeManager.current` in `src/ui/theme.ts`). Avoid pure red (`#ff0000`) on text/icons; use `#ff5733` or `#ff4444` with high-contrast luminance/shape cues.
- **Bezel-safe margins:** Keep primary text away from extreme top/bottom edges of 200×100 touch strips and 144×144 keys.
- **TypeScript 5.x pin:** Keep `typescript` on `^5.9.3` (`@rollup/plugin-typescript@12.x` breaks with TypeScript 7.x).
- **Stream Deck SDK v3 minimum version:** `manifest.json` must keep `"Software": { "MinimumVersion": "7.1" }`.
- **Marketplace icon:** Elgato CLI validation requires PNG (not SVG) for `Icon` (`imgs/plugin/marketplace.png` and `@2x.png`).
- **Supply-chain safety:** Keep `pnpm-workspace.yaml` (`minimumReleaseAge: 4320`) tracked in git.
