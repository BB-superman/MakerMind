![MakerMind · MakerDeck Mini + Dew Air](docs/assets/showcase/hero.jpg)

<h1 align="center">MakerMind · JLCEDA Pro Hardware Design Agent</h1>
<p align="center"><strong>A hardware design agent for JLCEDA Pro</strong><br>
Follow a key press from a PCB pad to firmware, or check the fit of a seven-part clock enclosure.</p>

<p align="center"><a href="ACCEPTANCE.md">Run the review</a> · <a href="docs/GALLERY.md">Engineering gallery</a> · <a href="docs/INSTALL.md">Windows setup</a> · <a href="README.md">中文</a></p>

## Inside two projects

| [MakerDeck Mini · Six keys and two encoders](ACCEPTANCE.md) | [Dew Air · Display and enclosure](docs/GALLERY.md) |
| --- | --- |
| ![Macro keypad render](docs/assets/showcase/deck.jpg) | ![Clock render](docs/assets/showcase/dew.jpg) |
| ![Keypad PCB](docs/assets/showcase/deck-board.jpg) | ![Clock PCB](docs/assets/showcase/dew-board.jpg) |

These engineering renders show the enclosure and PCB for each example. [Explore the assemblies and workflow prototype](docs/GALLERY.md). Physical testing is still required.

**[Try the MakerDeck Mini review (Chinese)](ACCEPTANCE.md)** · Trace six keys and two rotary encoders from PCB pads to firmware. Run `node scripts/check-makerdeck.mjs` with Node.js 22+ to check 74 reference designators and 12 inputs offline. Add `--self-test` to simulate swapped GPIOs in memory.

## From requirements to delivery

[The workflow](runtime/mm/product-stages.mjs) covers requirements, circuit design, schematic simulation, PCB design and simulation, firmware, enclosure design, integration checks and handoff. Some stages are optional. Results depend on installed tools and the design.

**Dew Air** · Review the [power simulation](resources/product-cases/dew/文档/电路验证/报告.md) and [seven-part print plan](resources/product-cases/dew/文档/结构验证/装配与打印.md). Try one button and the front cover before committing to a full print.

## Quick start

1. [Check availability and requirements](docs/INSTALL.md) for Windows x64 and JLCEDA Pro.
2. [Connect a model](docs/guides/models.md) and test messaging and tools.
3. [Create or open a project](docs/guides/first-project.md) and start in discussion-only mode.

[FAQ](docs/FAQ.md) · [Changelog](CHANGELOG.md) · [Feedback](https://github.com/BB-superman/MakerMind-JLCEDA/issues/new/choose)
