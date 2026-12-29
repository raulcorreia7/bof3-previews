import { render } from "solid-js/web";
import "../styles/app.css";
import {
  type MatrixDataset,
  parseCatalog,
  parseMatrixManifest,
  parseShortsManifest,
  parseSpellsManifest,
  parseTrackManifest,
  type PreviewTrack,
  resolveAsset,
  type ShortItem,
  type SpellsManifest,
  viewerTrack,
} from "./model.ts";
import { PreviewsApp } from "./PreviewsApp.tsx";

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`.trim());
  }
  return response.json();
}

interface LoadedGallery {
  shorts: ShortItem[];
  datasets: MatrixDataset[];
  tracks: PreviewTrack[];
  spells: SpellsManifest;
}

async function loadPreviews(): Promise<LoadedGallery> {
  const [catalogRaw, shortsRaw, matrixRaw, spellsRaw] = await Promise.all([
    fetchJson("./catalog.json"),
    fetchJson("./shorts/manifest.json"),
    fetchJson("./matrix.json"),
    fetchJson("./spells/manifest.json"),
  ]);

  const catalog = parseCatalog(catalogRaw);
  const shorts = parseShortsManifest(shortsRaw);
  const datasets = parseMatrixManifest(matrixRaw);
  const spells = parseSpellsManifest(spellsRaw);

  const tracks = await Promise.all(
    catalog.tracks.map(async (track) => {
      if (track.kind === "viewer") return viewerTrack(track);
      if (!track.manifest) {
        throw new Error(`Track ${track.id} is missing a manifest path`);
      }
      const raw = await fetchJson(resolveAsset("", track.manifest));
      return parseTrackManifest(track, raw);
    }),
  );

  return { shorts, datasets, tracks, spells };
}

function LoadError(props: { message: string }) {
  return (
    <div class="mx-auto max-w-5xl px-4 pt-5 pb-16">
      <h1 class="text-2xl leading-tight font-bold">Breath of Fire III visual previews</h1>
      <div class="card mt-6">
        <h2 class="text-xl font-semibold">The preview catalog could not be loaded</h2>
        <p class="mt-1 text-sm text-mute">{props.message}</p>
        <p class="mt-2 text-sm">
          <a class="link" href="">
            Reload the page
          </a>{" "}
          or visit{" "}
          <a class="link" href="https://raulcorreia7.github.io/bof3-status/">
            Decompilation status
          </a>
          .
        </p>
      </div>
    </div>
  );
}

const host = document.getElementById("page");
if (host) {
  loadPreviews()
    .then(({ shorts, datasets, tracks, spells }) => {
      host.replaceChildren();
      render(
        () => <PreviewsApp shorts={shorts} datasets={datasets} tracks={tracks} spells={spells} />,
        host,
      );
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      host.replaceChildren();
      render(() => <LoadError message={message} />, host);
    });
}
