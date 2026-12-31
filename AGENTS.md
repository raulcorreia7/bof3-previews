# Agent guide

`bof3-previews` owns visual before/after previews for Breath of Fire III remaster assets, lighting,
shadows, water, spells, VFX, boss widescreen, and UI/fonts. Live workbench:
https://raulcorreia7.github.io/bof3-previews/

## Architecture, privacy, and data-driven scope

- Single home for real engine-rendered visual previews (`Compare`, `Matrix`, `Spells`), strictly
  separated by `project` (`enhanced`, `openbof3`, `assets`, `studio`) with synchronized before/after
  HD MP4 playback, wipe sliders, lightbox zoom, canonical URL state (`src/lib/urlState.ts`), and
  one-click repro snippets (`src/lib/repro.ts`). `bof3-status` owns decomp progress and charts only;
  never add fake client-side effect sandboxes.
- Strict privacy boundary: never commit retail game bytes, disc images, private asset packs, local
  filesystem paths, or private repository/runner names.
- 100% data-driven tracks: landing covers (`index`, `studio`, `play`) and per-project launcher
  defaults live in `public/previews/site.json` (`SiteConfigSchema`, `schema: 1`). Per-track
  `share` (`summary`, structured `og.crop`/`mode`/`padColor` compiled safely via `compileOgFilter()`
  with zero raw `-vf` strings) and `repro` overrides live in `public/previews/catalog.json` or track
  `manifest.json`. Never hardcode per-track share, OG, or launcher tables in `vite.config.ts` or
  `src/lib/repro.ts`.
- Order multi-repo PRs and tracks chronologically by `updated_at` timestamp, never raw cross-repo
  PR numbers.

## Media, video sync, and zero-sprawl standards

- Validate every manifest against `schema: 1` (`zod/mini` in `src/lib/schema.ts`); enforce zero
  orphaned files under `public/previews/` and zero `.gif` exports.
- Publish full-arc `>= 1280x720` (`>= 24fps`, ~6-12s: before lead-in, during full effect/impact,
  and after with reactions, damage, recoil, and settle) `+faststart` H.264/AAC MP4 clips
  (`<= 8.0 MB`, staying under Discord's 10 MB embed ceiling without CRF-28 degradation) and
  lossless WebP stills/posters/2x crops via `npm run pack-media`; never generate synthetic
  still-image crossfade or Ken-Burns slideshow videos.
- Preserve real original engine `--audio-out` audio only (AAC 128k stereo, `hasAudio: true`,
  `audioNote: "Original engine playback audio"`). Encode genuinely silent captures with `-an`
  (`hasAudio: false`, omitting `audioNote`).
- Visual proof fidelity: keep luminous crystals and Dragon Gene emissions hue-locked and subtle
  with zero unintended color shift or over-brightening; validate UI previews as a 1:1 authentic
  visual look delivered through a modern, flexible full game UI port.
- Publish unobstructed full-frame matched-duration `*-before.mp4` / `*-after.mp4` pairs played in
  lockstep (`MediaCompareStage.svelte`) with persistent `<video>` elements, direct GitHub Pages MP4
  URLs for Discord playback, and per-spell VFX proofs in `public/previews/spells/manifest.json`.
- Fundamental architecture and zero-sprawl ablation: fix root causes instead of adding workarounds;
  delete dead wrappers, legacy assets, and duplicate or low-value tests and scripts whenever
  touching an area.

## Studio UI, performance, and responsive UX

- Author 100% strict TypeScript (`npm run lint` clean, zero handwritten `.js`/`.mjs`/`.cjs`); reuse
  Svelte 5 runes, official `shadcn-svelte` (`src/lib/components/ui/`, `bits-ui`, `paneforge`,
  `svelte-sonner`, `mode-watcher`), Tailwind CSS v4, `@lucide/svelte`, `@tanstack/svelte-virtual`,
  `@panzoom/panzoom`, `fuse.js`, and `zod/mini` rather than hand-rolling primitives.
- Self-host subsetted WOFF2 fonts offline (`@fontsource-variable/inter`,
  `@fontsource-variable/jetbrains-mono`); keep initial Compare boot `<= 140 KiB` gzipped JS (0 lazy
  Studio/Live/Matrix/Spells bytes) with `compare-index.json` 1-request startup.
- Sane zero-config runtime defaults: auto-probe `/api/v1/*` on non-`*.github.io` hosts, persist only
  `origin: "user"` overrides, support 1-click Local Game Folder (`showDirectoryPicker` with
  `webkitdirectory` fallback), and enforce strict `postMessage` origin checks
  (`isAllowedRuntimeOrigin`, zero `"*"` wildcards) plus `MessageChannel` byte-range streaming in
  `LiveEngineViewport.svelte`.
- Enforce WCAG `>= 4.5:1` contrast, `>= 44px` coarse/mobile touch targets, scrollable
  non-overlapping short-height layouts (`320x568`, `844x390`), and compact narrow-screen headers
  (`< 440px`) with zero clipped controls.

## Previews, shift-left verification, and Git hygiene

- Local and PR previews: run `make preview` (`BOF3_REQUIRE_OG_COVERS=1` build + local serve on
  `PORT ?= 4173`) and `make preview-pr PR=<num>` (downloads and serves CI's 7-day
  `pr-preview-pr<N>` artifact). PR CI publishes step summaries, sticky PR comments, and
  `pr-preview-pr<N>`.
- Shift-left gates before pushing: `npm run lint`, `npm test` (Zod schemas, OG framing,
  zero-ellipsis share HTML, `<= 140 KiB` boot budget, video sync),
  `BOF3_REQUIRE_OG_COVERS=1 npm run build`, and headless Chromium E2E (`node e2e/verify.ts`)
  covering desktop and mobile (`390x844`, `320x568`, `844x390`) visual and hit-test non-overlap
  checks.
- Work on a topic branch in an isolated worktree
  (`git worktree add ../bof3-previews-<topic> -b <topic>`) with `core.fsmonitor false` (never under
  `/tmp`). Use Conventional Commits with natural author only (zero AI co-author trailers, zero
  em/en dashes, zero spaced double-hyphens).
