<script lang="ts">
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PlayIcon from "@lucide/svelte/icons/play";
  import RepeatIcon from "@lucide/svelte/icons/repeat";
  import SkipBackIcon from "@lucide/svelte/icons/skip-back";
  import SkipForwardIcon from "@lucide/svelte/icons/skip-forward";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Toggle } from "$lib/components/ui/toggle/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";

  interface Props {
    src: string;
    alt: string;
    pixel?: boolean;
    onExpand?: () => void;
    onLoadDimensions?: (w: number, h: number) => void;
  }

  let { src, alt, pixel = false, onExpand, onLoadDimensions }: Props = $props();

  interface ImageDecoderLike {
    readonly tracks: {
      readonly ready: Promise<void>;
      readonly selectedTrack: { readonly frameCount: number } | null;
    };
    decode(opts?: { frameIndex?: number }): Promise<{
      image: VideoFrame;
    }>;
    close(): void;
  }

  interface ImageDecoderCtor {
    new (init: { data: BufferSource; type: string }): ImageDecoderLike;
    isTypeSupported(type: string): Promise<boolean>;
  }

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let fallbackImg = $state(false);
  let ready = $state(false);
  let playing = $state(true);
  let looping = $state(true);
  let playbackRate = $state<0.25 | 0.5 | 1 | 2>(1);
  let frameIndex = $state(0);
  let frameCount = $state(0);

  let decoder: ImageDecoderLike | null = null;
  let frameDurationsMs: number[] = [];
  let decodingFrame = false;

  async function renderFrame(index: number) {
    if (!decoder || !canvasEl || frameCount <= 0 || decodingFrame) return;
    decodingFrame = true;
    try {
      const clamped = ((index % frameCount) + frameCount) % frameCount;
      const { image } = await decoder.decode({ frameIndex: clamped });
      try {
        const w = image.displayWidth || image.codedWidth;
        const h = image.displayHeight || image.codedHeight;
        if (w > 0 && h > 0 && (canvasEl.width !== w || canvasEl.height !== h)) {
          canvasEl.width = w;
          canvasEl.height = h;
          onLoadDimensions?.(w, h);
        }
        const ctx = canvasEl.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
          ctx.drawImage(image, 0, 0, canvasEl.width, canvasEl.height);
        }
        const durUs = typeof image.duration === "number" && image.duration > 0 ? image.duration : 100_000;
        frameDurationsMs[clamped] = Math.max(16, durUs / 1000);
        frameIndex = clamped;
      } finally {
        image.close();
      }
    } catch {
      /* ignore transient decode errors during src switch */
    } finally {
      decodingFrame = false;
    }
  }

  function stepFrame(delta: number) {
    if (frameCount <= 1) return;
    playing = false;
    const next = looping
      ? ((frameIndex + delta) % frameCount + frameCount) % frameCount
      : Math.max(0, Math.min(frameCount - 1, frameIndex + delta));
    void renderFrame(next);
  }

  function seekFrame(next: number) {
    if (frameCount <= 1) return;
    const clamped = Math.max(0, Math.min(frameCount - 1, Math.round(next)));
    void renderFrame(clamped);
  }

  function togglePlay() {
    if (frameCount <= 1) return;
    if (!playing && !looping && frameIndex >= frameCount - 1) {
      frameIndex = 0;
      void renderFrame(0);
    }
    playing = !playing;
  }

  // Decode animated WebP/GIF via ImageDecoder with graceful <img> fallback
  $effect(() => {
    const currentSrc = src;
    let cancelled = false;
    fallbackImg = false;
    ready = false;
    frameIndex = 0;
    frameCount = 0;
    frameDurationsMs = [];
    playing = true;

    const Ctor = (
      typeof window !== "undefined"
        ? (window as unknown as { ImageDecoder?: ImageDecoderCtor }).ImageDecoder
        : undefined
    );
    if (!Ctor) {
      fallbackImg = true;
      return;
    }

    let localDecoder: ImageDecoderLike | null = null;
    void (async () => {
      try {
        const res = await fetch(currentSrc);
        if (!res.ok || cancelled) {
          if (!cancelled) fallbackImg = true;
          return;
        }
        const mime =
          res.headers.get("content-type")?.split(";")[0]?.trim() ||
          (currentSrc.toLowerCase().endsWith(".gif") ? "image/gif" : "image/webp");
        const supported = await Ctor.isTypeSupported(mime);
        if (!supported || cancelled) {
          if (!cancelled) fallbackImg = true;
          return;
        }
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        localDecoder = new Ctor({ data: buf, type: mime });
        await localDecoder.tracks.ready;
        const count = localDecoder.tracks.selectedTrack?.frameCount ?? 1;
        if (cancelled || count <= 1) {
          localDecoder.close();
          localDecoder = null;
          if (!cancelled) fallbackImg = true;
          return;
        }
        decoder = localDecoder;
        frameCount = count;
        frameDurationsMs = new Array(count).fill(100);
        ready = true;
        await renderFrame(0);
      } catch {
        localDecoder?.close();
        localDecoder = null;
        if (!cancelled) fallbackImg = true;
      }
    })();

    return () => {
      cancelled = true;
      if (decoder === localDecoder) decoder = null;
      localDecoder?.close();
      localDecoder = null;
    };
  });

  // rAF playback loop honoring per-frame duration and playbackRate
  $effect(() => {
    if (!ready || !playing || frameCount <= 1) return;
    let rafId = 0;
    let lastTs = performance.now();
    let accumMs = 0;

    const tick = (now: number) => {
      const dt = Math.min(250, Math.max(0, now - lastTs));
      lastTs = now;
      accumMs += dt * playbackRate;
      const curDur = frameDurationsMs[frameIndex] ?? 100;
      if (accumMs >= curDur) {
        accumMs = accumMs % curDur;
        if (frameIndex + 1 >= frameCount) {
          if (looping) {
            void renderFrame(0);
          } else {
            playing = false;
            return;
          }
        } else {
          void renderFrame(frameIndex + 1);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  });
</script>

<div
  data-testid="stage-viewport"
  class="stage-viewport-fit relative flex min-h-[160px] flex-1 items-center justify-center overflow-hidden rounded-xl border bg-canvas p-2 md:min-h-[220px]"
>
  <div
    role="button"
    tabindex="0"
    onclick={() => onExpand?.()}
    onkeydown={(e) => {
      if (e.key === "Enter") onExpand?.();
    }}
    class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full cursor-zoom-in items-center justify-center p-2"
  >
    {#if fallbackImg}
      <img
        crossorigin="anonymous"
        {src}
        {alt}
        onload={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            onLoadDimensions?.(img.naturalWidth, img.naturalHeight);
          }
        }}
        class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
      />
    {:else}
      <canvas
        bind:this={canvasEl}
        aria-label={alt}
        class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
      ></canvas>
    {/if}
    <span class="pointer-events-none absolute top-2.5 right-2.5 rounded bg-primary/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground">
      Animated WebP Loop
    </span>
  </div>
</div>

{#if ready && frameCount > 1 && !fallbackImg}
  <div
    data-testid="loop-transport"
    class="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border bg-card/85 px-2.5 py-1.5 text-xs"
  >
    <div class="flex items-center gap-1">
      <Button
        variant="secondary"
        size="icon-xs"
        onclick={togglePlay}
        aria-label={playing ? "Pause animation" : "Play animation"}
        title="Play / Pause"
      >
        {#if playing}
          <PauseIcon class="size-3.5" />
        {:else}
          <PlayIcon class="size-3.5" />
        {/if}
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        onclick={() => stepFrame(-1)}
        aria-label="Previous frame"
        title="Step back 1 frame"
      >
        <SkipBackIcon class="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        onclick={() => stepFrame(1)}
        aria-label="Next frame"
        title="Step forward 1 frame"
      >
        <SkipForwardIcon class="size-3.5" />
      </Button>
    </div>

    <span
      data-testid="loop-frame-counter"
      class="min-w-24 font-mono text-[11px] tabular-nums text-muted-foreground"
    >
      Frame {frameIndex + 1} / {frameCount}
    </span>

    <div class="relative flex min-w-28 flex-1 items-center">
      <input
        type="range"
        min={0}
        max={Math.max(frameCount - 1, 1)}
        step={1}
        value={frameIndex}
        oninput={(e) => seekFrame(Number((e.currentTarget as HTMLInputElement).value))}
        aria-label="Seek animation frame"
        data-testid="loop-scrubber"
        class="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-ring [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-ring [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-sm"
        style={`background: linear-gradient(to right, var(--color-primary) 0%, var(--color-primary) ${frameCount > 1 ? Math.round((frameIndex / (frameCount - 1)) * 100) : 0}%, var(--color-muted) ${frameCount > 1 ? Math.round((frameIndex / (frameCount - 1)) * 100) : 0}%, var(--color-muted) 100%);`}
      />
    </div>

    <div class="flex items-center gap-1">
      <ToggleGroup.Root
        type="single"
        value={String(playbackRate)}
        onValueChange={(v) => {
          if (v === "0.25" || v === "0.5" || v === "1" || v === "2") {
            playbackRate = Number(v) as 0.25 | 0.5 | 1 | 2;
          }
        }}
        variant="outline"
        size="sm"
      >
        <ToggleGroup.Item value="0.25" class="h-6 px-1.5 font-mono text-[10px]">0.25x</ToggleGroup.Item>
        <ToggleGroup.Item value="0.5" class="h-6 px-1.5 font-mono text-[10px]">0.5x</ToggleGroup.Item>
        <ToggleGroup.Item value="1" class="h-6 px-1.5 font-mono text-[10px]">1x</ToggleGroup.Item>
        <ToggleGroup.Item value="2" class="h-6 px-1.5 font-mono text-[10px]">2x</ToggleGroup.Item>
      </ToggleGroup.Root>

      <Toggle
        size="sm"
        variant="outline"
        pressed={looping}
        onPressedChange={(p) => (looping = p)}
        class="size-6 p-0"
        aria-label="Toggle loop"
        title="Loop playback"
      >
        <RepeatIcon class="size-3" />
      </Toggle>
    </div>
  </div>
{/if}
