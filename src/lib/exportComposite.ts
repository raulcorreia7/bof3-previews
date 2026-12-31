import { toast } from "svelte-sonner";
import type { CompareStageView } from "$lib/components/studio/MediaCompareStage.svelte";

export type DrawableMedia = HTMLImageElement | HTMLVideoElement;

export interface SplitCompositeOptions {
  beforeEl?: DrawableMedia | null;
  afterEl?: DrawableMedia | null;
  singleEl?: DrawableMedia | null;
  view: CompareStageView;
  splitPct: number;
  beforeLabel?: string;
  afterLabel?: string;
  title?: string;
}

function getMediaDims(el?: DrawableMedia | null): { w: number; h: number } | null {
  if (!el) return null;
  if (el instanceof HTMLVideoElement) {
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      return { w: el.videoWidth, h: el.videoHeight };
    }
    return null;
  }
  if (el.naturalWidth > 0 && el.naturalHeight > 0) {
    return { w: el.naturalWidth, h: el.naturalHeight };
  }
  return null;
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  alignRight: boolean,
  accent: boolean,
) {
  if (!text) return;
  ctx.save();
  ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  const padX = 12;
  const boxH = 30;
  const textW = ctx.measureText(text).width;
  const boxW = Math.ceil(textW + padX * 2);
  const bx = alignRight ? x - boxW : x;
  ctx.fillStyle = accent ? "rgba(37, 99, 235, 0.88)" : "rgba(0, 0, 0, 0.72)";
  ctx.beginPath();
  ctx.roundRect(bx, y, boxW, boxH, 6);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + padX, y + boxH / 2 + 1);
  ctx.restore();
}

export function renderSplitCompositeCanvas(opts: SplitCompositeOptions): HTMLCanvasElement | null {
  const beforeEl = opts.beforeEl ?? null;
  const afterEl = opts.afterEl ?? null;
  const singleEl = opts.singleEl ?? afterEl ?? beforeEl;

  const dims = getMediaDims(afterEl) ?? getMediaDims(beforeEl) ?? getMediaDims(singleEl);
  if (!dims) return null;

  const w = dims.w;
  const h = dims.h;
  const split = Math.max(0, Math.min(100, opts.splitPct)) / 100;
  const beforeLabel = opts.beforeLabel ?? "Before";
  const afterLabel = opts.afterLabel ?? "After";

  const canvas = document.createElement("canvas");
  const isSide = opts.view === "side" && beforeEl && afterEl;
  canvas.width = isSide ? w * 2 + 4 : w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (isSide && beforeEl && afterEl) {
    ctx.drawImage(beforeEl, 0, 0, w, h);
    ctx.drawImage(afterEl, w + 4, 0, w, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillRect(w, 0, 4, h);
    drawBadge(ctx, beforeLabel, 14, 14, false, false);
    drawBadge(ctx, afterLabel, canvas.width - 14, 14, true, true);
    return canvas;
  }

  if ((opts.view === "wipe" || opts.view === "vwipe") && beforeEl && afterEl) {
    ctx.drawImage(beforeEl, 0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    if (opts.view === "vwipe") {
      const cutY = Math.round(h * split);
      ctx.rect(0, cutY, w, h - cutY);
      ctx.clip();
      ctx.drawImage(afterEl, 0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fillRect(0, cutY - 1, w, 2);
    } else {
      const cutX = Math.round(w * split);
      ctx.rect(cutX, 0, w - cutX, h);
      ctx.clip();
      ctx.drawImage(afterEl, 0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fillRect(cutX - 1, 0, 2, h);
    }
    drawBadge(ctx, beforeLabel, 14, 14, false, false);
    drawBadge(ctx, afterLabel, w - 14, 14, true, true);
    return canvas;
  }

  if (opts.view === "before" && beforeEl) {
    ctx.drawImage(beforeEl, 0, 0, w, h);
    drawBadge(ctx, beforeLabel, 14, 14, false, false);
    return canvas;
  }

  if (singleEl) {
    ctx.drawImage(singleEl, 0, 0, w, h);
    drawBadge(ctx, afterLabel, w - 14, 14, true, true);
    return canvas;
  }

  return null;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

function slugify(input?: string): string {
  return (input ?? "bof3-compare")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64) || "bof3-compare";
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copySplitImageToClipboard(opts: SplitCompositeOptions): Promise<boolean> {
  const canvas = renderSplitCompositeCanvas(opts);
  if (!canvas) {
    toast.error("No active comparison frame ready to export");
    return false;
  }
  const blob = await canvasToPngBlob(canvas);
  if (!blob) {
    toast.error("Failed to encode PNG split image");
    return false;
  }

  const filename = `${slugify(opts.title)}-${opts.view}.png`;
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast.success("Split PNG copied to clipboard (ready to paste in Discord)");
      return true;
    }
  } catch {
    // Fall back to direct download if clipboard image write is blocked.
  }

  triggerBlobDownload(blob, filename);
  toast.info("Clipboard image write blocked; downloaded split PNG instead");
  return true;
}

export async function downloadSplitImage(opts: SplitCompositeOptions): Promise<boolean> {
  const canvas = renderSplitCompositeCanvas(opts);
  if (!canvas) {
    toast.error("No active comparison frame ready to export");
    return false;
  }
  const blob = await canvasToPngBlob(canvas);
  if (!blob) {
    toast.error("Failed to encode PNG split image");
    return false;
  }
  triggerBlobDownload(blob, `${slugify(opts.title)}-${opts.view}.png`);
  toast.success("Downloaded split PNG");
  return true;
}

type StageExporter = () => SplitCompositeOptions;

let activeStageExporter: StageExporter | null = null;

export function registerActiveStageExporter(exporter: StageExporter | null): () => void {
  activeStageExporter = exporter;
  return () => {
    if (activeStageExporter === exporter) {
      activeStageExporter = null;
    }
  };
}

export async function copyActiveSplitImage(): Promise<boolean> {
  if (!activeStageExporter) {
    toast.error("No active comparison stage to export");
    return false;
  }
  return copySplitImageToClipboard(activeStageExporter());
}

export async function downloadActiveSplitImage(): Promise<boolean> {
  if (!activeStageExporter) {
    toast.error("No active comparison stage to export");
    return false;
  }
  return downloadSplitImage(activeStageExporter());
}
