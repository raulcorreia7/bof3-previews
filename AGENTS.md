# Agent guide

`bof3-previews` owns visual before/after previews for Breath of Fire III remaster assets, lighting,
shadows, spells, VFX, boss widescreen, and UI/fonts. Live gallery:
https://raulcorreia7.github.io/bof3-previews/

## Separation of concerns

- `bof3-previews` is the single home for real engine-rendered visual previews (`Compare`, `Matrix`,
  and `Spells`), strictly separated by `project` (`enhanced`, `openbof3`, `assets`, `studio`), with
  synchronized before/after HD MP4 video playback, before/after wipe sliders, lightbox zoom,
  shareable URL state (`src/previews/urlState.ts`), and one-click in-game repro snippets
  (`src/previews/repro.ts`). Never add client-side fake effect sandboxes.
- `bof3-status` owns decompilation progress and charts only; never move visual galleries there.
- Strict privacy boundary: never commit retail game data, disc images, private asset packs, local
  filesystem paths, or private repository/runner names.

## Preview, media, and PR evidence standards

- Validate every manifest against `schema: 1` using `zod/mini` in `src/previews/schema.ts`.
- Publish compact `>= 1280x720` (`>= 24fps`) `+faststart` H.264/AAC MP4 clips (`<= 3.5 MB`) and
  lossless WebP stills/posters/2x crops via `npm run pack-media`, with zero redundant `.gif`
  exports. Never generate fake still-image crossfade or Ken-Burns slideshow videos.
- Preserve real original engine playback audio captured with `--audio-out` only (AAC 128k stereo,
  `hasAudio: true`, `audioNote: "Original engine playback audio"`). Never inject synthetic or
  procedural audio; encode genuinely silent captures with `-an` (`hasAudio: false`, omitting
  `audioNote`).
- Generate unobstructed full-frame MP4 previews (no baked-in wipe bars) and matched-duration
  `*-before.mp4` / `*-after.mp4` pairs played in lockstep (`CompareStage.tsx`) with `Side-by-Side`,
  live `Wipe`, `Blink`, `Before`, and `After` modes.
- Publish direct GitHub Pages MP4 URLs (`https://raulcorreia7.github.io/bof3-previews/shorts/<name>.mp4`)
  so clips embed and play directly in Discord.
- Structure visual PRs as `## Summary`, `## Visual Proof`, and `## Verification` with HTTP-200
  verified raw URLs, setting/aspect/preset/Vanilla 0-LSB permutations, and shareable track links.
- Per-spell VFX validation: every spell, breath, status aura, or battle VFX change must be
  individually selectable, animated (looping WebP or MP4), inspectable (wipe slider + Pixel-Diff),
  and validated in `public/previews/spells/manifest.json` (`schema: 1`) with honest empirical notes.

## Studio UI and engineering standards

- Author 100% strict TypeScript (`tsc -p .` clean, zero handwritten `.js`/`.mjs`/`.cjs` files).
- Reuse `SolidJS`, `@kobalte/core`, Tailwind CSS v4, `lucide-solid`, `@panzoom/panzoom`, `fuse.js`,
  and `zod/mini`, composing UI controls from the `shadcn`-grade `src/ui/` primitive library.
- Self-host subsetted WOFF2 fonts offline (`@fontsource-variable/inter` and
  `@fontsource-variable/jetbrains-mono`); zero external CDN font requests.
- Keep zero-config sane defaults: auto-probe `/api/v1/*` on boot and auto-wire same-origin WASM
  engine and disc endpoints when available (gracefully silent on static hosts), provide a 1-click
  Local Game Folder picker (`showDirectoryPicker` with `webkitdirectory` fallback), and support
  LAN/Tailscale URLs.
- Order multi-repo PRs and tracks chronologically by `updated_at` timestamp, never raw cross-repo
  PR numbers.
- Target WCAG `>= 4.5:1` contrast, `>= 44px` coarse/mobile touch targets, 1:1 uniform pixel aspect
  ratio, soft layered surfaces, and delete dead wrappers/assets whenever touching an area.

## Worktree, verification, and Git hygiene

- Work on a topic branch in a dedicated worktree (`git worktree add ../bof3-previews-<topic> -b <topic>`)
  and disable `core.fsmonitor` in the worktree (`git config --local core.fsmonitor false`). Never
  create worktrees or build directories under `/tmp` (Linux `tmpfs` RAM exhaustion).
- Run `npm run lint`, `npm test`, and `npm run build` before pushing. Turn every escaped schema,
  URL-state, media, or layout bug into a permanent `test/*.test.ts` regression test.
- Use Conventional Commits with natural author only (zero AI co-author trailers, zero em/en dashes,
  zero spaced double-hyphen separators).
