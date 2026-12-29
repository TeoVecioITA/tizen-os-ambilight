<h1 align="center">🌈 Tizen OS Ambilight Reimagined</h1>

<p align="center">
  <b>Ambilight for Samsung TVs, straight from the video processor.</b><br>
  An LED strip behind the TV follows the colors of the picture: no camera, no HDMI splitter.
</p>

<p align="center">🇬🇧 <b>English</b> · 🇮🇹 <a href="README.it.md">Italiano</a></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT">
  <img src="https://img.shields.io/badge/Samsung_Tizen-5.5%2B-1428a0" alt="Samsung Tizen 5.5+">
  <img src="https://img.shields.io/badge/controller-ESP32-e7352c" alt="ESP32">
  <img src="https://img.shields.io/badge/language-EN_%7C_IT-3dd68c" alt="EN / IT">
</p>

<p align="center">
  <a href="#-what-reimagined-adds">✨ Features</a> · <a href="#-screenshots">📸 Screenshots</a> · <a href="#-hardware">🔧 Hardware</a> · <a href="#-quick-start">🚀 Quick start</a> · <a href="#-guide">📖 Guide</a> · <a href="#-supported-tvs">📺 TVs</a> · <a href="#-status">📌 Status</a>
</p>

---

<p align="center">
  <img src="docs/assets/hardware/tv-led-strip-installation.webp" width="420" alt="Back of a television with the LED strip around the edge">
  <br>
  <sub>A real installation of the strip. Photo: exzos28, original project (MIT license).</sub>
</p>

