# Contributing

Issues and pull requests are welcome. Set up locally with `make setup` (Node 26, see `.node-version`).

## What to change

- Gallery application and UI components: `src/`. Keep all source files in strict TypeScript (`tsc -p .` clean, zero raw `.js`/`.mjs`/`.cjs` files).
- Preview manifests and media bundles: `public/previews/` and `public/shorts/`. Validate every manifest against `schema: 1` in `src/lib/schema.ts`, encode compact `>= 1280x720` `+faststart` H.264/AAC MP4 clips (`<= 3.5 MB`) and lossless WebP stills via `npm run pack-media`, and preserve original engine playback audio only.
- Track catalog, discussion links, and reproduction notes: `public/previews/catalog.json` and `docs/previews.md`. Every track carries its GitHub Discussion URL; refresh the guide when a track, discussion, or reproduction snippet changes.
- Tests: `test/*.test.ts`. Add a regression test for every schema, URL-state, media, or layout fix.

No retail game data, disc images, or private asset packs belong in the repository.

## Links, reproduction, and contribution

Every pull request that adds or updates a preview, or changes a previewed feature, includes:

- **Links**: the live workbench URL (`?project=...&track=...`), the track's GitHub Discussion, related public pull requests, and docs links.
- **How to reproduce**: the exact CLI command and `bof3.toml` `[video]` settings from the workbench **Run in Game** popover, plus required mods and media steps.
- **How to contribute**: the files to edit, commands to run, and contribution rules reviewers need.
- **Visual proof**: before/after media or a workbench comparison link for visual changes.

[`docs/previews.md`](docs/previews.md) lists every track with its live preview link, discussion thread, public pull requests, manifest, and first-entry reproduction snippet. When a change affects a previewed feature, link its discussion in the pull request; when you add a track, create its discussion thread and add the URL to `catalog.json`.

## Submit a change

1. Create a topic branch in a dedicated worktree (`git worktree add ../bof3-previews-<topic> -b <topic>`).
2. Run the full gate: `make check` (`npm run lint && npm test && npm run build`).
3. Write the commit subject as `type(scope): subject`, for example `fix(compare): preserve zoom state across track switches`.
4. Open a pull request describing what changed, why, how to reproduce it, how to contribute, and the checks you ran.

## License

Contributions are under the repository's [MITNC-1.0 license](LICENSE). Do not submit code or assets you did not create or cannot license.
