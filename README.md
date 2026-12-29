# bof3-previews

Visual before/after previews for Breath of Fire III 2D-native remaster assets, modern lighting & shadows, spells & VFX, boss widescreen, and UI & fonts.

Live gallery: https://raulcorreia7.github.io/bof3-previews/

## Featured Tracks

- `modern-assets`: Canonical Wave 4 across 15 verified scenes (504 packs, 94,251 2D-native 4x sprite keys, 142,394 normal/ORM pairs, 24-category minimal JRPG icons)
- `cinematic-atmosphere`: Filmic Neutral grading, continuous sun path, weather/storm wet-stone cooling, depth haze, and material fixes
- `radiance-bleed`: Radiance cascade bleed fix before/after comparisons and preset progressions
- `room-key`: Indoor room-key shadow steering toward windows and lamps with near-wall occlusion
- `dark-lab-dev-room`: Dark Chrysm Lab v2 dynamic lighting across Vanilla, 2D HD, and Diorama presets
- `camera-interp`: 60 Hz and 120 Hz camera interpolation across 4:3, 16:9, 21:9, and 32:9 aspects
- `spell-vfx`: Integrated modern spell and battle VFX captures
- `spell-vfx-all`: Full-roster modern spell VFX highlights (212 action IDs, 18 dragon breaths, 47 four-tier sets, actor-spill capped, 0 VUIDs)
- `gaist-contours`: Joint-relative full-wing contours and Dragon Lord 16:9 lateral space
- `gaist-widescreen`: Typed boss SpriteCompletion and widescreen edge-anchor framing captures
- `gaist-fix`: Cliff Gaist and duel torch flame restoration captures
- `modern-font`: Built-in BOF3 Modern Regular and Bold typeface at 1440p and 720p/200%
- `mods-ui`: Mods manager, Display, Atmosphere, and Visual FX overlays with Live Preview Peek docks
- `unlit-lanterns`, `mount-lighting`, `sky-bounds`, `stage-landings`, `actor-pigment`, `carrier-surfaces`, `elevator-fix`: Targeted lighting, camera, and rendering bugfix verification bundles

## Local Development

```bash
npm ci
npm run lint
npm test
npm run build
npm run dev
```

## Legal

A fan project, not affiliated with or endorsed by Capcom. Breath of Fire is a Capcom trademark. No retail game data or private asset packs are included.
