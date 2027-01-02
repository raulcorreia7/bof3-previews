import "./index.css";
import { mount } from "svelte";
import StudioWorkbench from "$lib/components/studio/StudioWorkbench.svelte";
import { loadCompareGallery } from "$lib/loader.ts";

// Keep relative media and fetch URLs anchored when history moves between route depths.
const base = document.createElement("base");
base.href = new URL(
  document.querySelector<HTMLMetaElement>('meta[name="bof3-base"]')?.content || "./",
  document.baseURI,
).href;
document.head.prepend(base);

const target = document.getElementById("page");
if (!target) {
  throw new Error("Missing #page root element");
}

loadCompareGallery()
  .then((initialData) => {
    target.innerHTML = "";
    mount(StudioWorkbench, {
      target,
      props: { initialData },
    });
  })
  .catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    target.innerHTML = `
      <div style="max-width:42rem;margin:3rem auto;padding:1.25rem;border:1px solid #454545;border-radius:0.75rem;background:#171717;color:#f5f5f5;font:14px/1.6 system-ui,sans-serif">
        <h1 style="margin:0 0 0.5rem;font-size:1rem">Failed to load BOF3 Studio</h1>
        <p style="margin:0;color:#a3a3a3">${msg.replace(/[<>&]/g, "")}</p>
      </div>
    `;
  });
