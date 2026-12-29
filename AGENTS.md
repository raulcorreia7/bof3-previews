# Agent guide

`bof3-previews` owns visual before/after previews for Breath of Fire III remaster assets, lighting,
shadows, spells, VFX, boss widescreen, and UI/fonts. Live gallery:
https://raulcorreia7.github.io/bof3-previews/

## Separation of concerns

- `bof3-previews` is the single home for visual previews: `Shorts`, `Matrix`, and `Tracks`,
  before/after sliders, lightbox zoom, shareable URL state (`src/previews/urlState.ts`), and
  one-click in-game repro snippets (`src/previews/repro.ts`).
- `bof3-status` owns decompilation progress and charts only; never move visual galleries there.
- Never commit retail game data, disc images, private asset packs, local paths, or private repo or
  runner names.

## Preview and media standards

- Validate every manifest against `schema: 1` using `zod/mini` in `src/previews/schema.ts`.
- Encode clips in `Shorts` as H.264 MP4s with `+faststart` (`<= 2.0 MB`, full complete animation cycle with clean lead-in and settle hold) and ALWAYS include a companion looping GIF (`<= 1.2 MB`, 480px to 640px, 10 to 15 fps, two-pass `palettegen`/`paletteuse`). Every active non-archived track in `catalog.json` must resolve to a linked MP4 + GIF in `shorts/manifest.json`.
- **Unobstructed full-preview animations (no fake wipe bars)**: Generate animated GIFs and full-frame MP4 shorts as clean, full, unobstructed previews that play smoothly from start to a proper complete ending (no artificial vertical wipe lines cutting across animated GIFs).
- **Both Stills and Playable Animations on every track card**: Keep interactive Before/After stills sliders alongside inline `Video` / `GIF` playback with Play/Pause, Replay, Loop toggle, Unmute/Mute sound toggle, and synchronized `After` | `Before` | `Both Playing` comparison whenever paired before/after media exists.
- Any audio track must be 100% original procedural ambient audio (`hasAudio: true`, `audioNote: "Original procedural ambient audio; no retail game audio"`, AAC 96k stereo). Never commit retail game audio.
- Keep comparisons honest with real-disc captures, clear before/after labels, zoom targets, and reproducible in-game settings.

## Visual, asset, and UI PR evidence standard

- Structure PRs as `## Summary`, `## Visual Proof`, and `## Verification`.
- Host allowlisted visual proof in `raulcorreia7/bof3-previews` (never `bof3-status`) and embed HTTP-200 verified raw URLs directly in the PR body.
- Include before/after lossless WebP comparisons with 2x crops and shareable track links, covering setting, aspect (`4:3`, `16:10`, `16:9`, `21:9`/`4:1`), preset, and Vanilla 0-LSB control permutations.
- Attach compact looping MP4 (`<= 2.5 MB`, `-movflags +faststart`) and optional GIF (`<= 1.5 MB`) shorts for animated, motion, water, battle, or UI-feel changes. Any included audio must be original procedural synthesis only.
- **Per-spell VFX validation rule**: Every spell, breath, status aura, or battle VFX change must be individually selectable, animated (looping GIF or MP4), previewable (before/after slider + Pixel-Diff mode), and validated in `public/previews/spells/manifest.json` (`schema: 1`) with honest visual bug checklist items (`shadows_preserved`, `grounded_anchor`, `no_stray_pixels`, `vanilla_parity`) and empirical finding notes. Never bundle spells into an uninspectable contact sheet alone.

## UI and layout craft

- Target WCAG `>= 4.5:1` contrast (with an AAA option), XAG 101/102 non-color focus indicators,
  SMPTE safe zones, and `<= 100ms` zero-lockout interruptible interactions.
- Never stretchy: preserve 1:1 uniform square-pixel aspect with aspect-aware clamped logical bounds
  across `4:3` through `32:9`.
- Never boxy: use soft radii, layered translucent surfaces, delicate hairlines, generous whitespace,
  and crisp focus pills.
- Offer iterative selectable options for layout density (`Modern`, `Compact`, `Handheld`, `Classic`),
  themes, motion feel (`Instant`, `Crisp`, `Fluid`), and compare behaviors.

## Library-first and zero sprawl

- Reuse the existing stack (`SolidJS`, `@kobalte/core`, `@panzoom/panzoom`, `fuse.js`,
  `img-comparison-slider`, `lucide-solid`, Tailwind v4, `zod/mini`) instead of writing custom
  widgets or standalone wrapper scripts.
- Delete dead wrappers, duplicate tests, and unused assets whenever touching an area.

## Verification and hygiene

- Run `npm run lint`, `npm test`, and `npm run build` before pushing.
- Turn every escaped schema, URL-state, media, or layout defect into a permanent `test/*.test.ts`
  regression test.
- Verify every claim empirically and report caveats honestly.
- Use Conventional Commits without AI co-author trailers, em/en dashes, or spaced double-hyphen
  separators.
