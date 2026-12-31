# Agent guide

`bof3-previews` owns visual before/after previews for Breath of Fire III remaster assets, lighting,
shadows, water, spells, VFX, boss widescreen, and UI/fonts. Live workbench:
https://raulcorreia7.github.io/bof3-previews/

## Separation of concerns

- `bof3-previews` is the single home for real engine-rendered visual previews (`Compare`, `Matrix`,
  and `Spells`), strictly separated by `project` (`enhanced`, `openbof3`, `assets`, `studio`), with
  synchronized before/after HD MP4 video playback, before/after wipe sliders, lightbox zoom,
  shareable URL state (`src/lib/urlState.ts`), and one-click in-game repro snippets
  (`src/lib/repro.ts`). Never add client-side fake effect sandboxes.
- `bof3-status` owns decompilation progress and charts only; never move visual galleries there.
- Strict privacy boundary: never commit retail game data, disc images, private asset packs, local
  filesystem paths, or private repository/runner names.

## Preview, media, and PR evidence standards

- Validate every manifest against `schema: 1` using `zod/mini` in `src/lib/schema.ts`.
- Publish compact `>= 1280x720` (`>= 24fps`) `+faststart` H.264/AAC MP4 clips (`<= 3.5 MB`) and
  lossless WebP stills/posters/2x crops via `npm run pack-media`, with zero redundant `.gif`
  exports. Never generate fake still-image crossfade or Ken-Burns slideshow videos.
- Preserve real original engine playback audio captured with `--audio-out` only (AAC 128k stereo,
  `hasAudio: true`, `audioNote: "Original engine playback audio"`). Never inject synthetic or
  procedural audio; encode genuinely silent captures with `-an` (`hasAudio: false`, omitting
  `audioNote`).
- Generate unobstructed full-frame MP4 previews (no baked-in wipe bars) and matched-duration
  `*-before.mp4` / `*-after.mp4` pairs played in lockstep (`MediaCompareStage.svelte`) with
  `Wipe`, `Side-by-Side`, `Blink`, `Before`, and `After` modes using persistent `<video>` elements.
- Publish direct GitHub Pages MP4 URLs (`https://raulcorreia7.github.io/bof3-previews/shorts/<name>.mp4`)
  so clips embed and play directly in Discord.
- Keep `public/previews/` free of orphaned media files; `test/previews.test.ts` enforces a permanent
  zero-orphan gate across all manifests.
- Per-spell VFX validation: every spell, breath, status aura, or battle VFX change must be
  individually selectable, animated (looping WebP or MP4), inspectable (wipe slider + Pixel Diff),
  and validated in `public/previews/spells/manifest.json` (`schema: 1`) with honest empirical notes.

## Studio UI and engineering standards

- Author 100% strict TypeScript (`npm run lint` clean, zero handwritten `.js`/`.mjs`/`.cjs` files).
- Reuse `Svelte 5` (runes), official `shadcn-svelte` (`src/lib/components/ui/`, `bits-ui`,
  `paneforge`, `svelte-sonner`, `mode-watcher`), Tailwind CSS v4, `@lucide/svelte`,
  `@tanstack/svelte-virtual`, `@panzoom/panzoom`, `fuse.js`, and `zod/mini`. Never hand-roll UI
  primitives when an official `shadcn-svelte` component exists.
- Self-host subsetted WOFF2 fonts offline (`@fontsource-variable/inter` and
  `@fontsource-variable/jetbrains-mono`); zero external CDN font requests.
- Keep boot fast: `vite.config.ts` emits `compare-index.json` so initial Compare boot makes 1 JSON
  request and lazy-loads `matrix.json` and `spells/manifest.json` on demand.
- Keep zero-config sane defaults: auto-probe `/api/v1/*` on non-`*.github.io` hosts and auto-wire
  same-origin WASM engine and disc endpoints when available (gracefully silent on static hosts),
  provide a 1-click Local Game Folder picker (`showDirectoryPicker` with `webkitdirectory`
  fallback), and enforce strict `postMessage` origin checks (`isAllowedRuntimeOrigin`, zero `"*"`
  wildcards) in `LiveEngineViewport.svelte`.
- Order multi-repo PRs and tracks chronologically by `updated_at` timestamp, never raw cross-repo
  PR numbers.
- Target WCAG `>= 4.5:1` contrast, `>= 44px` coarse/mobile touch targets, 1:1 uniform pixel aspect
  ratio, soft layered surfaces, and delete dead wrappers/assets whenever touching an area.

## Data-driven track authoring

- Never hardcode per-track share summaries, OG cover crops, or launcher tables in `vite.config.ts`
  or `src/lib/repro.ts`.
- Landing covers (`index`, `studio`, `play`) and per-project launcher defaults live in
  `public/previews/site.json` (`SiteConfigSchema`, `schema: 1`).
- Per-track share metadata lives declaratively under `share: { summary?, og?: { src?, crop?: { x, y, w, h }, mode?: "cover" | "card", padColor? } }`
  in `public/previews/catalog.json` (or in the track's own `manifest.json`). `compileOgFilter()` in
  `vite.config.ts` compiles structured crop/card specs into safe FFmpeg filters with zero raw `-vf`
  strings in JSON.
- Per-track and per-entry repro overrides live declaratively under
  `repro: { launcher?, cli?, args?, preset?, encounter?, area?, origin?, cameraOffsetY? }`.

## Previewing changes and PR previews

- Run `make preview` to build `dist/` with `BOF3_REQUIRE_OG_COVERS=1` and serve the built gallery at
  `http://127.0.0.1:4173/` (override with `PORT=`).
- Every pull request builds `dist/` with `BOF3_REQUIRE_OG_COVERS=1`, publishes a Markdown preview
  summary to the workflow step summary and sticky PR comment, and uploads `dist/` as artifact
  `pr-preview-pr<N>` (retained 7 days).
- Run `make preview-pr PR=<num>` to download and serve any open PR's built preview artifact locally.

## Worktree, verification, and Git hygiene

- Work on a topic branch in a dedicated worktree (`git worktree add ../bof3-previews-<topic> -b <topic>`)
  and disable `core.fsmonitor` in the worktree (`git config --local core.fsmonitor false`). Never
  create worktrees or build directories under `/tmp` (Linux `tmpfs` RAM exhaustion).
- Run `npm run lint`, `npm test`, and `npm run build` before pushing. Turn every escaped schema,
  URL-state, media, or layout bug into a permanent `test/*.test.ts` regression test.
- Use Conventional Commits with natural author only (zero AI co-author trailers, zero em/en dashes,
  zero spaced double-hyphen separators).