This is a fork of [tizen-os-ambilight](https://github.com/exzos28/tizen-os-ambilight) by [exzos28](https://github.com/exzos28), starting from version 1.6.0. The project, the original code and the photographs are its author's work.

> [!IMPORTANT]
> Reimagined has **no published releases**: build it from this repository. The release files of the original project and the Apps2Samsung catalog entry install the original software, without the changes below. **Nothing added here has been tested on real hardware** (see [status](#-status)).

## ✨ What Reimagined adds

| Feature | What it does |
|---|---|
| 🌍 **English and Italian** | Web controller and TV app, in the same build. English by default. Switch on the *Device* tab or the first setup page; on the TV, with the last menu entry or in the first wizard step. |
| 📡 **Connection status** | A *Status* card in the web controller: web server, Wi-Fi, TV, frames, estimated strip power, health. Notices only when something changes. |
| 🧹 **No stale data** | When the controller stops answering, the web controller says the state is unknown. |
| 🔎 **TV detection** | `GET /metrics` reports `last_discovery_ms`: when the TV last searched for the controller. |
| 🔒 **Safer and clearer** | Confirmation before changing the network or the data pin; the TV app shows errors also when its service is off. |
| 🎬 **Animations** | A short intro and smooth transitions in the web controller, off with reduced motion. |
| 📚 **Guide and website** | Ten illustrated chapters with a wiring diagram, in both languages. |

## 📸 Screenshots

With simulated data.

### 📱 Web controller

<p align="center">
  <img src="docs/assets/screens/en/web-home.png" width="32%" alt="Web controller, Home tab: lighting, brightness, mode and status">
  &nbsp;
  <img src="docs/assets/screens/en/web-layout.png" width="32%" alt="Web controller, Layout tab: LEDs per side and start corner">
</p>

### 📺 TV app

<p align="center">
  <img src="docs/assets/screens/en/tv-home.png" width="100%" alt="TV app, Home screen">
</p>
<p align="center">
  <img src="docs/assets/screens/en/tv-outputs.png" width="49%" alt="TV app, Outputs screen">
  <img src="docs/assets/screens/en/tv-diagnostics.png" width="49%" alt="TV app, Diagnostics screen">
</p>

## 🧠 How it works

```mermaid
flowchart LR
  subgraph TV["Samsung TV"]
    direction TB
    VP["Video processor<br/><small>measures edge colors</small>"]
    SVC["Service<br/><small>14 samples · ~7 per second</small>"]
    APP["TV app<br/><small>controls and status</small>"]
    VP --> SVC
    APP <-. MessagePort .-> SVC
  end
  PHONE["Phone<br/><small>web controller</small>"]
  ESP["ESP32<br/><small>interpolate · correct · smooth</small>"]
  STRIP["LED strip<br/><small>WS2811 · 12 V</small>"]
  HH["HyperHDR<br/><small>optional</small>"]
  SVC -- "UDP 9001" --> ESP
  APP -- "HTTP" --> ESP
  PHONE -- "HTTP" --> ESP
  ESP --> STRIP
  SVC -. "TCP 19400" .-> HH
```

The TV finds its controllers on its own.

## 🔧 Hardware

| Part | What to get |
|---|---|
| Controller | Classic **ESP32** board (ESP32-WROOM-32). S2, S3 and C3 are not covered by the build. |
| Strip | **WS2811, 12 V**, as long as the perimeter of the TV |
| Power supply | **12 V**, sized to the strip with about 20% headroom |
| Converter | DC-DC **12 V → 5 V**, at least 1 A |
| Small parts | Capacitors 1000 µF and 100 µF, 330 Ω resistor, 5.5 × 2.1 mm jack, 3-pin JST-SM pair |

Data goes from **GPIO 23** through the 330 Ω resistor to the strip. Measure the converter's 5 V before connecting the ESP32.

<p align="center">
  <img src="docs/assets/img/en/cablaggio.svg" width="520" alt="Wiring diagram">
</p>

## 🚀 Quick start

You need a compatible TV ([below](#-supported-tvs)), the parts above, a soldering iron, a multimeter, [PlatformIO](https://platformio.org/install), [Node.js](https://nodejs.org/) (18 or later; 24 for the TV app) and Tizen Studio or VS Code with the Tizen extension.

On Windows, clone into a short folder such as `C:\ambilight`: with long paths the firmware build fails with a misleading "No such file or directory".

```sh
git clone https://github.com/TeoVecioITA/tizen-os-ambilight
cd tizen-os-ambilight
```

1. **Firmware**: connect the ESP32 over USB.

   ```sh
   cd esp32/web && npm install
   cd .. && pio run -t upload
   ```

2. **Wi-Fi**: join the `ambilight-setup` network from a phone and enter your home network.
3. **Calibrate**: open `http://ambilight.local`, *Layout* tab: LEDs per side, start corner, direction, *Save layout*.
4. **TV app**: build the interface (from the repository folder), then build and run the `tv/ui` project from VS Code with the Tizen extension and your Samsung certificate, with Developer Mode on.

   ```sh
   cd tv/app && npm ci && npm run build
   ```

   If the original app is already on the TV, delete it first.

## 📖 Guide

The illustrated guide is a set of static pages in [`docs/`](docs/). GitHub shows HTML files as source, so **clone or download the repository and open `docs/index.html` in a browser** (Italian: `docs/it/index.html`).

| Chapter | |
|---|---|
| [1. Introduction](docs/guide/introduction.html) | [6. Wi-Fi](docs/guide/wifi.html) |
| [2. TV compatibility](docs/guide/compatibility.html) | [7. LEDs and calibration](docs/guide/calibration.html) |
| [3. Parts](docs/guide/parts.html) | [8. TV app](docs/guide/tv-app.html) |
| [4. Assembly](docs/guide/assembly.html) | [9. HyperHDR (optional)](docs/guide/hyperhdr.html) |
| [5. ESP32 firmware](docs/guide/firmware.html) | [10. Troubleshooting](docs/guide/troubleshooting.html) |

Technical documents from the original project, readable on GitHub: [Architecture](docs/ARCHITECTURE.md) · [Networking](docs/NETWORKING.md) · [Hardware](docs/HARDWARE.md) · [Installation](docs/INSTALL.md) · [Building](docs/BUILDING.md) · [Updating](docs/UPDATING.md) · [HyperHDR](docs/HYPERHDR.md) · [Contributing](docs/CONTRIBUTING.md) · [TV apps](tv/README.md) · [UI kit](packages/ui/README.md) · [Tools](tools/README.md)

## 📺 Supported TVs

The app installs on Tizen 5.5 and later (2020+ TVs). Capture also needs the picture-measurement hardware that Samsung opened for Hue Sync, so not every model has it. These reports were made to the original project.

| Model | Year | Tizen | Status |
|---|---|---|---|
| S95H · S90H · S85H | 2026 | 9.0 – 10.0 | ✅ Confirmed support [#36](https://github.com/exzos28/tizen-os-ambilight/issues/36) [#35](https://github.com/exzos28/tizen-os-ambilight/issues/35) [#56](https://github.com/exzos28/tizen-os-ambilight/issues/56) |
| QN90D · QN92D · Q70D · Q60D · S85D | 2024 | 8.0 – 9.0 | ✅ Confirmed support [#46](https://github.com/exzos28/tizen-os-ambilight/issues/46) [#78](https://github.com/exzos28/tizen-os-ambilight/issues/78) |
| S90C | 2023 | 7.0 | ✅ Confirmed support [#15](https://github.com/exzos28/tizen-os-ambilight/issues/15) |
| S95B | 2022 | 6.5 | ✅ Confirmed support [#14](https://github.com/exzos28/tizen-os-ambilight/issues/14) |
| Q8FA | — | — | ✅ Confirmed support [#63](https://github.com/exzos28/tizen-os-ambilight/issues/63) |
| BU8000 | 2022 | 6.5 | ⏳ Waiting for verification [#16](https://github.com/exzos28/tizen-os-ambilight/issues/16) |
| AU7002 · Q60A | 2021 | 6.0 | ✅ Confirmed support¹ [#61](https://github.com/exzos28/tizen-os-ambilight/issues/61) [#57](https://github.com/exzos28/tizen-os-ambilight/issues/57) |
| AU9000 · AU7600 | 2021 | 6.0 | ⏳ Waiting for verification [#54](https://github.com/exzos28/tizen-os-ambilight/issues/54) [#45](https://github.com/exzos28/tizen-os-ambilight/issues/45) |
| Q90T · Q80T · TU8079 | 2020 | 5.5 | ⏳ Waiting for verification [#38](https://github.com/exzos28/tizen-os-ambilight/issues/38) [#62](https://github.com/exzos28/tizen-os-ambilight/issues/62) [#37](https://github.com/exzos28/tizen-os-ambilight/issues/37) |
| Q6F | — | — | ⏳ Waiting for verification [#2](https://github.com/exzos28/tizen-os-ambilight/issues/2) |

¹ Since [v1.5.0](https://github.com/exzos28/tizen-os-ambilight/releases/tag/v1.5.0), installed with a Partner certificate. The app reads the video itself on these TVs, so menus, this app and protected video (Netflix, HDMI with HDCP) stay dark.

## 📌 Status

- Reimagined's changes were built and tried in a browser with simulated data. **No test on a real ESP32, LED strip or TV.**
- The [automatic build](../../actions/workflows/build.yml) compiles the firmware and the .NET service and produces the TV package (`.wgt`) as a downloadable artifact. That package was **never installed on a TV**.
- No published releases: build from the code.
- The technical documents and some messages from the TV service are in English only.
- The controller has no password for its commands: keep it on your home network, never exposed to the Internet, and change the default update password.

## 🙏 Credits and license

Original project, code and photographs: [exzos28/tizen-os-ambilight](https://github.com/exzos28/tizen-os-ambilight). Released under the [MIT license](LICENSE), like this fork.

<sub>Created for educational purposes through reverse engineering. No responsibility is assumed for any use of this code, including violations of third-party terms of service or damage to equipment. Use at your own risk. Not affiliated with Samsung.</sub>
