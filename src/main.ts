import "./index.css";
import { mount } from "svelte";
import StudioWorkbench from "$lib/components/studio/StudioWorkbench.svelte";
import { loadCompareGallery } from "$lib/loader.ts";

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
      <div style="max-width:42rem;margin:3rem auto;padding:1.25rem;border:1px solid #2b3546;border-radius:0.75rem;background:#11141b;color:#eef2f6;font:14px/1.6 system-ui,sans-serif">
        <h1 style="margin:0 0 0.5rem;font-size:1rem">Failed to load BOF3 Previews Studio</h1>
        <p style="margin:0;color:#93a1b5">${msg.replace(/[<>&]/g, "")}</p>
      </div>
    `;
  });
