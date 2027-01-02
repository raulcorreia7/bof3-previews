# Preview catalog, reproduction, and discussions

This repository is the single home for real engine-rendered before/after previews for Breath of Fire III remastering. The live workbench is https://raulcorreia7.github.io/bof3-previews/.

Every track in `public/previews/catalog.json` has a GitHub Discussion. Open the track in the workbench and use **Discuss this preview** in the Inspector, or follow the links below. This page lists every track with its live preview, discussion, related public pull requests, manifest, and the first-entry command and settings that reproduce the comparison.

## Prerequisites and reproduction

1. Install BOF3 Enhanced from the [latest release](https://github.com/raulcorreia7/bof3-enhanced/releases/latest) and point it at your own US PlayStation disc image (`SLUS-00422`). No retail game data is bundled.
2. Open the live preview and select the comparison you want. The **Run in Game** popover copies the exact CLI command and `[video]` snippet for that entry. The snippets below show the first entry of each track.
3. Run `bof3-enhanced --disc "Breath of Fire III (USA).cue"` with the CLI flags shown, or paste the `[video]` keys into `bof3.toml`. The workbench labels the TOML tab `settings.toml`; the file is `bof3.toml`, documented in the [BOF3 Enhanced settings reference](https://github.com/raulcorreia7/bof3-enhanced/blob/main/docs/settings.md).
4. For the Modern Assets track (`modern-assets`), enable the Wave 4 materials and sprites pack from `./mods` and pass `--mods-dir ./mods`.
5. OpenBOF3 tracks are published visual proof captures; the workbench **Run in Game** popover still shows the CLI command and `[video]` snippet attached to each captured entry.

## Discussions and contributions

- Preview feedback, regressions, questions, and requests for more comparisons belong in the track's [GitHub Discussion](https://github.com/raulcorreia7/bof3-previews/discussions). Mod packs have their own discussions in [bof3-mods Discussions](https://github.com/raulcorreia7/bof3-mods/discussions), listed in the pack guide.
- To add or change a preview, edit `public/previews/<track>/manifest.json` and `public/previews/catalog.json`. Keep `schema: 1` valid, use lossless WebP stills and compact `>= 1280x720` `+faststart` H.264/AAC MP4 clips (`<= 3.5 MB`), preserve original engine playback audio only, and leave no orphaned media. Create or reuse the track's discussion thread and store its URL in the catalog entry.
- Pull requests include the preview link, discussion link, steps to reproduce, and how to contribute. Run `npm ci` and `make check` (`npm run lint`, `npm test`, `npm run build`). Read [CONTRIBUTING.md](../CONTRIBUTING.md) and [AGENTS.md](../AGENTS.md).
- Engine and feature changes go to [bof3-enhanced](https://github.com/raulcorreia7/bof3-enhanced) or [bof3-decomp](https://github.com/raulcorreia7/bof3-decomp); link the preview URL and discussion in that pull request.

## Track index

| Track | Project | Category | Preview | Discussion | Pull requests |
| - | - | - | - | - | - |
| [OpenBOF3 #265 field shadows, foot contact and guardian wings](#track-openbof3-265-shadows) | OpenBOF3 | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-265-shadows&group=timeline) | [#111](https://github.com/raulcorreia7/bof3-previews/discussions/111) | None |
| [OpenBOF3 Stage 5: Grounded CSM, HDR Spell Lights, Reactive Shadows & Click-Free Audio](#track-openbof3-stage5-modern-visuals) | OpenBOF3 | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage5-modern-visuals) | [#94](https://github.com/raulcorreia7/bof3-previews/discussions/94) | None |
| [OpenBOF3 Stage 4: Real 3D Field CSM Shadows, Hue-Locked Amethyst Crystal Glow & Organic Character Auras](#track-openbof3-stage4-real-3d-csm) | OpenBOF3 | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage4-real-3d-csm) | [#89](https://github.com/raulcorreia7/bof3-previews/discussions/89) | None |
| [OpenBOF3 Stage 3: Zero-Limits Live Edit, Calibrated Sun Cascades & 35-Boss Camera Fixes](#track-openbof3-stage3-zero-limits) | OpenBOF3 | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage3-zero-limits) | [#81](https://github.com/raulcorreia7/bof3-previews/discussions/81) | None |
| [OpenBOF3 Stage 2: 4-Plane Modernization, 1.0x Neutral Palette, Authentic Boss 19/24 & Steel Beach Kyrie](#track-openbof3-stage2-modern-4plane) | OpenBOF3 | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage2-modern-4plane) | [#73](https://github.com/raulcorreia7/bof3-previews/discussions/73) | None |
| [OpenBOF3 v1.4.1 Widescreen, Spell VFX, Lasers & Japanese RmlUi](#track-openbof3-v141-production-hardening) | OpenBOF3 | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-v141-production-hardening) | [#57](https://github.com/raulcorreia7/bof3-previews/discussions/57) | [previews#6](https://github.com/raulcorreia7/bof3-previews/pull/6) |
| [OpenBOF3 v1.4.0 Authentic Gameplay, Lighting, Shadows & Water](#track-openbof3-v140-full-refactor) | OpenBOF3 | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-v140-full-refactor) | [#8](https://github.com/raulcorreia7/bof3-previews/discussions/8) | None |
| [Boss & Fighter Grounded Shadows](#track-boss-shadows-fix) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=boss-shadows-fix) | [#9](https://github.com/raulcorreia7/bof3-previews/discussions/9) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Chrysm Glow, Focused Myria Lasers & Spell Lights](#track-chrysm-lasers-fix) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=chrysm-lasers-fix) | [#10](https://github.com/raulcorreia7/bof3-previews/discussions/10) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [World-Space 3D Water & Weather Projection](#track-water-worldspace-fix) | BOF3 Enhanced | Water & Atmosphere | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=water-worldspace-fix) | [#11](https://github.com/raulcorreia7/bof3-previews/discussions/11) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Seamless Kyrie Rainbow & Battle Spell Continuity](#track-kyrie-stitch-fix) | BOF3 Enhanced | Spells & VFX | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=kyrie-stitch-fix) | [#12](https://github.com/raulcorreia7/bof3-previews/discussions/12) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Classic BOF3 Game-Textured RmlUi Overlays](#track-rmlui-classic-skin) | BOF3 Enhanced | UI, Fonts & Native Layouts | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=rmlui-classic-skin) | [#13](https://github.com/raulcorreia7/bof3-previews/discussions/13) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Softer Outdoor Shadows, Restrained Lighting & Window Beams](#track-softer-shadows) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=softer-shadows) | [#14](https://github.com/raulcorreia7/bof3-previews/discussions/14) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Rhapala & World Map Cloud Geometry Fix](#track-rhapala-cloud-fix) | BOF3 Enhanced | Bug Fixes | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=rhapala-cloud-fix) | [#15](https://github.com/raulcorreia7/bof3-previews/discussions/15) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Water Modernization & Fishing 91.5% GPU Optimization](#track-water-fishing-opt) | BOF3 Enhanced | Water & Atmosphere | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=water-fishing-opt) | [#16](https://github.com/raulcorreia7/bof3-previews/discussions/16) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Unified-Entity Battle Shimmer & Sprite Stitching](#track-battle-shimmer-stitch) | BOF3 Enhanced | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=battle-shimmer-stitch) | [#17](https://github.com/raulcorreia7/bof3-previews/discussions/17) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Smooth Sprite Outlines](#track-sprite-contours) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=sprite-contours) | [#18](https://github.com/raulcorreia7/bof3-previews/discussions/18) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Dauna Mine Suspended Cage Lanterns](#track-dauna-mine-lanterns) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dauna-mine-lanterns) | [#19](https://github.com/raulcorreia7/bof3-previews/discussions/19) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Luminous Materials (Chrysm, Angel Tower & Hall of Fire)](#track-luminous-materials) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=luminous-materials) | [#20](https://github.com/raulcorreia7/bof3-previews/discussions/20) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Universal Grounded Character Shadows](#track-universal-shadows) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=universal-shadows) | [#21](https://github.com/raulcorreia7/bof3-previews/discussions/21) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Middle Sea Cloud Shadows & Water Depth](#track-water-clouds-fix) | BOF3 Enhanced | Water & Atmosphere | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=water-clouds-fix) | [#22](https://github.com/raulcorreia7/bof3-previews/discussions/22) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Kyrie 105 & Spell VFX Cohesion](#track-vfx-cohesion) | BOF3 Enhanced | Spells & VFX | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=vfx-cohesion) | [#23](https://github.com/raulcorreia7/bof3-previews/discussions/23) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Authentic Dev Room Sandbox](#track-dev-room-sandbox) | BOF3 Enhanced | Dev Room & Tools | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dev-room-sandbox) | [#24](https://github.com/raulcorreia7/bof3-previews/discussions/24) | [#317](https://github.com/raulcorreia7/bof3-enhanced/pull/317) |
| [Unified Sprite Composition (Schema 2)](#track-sprite-composition) | BOF3 Enhanced | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=sprite-composition) | [#25](https://github.com/raulcorreia7/bof3-previews/discussions/25) | [#317](https://github.com/raulcorreia7/bof3-enhanced/pull/317) |
| [Steam Deck & Desktop Updater UI](#track-steam-deck-updater) | BOF3 Enhanced | UI, Fonts & Native Layouts | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=steam-deck-updater) | [#26](https://github.com/raulcorreia7/bof3-previews/discussions/26) | [#316](https://github.com/raulcorreia7/bof3-enhanced/pull/316) |
| [Gaist Wing Contours & Dragon Lord Widescreen](#track-gaist-contours) | BOF3 Enhanced | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=gaist-contours) | [#27](https://github.com/raulcorreia7/bof3-previews/discussions/27) | [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281) |
| [Sample 9 Guardian Party HUD](#track-guardian-party) | BOF3 Enhanced | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=guardian-party) | [#28](https://github.com/raulcorreia7/bof3-previews/discussions/28) | [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281) |
| [Boss Widescreen Edge-Anchor Archive](#track-gaist-widescreen) | BOF3 Enhanced | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=gaist-widescreen) | [#29](https://github.com/raulcorreia7/bof3-previews/discussions/29) | [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281) |
| [Cliff Gaist & Duel Flame Fix](#track-gaist-fix) | BOF3 Enhanced | Boss & Widescreen | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=gaist-fix) | [#30](https://github.com/raulcorreia7/bof3-previews/discussions/30) | [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281) |
| [Battle Shadows & Grounded Auras](#track-shadow-sovereignty) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=shadow-sovereignty) | [#31](https://github.com/raulcorreia7/bof3-previews/discussions/31) | [#312](https://github.com/raulcorreia7/bof3-enhanced/pull/312) |
| [Angler Thunder, Ragnarok & Timed Blow Fixes](#track-angler-thunder) | BOF3 Enhanced | Bug Fixes | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=angler-thunder) | [#32](https://github.com/raulcorreia7/bof3-previews/discussions/32) | [#310](https://github.com/raulcorreia7/bof3-enhanced/pull/310), [decomp#4126](https://github.com/raulcorreia7/bof3-decomp/pull/4126) |
| [Battle Occlusion: Frosted Glass & Chrysm Echo](#track-battle-reveals) | BOF3 Enhanced | Spells & VFX | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=battle-reveals) | [#33](https://github.com/raulcorreia7/bof3-previews/discussions/33) | [#308](https://github.com/raulcorreia7/bof3-enhanced/pull/308), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Seamless Scene & Battle Transitions](#track-seamless-transitions) | BOF3 Enhanced | Transitions, Motion & Audio | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=seamless-transitions) | [#34](https://github.com/raulcorreia7/bof3-previews/discussions/34) | [#309](https://github.com/raulcorreia7/bof3-enhanced/pull/309), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Modern Spell & Battle VFX](#track-spell-vfx) | BOF3 Enhanced | Spells & VFX | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=spell-vfx) | [#35](https://github.com/raulcorreia7/bof3-previews/discussions/35) | [#282](https://github.com/raulcorreia7/bof3-enhanced/pull/282) |
| [Modern Spell VFX (Full Roster)](#track-spell-vfx-all) | BOF3 Enhanced | Spells & VFX | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=spell-vfx-all) | [#36](https://github.com/raulcorreia7/bof3-previews/discussions/36) | [#282](https://github.com/raulcorreia7/bof3-enhanced/pull/282) |
| [Dynamic Water, Atmosphere & Auras](#track-dynamic-water-fx) | BOF3 Enhanced | Water & Atmosphere | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dynamic-water-fx) | [#37](https://github.com/raulcorreia7/bof3-previews/discussions/37) | [#307](https://github.com/raulcorreia7/bof3-enhanced/pull/307) |
| [Cinematic Atmosphere, Weather & Materials](#track-cinematic-atmosphere) | BOF3 Enhanced | Water & Atmosphere | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=cinematic-atmosphere) | [#38](https://github.com/raulcorreia7/bof3-previews/discussions/38) | [#289](https://github.com/raulcorreia7/bof3-enhanced/pull/289), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Actor Color Balance & Crisp Alpha](#track-actor-pigment) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=actor-pigment) | [#39](https://github.com/raulcorreia7/bof3-previews/discussions/39) | [#288](https://github.com/raulcorreia7/bof3-enhanced/pull/288), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |
| [Indoor Window & Candle Shadows](#track-room-key) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=room-key) | [#40](https://github.com/raulcorreia7/bof3-previews/discussions/40) | [#285](https://github.com/raulcorreia7/bof3-enhanced/pull/285) |
| [Hall of Fire Dodai Platform Shadows](#track-carrier-surfaces) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=carrier-surfaces) | [#41](https://github.com/raulcorreia7/bof3-previews/discussions/41) | [#284](https://github.com/raulcorreia7/bof3-enhanced/pull/284) |
| [Mods Manager & Live Preview UI](#track-mods-ui) | BOF3 Enhanced | UI, Fonts & Native Layouts | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=mods-ui) | [#42](https://github.com/raulcorreia7/bof3-previews/discussions/42) | [#302](https://github.com/raulcorreia7/bof3-enhanced/pull/302) |
| [Smooth 60 & 120 Hz Camera Motion](#track-camera-interp) | BOF3 Enhanced | Transitions, Motion & Audio | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=camera-interp) | [#43](https://github.com/raulcorreia7/bof3-previews/discussions/43) | [#299](https://github.com/raulcorreia7/bof3-enhanced/pull/299) |
| [OpenBOF3 v1.3.0 Lighting, Shadows & Widescreen](#track-openbof3-v130-craft-feel) | OpenBOF3 | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-v130-craft-feel) | [#44](https://github.com/raulcorreia7/bof3-previews/discussions/44) | None |
| [Unlit Lantern Fixes in Dauna Mine](#track-unlit-lanterns) | BOF3 Enhanced | Bug Fixes | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=unlit-lanterns) | [#45](https://github.com/raulcorreia7/bof3-previews/discussions/45) | [#298](https://github.com/raulcorreia7/bof3-enhanced/pull/298) |
| [Projected Lamp Mounts & False-Light Cleanup](#track-mount-lighting) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=mount-lighting) | [#46](https://github.com/raulcorreia7/bof3-previews/discussions/46) | [#297](https://github.com/raulcorreia7/bof3-enhanced/pull/297) |
| [Modern Assets (Wave 4)](#track-modern-assets) | Modern Assets | Modern Assets | [Open](https://raulcorreia7.github.io/bof3-previews/?project=assets&track=modern-assets) | [#47](https://github.com/raulcorreia7/bof3-previews/discussions/47) | None |
| [Outdoor Daylight & Sheltered Interiors](#track-sky-bounds) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=sky-bounds) | [#48](https://github.com/raulcorreia7/bof3-previews/discussions/48) | [#295](https://github.com/raulcorreia7/bof3-enhanced/pull/295) |
| [Preview Spawn Spots & Scenic Overlooks](#track-stage-landings) | BOF3 Enhanced | UI, Fonts & Native Layouts | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=stage-landings) | [#49](https://github.com/raulcorreia7/bof3-previews/discussions/49) | [#293](https://github.com/raulcorreia7/bof3-enhanced/pull/293) |
| [Dark Chrysm Lab Lighting](#track-dark-lab-dev-room) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dark-lab-dev-room) | [#50](https://github.com/raulcorreia7/bof3-previews/discussions/50) | [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279) |
| [Light Bleed Fix Around Sprites](#track-radiance-bleed) | BOF3 Enhanced | Bug Fixes | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=radiance-bleed) | [#51](https://github.com/raulcorreia7/bof3-previews/discussions/51) | [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279) |
| [Elevator Shimmer & Flicker Fix](#track-elevator-fix) | BOF3 Enhanced | Bug Fixes | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=elevator-fix) | [#52](https://github.com/raulcorreia7/bof3-previews/discussions/52) | [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279) |
| [BOF3 Modern Font & 1440p Menus](#track-modern-font) | BOF3 Enhanced | UI, Fonts & Native Layouts | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=modern-font) | [#53](https://github.com/raulcorreia7/bof3-previews/discussions/53) | [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279) |
| [Stage 2 Cooperative Shaders & Vulkan Pipeline](#track-cooperative-shaders-stage2) | BOF3 Enhanced | Lighting & Shadows | [Open](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=cooperative-shaders-stage2) | [#54](https://github.com/raulcorreia7/bof3-previews/discussions/54) | [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323) |

## BOF3 Enhanced previews

<a name="track-boss-shadows-fix" id="track-boss-shadows-fix"></a>

### Boss & Fighter Grounded Shadows

Keeps a single signed height reference across sprite cells and compares floor depth at the actor anchor, restoring grounded shadows under Angler, Garr vs Angler, Gaist (18,118 -> 37,488 px), Sample 9 (19,645 -> 38,352 px), and Dragon Lord (6,079 -> 29,007 px) with 0-LSB Vanilla parity and 0 VUIDs.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.16.1](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.16.1)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=boss-shadows-fix)
- **Discussion:** [#9](https://github.com/raulcorreia7/bof3-previews/discussions/9)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/boss-shadows-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/boss-shadows-fix/manifest.json)

First comparison: `Angler (Encounter 36, Ryu / Rei / Momo) / Grounded Boss & Party Shadows` (17 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Boss & Fighter Grounded Shadows
# scene: fight_36
[video]
scene_preset = "diorama"
internal_res = 2
shadow_strength = 135
hide_painted_shadows = true
```

<a name="track-chrysm-lasers-fix" id="track-chrysm-lasers-fix"></a>

### Chrysm Glow, Focused Myria Lasers & Spell Lights

Adds luminous Chrysm ore, broken veins, Plant prism, and Dragon Gene emission across 13 stage placements, cuts Myria Station #168 laser spill by 22.6% while preserving core intensity (252.24 R), narrows Eye Beam (150) impact radius by 25%, and verifies zero unintended drift across 13 negative controls.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.16.1](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.16.1)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=chrysm-lasers-fix)
- **Discussion:** [#10](https://github.com/raulcorreia7/bof3-previews/discussions/10)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/chrysm-lasers-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/chrysm-lasers-fix/manifest.json)

First comparison: `Dauna Mine (#002) / Chrysm Ore in Crates` (19 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Chrysm Glow, Focused Myria Lasers & Spell Lights
# scene: area_002
[video]
scene_preset = "diorama"
internal_res = 2
bloom = "strong"
shadow_strength = 135
```

<a name="track-water-worldspace-fix" id="track-water-worldspace-fix"></a>

### World-Space 3D Water & Weather Projection

Projects water waves, caustics, refraction, and weather in true 3D world space using inverse view transforms across Middle Sea sailing (8.06 -> 1 px err), World Map (7 -> 0 px err), Rhapala Dock turns (13.60 -> 1 px err), Steel Beach surf, and Tidal Caves while keeping the 91.5% fishing GPU optimization byte-exact.

- **Project:** BOF3 Enhanced
- **Category:** Water & Atmosphere
- **Release:** [v0.16.1](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.16.1)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=water-worldspace-fix)
- **Discussion:** [#11](https://github.com/raulcorreia7/bof3-previews/discussions/11)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/water-worldspace-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/water-worldspace-fix/manifest.json)

First comparison: `Middle Sea (#121) / World-Space Sailing Water Tracking` (11 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 3 --renderer vulkan
```

```toml
# World-Space 3D Water & Weather Projection
# scene: area_121
[video]
scene_preset = "hd2d_plus"
internal_res = 3
```

<a name="track-kyrie-stitch-fix" id="track-kyrie-stitch-fix"></a>

### Seamless Kyrie Rainbow & Battle Spell Continuity

Records active battle magic directly on world layer assignment so smooth motion interpolation skips terrain matching on translucent spell ribbons even when lighting is off, eliminating checkerboard seams on Kyrie (105) across Angler and Sample 9 with 42/42 byte-exact strict Vanilla parity.

- **Project:** BOF3 Enhanced
- **Category:** Spells & VFX
- **Release:** [v0.16.1](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.16.1)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=kyrie-stitch-fix)
- **Discussion:** [#12](https://github.com/raulcorreia7/bof3-previews/discussions/12)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/kyrie-stitch-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/kyrie-stitch-fix/manifest.json)

First comparison: `Kyrie (105) vs Angler (Encounter 36) / Interpolated Arc Continuity` (6 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Seamless Kyrie Rainbow & Battle Spell Continuity
# scene: fight_36
[video]
internal_res = 2
motion_interpolation = "smooth"
```

<a name="track-rmlui-classic-skin" id="track-rmlui-classic-skin"></a>

### Classic BOF3 Game-Textured RmlUi Overlays

Ports the authentic classic Breath of Fire III Pause/Settings overlay and Confirm Modal into a single concrete RmlUi OverlayHost with 16 game://ui/* texture tokens, hardware tiled panel backgrounds, consolidated overlay_skin.rcss, strict Vanilla zero-pixel bypass, and 0 Vulkan validation VUIDs.

- **Project:** BOF3 Enhanced
- **Category:** UI, Fonts & Native Layouts
- **Release:** [v0.16.1](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.16.1)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=rmlui-classic-skin)
- **Discussion:** [#13](https://github.com/raulcorreia7/bof3-previews/discussions/13)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/rmlui-classic-skin/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/rmlui-classic-skin/manifest.json)

First comparison: `Pause & Settings Overlay (1280x720) / Classic Game Skin via RmlUi` (2 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Classic BOF3 Game-Textured RmlUi Overlays
# scene: ui-open menu
[video]
scene_preset = "diorama"
```

<a name="track-softer-shadows" id="track-softer-shadows"></a>

### Softer Outdoor Shadows, Restrained Lighting & Window Beams

Cuts outdoor daylight shadow contrast by ~50% while preserving underfoot contact, restrains Hall of Fire lava wash (13.35 -> 4.03 field, 12.30 -> 2.95 battle) with 0.70x global RC diffuse and 40% window backplanes, and keeps Myria #168 at 0 detached hip pixels across all 60 frames.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.4](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.4)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=softer-shadows)
- **Discussion:** [#14](https://github.com/raulcorreia7/bof3-previews/discussions/14)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/softer-shadows/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/softer-shadows/manifest.json)

First comparison: `The Farm (#013) / Softer Daylight Shadows in Motion` (9 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Softer Outdoor Shadows, Restrained Lighting & Window Beams
# scene: area_013
[video]
scene_preset = "diorama"
internal_res = 2
shadow_strength = 135
hide_painted_shadows = true
```

<a name="track-rhapala-cloud-fix" id="track-rhapala-cloud-fix"></a>

### Rhapala & World Map Cloud Geometry Fix

Stops elevated diagonal 3D clouds from being misclassified as 2D widescreen spell strips, eliminating erroneous rewrites across Rhapala (38 -> 0), Wyndia (126 -> 0), and Steel Beach (322 -> 0) while keeping 4:3 corner parity and 0-LSB Vanilla match.

- **Project:** BOF3 Enhanced
- **Category:** Bug Fixes
- **Release:** [v0.15.4](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.4)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=rhapala-cloud-fix)
- **Discussion:** [#15](https://github.com/raulcorreia7/bof3-previews/discussions/15)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/rhapala-cloud-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/rhapala-cloud-fix/manifest.json)

First comparison: `Rhapala World Map (#087) / Elevated 3D Cloud Crossing` (2 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Rhapala & World Map Cloud Geometry Fix
# scene: area_087
[video]
scene_preset = "diorama"
internal_res = 2
```

<a name="track-water-fishing-opt" id="track-water-fishing-opt"></a>

### Water Modernization & Fishing 91.5% GPU Optimization

Slashes fishing GPU lighting and field pass time by 91.5% (27.54 -> 2.35 ms, RADV iGPU 23-26 -> 55-79 equiv. FPS, RTX 5090 2.94 -> 0.57 ms) and cuts ordinary water shader lookups from 26 to 12 per pixel across Fishing, Rhapala Dock, Middle Sea, and Tidal Caves.

- **Project:** BOF3 Enhanced
- **Category:** Water & Atmosphere
- **Release:** [v0.15.4](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.4)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=water-fishing-opt)
- **Discussion:** [#16](https://github.com/raulcorreia7/bof3-previews/discussions/16)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/water-fishing-opt/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/water-fishing-opt/manifest.json)

First comparison: `Fishing Rhapala (#089) / Cast, Ripple & 91.5% Faster GPU Pass Plan` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 3 --renderer vulkan
```

```toml
# Water Modernization & Fishing 91.5% GPU Optimization
# scene: area_089
[video]
scene_preset = "hd2d_plus"
internal_res = 3
```

<a name="track-battle-shimmer-stitch" id="track-battle-shimmer-stitch"></a>

### Unified-Entity Battle Shimmer & Sprite Stitching

Fixes split battle target-selection flashes so attached wing extensions shimmer in lockstep with the torso on Gaist and Sample 9 (0/512 -> 512/512 wing pixels), and unifies precise sprite edge coverage across Kyrie 105 and Myria (boss055) with 0 projected gaps.

- **Project:** BOF3 Enhanced
- **Category:** Boss & Widescreen
- **Release:** [v0.15.4](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.4)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=battle-shimmer-stitch)
- **Discussion:** [#17](https://github.com/raulcorreia7/bof3-previews/discussions/17)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/battle-shimmer-stitch/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/battle-shimmer-stitch/manifest.json)

First comparison: `Gaist Battle / Unified Target-Selection White Shimmer` (11 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Unified-Entity Battle Shimmer & Sprite Stitching
# scene: fight_35
[video]
internal_res = 2
```

<a name="track-sprite-contours" id="track-sprite-contours"></a>

### Smooth Sprite Outlines

Softens stair-stepped single-texel sprite silhouettes while keeping every interior pixel, shadow, and background edge untouched (0 ownership changes, 0 outside-edge changes). Includes 3 native 1280x720 real-audio clips and 5 lossless stills with 2x crops.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.3](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.3)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=sprite-contours)
- **Discussion:** [#18](https://github.com/raulcorreia7/bof3-previews/discussions/18)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/sprite-contours/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/sprite-contours/manifest.json)

First comparison: `Dragon Lord 4x / Wing Contours in Motion (Target & Release)` (10 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 4 --renderer vulkan
```

```toml
# Smooth Sprite Outlines
# scene: fight_52
[video]
scene_preset = "diorama"
internal_res = 4
```

<a name="track-dauna-mine-lanterns" id="track-dauna-mine-lanterns"></a>

### Dauna Mine Suspended Cage Lanterns

Native 1280x720 real-audio motion pairs and lossless stills showing volumetric amber light pools from hanging glass cage lanterns across Dauna Mine stairs, walkways, and iron gate corridors, plus an extinguished control (0 px delta).

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.3](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.3)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dauna-mine-lanterns)
- **Discussion:** [#19](https://github.com/raulcorreia7/bof3-previews/discussions/19)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/dauna-mine-lanterns/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/dauna-mine-lanterns/manifest.json)

First comparison: `Dauna Mine (#002) / Lower Stair Landing (Live Motion)` (7 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Dauna Mine Suspended Cage Lanterns
# scene: area_002
[video]
scene_preset = "diorama"
internal_res = 2
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
soft_shadows = "high"
shadow_strength = 135
```

<a name="track-luminous-materials" id="track-luminous-materials"></a>

### Luminous Materials (Chrysm, Angel Tower & Hall of Fire)

Lossless 1280x720 before/after stills with 2x crops and motion captures of Dauna Mine crystals, the Angel Tower seal, and Hall of Fire lava.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.3](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.3)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=luminous-materials)
- **Discussion:** [#20](https://github.com/raulcorreia7/bof3-previews/discussions/20)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/luminous-materials/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/luminous-materials/manifest.json)

First comparison: `Dauna Mine Opening Crystal (v0.15.0 Live Motion)` (22 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Luminous Materials (Chrysm, Angel Tower & Hall of Fire)
# scene: area/24
[video]
scene_preset = "diorama"
```

<a name="track-universal-shadows" id="track-universal-shadows"></a>

### Universal Grounded Character Shadows

Removes detached indoor shadows such as Rei's hip patch in Myria Station (422 -> 0 px, tracked RMS 6.08 -> 0.80) and grounds stances under sunlight, dark grates, and large bosses. 96/96 Vanilla byte-identical (0 LSB), 3-GPU Vulkan validation (0 VUIDs).

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.3](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.3)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=universal-shadows)
- **Discussion:** [#21](https://github.com/raulcorreia7/bof3-previews/discussions/21)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/universal-shadows/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/universal-shadows/manifest.json)

First comparison: `Myria Station Deck Walk (#168)` (11 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Universal Grounded Character Shadows
# scene: area_168
[video]
scene_preset = "diorama"
internal_res = 2
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
soft_shadows = "high"
shadow_strength = 135
```

<a name="track-water-clouds-fix" id="track-water-clouds-fix"></a>

### Middle Sea Cloud Shadows & Water Depth

Preserves ripples, water depth, diffuse sky reflection, and consistent time-of-day grading beneath moving Middle Sea cloud shadows, eliminating bright green night seams. 20/20 Vanilla byte-identical (0 LSB), 3-GPU Vulkan validation (0 VUIDs).

- **Project:** BOF3 Enhanced
- **Category:** Water & Atmosphere
- **Release:** [v0.15.3](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.3)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=water-clouds-fix)
- **Discussion:** [#22](https://github.com/raulcorreia7/bof3-previews/discussions/22)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/water-clouds-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/water-clouds-fix/manifest.json)

First comparison: `Middle Sea Night Cloud Seam Fix (16:9)` (5 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --internal-res 3 --renderer vulkan
```

```toml
# Middle Sea Cloud Shadows & Water Depth
# scene: area_121
[video]
scene_preset = "diorama"
internal_res = 3
day_night_cycle = "night"
```

<a name="track-vfx-cohesion" id="track-vfx-cohesion"></a>

### Kyrie 105 & Spell VFX Cohesion

Fixes stationary light shafts and diamond sigils left stuck on sprites during Kyrie (105) and stages authentic captures for Weretiger (064), Head Cracker (128), Paralyzer (139), and Restore Form (217). 42/42 Vanilla byte-identical (0 LSB), 0 VUIDs.

- **Project:** BOF3 Enhanced
- **Category:** Spells & VFX
- **Release:** [v0.15.3](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.3)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=vfx-cohesion)
- **Discussion:** [#23](https://github.com/raulcorreia7/bof3-previews/discussions/23)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/vfx-cohesion/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/vfx-cohesion/manifest.json)

First comparison: `Kyrie (105) Stationary Shaft & Sigil Fix (Garr vs Angler)` (9 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Kyrie 105 & Spell VFX Cohesion
# scene: fight_36
[video]
scene_preset = "diorama"
internal_res = 2
```

<a name="track-dev-room-sandbox" id="track-dev-room-sandbox"></a>

### Authentic Dev Room Sandbox

Stages retail characters, dragon forms, scripted bosses, battle spells, and field rooms inside the in-game Dev Room with bookmark return, live Vanilla/HD compare, and deterministic capture. 31/31 Vanilla byte-identical (0 LSB), 0 VUIDs.

- **Project:** BOF3 Enhanced
- **Category:** Dev Room & Tools
- **Release:** [v0.15.2](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.2)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dev-room-sandbox)
- **Discussion:** [#24](https://github.com/raulcorreia7/bof3-previews/discussions/24)
- **Pull requests:** [#317](https://github.com/raulcorreia7/bof3-enhanced/pull/317)
- **Manifest:** [`public/previews/dev-room-sandbox/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/dev-room-sandbox/manifest.json)

First comparison: `Gaist Duel: Vanilla vs 2D HD+ (Sandbox Replay)` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Authentic Dev Room Sandbox
# scene: fight_35
[video]
scene_preset = "hd2d_plus"
```

<a name="track-sprite-composition" id="track-sprite-composition"></a>

### Unified Sprite Composition (Schema 2)

Data-driven schema 2 sprite composition across all 44 Gaist and Sample 9 wing poses (28 open, 11 raised, 2 bent) with full-cycle attack, Corona, and recovery pairs, zero detached tips, and byte-exact Vanilla parity (0 LSB, 0 VUIDs).

- **Project:** BOF3 Enhanced
- **Category:** Boss & Widescreen
- **Release:** [v0.15.2](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.2)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=sprite-composition)
- **Discussion:** [#25](https://github.com/raulcorreia7/bof3-previews/discussions/25)
- **Pull requests:** [#317](https://github.com/raulcorreia7/bof3-enhanced/pull/317)
- **Manifest:** [`public/previews/sprite-composition/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/sprite-composition/manifest.json)

First comparison: `Gaist Full-Cycle Attack & Corona (Schema 2 Wings)` (6 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Unified Sprite Composition (Schema 2)
# scene: fight_35
[video]
scene_preset = "diorama"
```

<a name="track-steam-deck-updater" id="track-steam-deck-updater"></a>

### Steam Deck & Desktop Updater UI

Live motion and stills of the built-in updater on Steam Deck (1280x800) and desktop (1280x720), showing focus states, release notes, and download progress.

- **Project:** BOF3 Enhanced
- **Category:** UI, Fonts & Native Layouts
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=steam-deck-updater)
- **Discussion:** [#26](https://github.com/raulcorreia7/bof3-previews/discussions/26)
- **Pull requests:** [#316](https://github.com/raulcorreia7/bof3-enhanced/pull/316)
- **Manifest:** [`public/previews/steam-deck-updater/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/steam-deck-updater/manifest.json)

First comparison: `Steam Deck Updater 1280x800 (v0.15.0 Live Motion)` (4 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Steam Deck (1280x800) & Desktop In-App Updater UI
# scene: area/24
[video]
scene_preset = "diorama"
```

<a name="track-gaist-contours" id="track-gaist-contours"></a>

### Gaist Wing Contours & Dragon Lord Widescreen

Smoothly curved full wings for Gaist and Sample 9 across 41 poses rebuilt from original art, plus wider 16:10 and 16:9 framing for Dragon Lord.

- **Project:** BOF3 Enhanced
- **Category:** Boss & Widescreen
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=gaist-contours)
- **Discussion:** [#27](https://github.com/raulcorreia7/bof3-previews/discussions/27)
- **Pull requests:** [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281)
- **Manifest:** [`public/previews/gaist-contours/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/gaist-contours/manifest.json)

First comparison: `Gaist duel (fight 35) 16:9 Enhanced live sprite_extensions mod pack` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --renderer vulkan
```

```toml
# Joint-Relative Full-Wing Contours & Dragon Lord 16:9 Lateral Space
# scene: fight/35
[video]
scene_preset = "diorama"
```

<a name="track-guardian-party" id="track-guardian-party"></a>

### Sample 9 Guardian Party HUD

Clean 2+1 party gauge and command menu layout for Sample 9 across 16:9, 3:2, 16:10, and ultrawide screens, keeping classic 4:3 exact.

- **Project:** BOF3 Enhanced
- **Category:** Boss & Widescreen
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=guardian-party)
- **Discussion:** [#28](https://github.com/raulcorreia7/bof3-previews/discussions/28)
- **Pull requests:** [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281)
- **Manifest:** [`public/previews/guardian-party/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/guardian-party/manifest.json)

First comparison: `Sample 9 / Three readable party gauges` (11 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2
```

```toml
# Sample 9 / Room for the party
# scene: fight_47
[video]
scene_preset = "diorama"
internal_res = 2
motion_interpolation = "smooth"
depth_of_field = "off"
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
soft_shadows = "high"
day_night_cycle = "day"
base_light = 100
light_intensity = 130
light_reach = 140
shadow_strength = 135
```

<a name="track-gaist-widescreen" id="track-gaist-widescreen"></a>

### Boss Widescreen Edge-Anchor Archive

Earlier boss framing archive covering all 200 areas and 55 scripted fights. Superseded by Gaist Wing Contours; kept archived so existing links stay valid. This track is archived.

- **Project:** BOF3 Enhanced
- **Category:** Boss & Widescreen
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=gaist-widescreen)
- **Discussion:** [#29](https://github.com/raulcorreia7/bof3-previews/discussions/29)
- **Pull requests:** [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281)
- **Manifest:** [`public/previews/gaist-widescreen/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/gaist-widescreen/manifest.json)

First comparison: `Gaist duel (fight 35) 21:9 Diorama edge-anchor framing` (3 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 21:9 --renderer vulkan
```

```toml
# Typed Boss SpriteCompletion & Widescreen Edge-Anchor Framing
# scene: fight/35
[video]
scene_preset = "diorama"
```

<a name="track-gaist-fix" id="track-gaist-fix"></a>

### Cliff Gaist & Duel Flame Fix

Earlier duel torch flame and Cliff Gaist captures across four presets. Kept archived so existing image links stay valid. This track is archived.

- **Project:** BOF3 Enhanced
- **Category:** Boss & Widescreen
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=gaist-fix)
- **Discussion:** [#30](https://github.com/raulcorreia7/bof3-previews/discussions/30)
- **Pull requests:** [#281](https://github.com/raulcorreia7/bof3-enhanced/pull/281)
- **Manifest:** [`public/previews/gaist-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/gaist-fix/manifest.json)

First comparison: `Gaist duel (Enhanced)` (9 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset enhanced --renderer vulkan
```

```toml
# Cliff Gaist & Duel Flame Fix
# scene: battle
[video]
scene_preset = "diorama"
```

<a name="track-shadow-sovereignty" id="track-shadow-sovereignty"></a>

### Battle Shadows & Grounded Auras

Keeps battle cast shadows and grounded aura washes visible during bright attacks and flashes, including Whelp Breath, Mage Goo Burn, and Iceblast.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=shadow-sovereignty)
- **Discussion:** [#31](https://github.com/raulcorreia7/bof3-previews/discussions/31)
- **Pull requests:** [#312](https://github.com/raulcorreia7/bof3-enhanced/pull/312)
- **Manifest:** [`public/previews/shadow-sovereignty/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/shadow-sovereignty/manifest.json)

First comparison: `Whelp Breath Battle Shadows (v0.15.0 Live Motion)` (12 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Battle Shadows & Grounded Auras
# scene: area/24
[video]
scene_preset = "diorama"
```

<a name="track-angler-thunder" id="track-angler-thunder"></a>

### Angler Thunder, Ragnarok & Timed Blow Fixes

Fixes rendering for Angler's Thunder Clap, Thunder Strike, the Ragnarok beam, and Timed Blow battle effects.

- **Project:** BOF3 Enhanced
- **Category:** Bug Fixes
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=angler-thunder)
- **Discussion:** [#32](https://github.com/raulcorreia7/bof3-previews/discussions/32)
- **Pull requests:** [#310](https://github.com/raulcorreia7/bof3-enhanced/pull/310), [decomp#4126](https://github.com/raulcorreia7/bof3-decomp/pull/4126)
- **Manifest:** [`public/previews/angler-thunder/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/angler-thunder/manifest.json)

First comparison: `Angler Thunder Clap Bolt and Target Fix` (10 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Angler Thunder Clap, Strike & Ragnarok VFX Fix
# scene: area/75 (Steel Beach, Angler)
[video]
scene_preset = "diorama"
```

<a name="track-battle-reveals" id="track-battle-reveals"></a>

### Battle Occlusion: Frosted Glass & Chrysm Echo

Reveals battle characters hidden behind scenery with subtle frosted edges or rising glints while keeping foreground objects clear.

- **Project:** BOF3 Enhanced
- **Category:** Spells & VFX
- **Release:** [v0.15.2](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.2)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=battle-reveals)
- **Discussion:** [#33](https://github.com/raulcorreia7/bof3-previews/discussions/33)
- **Pull requests:** [#308](https://github.com/raulcorreia7/bof3-enhanced/pull/308), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/battle-reveals/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/battle-reveals/manifest.json)

First comparison: `Mine Pillar Reveal: Backlit Rim (New Default)` (16 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Battle visibility / Fresnel Glass and Chrysm Echo
# scene: fight/6 (Dauna Mine, Whelp)
[video]
scene_preset = "diorama"
```

<a name="track-seamless-transitions" id="track-seamless-transitions"></a>

### Seamless Scene & Battle Transitions

Frame-by-frame transition strips and a continuous reel covering exploration, battle entry, spell casting, victory, menus, and returning to the field.

- **Project:** BOF3 Enhanced
- **Category:** Transitions, Motion & Audio
- **Release:** [v0.15.1](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.1)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=seamless-transitions)
- **Discussion:** [#34](https://github.com/raulcorreia7/bof3-previews/discussions/34)
- **Pull requests:** [#309](https://github.com/raulcorreia7/bof3-enhanced/pull/309), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/seamless-transitions/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/seamless-transitions/manifest.json)

First comparison: `Camp to World Map Transition` (11 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Seamless Scene & Battle Transitions
# scene: camp to world map
[video]
scene_preset = "diorama"
```

<a name="track-spell-vfx" id="track-spell-vfx"></a>

### Modern Spell & Battle VFX

Upgraded particle effects for Inferno, Blizzard, Lightning, Kyrie, Whelp Breath, Firebreath, Icebreath, and the Poison status aura.

- **Project:** BOF3 Enhanced
- **Category:** Spells & VFX
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=spell-vfx)
- **Discussion:** [#35](https://github.com/raulcorreia7/bof3-previews/discussions/35)
- **Pull requests:** [#282](https://github.com/raulcorreia7/bof3-enhanced/pull/282)
- **Manifest:** [`public/previews/spell-vfx/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/spell-vfx/manifest.json)

First comparison: `Inferno (integrated)` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Modern Spell & Battle VFX
# scene: integrated
[video]
scene_preset = "diorama"
```

<a name="track-spell-vfx-all" id="track-spell-vfx-all"></a>

### Modern Spell VFX (Full Roster)

The [Spells view](https://raulcorreia7.github.io/bof3-previews/?view=spells&spell=105-kyrie) compares Vanilla and Diorama for 215 named actions and 19 status auras. Each pair includes synchronized video and lossless stills from the same peak frame. Seven standalone overlays remain still-only.

Use **Peak Still** to inspect the selected VBlank. The two 640×360 clips cover the same interval. The 215 action pairs use the original engine audio resampled to 48 kHz stereo AAC. The 19 aura pairs are silent. The [spell manifest](../public/previews/spells/manifest.json) lists both clips under `shorts/spells/` and both lossless WebP stills under `spells/`.

- **Project:** BOF3 Enhanced
- **Category:** Spells & VFX
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=spell-vfx-all)
- **Discussion:** [#36](https://github.com/raulcorreia7/bof3-previews/discussions/36)
- **Pull requests:** [#282](https://github.com/raulcorreia7/bof3-enhanced/pull/282)
- **Manifest:** [`public/previews/spell-vfx-all/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/spell-vfx-all/manifest.json)

First comparison: `Whelp Dragon Breath (Full Coverage)` (2 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Modern Spell VFX (Full Coverage)
# scene: battle/whelp
[video]
scene_preset = "diorama"
```

<a name="track-dynamic-water-fx" id="track-dynamic-water-fx"></a>

### Dynamic Water, Atmosphere & Auras

Rolling ocean currents, caustics, refraction, night sky glints, translucent fishing water, forest mist, and rain across nine comparison boards and a motion clip.

- **Project:** BOF3 Enhanced
- **Category:** Water & Atmosphere
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dynamic-water-fx)
- **Discussion:** [#37](https://github.com/raulcorreia7/bof3-previews/discussions/37)
- **Pull requests:** [#307](https://github.com/raulcorreia7/bof3-enhanced/pull/307)
- **Manifest:** [`public/previews/dynamic-water-fx/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/dynamic-water-fx/manifest.json)

First comparison: `Middle Sea Crossing Water FX (v0.15.0 Live Motion)` (14 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Dynamic Water, Atmosphere & Auras
# scene: area/121
[video]
scene_preset = "diorama"
```

<a name="track-cinematic-atmosphere" id="track-cinematic-atmosphere"></a>

### Cinematic Atmosphere, Weather & Materials

Balanced filmic color grading with cool shade, warm highlights, a continuous sun path, wet-stone storm cooling, and gentle depth haze.

- **Project:** BOF3 Enhanced
- **Category:** Water & Atmosphere
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=cinematic-atmosphere)
- **Discussion:** [#38](https://github.com/raulcorreia7/bof3-previews/discussions/38)
- **Pull requests:** [#289](https://github.com/raulcorreia7/bof3-enhanced/pull/289), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/cinematic-atmosphere/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/cinematic-atmosphere/manifest.json)

First comparison: `Cedar Woods Atmosphere & Encounter (v0.15.0 Live Motion)` (13 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Sky, weather and painted materials
# scene: area/9
[video]
scene_preset = "diorama"
color_grade = "filmic_neutral"
```

<a name="track-actor-pigment" id="track-actor-pigment"></a>

### Actor Color Balance & Crisp Alpha

Caps bright lighting spillover on characters so sprites keep their original colors while weather, bloom, and glow stay clean over the scene. Myria Station #168 updated with the PR #323 grounded shadow fix.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=actor-pigment)
- **Discussion:** [#39](https://github.com/raulcorreia7/bof3-previews/discussions/39)
- **Pull requests:** [#288](https://github.com/raulcorreia7/bof3-enhanced/pull/288), [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/actor-pigment/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/actor-pigment/manifest.json)

First comparison: `Dark Lab / Crystal light` (6 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Painted characters under bright lights
# scene: room_12
[video]
scene_preset = "diorama"
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
soft_shadows = "high"
day_night_cycle = "day"
base_light = 100
light_intensity = 130
light_reach = 140
shadow_strength = 135
bloom = "strong"
internal_res = 2
depth_of_field = "off"
motion_interpolation = "smooth"
```

<a name="track-room-key" id="track-room-key"></a>

### Indoor Window & Candle Shadows

Points indoor shadows away from windows and candles, including the Cedar Woods window and Wyndia Castle basement candle, blocked naturally by nearby walls.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=room-key)
- **Discussion:** [#40](https://github.com/raulcorreia7/bof3-previews/discussions/40)
- **Pull requests:** [#285](https://github.com/raulcorreia7/bof3-enhanced/pull/285)
- **Manifest:** [`public/previews/room-key/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/room-key/manifest.json)

First comparison: `Cedar Woods / Window at upper right` (2 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Indoor light direction
# scene: area_005
[video]
scene_preset = "diorama"
internal_res = 2
shadow_strength = 135
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
day_night_cycle = "day"
light_intensity = 130
light_reach = 140
base_light = 100
```

<a name="track-carrier-surfaces" id="track-carrier-surfaces"></a>

### Hall of Fire Dodai Platform Shadows

Lets stone Dodai platforms in Hall of Fire receive proper cast shadows and removes bright halos around riders.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=carrier-surfaces)
- **Discussion:** [#41](https://github.com/raulcorreia7/bof3-previews/discussions/41)
- **Pull requests:** [#284](https://github.com/raulcorreia7/bof3-enhanced/pull/284)
- **Manifest:** [`public/previews/carrier-surfaces/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/carrier-surfaces/manifest.json)

First comparison: `Hall of Fire / Ryu and Claw` (3 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Hall of Fire | Dodai platforms
# scene: fight_18
[video]
scene_preset = "diorama"
internal_res = 2
shadow_strength = 135
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
day_night_cycle = "day"
light_intensity = 130
light_reach = 140
base_light = 100
```

<a name="track-mods-ui" id="track-mods-ui"></a>

### Mods Manager & Live Preview UI

Redesigned Mods, Display, Atmosphere, and Visual FX menus with bulk toggles, live peek previews, and crisp 200% scaling.

- **Project:** BOF3 Enhanced
- **Category:** UI, Fonts & Native Layouts
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=mods-ui)
- **Discussion:** [#42](https://github.com/raulcorreia7/bof3-previews/discussions/42)
- **Pull requests:** [#302](https://github.com/raulcorreia7/bof3-enhanced/pull/302)
- **Manifest:** [`public/previews/mods-ui/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/mods-ui/manifest.json)

First comparison: `Mods overlay with bulk controls and focused profile` (6 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Mods Manager & Live Preview UI (v2)
# scene: area/24
[video]
scene_preset = "diorama"
```

<a name="track-camera-interp" id="track-camera-interp"></a>

### Smooth 60 & 120 Hz Camera Motion

Even frame pacing with smooth 60 Hz and 120 Hz camera movement across 4:3, 16:9, 21:9, and 32:9, cutting world map camera jitter by 72%.

- **Project:** BOF3 Enhanced
- **Category:** Transitions, Motion & Audio
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=camera-interp)
- **Discussion:** [#43](https://github.com/raulcorreia7/bof3-previews/discussions/43)
- **Pull requests:** [#299](https://github.com/raulcorreia7/bof3-enhanced/pull/299)
- **Manifest:** [`public/previews/camera-interp/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/camera-interp/manifest.json)

First comparison: `Yraall World Map 60 fps Motion Interpolation (v0.15.0)` (7 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# High-Refresh Camera Interpolation
# scene: area/33
[video]
scene_preset = "diorama"
```

<a name="track-unlit-lanterns" id="track-unlit-lanterns"></a>

### Unlit Lantern Fixes in Dauna Mine

Stops extinguished Dauna Mine cage lanterns from casting fake amber glow while keeping lit lanterns in nearby scenes untouched.

- **Project:** BOF3 Enhanced
- **Category:** Bug Fixes
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=unlit-lanterns)
- **Discussion:** [#45](https://github.com/raulcorreia7/bof3-previews/discussions/45)
- **Pull requests:** [#298](https://github.com/raulcorreia7/bof3-enhanced/pull/298)
- **Manifest:** [`public/previews/unlit-lanterns/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/unlit-lanterns/manifest.json)

First comparison: `Dauna Mine Unlit Lanterns (v0.15.0 Live Motion)` (7 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Dauna Mine / When the lantern goes dark
# scene: area/34
[video]
scene_preset = "diorama"
```

<a name="track-mount-lighting" id="track-mount-lighting"></a>

### Projected Lamp Mounts & False-Light Cleanup

Places projected lights accurately on 21 lamp mounts across 18 locations and stops blankets, hay, signs, levers, and flowers from glowing by mistake.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=mount-lighting)
- **Discussion:** [#46](https://github.com/raulcorreia7/bof3-previews/discussions/46)
- **Pull requests:** [#297](https://github.com/raulcorreia7/bof3-enhanced/pull/297)
- **Manifest:** [`public/previews/mount-lighting/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/mount-lighting/manifest.json)

First comparison: `Black Ship #136 Console Lighting (v0.15.0 Live Motion)` (16 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Where the light comes from
# scene: area/136
[video]
scene_preset = "diorama"
```

<a name="track-sky-bounds" id="track-sky-bounds"></a>

### Outdoor Daylight & Sheltered Interiors

Restores daylight on open balconies, roofs, courtyards, and ramps at Wyndia Castle, Lighthouse, Mount Boumore, and Factory while keeping covered machine rooms shaded.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=sky-bounds)
- **Discussion:** [#48](https://github.com/raulcorreia7/bof3-previews/discussions/48)
- **Pull requests:** [#295](https://github.com/raulcorreia7/bof3-enhanced/pull/295)
- **Manifest:** [`public/previews/sky-bounds/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/sky-bounds/manifest.json)

First comparison: `Honey balcony / 047` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Daylight on open decks and shelter inside
# scene: area_047
[video]
scene_preset = "diorama"
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
soft_shadows = "high"
day_night_cycle = "day"
base_light = 100
light_intensity = 130
light_reach = 140
shadow_strength = 135
internal_res = 2
depth_of_field = "off"
motion_interpolation = "smooth"
```

<a name="track-stage-landings" id="track-stage-landings"></a>

### Preview Spawn Spots & Scenic Overlooks

Adds clear landing spots and scenic viewpoints for previews at McNeil, Dauna Bais, Lighthouse Outside, and Hall of Fire without changing normal encounters.

- **Project:** BOF3 Enhanced
- **Category:** UI, Fonts & Native Layouts
- **Release:** [v0.15.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.15.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=stage-landings)
- **Discussion:** [#49](https://github.com/raulcorreia7/bof3-previews/discussions/49)
- **Pull requests:** [#293](https://github.com/raulcorreia7/bof3-enhanced/pull/293)
- **Manifest:** [`public/previews/stage-landings/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/stage-landings/manifest.json)

First comparison: `Lighthouse landing / 076` (12 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Clearer party placement in field previews
# scene: area_076
[video]
scene_preset = "diorama"
hide_painted_shadows = true
modern_lighting = true
modern_shadows = true
radiance_cascades = "high"
soft_shadows = "high"
day_night_cycle = "day"
base_light = 100
light_intensity = 130
light_reach = 140
shadow_strength = 135
internal_res = 2
depth_of_field = "off"
motion_interpolation = "smooth"
```

<a name="track-dark-lab-dev-room" id="track-dark-lab-dev-room"></a>

### Dark Chrysm Lab Lighting

Compares Vanilla, HD-2D, and Diorama lighting in the Dark Chrysm Lab hub and observatory, with colored obelisk bounce and lit consoles.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.14.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.14.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=dark-lab-dev-room)
- **Discussion:** [#50](https://github.com/raulcorreia7/bof3-previews/discussions/50)
- **Pull requests:** [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279)
- **Manifest:** [`public/previews/dark-lab-dev-room/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/dark-lab-dev-room/manifest.json)

First comparison: `Dark Chrysm Lab hub (Diorama: colored obelisk GI bounce and multidirectional shadows)` (6 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Dark Chrysm Lab v2 Lighting
# scene: hub
[video]
scene_preset = "diorama"
radiance_cascades = "high"
soft_shadows = "high"
```

<a name="track-radiance-bleed" id="track-radiance-bleed"></a>

### Light Bleed Fix Around Sprites

Removes unwanted light bleed around character silhouettes across preset comparisons.

- **Project:** BOF3 Enhanced
- **Category:** Bug Fixes
- **Release:** [v0.14.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.14.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=radiance-bleed)
- **Discussion:** [#51](https://github.com/raulcorreia7/bof3-previews/discussions/51)
- **Pull requests:** [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279)
- **Manifest:** [`public/previews/radiance-bleed/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/radiance-bleed/manifest.json)

First comparison: `Cedar Woods house` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Radiance Cascade Bleed Fix
# scene: area/5
[video]
scene_preset = "diorama"
radiance_cascades = "high"
```

<a name="track-elevator-fix" id="track-elevator-fix"></a>

### Elevator Shimmer & Flicker Fix

Steadies the moving lifts at Dauna Mine and Myria Station, removing roof jitter and edge flicker while keeping classic visuals unchanged.

- **Project:** BOF3 Enhanced
- **Category:** Bug Fixes
- **Release:** [v0.14.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.14.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=elevator-fix)
- **Discussion:** [#52](https://github.com/raulcorreia7/bof3-previews/discussions/52)
- **Pull requests:** [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279)
- **Manifest:** [`public/previews/elevator-fix/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/elevator-fix/manifest.json)

First comparison: `Dauna Mine #031 Cage Lift Shimmer Fix (v0.15.0 Live Motion)` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# Elevator Shimmer & Texture Fix
# scene: area/31
[video]
scene_preset = "diorama"
```

<a name="track-modern-font" id="track-modern-font"></a>

### BOF3 Modern Font & 1440p Menus

Built-in BOF3 Modern Regular and Bold fonts (218 glyphs, 299 kerning pairs) shown in Settings and Mods menus at 1440p and 720p at 200% scale.

- **Project:** BOF3 Enhanced
- **Category:** UI, Fonts & Native Layouts
- **Release:** [v0.14.0](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.14.0)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=modern-font)
- **Discussion:** [#53](https://github.com/raulcorreia7/bof3-previews/discussions/53)
- **Pull requests:** [#279](https://github.com/raulcorreia7/bof3-enhanced/pull/279)
- **Manifest:** [`public/previews/modern-font/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/modern-font/manifest.json)

First comparison: `Settings menu (1440p)` (5 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --renderer vulkan
```

```toml
# BOF3 Modern Built-in Fonts (Regular & Bold)
# scene: ui-open menu
[video]
scene_preset = "diorama"
```

<a name="track-cooperative-shaders-stage2" id="track-cooperative-shaders-stage2"></a>

### Stage 2 Cooperative Shaders & Vulkan Pipeline

Lossless 1280x720 Vanilla vs Stage 2 Enhanced stills with 2x nearest-neighbor zoom crops and a 4.02-second 1280x720 live Vulkan capture with original 44.1 kHz engine audio.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Release:** [v0.16.2](https://github.com/raulcorreia7/bof3-enhanced/releases/tag/v0.16.2)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=cooperative-shaders-stage2)
- **Discussion:** [#54](https://github.com/raulcorreia7/bof3-previews/discussions/54)
- **Pull requests:** [#323](https://github.com/raulcorreia7/bof3-enhanced/pull/323)
- **Manifest:** [`public/previews/cooperative-shaders-stage2/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/cooperative-shaders-stage2/manifest.json)

First comparison: `Stage 2 Cooperative Shaders / Live Vulkan Capture (Real Audio)` (4 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --internal-res 2 --renderer vulkan
```

```toml
# Stage 2 Cooperative Shaders & Vulkan Pipeline
# scene: intro_boot
[video]
scene_preset = "hd2d_plus"
internal_res = 2
```

## OpenBOF3 previews

<a name="track-openbof3-265-shadows" id="track-openbof3-265-shadows"></a>

### OpenBOF3 #265 field shadows, foot contact and guardian wings

Follow the shadow under the character through four turns in Dauna Mine and Cedar Woods. Check the same contact point on Mt. Glaus and at Angel Tower using the 2x crops. The five field stills and two six-second walks compare the 4:3 vanilla setting, an integration build based on `207fcd2` before the fixes, and [OpenBOF3 #265](https://github.com/raulcorreia7/openbof3/pull/265) at `8a936493`. Sample 9 and Gaist show the upper wing outline before and after the fix. The vanilla setting produced blank battle frames, so these two comparisons omit it.

- **Preview:** https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-265-shadows&group=timeline
- **Discussion:** https://github.com/raulcorreia7/bof3-previews/discussions/111
- **Manifest:** `public/previews/openbof3-265-shadows/manifest.json`

<a name="track-openbof3-stage5-modern-visuals" id="track-openbof3-stage5-modern-visuals"></a>

### OpenBOF3 Stage 5: Grounded CSM, HDR Spell Lights, Reactive Shadows & Click-Free Audio

OpenBOF3 Stage 5 delivers grounded Steel Beach CSM shadows, HDR spell lights, reactive shadows, and click-free audio with full A/B/C verification. Five lossless still sets with 2x nearest crops and two full-arc real-audio motion triples verify Steel Beach Angler, Kyrie, Eye Beam, and Dauna Mine at 0 Vulkan validation VUIDs and 0-LSB vanilla parity.

- **Preview:** https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage5-modern-visuals
- **Discussion:** https://github.com/raulcorreia7/bof3-previews/discussions/94
- **Manifest:** `public/previews/openbof3-stage5-modern-visuals/manifest.json`

<a name="track-openbof3-stage4-real-3d-csm" id="track-openbof3-stage4-real-3d-csm"></a>

### OpenBOF3 Stage 4: Real 3D Field CSM Shadows, Hue-Locked Amethyst Crystal Glow & Organic Character Auras

OpenBOF3 Stage 4 delivers live 3D field CSM shadows, hue-locked amethyst crystal glow, and organic character auras. Six lossless still pairs with 2x nearest crops and a full-arc real-audio motion pair verify Wyndia Courtyard, Cedar Woods, Steel Beach Angler, Dauna Mine, and Whelp Barrier Ward. Strict vanilla stays byte-identical at 0 LSB with 0 Vulkan validation VUIDs.

- **Project:** OpenBOF3
- **Category:** Lighting & Shadows
- **Release:** `v1.7.0-stage4`
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage4-real-3d-csm)
- **Discussion:** [#89](https://github.com/raulcorreia7/bof3-previews/discussions/89)
- **Pull requests:** None
- **Manifest:** [`public/previews/openbof3-stage4-real-3d-csm/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/openbof3-stage4-real-3d-csm/manifest.json)

First comparison: `Wyndia Courtyard Live 3D Field CSM Grounded Shadows (16:9)` (7 entries). Use **Run in Game** in the workbench for any entry.

```sh
openbof --disc "Breath of Fire III (USA).cue" --renderer vulkan --size 1280x720 --widescreen 16:9 --preset balanced
```

<a name="track-openbof3-stage3-zero-limits" id="track-openbof3-stage3-zero-limits"></a>

### OpenBOF3 Stage 3: Zero-Limits Live Edit, Calibrated Sun Cascades & 35-Boss Camera Fixes

OpenBOF3 Stage 3 fixes the Boss 3, 23, 25, and 26 framing, shown in 7 lossless still pairs with 2x crops and a real-audio motion pair. The 1280x720 motion pair runs 7.05 seconds with 0.005 s audio/video drift. Boss 3 Worker & Operator gets a canonical leader sync and uncropped framing. Boss 23 Gaist shows its horns, wings, and forge torches. Boss 25 Elder uses the retail scena13 (36, 28.5) camera. Boss 26 Ammonite shows 4 distinct, non-overlapping battlers. Dauna Mine, Cedar Woods, and Wyndia match Stage 2 pixel for pixel, at 0.96x to 0.98x center luma against strict vanilla, with 0 Vulkan 1.3 validation VUIDs.

- **Project:** OpenBOF3
- **Category:** Boss & Widescreen
- **Release:** v1.6.0-stage3
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage3-zero-limits)
- **Discussion:** [#81](https://github.com/raulcorreia7/bof3-previews/discussions/81)
- **Pull requests:** None
- **Manifest:** [`public/previews/openbof3-stage3-zero-limits/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/openbof3-stage3-zero-limits/manifest.json)

First comparison: `Wyndia Courtyard Zero Haze With Zero Stage 2 Drift (16:9)` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --renderer vulkan
```

```toml
# OpenBOF3 Stage 3: Zero-Limits Live Edit, Calibrated Sun Cascades & 35-Boss Camera Fixes
# scene: area/37
[video]
scene_preset = "diorama"
```

<a name="track-openbof3-stage2-modern-4plane" id="track-openbof3-stage2-modern-4plane"></a>

### OpenBOF3 Stage 2: 4-Plane Modernization, 1.0x Neutral Palette, Authentic Boss 19/24 & Steel Beach Kyrie

7 lossless 1280x720 before/after comparisons with 2x nearest split crops and a 7.03-second 0.000s-drift real-audio battle motion pair covering Dauna Mine neutral amethyst Chrysm with 0-LSB vanilla black-floor parity, point-sampled Cedar Woods with native projected shadows, Wyndia courtyard 16:9 and 21:9 with zero clear haze, Boss 19 authentic Garr (0x0184) on Angel Tower, Boss 24 Angler on authentic Steel Beach (34, 26.5) with zero top-left black void, and Garr casting Kyrie (105) against Angler at 0 Vulkan 1.3 VUIDs.

- **Project:** OpenBOF3
- **Category:** Lighting & Shadows
- **Release:** v1.5.0-stage2
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-stage2-modern-4plane)
- **Discussion:** [#73](https://github.com/raulcorreia7/bof3-previews/discussions/73)
- **Pull requests:** None
- **Manifest:** [`public/previews/openbof3-stage2-modern-4plane/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/openbof3-stage2-modern-4plane/manifest.json)

First comparison: `Garr Casting Kyrie (105) vs Angler on Authentic Steel Beach (Live Real-Audio 16:9)` (8 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --renderer vulkan
```

```toml
# OpenBOF3 Stage 2: 4-Plane Modernization, 1.0x Neutral Palette, Authentic Boss 19/24 & Steel Beach Kyrie
# scene: battle/36
[video]
scene_preset = "diorama"
```

<a name="track-openbof3-v141-production-hardening" id="track-openbof3-v141-production-hardening"></a>

### OpenBOF3 v1.4.1 Widescreen, Spell VFX, Lasers & Japanese RmlUi

6 lossless 1280x720 before/after comparisons with 2x nearest split crops and a 7.02-second 0.000s-drift real-audio battle motion pair covering edge-to-edge 16:9 Cedar Woods with zero sawtooth and extra wing trees, 21:9 ultrawide Wyndia with full wing trees and pillars, Garr casting Kyrie (105) against Angler, Ryu casting Dragon Accession (151), focused Myria Station (#168) security lasers, and classic royal-blue Japanese (--lang ja) RmlUi with ModWidgets and zero double UI at 0 Vulkan VUIDs.

- **Project:** OpenBOF3
- **Category:** Boss & Widescreen
- **Release:** v1.4.1
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-v141-production-hardening)
- **Discussion:** [#57](https://github.com/raulcorreia7/bof3-previews/discussions/57)
- **Pull requests:** [previews#6](https://github.com/raulcorreia7/bof3-previews/pull/6)
- **Manifest:** [`public/previews/openbof3-v141-production-hardening/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/openbof3-v141-production-hardening/manifest.json)

First comparison: `Garr Casting Kyrie (105) vs Angler (Live Real-Audio 16:9)` (7 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --renderer vulkan
```

```toml
# OpenBOF3 v1.4.1 Widescreen, Spell VFX, Lasers & Japanese RmlUi
# scene: battle/36
[video]
scene_preset = "diorama"
```

<a name="track-openbof3-v140-full-refactor" id="track-openbof3-v140-full-refactor"></a>

### OpenBOF3 v1.4.0 Authentic Gameplay, Lighting, Shadows & Water

10 lossless 1280x720 before/after comparisons with 2x nearest crops and 2 lockstep real-audio motion pairs covering Dauna Mine Chrysm lighting, crystal shatter and Whelp hatching, live Gary and Mogu battle with Whelp Breath, suppressed painted oval shadows, Cedar Woods, Rhapala ocean water, Camp hearth bounce, and single-layer classic UI at 0 Vulkan VUIDs.

- **Project:** OpenBOF3
- **Category:** Lighting & Shadows
- **Release:** v1.4.0
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-v140-full-refactor)
- **Discussion:** [#8](https://github.com/raulcorreia7/bof3-previews/discussions/8)
- **Pull requests:** Not linked publicly
- **Manifest:** [`public/previews/openbof3-v140-full-refactor/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/openbof3-v140-full-refactor/manifest.json)

First comparison: `Dauna Mine Chrysm Crystal & Miners (16:9)` (10 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --renderer vulkan
```

```toml
# OpenBOF3 v1.4.0 Authentic Gameplay, Lighting, Shadows & Water
# scene: area/24
[video]
scene_preset = "diorama"
```

<a name="track-openbof3-v130-craft-feel" id="track-openbof3-v130-craft-feel"></a>

### OpenBOF3 v1.3.0 Lighting, Shadows & Widescreen

Before-and-after captures from v1.2.0 to v1.3.0 across Dauna Mine, Deis Room (21:9), Cedar Woods, and battle, plus a smooth walking shadow loop.

- **Project:** OpenBOF3
- **Category:** Lighting & Shadows
- **Release:** v1.3.0
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=openbof3&track=openbof3-v130-craft-feel)
- **Discussion:** [#44](https://github.com/raulcorreia7/bof3-previews/discussions/44)
- **Pull requests:** Not linked publicly
- **Manifest:** [`public/previews/openbof3-v130-craft-feel/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/openbof3-v130-craft-feel/manifest.json)

First comparison: `Dauna Mine 16:9 Balanced (Feathered Shadows & 16-Light Priority)` (7 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --widescreen 16:9 --renderer vulkan
```

```toml
# OpenBOF3 v1.3.0 Shadows, Lighting, Widescreen Veil & Game Feel
# scene: area/24
[video]
scene_preset = "diorama"
```

## Modern Assets previews

<a name="track-modern-assets" id="track-modern-assets"></a>

### Modern Assets (Wave 4)

16 scenes with 4x sprites, surface detail maps, minimal inventory icons, and subtle character lighting, including the Black Ship.

- **Project:** Modern Assets
- **Category:** Modern Assets
- **Release:** Wave 4
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=assets&track=modern-assets)
- **Discussion:** [#47](https://github.com/raulcorreia7/bof3-previews/discussions/47)
- **Pull requests:** Not linked publicly
- **Manifest:** [`public/previews/modern-assets/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/modern-assets/manifest.json)

First comparison: `McNeil village` (16 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset modern-hd --mods-dir ./mods
```

```toml
# Modern Assets (Wave 4)
# scene: area/7
# enable the Wave 4 materials & sprites pack from ./mods
[video]
scene_preset = "diorama"
```

<a name="track-enhanced-v352-craft" id="track-enhanced-v352-craft"></a>

### BOF3 Enhanced #352: Violet Chrysm Glow, Organic Auras, Dragon Forms & Ending Fin

Full A/B/C (Vanilla -> Before -> After) comparison ladder for `bof3-enhanced#352` (`d03ada04`): restored violet Chrysm glow on Plant (#049) and Dauna Mine (#024) with zero green washout plus Dauna Mine (#002) as an unchanged ore control, organic character-wrapping Battle 1 status auras on enemy slot 0 against pre-#352 flat ground ovals, Dragon Accession (151) and Restore Form (217) full-arc captures, and the `SCENARIO_ENDING` (Area 199) seed -> sprout -> `Fin` epilogue with original XA audio.

- **Project:** BOF3 Enhanced
- **Category:** Lighting & Shadows
- **Pull requests:** [#352](https://github.com/raulcorreia7/bof3-enhanced/pull/352)
- **Preview:** [Open in workbench](https://raulcorreia7.github.io/bof3-previews/?project=enhanced&track=enhanced-v352-craft)
- **Discussion:** [#96](https://github.com/raulcorreia7/bof3-previews/discussions/96)
- **Manifest:** [`public/previews/enhanced-v352-craft/manifest.json`](https://github.com/raulcorreia7/bof3-previews/blob/main/public/previews/enhanced-v352-craft/manifest.json)

First comparison: `Plant (#049): Restored Violet Chrysm Prism Glow (A/B/C)` (13 entries). Use **Run in Game** in the workbench for any entry.

```sh
bof3-enhanced --disc "Breath of Fire III (USA).cue" --preset diorama --renderer vulkan
```

```toml
# BOF3 Enhanced #352: Violet Chrysm Glow, Organic Auras, Dragon Forms & Ending Fin
# scene: area_049
[video]
scene_preset = "diorama"
```
