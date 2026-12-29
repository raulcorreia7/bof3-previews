# Agent guide

`bof3-previews` owns visual before/after previews for Breath of Fire III remaster assets, lighting,
shadows, spells, VFX, boss widescreen, and UI/fonts. Live gallery:
https://raulcorreia7.github.io/bof3-previews/

## Separation of concerns

- `bof3-previews` is the single home for real engine-rendered visual previews (`Compare`, `Matrix`, and `Spells`), strictly separated by `project` (`enhanced`, `openbof3`, `assets`, `studio`), with synchronized before/after video & GIF playback, before/after wipe sliders, lightbox zoom, shareable URL state (`src/previews/urlState.ts`), and one-click in-game repro snippets (`src/previews/repro.ts`). Never add client-side fake effect sandboxes.
- `bof3-status` owns decompilation progress and charts only; never move visual galleries there.
- Never commit retail game data, disc images, private asset packs, local paths, or private repo or
  runner names.

## Preview and media standards

- Validate every manifest against `schema: 1` using `zod/mini` in `src/previews/schema.ts`.
- Encode ONLY true live engine-captured motion videos in `shorts/` as crisp `>= 1280x720` (`>= 24fps`) H.264 MP4s with `+faststart` (`<= 3.5 MB`) and companion full-cycle looping GIFs (target `>= 720px` wide at `15fps`, `<= 8 MB`, preferring per-frame 256-color `stats_mode=single` + `paletteuse=new=1:dither=floyd_steinberg:diff_mode=rectangle`, stepping down dither/scale/fps only for long or full-screen clips to stay within `8 MB`) via `npm run pack-media`. Never generate fake still-image crossfade or Ken-Burns slideshow videos, never truncate GIF durations, and never crunch GIFs below 256 colors; stills-only tracks display high-res Before/After stills cleanly until true live-motion captures arrive.
- **Unobstructed full-preview animations (no fake wipe bars)**: Generate animated GIFs and full-frame MP4 shorts as clean, full, unobstructed previews that play smoothly from start to a proper complete ending (no artificial vertical wipe lines cutting across animated GIFs).
- **Synchronized Before/After Live-Motion Pairs**: Tracks with paired live captures include matched-duration `*-before.mp4` and `*-after.mp4` pairs (`>= 1280px` wide, `<= 3.5 MB`) played in lockstep (`CompareStage.tsx`) with `Side-by-Side`, live `Wipe`, `Before`, `After`, and `GIF` modes.
- **Real original engine playback audio only (zero fake audio)**: Preserve real engine playback audio captured with `--audio-out` cleanly as AAC 128k stereo (`hasAudio: true`, `audioNote: "Original engine playback audio"`). Never inject synthetic/generated/procedural `aevalsrc` or `anullsrc` audio; if a capture is video-only, encode it cleanly silent with `-an` (`hasAudio: false`, omitting `audioNote`).
- **Direct Discord-playable URLs**: Always publish direct GitHub Pages MP4 URLs (`https://raulcorreia7.github.io/bof3-previews/shorts/<name>.mp4`) with `+faststart` and `<= 3.5 MB` so clips embed and play directly in Discord.
- Keep comparisons honest with real-disc captures, clear before/after labels, zoom targets, and reproducible in-game settings.

## Visual, asset, and UI PR evidence standard

- Structure PRs as `## Summary`, `## Visual Proof`, and `## Verification`.
- Host allowlisted visual proof in `raulcorreia7/bof3-previews` (never `bof3-status`) and embed HTTP-200 verified raw URLs directly in the PR body.
- Include before/after lossless WebP comparisons with 2x crops and shareable track links, covering setting, aspect (`4:3`, `16:10`, `16:9`, `21:9`/`4:1`), preset, and Vanilla 0-LSB control permutations.
- Attach compact looping MP4 (`<= 3.5 MB`, `-movflags +faststart`, direct Discord-playable Pages URL) and full-cycle per-frame 256-color GIF (`<= 8 MB`) shorts for animated, motion, water, battle, or UI-feel changes. Preserve real original engine playback audio (`--audio-out`) only; never inject fake generated/procedural audio.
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
