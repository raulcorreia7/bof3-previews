<script lang="ts">
  import { untrack } from "svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { cyclePosition, cycleTime } from "$lib/fade.ts";
  import { createRenderer, type Source } from "$lib/fadeRenderer.ts";
  import type { FadeAlgorithm } from "$lib/urlState.ts";

  interface Props {
    videos?: (HTMLVideoElement | null)[];
    stills: (string | undefined)[];
    labels: string[];
    title: string;
    fadeAlgo: FadeAlgorithm;
    fadePos: number;
    onFadeChange: (patch: { fadeAlgo?: FadeAlgorithm; fadePos?: number }) => void;
    crispActive: boolean;
    onload: (event: Event) => void;
  }

  let { videos, stills, labels, title, fadeAlgo, fadePos, onFadeChange, crispActive, onload }: Props = $props();
  const last = $derived((videos ?? stills)[0] ? 2 : 1);
  const names = $derived(labels.slice(2 - last));
  let images = $state<HTMLImageElement[]>([]);
  let canvas: HTMLCanvasElement;
  let position = $state(0);
  let cycling = $state(false);
  let elapsed = 0;
  let failed = $state(false);
  let fallback = $state(false);
  let render = $state<() => void>();

  $effect(() => {
    position = Math.min(fadePos, last);
    cycling = false;
    if (Math.abs(cyclePosition(elapsed, last) - Math.min(fadePos, last)) > 0.0005) elapsed = cycleTime(position);
    if (fadePos > last) untrack(() => onFadeChange({ fadePos: last }));
  });

  function scrub(value: number) {
    cycling = false;
    position = value;
    elapsed = cycleTime(value);
    onFadeChange({ fadePos: value });
  }

  function toggleCycle() {
    cycling = !cycling;
    if (!cycling) onFadeChange({ fadePos: Math.round(position * 1000) / 1000 });
  }

  $effect(() => {
    if (!cycling) return;
    const start = performance.now() - elapsed;
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      elapsed = Math.max(0, now - start);
      position = cyclePosition(elapsed, last);
      frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    const sources: Source[] = (videos ?? images).filter((el): el is Source => Boolean(el));
    if (sources.length !== last + 1) return;
    let renderer: ReturnType<typeof createRenderer> = null;
    let frame = 0;
    failed = false;

    function draw() {
      frame = 0;
      const i = Math.min(Math.floor(position), last - 1);
      renderer?.draw(i, position - i, fadeAlgo);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function initialize() {
      if (renderer || sources.some((s) => s instanceof HTMLVideoElement
        ? s.readyState < HTMLMediaElement.HAVE_CURRENT_DATA : !s.complete || !s.naturalWidth)) return;
      const ref = sources[last]!;
      canvas.width = ref instanceof HTMLVideoElement ? ref.videoWidth : ref.naturalWidth;
      canvas.height = ref instanceof HTMLVideoElement ? ref.videoHeight : ref.naturalHeight;
      renderer = createRenderer(canvas, sources);
      failed = !renderer;
      fallback = renderer?.fallback ?? false;
      schedule();
    }
    function fail() { failed = true; }
    const cleanups = sources.map((source, i) => {
      const loaded = source instanceof HTMLVideoElement ? "loadeddata" : "load";
      source.addEventListener(loaded, initialize);
      source.addEventListener("error", fail);
      function invalidate() {
        renderer?.invalidate(i);
        schedule();
      }
      let callback = 0;
      function onFrame() {
        invalidate();
        if (source instanceof HTMLVideoElement) callback = source.requestVideoFrameCallback(onFrame);
      }
      if (source instanceof HTMLVideoElement && "requestVideoFrameCallback" in source) {
        callback = source.requestVideoFrameCallback(onFrame);
      } else source.addEventListener("timeupdate", invalidate);
      source.addEventListener("seeked", invalidate);
      return () => {
        source.removeEventListener(loaded, initialize);
        source.removeEventListener("error", fail);
        source.removeEventListener("seeked", invalidate);
        source.removeEventListener("timeupdate", invalidate);
        if (callback && source instanceof HTMLVideoElement) source.cancelVideoFrameCallback(callback);
      };
    });
    initialize();
    render = schedule;
    return () => {
      for (const cleanup of cleanups) cleanup();
      cancelAnimationFrame(frame);
      renderer?.dispose();
    };
  });

  $effect(() => {
    void position;
    void fadeAlgo;
    render?.();
  });
</script>

<div class="flex w-full min-w-0 flex-col items-center gap-2 md:h-full">
  <div class="flex w-full shrink-0 flex-wrap items-center justify-center gap-1.5 text-xs">
    {#each names as label, i}
      <Button
        size="xs"
        class="rounded-full pointer-coarse:min-h-11"
        variant={position === i ? "default" : "secondary"}
        aria-pressed={position === i}
        onclick={() => scrub(i)}
      >{String.fromCharCode(65 + i)} · {label}</Button>
    {/each}
    <input
      aria-label="Fade position"
      type="range"
      min="0"
      max={last}
      step="0.001"
      value={position}
      class="min-w-24 flex-1 cursor-pointer accent-primary pointer-coarse:min-h-11"
      oninput={(event) => scrub(event.currentTarget.valueAsNumber)}
    />
    <select
      aria-label="Fade algorithm"
      class="rounded-md border bg-card px-2 py-1 pointer-coarse:min-h-11"
      value={fadeAlgo}
      onchange={(event) => onFadeChange({ fadeAlgo: event.currentTarget.value as FadeAlgorithm })}
    >
      <option value="optical">Optical</option>
      <option value="oklab">OKLab</option>
      <option value="feathered">Feathered</option>
    </select>
    <Button size="xs" variant="outline" class="pointer-coarse:min-h-11" onclick={toggleCycle}>
      {cycling ? "Pause cycle" : "Play cycle"}
    </Button>
    {#if fallback}<span>Basic canvas blend</span>{/if}
  </div>
  {#if !videos}
    {#each stills.slice(2 - last) as src, i (i)}
      <img crossorigin="anonymous" hidden alt="" {src} bind:this={images[i]} {onload} />
    {/each}
  {/if}
  {#if failed}<span role="alert">Could not render this comparison.</span>{/if}
  <canvas
    bind:this={canvas}
    aria-label={title}
    class={`min-h-0 max-h-[var(--stage-media-max-h,66vh)] max-w-full object-contain ${crispActive ? "pixel-crisp" : ""}`}
  ></canvas>
</div>
