<p align="center"><img src="docs/assets/MakerMind-logo.png" width="72" alt="MakerMind"></p>
<h1 align="center">MakerMind · 造物者</h1>
<p align="center"><strong>An AI-native hardware engineering workspace for JLCEDA</strong><br>
Windows x64　·　JLCEDA Pro　·　Development preview</p>
<p align="center"><a href="docs/QUICKSTART.md">Quickstart</a>　·　<a href="https://github.com/BB-superman/MakerMind-JLCEDA/releases/download/evidence-fd070621/MakerMind-Verification.mp4">80s verification video</a>　·　<a href="ACCEPTANCE.md">Walkthrough</a>　·　<a href="docs/architecture/README.md">Architecture</a>　·　<a href="docs/GALLERY.md">Projects</a>　·　<a href="README.md">中文</a></p>
<p align="center">#嘉立创EDA AI生态热身赛</p>

![JLCEDA projects, Agent conversation and stage review](docs/assets/showcase/workspace.png)

Live desktop capture · STM32F407 motion controller. Select a project, discuss power and interface constraints with the Agent, then review the proposed requirements.

## Quickstart · Audit PCB nets against firmware GPIOs

Why does pad 39 on U1 map to GPIO 1? Ask the Agent to trace SW1 → KEY1 → U1 in MakerDeck Mini, identify the symbol pin and cite the firmware line. Check its answer independently.

Run at the repository root with Node.js 22+. No packages, model or EDA session required.

```sh
node scripts/check-makerdeck.mjs
node scripts/check-makerdeck.mjs --self-test
node scripts/check-makerdeck.mjs --json
```

The first command checks **74 PCB/BOM references and 12 inputs**. The second detects a simulated KEY1/KEY2 swap in memory. The third exports JSON.

[Reproduction guide](ACCEPTANCE.md) · [Checker](scripts/check-makerdeck.mjs) · [Evidence](docs/validation/README.md)

## How the Agent works

Select a project and sheet. Request a read-only analysis with references. Review proposed changes on a copy, then compare tool results with independent checks. The offline test validates sample data only. Autonomous end-to-end execution remains unverified.

| Capability | Status | Coverage |
| --- | --- | --- |
| Agent integration | Experimental | Test chat and tool calls separately |
| JLCEDA | External tool | Pro window, project and sheet |
| PCB and firmware | Verified | Offline MakerDeck mapping |
| Firmware build | Verified | Dew Air, external PlatformIO, ESP32-C3 |
| Circuit simulation | External tool | Supported ngspice circuits |
| PCB simulation | Experimental | Review solver and boundary conditions |
| Mechanical design | External tool | CAD and fit checks |
| Delivery | Experimental | Manual artifact review |
| Unattended workflow | Planned | No end-to-end validation |

## Architecture

```mermaid
flowchart TD
  W["MakerMind Desktop"] --> A["Agent · Project context"]
  A --> T["Tool adapters"]
  T --> E["JLCEDA Pro"]
  T --> F["PlatformIO"]
  T --> S["Simulation and CAD"]
  E & F & S --> R["Artifacts and evidence"]
  R --> W
  R -.-> X["Planned · Automatic sign-off"]
```

[Runtime and tools](docs/architecture/README.md) · [Nine stages](docs/workflows/README.md)

## Projects

| MakerDeck Mini | Dew Air |
| --- | --- |
| ![MakerDeck](docs/assets/showcase/deck-board.jpg) | ![Dew Air](docs/assets/showcase/dew-assembly.jpg) |
| [Four-layer macro pad · 12 inputs](ACCEPTANCE.md) | [Environmental monitor · Enclosure fit](docs/case-studies/dew.md) |

## Installation and development

Desktop builds need additional runtime assets. No public installer is available. MakerMind detects PlatformIO and offers an installation link. Install it separately.

[Windows setup](docs/INSTALL.md) · [Integrations](docs/integrations/README.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Issues](https://github.com/BB-superman/MakerMind-JLCEDA/issues)
