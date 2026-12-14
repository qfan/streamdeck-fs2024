# MSFS 2024 Bridge for Elgato Stream Deck+

A native Elgato Stream Deck SDK v2+ plugin (`ca.qfan.msfs2024.sdPlugin`) that connects **Stream Deck+** (LCD keys, rotary encoders, and 200×100 touch strip) and **Stream Deck Mobile** directly to **Microsoft Flight Simulator 2024** over **SimConnect** (`node-simconnect`) — no third-party middleware or WASM bridge required.

Designed for quick glanceability in both daylight and dark-room night flights, with a red-green colorblind-safe cockpit palette, velocity-accelerated rotary encoders, and automatic aircraft adaptation across GA, turboprop, and airliners.

---

## Features

- **Direct SimConnect bridge:** Pure TypeScript SimConnect client (`Protocol.SunRise`) with automatic reconnection, SimVar deduplication, live MSFS 2024 Input Event (`B:` event) discovery, and zero external C++/WASM dependencies.
- **17 built-in actions:** Ready-to-fly cockpit instruments, autopilot / Airbus FCU knobs, COM/NAV/XPDR/VOR/DME/ADF radios, engine & fuel displays, lighting, plus customizable generic buttons & dials.
- **Airbus FCU & multi-airliner compatibility:** **MSFS Airbus FCU** auto-detects FlyByWire (`A32NX.FCU_*` & AFS display LVars), MSFS 2024 Input Events (iniBuilds A320v2 / A330), Fenix (`L:S_FCU_*` / `L:E_FCU_*` / `L:N_FCU_*`), and standard MSFS slot-index (`*_SLOT_INDEX_SET`) aircraft, with manual override and full push/pull/touch mapping.
- **Velocity-sensitive dial acceleration:** Continuous rotary knobs use an asymmetric ballistic transfer function (`1× → 2× → 4× → 8×` on sustained spin, consecutive-detent gate for `1:1` surgical clicks, instant `1×` reset on deceleration, pause, or direction reversal).
- **Beginner-friendly generic controls:** **MSFS Button / Indicator** & **MSFS Dial / Encoder** include SimCatalog presets, SimVar & MSFS unit autocomplete, live Preset-ID / format-mismatch auto-fix hints, and a **Display Only** mode.
- **Global Day / Night theming:** Cycle **Day Cyan**, **Night Amber**, and **Night Dim** across all instruments and theme-following buttons from a single key or dial.
- **High-contrast, colorblind-safe visuals:** Uses cyan, amber/gold, magenta, white, and distinct geometry/flashing alerts rather than relying on red-vs-green color differences.

---

## Included Actions (17)

| Action | Controllers | Highlights & Interactions |
| :--- | :--- | :--- |
| **MSFS Button / Indicator** | Key | SimCatalog presets or custom K-Event / B-InputEvent / SimVar / Display-Only with Korry indicator or live readout, unit/type auto-fix hints, and autocomplete. |
| **MSFS Dial / Encoder** | Dial | SimCatalog rotary presets or custom Inc/Dec K-Events / B-InputEvent with `$B1` / `$A1` touch-strip readout and velocity acceleration. |
| **MSFS Airspeed** | Key, Dial | Live IAS / TAS / GS (`KTS` or `KM/H`), Mach, trend arrow, and Stall / Overspeed badge. Short-press: cycle IAS/TAS/GS; Long-press: KTS/KM/H. |
| **MSFS Altitude** | Key, Dial | Indicated Altitude (smaller last-2 digits in `FT`), Baro (`inHg` / `hPa`), AP Alt Hold badge, accelerated Kohlsman dial (push+turn 5×), and STD Baro option. |
| **MSFS Heading** | Key, Dial | Centered 360° compass ring, MAG/TRUE toggle, accelerated Heading Bug dial (push+turn 5×), and AP HDG Hold / Bug Sync. |
| **MSFS Attitude (ADI)** | Key, Dial | Wireframe or Filled horizon, slip ball, magenta Flight Director steering bars, Stall/Overspeed flash, and elevator pitch trim dial. |
| **MSFS Autopilot** | Key, Dial | MCP status (`AP`, `FD`, `HDG`, `NAV`, `APR`, `ALT`, `VS`, `FLC`) with dotted active-target indicator, slot-3 / FBW / Fenix / Mach readback, and accelerated target bug dial. |
| **MSFS Airbus FCU** | Key, Dial | Dedicated `SPD/MACH`, `HDG`, `ALT` (`100`/`1000` ft synced with sim), and `V/S` FCU knob with managed dot (`•`), auto/manual compatibility profile (`Auto` / `Input Events` / `FBW` / `Fenix` / `Slot`), and configurable Short (default Push) / Long (default Pull) / Touch (default None). |
| **MSFS Comms / Radio** | Key, Dial | `COM1`, `COM2`, `NAV1`, `NAV2` active/standby tuning (kHz + push+turn MHz, enlarged active/STBY tuning focus) & swap, plus `XPDR` squawk digits, mode selector (`OFF`/`STBY`/`TEST`/`ON`/`ALT`/`GND`), and `IDENT` status. |
| **MSFS XPDR Ident** | Key, Dial | Dedicated Transponder IDENT button (`XPNDR_IDENT_TOGGLE`) with live active indicator and current squawk code. |
| **MSFS VOR / DME / ADF** | Key, Dial | Tuned station Ident, frequency (`MHz` / `kHz`), DME slant distance (`NM`) or ADF magnetic bearing (`TO`), outbound radial (`R`), `TO`/`FROM`, and OBS / ADF Card / DME Speed / Signal. Short-press cycles `NAV1 → NAV2 → ADF`; dial adjusts OBS / ADF Card. |
| **MSFS Engine** | Key, Dial | Auto-adapts to Jet (`N1`), Turboprop (`TRQ`), or Piston (`RPM`) across single or multi-engine aircraft. |
| **MSFS Fuel** | Key, Dial | Total Fuel in **`LBS`**, **`KG`**, or **`GAL`**, Fuel Flow (`FF`, supporting piston, turbine `TURB ENG`, and FBW `L:A32NX_ENGINE_FF`) or Endurance (`END`), and flashing Low Fuel alert. Short-press: FF/END; Long-press: LBS/KG/GAL. |
| **MSFS Landing Config** | Key, Dial | 3-gear indicators (`N`/`L`/`R`), Flaps %, Spoilers %, and Parking Brake (Short: Gear, Long: Park Brake). |
| **MSFS Exterior Lights** | Key, Dial | Civilian silhouette + Nav, Beacon, Strobe, Taxi, and Landing light indicators & toggles. |
| **MSFS Cockpit Lights** | Key, Dial | Panel, Glareshield, Pedestal, and Cabin interior light bus indicators & toggles. |
| **MSFS Theme (Day / Night)** | Key, Dial | Cycles global cockpit theme (**Day Cyan** / **Night Amber** / **Night Dim**) across all widgets. |

