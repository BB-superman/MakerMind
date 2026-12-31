![MakerMind · 造物者 · 赋形于未有](docs/assets/makermind-cover.jpg)

<h1 align="center">MakerMind · 造物者</h1>
<p align="center"><strong>An AI-native hardware development platform for creators.</strong><br>
Design hardware in natural language. Develop circuits, enclosures and firmware together.</p>

<p align="center"><a href="docs/QUICKSTART.md">Quick start</a>　·　<a href="docs/FEATURES.md">Features</a>　·　<a href="docs/README.md">Help</a>　·　<a href="ROADMAP.md">Roadmap</a>　·　<a href="docs/GALLERY.md">Gallery</a></p>
<p align="center">Windows x64　/　JLCEDA Pro　/　Development preview · Installer pending　/　<a href="README.md">中文</a></p>

[![Project navigation, schematic, checks and AI chat](docs/assets/product/workbench.png)](docs/GALLERY.md)

The workbench capture is redacted and color graded. Posters use client components with simulated data. Linked guides are in Chinese.

| [Describe the device](docs/guides/first-project.md) | [Ask about the open project](docs/guides/ai-chat.md) |
| --- | --- |
| [![Describe the device](docs/assets/product/poster-intent.jpg)](docs/assets/product/poster-intent.jpg) | [![Ask about the open project](docs/assets/product/poster-inspect.jpg)](docs/assets/product/poster-inspect.jpg) |
| Confirm power and interface requirements, then generate an editable project from supported circuit blocks. | Select a sheet and trace a signal using component and connectivity data. |

| [Review a change](docs/guides/editing.md) | [Coordinate enclosure and firmware](docs/guides/verification.md) |
| --- | --- |
| [![Review a change](docs/assets/product/poster-revision.jpg)](docs/assets/product/poster-revision.jpg) | [![Coordinate enclosure and firmware](docs/assets/product/poster-integrate.jpg)](docs/assets/product/poster-integrate.jpg) |
| Lock positions, compare display values or coordinates, then apply approved changes to a copy with a recovery checkpoint. | Supported templates use the same board revision for cutout positions and firmware pin checks. |

| [Check before prototyping](docs/guides/verification.md) | [Choose a model](docs/guides/models.md) |
| --- | --- |
| [![Check before prototyping](docs/assets/product/poster-verify.jpg)](docs/assets/product/poster-verify.jpg) | [![Choose a model](docs/assets/product/poster-models.jpg)](docs/assets/product/poster-models.jpg) |
| Compare schematic and PCB connections. Fixed simulation benches check voltage divider and RC calculations. | Connect your provider, test chat and tool access separately, and switch enabled models in conversation. |

## From idea to handoff

```mermaid
flowchart LR
    A[Describe] --> B[Confirm] --> C[Generate] --> D[Revise] --> E[Verify] --> F[Package]
    E --> D
```

[Chat](docs/guides/ai-chat.md) · [Requirements](docs/guides/first-project.md) · [Blocks](docs/guides/first-project.md) · [Changes](docs/guides/editing.md) · [Checks](docs/guides/verification.md) · [Export](docs/guides/recovery.md)

Generation depends on available blocks. Handoff files track checks and open issues. Production requires engineering review and physical tests.

## Quick start

1. [Check availability and requirements](docs/INSTALL.md) for Windows x64 and JLCEDA Pro.
2. [Connect a model](docs/guides/models.md) and test messaging and tools.
3. [Create or open a project](docs/guides/first-project.md) and start in discussion-only mode.

[FAQ](docs/FAQ.md) · [Changelog](CHANGELOG.md) · [Feedback](https://github.com/BB-superman/MakerMind/issues/new/choose)
