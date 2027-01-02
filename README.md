# bof3-previews

![BOF3 Previews before and after workbench](docs/assets/og-card.webp)

Visual before/after review workbench for Breath of Fire III remaster assets, modern lighting and shadows, water and atmosphere, battle spells and VFX, boss widescreen, and UI.

## Previews

The live workbench is https://raulcorreia7.github.io/bof3-previews/ and the [preview guide](docs/previews.md) lists every track with its discussion, reproduction steps, and engine settings. Build-time dynamic `1200x630` WebP Open Graph covers are generated per track from declarative framing metadata in `public/previews/site.json` and `public/previews/catalog.json`.

## Preview HQ packs

Open **Live WASM** with Enhanced and your own disc. Choose **Modern HD** or **Diorama**
beside **HQ packs**. Brightmaps and Widescreen UI & HUD start enabled. Toggle Languages
or use **Inputs** to attach local `.zip` packs. Legacy `.pk4` files also work.
If both formats have the same mod ID, Studio prefers the ZIP. For the optional opening movie, follow the download
link, attach the packed file and restart. Changes to the selection remount the scene.

The build and development server fetch the pinned public catalog and verify the size and
SHA-256 of the three data packs. The movie stays outside the build. A connected same-origin
Studio server with the pipeline workspace also lists tier 4 packs. Use **Refresh packs** after
an export. Studio reads ranges on demand and a local archive with the same mod ID takes priority.

## Edit a field in BOF3 Studio

The same app serves comparison pages, live previews and authoring. Static pages work without
a disc. For editing, point the [local Studio server](https://github.com/raulcorreia7/bof3-studio/blob/main/server/bof3-studio-server/README.md#local-native-authoring)
at this build and your own game files. Open the server URL.

1. Choose **Edit area** on a field comparison or open **Studio** and select **Field & scripts**.
   Find a location by its comparison title or enter an area number. Select **Open**.
2. Pick a model or terrain tile in the live image. On the overhead map, drag a white
   ring to move a model. The picker separates overlapping models. **Zoom in** shows
   nearby tiles. **Follow selection** locks the camera until you turn it off.
3. Choose **Show handles** for a solid model outline, dashed party boxes and dotted guides for other sprites.
   Drag the red X, green Y or blue Z handle, or focus one and use the arrow keys
   to move in eighths of a tile. Terrain uses the height axis only. Enter numbers
   in the inspector for precise positions, rotation and scale.
4. For a model, open **Model details** and choose **Edit mesh**. Pick a point in the
   wireframe or enter its vertex number. Move the point with the handles or enter
   its world coordinates. Connected faces follow that point. **Reset vertex** restores
   its original position on this model. **Done** returns to the field inspector.
5. Choose **Pin before** before a change and move the comparison slider. **Undo**
   and **Redo** step through edits. **Export edits** saves tile elevations,
   model transforms and edited points in model coordinates. Use **Import edits**
   on the same area and game version to reapply that JSON. Mesh changes affect
   this placement only. They leave the texture, triangle connections and collision data intact.
   Opening or resetting an area replaces the preview. The original disc stays unchanged.
6. For a playable mod, expand **Create OpenBOF mod**, enter a name and choose
   **Download ZIP**. Load the ZIP directly in the modern module with your own disc.
   By default the package contains only the manifest and your field edits.
   Select **Include current Luau script in this download** to add the current
   Scripts draft as `scripts/control.luau`. Only include trusted code. The option
   resets after download. Keep the same name
   when updating a mod for an area. To edit it again, extract `field/edits.json`
   and choose **Import edits** on the matching area.

   ```sh
   openbof --disc "$BOF3_DISC" --game /path/to/game_modern.so --mod /path/to/mod.zip
   ```

7. Choose **Scripts** to open or write Luau, then **Validate**. **Run live** executes
   trusted code in the current game. **Save script** downloads the source.
   Drafts and undo history stay in the tab when switching between Compare and Studio.
   Save before closing or reloading. The public comparison pages never receive drafts.

## Studio workbench

- **Three-pane docking layout**: Resizable Explorer, central neutral grading stage, and technical Inspector with Focus Mode (`F`) and responsive mobile drawers.
- **Unified media comparison**: Synchronized lockstep A/B HD MP4 playback (`Wipe`, `Side-by-Side`, `Blink`, `Before`, `After`), DaVinci-style frame stepping (`,` / `.`), horizontal and vertical wipe sliders, Onion Skin, live `<canvas>` Pixel Diff (`1x/4x/8x/16x`), 2x crop zoom, and `@panzoom/panzoom` fullscreen Lightbox.
- **Fast static boot**: Vite bundles all Compare track manifests into a single `compare-index.json` request on boot and lazy-loads `matrix.json` and `spells/manifest.json` on demand.
- **Zero-copy Live Engine bridge**: Connects to a local Studio Server (`/api/v1/*`) or mounts a local game folder via zero-copy `File.slice()` streaming over a strict origin-checked `bof3:*` `postMessage` bridge.

## Discussions, reproduction, and docs

Each preview track has a GitHub Discussion, linked from the Inspector's **Discuss this preview** action and from the [preview guide](docs/previews.md). The guide lists every track with its live URL, discussion thread, related public pull requests, and the first-entry CLI command and `bof3.toml` `[video]` settings from **Run in Game**; use **Run in Game** in the workbench for any other entry.

Feedback, regressions, and requests for more comparisons belong in each track's discussion. Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md) and must include the preview link, discussion link, reproduction steps, and how to contribute.

## Keyboard shortcuts

Open the Inspector with `]` for the full shortcut list. Use Cmd in place of Ctrl on Mac.
Press `Ctrl+K` to search commands, `/` to search the Explorer or `F` to focus the stage.
Escape closes the active dialog or leaves focus mode. Typing and live engine input take
priority over stage shortcuts.

Use `Alt+1` through `Alt+6` for Overview, Sprite & Anim, Area & Lighting, Data & L10n,
Audio and Pipeline & Export. Sprite, data and audio presets open filtered asset catalogs.
The area preset opens the field editor. Pipeline review needs a connected pipeline index.

Use `Ctrl+Z` to undo, `Ctrl+Shift+Z` or `Ctrl+Y` to redo and `Ctrl+S` to save the active
edit. Save follows the visible editor action, including script and field patch downloads.
Text fields keep their native undo and redo history.

## Stack

- **UI**: Svelte 5 (runes), official `shadcn-svelte` (`bits-ui`, `paneforge`, `svelte-sonner`, `mode-watcher`), Tailwind CSS v4, `@lucide/svelte`, `@tanstack/svelte-virtual`, `@panzoom/panzoom`, `fuse.js`, `zod/mini`
- **Build & QA**: Vite 8, TypeScript 7 (`svelte-check`), Node native test runner (`node --test`) with parallel `ffprobe` media gates and zero-orphan verification

## Container and Komodo deployment

The Compose file pins a published gallery image by commit and digest. Update both values together
after verifying the new image. The server exposes port `8080` and `GET /health`. Run the same
Compose file locally or in Komodo.

```bash
docker compose up -d
```

## Local development

From a fresh clone with Node 26 (`.node-version`) and `ffprobe` (from `ffmpeg`) on `PATH`:

```sh
git clone https://github.com/raulcorreia7/bof3-previews.git
cd bof3-previews
make setup   # npm ci from package-lock.json
make format-check # verify Markdown with dprint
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
