# MSFS 2024 Bridge for Elgato Stream Deck+

A native Elgato Stream Deck SDK v2+ plugin (`ca.qfan.msfs2024.sdPlugin`) that connects **Stream Deck+** (LCD keys, rotary encoders, and 200×100 touch strip) and **Stream Deck Mobile** directly to **Microsoft Flight Simulator 2024** over **SimConnect** (`node-simconnect`) — no third-party middleware required.

Designed as the MSFS 2024 counterpart to `streamdeck-plus-dcs`, keeping the same high-contrast, colorblind-safe Day/Night cockpit UI while focusing on **primary flight instruments, autopilot, comms/navigation radios, engine/fuel, landing configuration, and lighting**.

---

## Core Architecture & Status

- **Direct SimConnect bridge:** Pure TypeScript SimConnect wire client (`Protocol.SunRise`) with automatic reconnection, SimVar change-flag subscriptions, K-Event dispatch, and MSFS 2024 InputEvent (`B:` var) discovery.
- **Global Day / Night theming:** Cycle between **Day Cyan**, **Night Amber**, and **Night Dim** across all instruments and theme-following buttons (`MSFS Theme (Day / Night)`).
- **Target Feature Set:**
  - **Flight Instruments:** Airspeed (IAS/TAS/Mach), Altitude & Baro (inHg/hPa, Kohlsman knob), Heading & Heading Bug, Attitude (ADI + Flight Director / ILS).
  - **Autopilot:** Dedicated AP mode annunciators/toggles (AP, FD, HDG, NAV, APR, ALT, VS, FLC) and dial target control.
  - **Comms & Nav:** COM1/COM2 Active & Standby tuning + frequency swap, NAV1/NAV2, Transponder squawk.
  - **Aircraft Systems:** Engine (N1/RPM/Torque), Fuel & Fuel Flow, Landing Config (Gear, Flaps, Spoilers, Parking Brake), Exterior & Cockpit Lights.
  - **Generic Controls:** Custom MSFS Button / Indicator and Dial / Encoder actions backed by the SimVar / K-Event / InputEvent catalog.

---

## Prerequisites

1. **Windows 10/11** and **Microsoft Flight Simulator 2024**
2. **Elgato Stream Deck software v7.1+** (required by `@elgato/streamdeck` v3)
3. **For building from source:** Node.js 20+ and `pnpm`

---

## Build & Link from Source

```powershell
pnpm install
pnpm test
pnpm run typecheck
pnpm run build
pnpm exec streamdeck validate ca.qfan.msfs2024.sdPlugin
pnpm run link
```

See [AGENTS.md](AGENTS.md) for the full architecture overview, SimConnect conventions, and development workflow.

---

## Disclaimer

This project is provided **"as is"**, without warranty of any kind, express or implied (see [LICENSE](LICENSE)). It is intended strictly for desktop flight simulation and **must not** be used for real-world aviation or navigation.

This is an independent community project and is not affiliated with, endorsed by, or sponsored by Microsoft, Asobo Studio, or Elgato / Corsair.

## License

[MIT](LICENSE)
