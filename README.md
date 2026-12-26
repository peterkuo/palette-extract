# Palette Studio

A calm, offline-first color palette extractor and generator for designers, developers, and photographers. Upload, drag & drop, or paste any image to extract 3–8 harmonious colors locally, or press **Space** to generate balanced palettes with unlimited locks, WCAG 2.1 contrast checking, color-vision simulation, and free CSS / Tailwind / SCSS / JSON / SVG / PNG export.

> Planned public site: `https://peterkuo.github.io/palette-extract/` (currently local build `v001 · Beta`, pending single-lane GitHub publication).
> Public directory: `https://peterkuo.github.io/webApps/`

## Features

- **Photo color extraction (100% local)**: Drop, upload, or paste (`Ctrl+V` / `⌘V`) an image. Downsampled safely on-device (max 960 px preview, max 320 px extraction buffer) for smooth mobile & iOS Safari memory usage. Runs Modified Median-Cut + weighted OKLab K-Means with locked-color avoidance.
- **Interactive eyedropper pins**: Drag numbered pins or click/tap directly on the photo preview to fine-tune the active swatch.
- **Instant sample scenes**: Opens immediately with 4 built-in procedural scenes (Kyoto Dawn, Amalfi Coast, Nordic Pine, Terracotta Studio) — zero external image downloads.
- **Spacebar harmony generator**: Generate 3–8 colors in Auto, Analogous, Complementary, Split-complementary, Triadic, or Monochromatic mode while keeping any locked swatches anchored. Includes Undo/Redo (`Ctrl+Z` / `⌘Z`).
- **WCAG 2.1 contrast checker & matrix**: Test foreground/background pairs with live sample typography, AA/AAA badges, a clickable pair matrix, and Protanopia / Deuteranopia / Tritanopia / Grayscale simulation.
- **Free exports & backups**: Copy HEX/RGB/HSL/OKLCH values, export CSS variables, Tailwind v4 `@theme`, SCSS, JSON Design Tokens, SVG swatch card, or 1600×900 PNG poster. Save palettes locally with one-click JSON backup/restore. Share palettes via URL hash (`#c=...`) without uploading anything.

## Privacy & Page views

Photos, palettes, and saved backups never leave your browser. Share links store only hex codes in the URL hash fragment (`#c=...`).

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/palette-extract/` with a fixed title and random cache buster. URL parameters, fragments (`#c=...`), images, and user actions are never sent. Local previews, offline launches, and downloaded HTML files skip counting.

## Updates and offline use

Browser tabs check for a new release when opened or reloaded. An installed home-screen app keeps a separate copy and updates only when you tap **? → Check for updates and install**.

Press `Ctrl+S` / `⌘S` or open **? → Download offline HTML** to save a fixed standalone copy (`palette-extract.html`) that works fully offline without auto-updating.

For iPhone / iPad Safari: Share → Add to Home Screen → Add. For Android Chrome: menu ⋮ → Install or Add to Home screen.

Supports 18 languages (`en`, `zh-TW`, `zh-CN`, `ja`, `ko`, `es`, `pt`, `fr`, `de`, `it`, `ru`, `tr`, `ar`, `hi`, `bn`, `id`, `vi`, `th`) with automatic browser primary-language detection (falling back to English when unsupported).

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Open [the local preview](http://127.0.0.1:4173/). All 18 localized directory names are defined in `tools/directory-names.json`.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md) · [Rights](docs/RIGHTS.md)
