# Agent guide

`bof3-previews` owns visual before/after previews for Breath of Fire III remaster assets,
lighting, shadows, water, spells, VFX, boss widescreen, and UI. Live workbench:
https://raulcorreia7.github.io/bof3-previews/

## Boundaries

- Previews are data: tracks, landing covers, share data, and repro steps live in
  `public/previews/` (`catalog.json`, `site.json`, track `manifest.json`). Never hardcode
  per-track share, OG, or launcher tables in source.
- Validate manifests against `schema: 1` (`src/lib/schema.ts`). Keep zero orphaned media and no
  GIFs.
- Media gates: lossless WebP stills; matched MP4 pairs at `>= 1280x720`, 6-12s, `<= 8 MB`,
  `+faststart` H.264/AAC with original engine playback audio only. No synthetic slideshow clips.
- `docs/previews.md` must keep one `track-<id>` anchor per catalog track and each track's GitHub
  Discussion URL. Tests enforce both.
- Never commit retail game data, disc images, private asset packs, local paths, or private
  repository or runner names. `bof3-status` owns decomp progress only; do not add client-side
  effect sandboxes.
- Author strict TypeScript and reuse existing Svelte 5, shadcn-svelte, Tailwind, and Zod helpers.

## Checks and commits

- `make setup`, `make format-check`, `make check` (lint, tests, production build). `make preview`
  builds and serves locally with OG covers; `make preview-pr PR=<num>` serves a CI preview bundle.
- Work on a topic branch in a worktree outside `/tmp`. Use Conventional Commits with natural
  author metadata.
- Write plain, concise text in docs, comments, and PRs. Skip filler and unnecessary jargon; use
  exact domain terms when they add precision.