---

## Prerequisites

1. **Windows 10/11** and **Microsoft Flight Simulator 2024**
2. **Elgato Stream Deck software v7.1+** (required by `@elgato/streamdeck` v3)
3. **For building from source:** Node.js 20+ and `pnpm` (`corepack enable` or `npm install -g pnpm`)

---

## Installation

### Option A: Install a Pre-Built `.streamDeckPlugin` Package (Recommended)
1. Download `ca.qfan.msfs2024.streamDeckPlugin` from the [GitHub Releases](https://github.com/qfan/streamdeck-fs2024/releases) page.
2. Double-click it to install directly into the Elgato Stream Deck application.
3. Look for the **MSFS 2024 Bridge** category in the right-hand Stream Deck action sidebar.

### Option B: Build & Link from Source
```powershell
git clone https://github.com/qfan/streamdeck-fs2024.git
cd streamdeck-fs2024

pnpm install
pnpm test
pnpm run typecheck
pnpm run build
pnpm exec streamdeck validate ca.qfan.msfs2024.sdPlugin
pnpm run link
```

Restart the Stream Deck plugin (`pnpm exec streamdeck restart ca.qfan.msfs2024`). The **MSFS 2024 Bridge** category will appear in Stream Deck.

To package a distributable `.streamDeckPlugin` installer locally:
```powershell
pnpm run build
pnpm run pack
```

---

## Troubleshooting

- **Widgets show `NO SIM` or `Waiting for MSFS...`:**
  - Make sure MSFS 2024 is running and spawned into a flight (SimConnect connects automatically over local TCP/named pipe using `Protocol.SunRise`).
  - If you rebuilt from source, run `pnpm exec streamdeck restart ca.qfan.msfs2024` after `pnpm run build`.
- **MSFS 2024 Input Events (`B:` events) list is empty:**
  - Input Events are enumerated once an aircraft loads (`AircraftLoaded`). Switch aircraft or click into the cockpit if the list hasn't populated yet.
- **Custom button shows `---`:**
  - Open the Property Inspector and check the **SimVar**, **Value Format** (`bool` / `float64` / `int32` / `string64`), and **MSFS Unit** — or pick a **Preset** from section 1 to auto-fill everything.
- **Stream Deck app doesn't load the plugin:**
  - Confirm Elgato Stream Deck is updated to **v7.1 or newer**.
  - Inspect plugin logs in `%APPDATA%\Elgato\StreamDeck\Plugins\ca.qfan.msfs2024.sdPlugin\logs\`.

---

## Automated CI & Releases

- **CI (`.github/workflows/ci.yml`):** Runs `pnpm test`, `pnpm run typecheck`, `pnpm run build`, and `streamdeck validate` on every push and pull request targeting `main`/`master`.
- **Releases (`.github/workflows/release.yml`):** Pushing a version tag (`v*`, e.g. `v1.0.0`) automatically tests, builds, validates, packs `ca.qfan.msfs2024.streamDeckPlugin`, and publishes a GitHub Release with the `.streamDeckPlugin` attachment and generated release notes.

---

## Contributing & Development

See [AGENTS.md](AGENTS.md) for the full architecture overview, SimConnect conventions, and development workflow.

---

## Disclaimer

This project is provided **"as is"**, without warranty of any kind, express or implied (see [LICENSE](LICENSE)). It is intended strictly for desktop flight simulation and **must not** be used for real-world aviation or navigation.

This is an independent community project and is not affiliated with, endorsed by, or sponsored by Microsoft, Asobo Studio, FlyByWire Simulations, Fenix Simulations, iniBuilds, or Elgato / Corsair.

## License

[MIT](LICENSE)
