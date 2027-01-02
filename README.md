# bof3-previews

![BOF3 Previews before and after workbench](docs/assets/og-card.webp)

Visual before/after review workbench for Breath of Fire III remaster assets, modern lighting and shadows, water and atmosphere, battle spells and VFX, boss widescreen, and UI.

## Previews

The live workbench is https://raulcorreia7.github.io/bof3-previews/ and the [preview guide](docs/previews.md) lists every track with its discussion, reproduction steps, and engine settings. Build-time dynamic `1200x630` WebP Open Graph covers are generated per track from declarative framing metadata in `public/previews/site.json` and `public/previews/catalog.json`.

## Studio workbench

- **Three-pane docking layout**: Resizable Explorer, central neutral `#080a0e` grading stage, and technical Inspector with Focus Mode (`F`) and responsive mobile drawers.
- **Unified media comparison**: Synchronized lockstep A/B HD MP4 playback (`Wipe`, `Side-by-Side`, `Blink`, `Before`, `After`), DaVinci-style frame stepping (`,` / `.`), horizontal and vertical wipe sliders, Onion Skin, live `<canvas>` Pixel Diff (`1x/4x/8x/16x`), 2x crop zoom, and `@panzoom/panzoom` fullscreen Lightbox.
- **Fast static boot**: Vite bundles all Compare track manifests into a single `compare-index.json` request on boot and lazy-loads `matrix.json` and `spells/manifest.json` on demand.
- **Zero-copy Live Engine bridge**: Connects to a local Studio Server (`/api/v1/*`) or mounts a local game folder via zero-copy `File.slice()` streaming over a strict origin-checked `bof3:*` `postMessage` bridge.

## Discussions, reproduction, and docs

Each preview track has a GitHub Discussion, linked from the Inspector's **Discuss this preview** action and from the [preview guide](docs/previews.md). The guide lists every track with its live URL, discussion thread, related public pull requests, and the first-entry CLI command and `bof3.toml` `[video]` settings from **Run in Game**; use **Run in Game** in the workbench for any other entry.

Feedback, regressions, and requests for more comparisons belong in each track's discussion. Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md) and must include the preview link, discussion link, reproduction steps, and how to contribute.

## Keyboard shortcuts

- `Ctrl+K` / `Cmd+K`: Open Command Palette across projects, releases, PRs, tracks, scenes, matrices, and spells
- `/`: Focus Explorer search
- `[` / `]`: Toggle Explorer / Inspector panels
- `F`: Toggle Focus Mode (full-bleed viewport)
- `1` / `2` / `3`: Switch between Compare, Matrix, and Spells views
- `Space`: Play / pause video clips
- `,` / `.`: Step back / forward one frame
- `T`: Toggle Blink A/B (or hold `Alt` to peek Before)
- `P`: Toggle 1:1 nearest-neighbor crisp pixels
- `S`: Copy link at the current video timestamp

## Stack

- **UI**: Svelte 5 (runes), official `shadcn-svelte` (`bits-ui`, `paneforge`, `svelte-sonner`, `mode-watcher`), Tailwind CSS v4, `@lucide/svelte`, `@tanstack/svelte-virtual`, `@panzoom/panzoom`, `fuse.js`, `zod/mini`
- **Build & QA**: Vite 8, TypeScript 7 (`svelte-check`), Node native test runner (`node --test`) with parallel `ffprobe` media gates and zero-orphan verification

## Container and Komodo deployment

Every push to `main` publishes a hardened scratch static-web-server image to `ghcr.io/raulcorreia7/bof3-previews:latest` exposing port `8080` and `GET /health`.

Run it standalone with Docker Compose or deploy it as a GitOps stack in Komodo using the root `compose.yaml` (enable `auto_pull`, `poll_for_updates`, and `auto_update` in Komodo to roll out new builds automatically):

```bash
docker compose up -d
```

## Local development

From a fresh clone with Node 26 (`.node-version`) and `ffprobe` (from `ffmpeg`) on `PATH`:

```sh
git clone https://github.com/raulcorreia7/bof3-previews.git
cd bof3-previews
make setup   # npm ci from package-lock.json
make check   # type-check, media tests, production build
make preview # build dist/ with OG covers and serve locally on port 4173
```

`make check` matches CI (`npm run lint`, `npm test`, and `npm run build`); `make dev` starts the Vite
development server. The same npm scripts live in `package.json`.

## Previewing changes and PR previews

- **Local preview**: Run `make preview` (or `make preview PORT=4174`) to build `dist/` with `BOF3_REQUIRE_OG_COVERS=1` and inspect the exact production gallery, dynamic `/p/<slug>/` share pages, and `1200x630` WebP covers locally.
- **PR previews**: Every pull request uploads its built `dist/` bundle as `pr-preview-pr<N>` (retained 7 days) and posts a preview summary table. Inspect any PR locally in one command with `make preview-pr PR=<num>`.
- **Data-driven tracks**: Adding a new preview track requires only manifest/media assets plus an entry in `public/previews/catalog.json` (with optional `share` and `repro` fields); `public/previews/site.json` holds landing covers and project launcher defaults.

## GitHub Pages packaging

Local, PR and container builds keep the full gallery. The Pages workflow sets
`BOF3_PAGES_SHA` to the deployed commit and checks the finished site against a 900 MB budget.
It serves WebP files of 500,000 bytes or more from that commit on GitHub, except for
`-crop.webp` files and stills with a matching MP4. All videos and generated share covers stay on Pages.
Use the gallery's image link for embeds. Older image bookmarks open a redirect page.

To check the Pages build for an existing public commit, run
`BOF3_PAGES_SHA=$(git rev-parse HEAD) BOF3_REQUIRE_OG_COVERS=1 npm run build`.

## Legal

A fan project, not affiliated with or endorsed by Capcom. Breath of Fire is a Capcom trademark. No retail game data or private asset packs are included.
