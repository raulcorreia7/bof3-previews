<script lang="ts" module>
  export type CompareStageView =
    | "fade"
    | "wipe"
    | "vwipe"
    | "side"
    | "triple"
    | "blink"
    | "onion"
    | "diff"
    | "zoom"
    | "before"
    | "after"
    | "loop";

  export interface StageMediaInfo {
    width?: number;
    height?: number;
    duration?: number;
    hasAudio?: boolean;
    audioNote?: string;
    isPairedVideo?: boolean;
    isMotion?: boolean;
    resolution?: string;
  }
</script>

<script lang="ts">
  import { studioShortcut, shortcuts } from "$lib/studio/shortcuts.ts";
  import Columns2Icon from "@lucide/svelte/icons/columns-2";
  import DiffIcon from "@lucide/svelte/icons/diff";
  import EyeIcon from "@lucide/svelte/icons/eye";
  import FlipHorizontal2Icon from "@lucide/svelte/icons/flip-horizontal-2";
  import FlipVertical2Icon from "@lucide/svelte/icons/flip-vertical-2";
  import LayersIcon from "@lucide/svelte/icons/layers";
  import Link2Icon from "@lucide/svelte/icons/link-2";
  import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
  import MoveHorizontalIcon from "@lucide/svelte/icons/move-horizontal";
  import MoveVerticalIcon from "@lucide/svelte/icons/move-vertical";
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PlayIcon from "@lucide/svelte/icons/play";
  import RepeatIcon from "@lucide/svelte/icons/repeat";
  import SkipBackIcon from "@lucide/svelte/icons/skip-back";
  import SkipForwardIcon from "@lucide/svelte/icons/skip-forward";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import Volume2Icon from "@lucide/svelte/icons/volume-2";
  import VolumeXIcon from "@lucide/svelte/icons/volume-x";
  import ZoomInIcon from "@lucide/svelte/icons/zoom-in";
  import { untrack } from "svelte";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Toggle } from "$lib/components/ui/toggle/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import {
    ABVideoSyncController,
    type ActiveSyncMode,
    type VideoFrameCallbackElement,
    VideoSyncScheduler,
  } from "$lib/abVideoSync.ts";
  import { copyToClipboard } from "$lib/clipboard.ts";
  import { registerActiveStageExporter } from "$lib/exportComposite.ts";
  import type { ZoomSpec } from "$lib/model.ts";
  import { type FadeAlgorithm, clampSplit, formatTimestamp } from "$lib/urlState.ts";
  import { isVideoUrl } from "$lib/workbench.ts";

  interface Props {
    title: string;
    subtitle?: string;
    beforeSrc?: string;
    afterSrc?: string;
    vanillaSrc?: string;
    beforeLabel?: string;
    afterLabel?: string;
    vanillaLabel?: string;
    clipSrc?: string;
    posterSrc?: string;
    vanillaPosterSrc?: string;
    beforeVideoSrc?: string;
    afterVideoSrc?: string;
    vanillaVideoSrc?: string;
    loopImageSrc?: string;
    zoom?: ZoomSpec;
    vanillaCrop?: ZoomSpec;
    hasAudio?: boolean;
    audioNote?: string;
    resolution?: string;
    duration?: number;
    view: CompareStageView;
    onViewChange: (v: CompareStageView) => void;
    fadeAlgo?: FadeAlgorithm;
    fadePos?: number;
    onFadeChange?: (patch: { fadeAlgo?: FadeAlgorithm; fadePos?: number }) => void;
    split?: number;
    onSplitChange?: (pct: number) => void;
    pixel?: boolean;
    onPixelChange?: (px: boolean) => void;
    initialTime?: number | null;
    aspectRatioSafe?: boolean;
    hideHeader?: boolean;
    onExpand?: () => void;
    onCopyTimeUrl?: (timeSec: number) => string;
    onMediaInfo?: (info: StageMediaInfo) => void;
  }

  let {
    title,
    subtitle,
    beforeSrc,
    afterSrc,
    vanillaSrc,
    beforeLabel = "Before",
    afterLabel = "After",
    vanillaLabel = "Vanilla",
    clipSrc,
    posterSrc,
    vanillaPosterSrc,
    beforeVideoSrc,
    afterVideoSrc,
    vanillaVideoSrc,
    loopImageSrc,
    zoom,
    vanillaCrop,
    hasAudio = false,
    audioNote,
    resolution,
    duration: propDuration,
    view,
    onViewChange,
    fadeAlgo = "optical",
    fadePos = 0,
    onFadeChange,
    split = 50,
    onSplitChange,
    pixel = false,
    onPixelChange,
    initialTime = null,
    aspectRatioSafe = false,
    hideHeader = false,
    onExpand,
    onCopyTimeUrl,
    onMediaInfo,
  }: Props = $props();

  const isPairedVideo = $derived(Boolean(beforeVideoSrc && afterVideoSrc));
  const isSingleVideo = $derived(!isPairedVideo && isVideoUrl(clipSrc));
  const isVideo = $derived(isPairedVideo || isSingleVideo);
  const hasStillPair = $derived(!isVideo && Boolean(beforeSrc && afterSrc));
  const hasVanillaStill = $derived(!isVideo && Boolean(vanillaSrc && beforeSrc && afterSrc));
  const hasVanillaVideo = $derived(isPairedVideo && Boolean(vanillaVideoSrc));
  const hasVanillaLadder = $derived(hasVanillaStill || hasVanillaVideo);

  const fullLadder = $derived(view === "triple" || view === "fade");
  let ladderPair = $state<"bc" | "ac" | "ab">("bc");

  const effectiveBeforeSrc = $derived(
    hasVanillaStill && ladderPair !== "bc" ? vanillaSrc : beforeSrc,
  );
  const effectiveAfterSrc = $derived(
    hasVanillaStill && ladderPair === "ab" ? beforeSrc : afterSrc,
  );
  const effectiveBeforeVideoSrc = $derived(
    hasVanillaVideo && !fullLadder && ladderPair !== "bc" ? vanillaVideoSrc : beforeVideoSrc,
  );
  const effectiveAfterVideoSrc = $derived(
    hasVanillaVideo && !fullLadder && ladderPair === "ab" ? beforeVideoSrc : afterVideoSrc,
  );
  const effectiveLeftPoster = $derived(
    hasVanillaVideo && !fullLadder && ladderPair !== "bc"
      ? (vanillaPosterSrc ?? posterSrc)
      : posterSrc,
  );
  const effectiveBeforeLabel = $derived(
    hasVanillaLadder && !fullLadder && ladderPair !== "bc" ? vanillaLabel : beforeLabel,
  );
  const effectiveAfterLabel = $derived(
    hasVanillaLadder && !fullLadder && ladderPair === "ab" ? beforeLabel : afterLabel,
  );

  let localSplit = $state(untrack(() => clampSplit(split)));
  $effect(() => {
    localSplit = clampSplit(split);
  });

  function setSplit(pct: number) {
    const clamped = clampSplit(pct);
    localSplit = clamped;
    onSplitChange?.(clamped);
  }

  let dragging = $state(false);
  let hoverScrub = $state(false);
  let blinkShowBefore = $state(false);
  let altPeek = $state(false);
  let onionOpacity = $state(50);
  let diffGain = $state<1 | 4 | 8 | 16>(4);
  let diffPct = $state<number | null>(null);

  // Video transport state
  let playing = $state(false);
  let muted = $state(true);
  let volume = $state(0.85);
  let looping = $state(true);
  let playbackRate = $state<0.25 | 0.5 | 1 | 2>(1);
  let currentTime = $state(0);
  let mediaDuration = $state(0);
  let showBuffering = $state(false);
  let naturalWidth = $state<number | undefined>(undefined);
  let naturalHeight = $state<number | undefined>(undefined);
  let AnimatedLoopPlayerComp = $state<
    typeof import("./AnimatedLoopPlayer.svelte").default | null
  >(null);

  $effect(() => {
    if (view !== "loop" || !loopImageSrc || AnimatedLoopPlayerComp) return;
    void import("./AnimatedLoopPlayer.svelte").then((mod) => {
      AnimatedLoopPlayerComp = mod.default;
    });
  });

  let stageEl = $state<HTMLDivElement | null>(null);
  let diffCanvas = $state<HTMLCanvasElement | null>(null);
  let vanillaVideoEl = $state<HTMLVideoElement | null>(null);
  let beforeVideoEl = $state<HTMLVideoElement | null>(null);
  let afterVideoEl = $state<HTMLVideoElement | null>(null);
  let singleVideoEl = $state<HTMLVideoElement | null>(null);

  const syncCtrl = new ABVideoSyncController();
  let initialTimeApplied = false;
  let activeSyncMode = $state<ActiveSyncMode>("dual");

  function computePairedSyncMode(): ActiveSyncMode {
    if (fullLadder && hasVanillaVideo) return "triple";
    if (view === "before") return "before";
    if (view === "after") return "after";
    if (view === "blink") return blinkShowBefore || altPeek ? "before" : "after";
    return "dual";
  }

  function getActivePairedLeader(): HTMLVideoElement | null {
    return activeSyncMode === "before"
      ? (beforeVideoEl ?? afterVideoEl)
      : (afterVideoEl ?? beforeVideoEl);
  }

  const scheduler = new VideoSyncScheduler({
    getLeader: () => getActivePairedLeader() as unknown as VideoFrameCallbackElement | null,
    shouldRun: () => {
      if (!isPairedVideo) return false;
      const st = syncCtrl.getState();
      return st.wantPlaying || st.buffering;
    },
    onTick: () => {
      syncCtrl.step();
      const st = syncCtrl.getState();
      showBuffering = st.showBuffering;
      const leader = getActivePairedLeader();
      if (leader) {
        if (Number.isFinite(leader.currentTime)) currentTime = leader.currentTime;
        if (Number.isFinite(leader.duration) && leader.duration > 0) {
          mediaDuration = leader.duration;
        }
      }
    },
  });

  const singleScheduler = new VideoSyncScheduler({
    getLeader: () => singleVideoEl as unknown as VideoFrameCallbackElement | null,
    shouldRun: () =>
      isSingleVideo &&
      playing &&
      Boolean(singleVideoEl && !singleVideoEl.paused && !singleVideoEl.ended),
    onTick: () => {
      const el = singleVideoEl;
      if (!el) return;
      if (Number.isFinite(el.currentTime)) currentTime = el.currentTime;
      if (Number.isFinite(el.duration) && el.duration > 0) {
        mediaDuration = el.duration;
      }
    },
  });

  const effectiveDuration = $derived(mediaDuration || propDuration || 0);

  // Sync volume across video elements
  $effect(() => {
    const v = Math.max(0, Math.min(1, volume));
    if (vanillaVideoEl) vanillaVideoEl.volume = v;
    if (beforeVideoEl) beforeVideoEl.volume = v;
    if (afterVideoEl) afterVideoEl.volume = v;
    if (singleVideoEl) singleVideoEl.volume = v;
  });

  // Register live stage exporter for 1-click Discord Wipe-Split PNG copy/download
  $effect(() => {
    return registerActiveStageExporter(() => {
      const imgs = stageEl ? Array.from(stageEl.querySelectorAll("img")) : [];
      const bEl = isPairedVideo ? beforeVideoEl : (imgs[0] ?? null);
      const aEl = isPairedVideo ? afterVideoEl : (imgs[1] ?? imgs[0] ?? null);
      const sEl = isSingleVideo ? singleVideoEl : (imgs[0] ?? null);
      return {
        beforeEl: bEl,
        afterEl: aEl,
        singleEl: sEl,
        view,
        splitPct: localSplit,
        beforeLabel: effectiveBeforeLabel,
        afterLabel: effectiveAfterLabel,
        title,
      };
    });
  });

  // Report media info upward cleanly (untracked callback to prevent reactive cycles)
  $effect(() => {
    const payload: StageMediaInfo = {
      width: naturalWidth,
      height: naturalHeight,
      duration: effectiveDuration || undefined,
      hasAudio,
      audioNote,
      isPairedVideo,
      isMotion: isVideo || Boolean(loopImageSrc),
      resolution,
    };
    untrack(() => onMediaInfo?.(payload));
  });

  // Reset natural dimensions and stop active schedulers when media sources change
  $effect(() => {
    void beforeVideoSrc;
    void afterVideoSrc;
    void vanillaVideoSrc;
    void clipSrc;
    void beforeSrc;
    void afterSrc;
    void vanillaSrc;
    scheduler.stop();
    singleScheduler.stop();
    syncCtrl.requestPause();
    syncCtrl.resetForSourceChange();
    ladderPair = "bc";
    naturalWidth = undefined;
    naturalHeight = undefined;
    mediaDuration = 0;
    currentTime = 0;
    playing = false;
    showBuffering = false;
    initialTimeApplied = false;
  });

  // Attach ABVideoSyncController strictly to live paired/triple <video> element refs.
  // Never track view/blinkShowBefore/altPeek/playbackRate here so mode & rate toggles
  // do not tear down or freeze the active VideoSyncScheduler.
  $effect(() => {
    if (!isPairedVideo || !beforeVideoEl || !afterVideoEl) return;
    syncCtrl.attach(beforeVideoEl, afterVideoEl, vanillaVideoEl);
    untrack(() => {
      syncCtrl.setBaseRate(playbackRate);
      const syncMode = computePairedSyncMode();
      activeSyncMode = syncMode;
      syncCtrl.setMode(syncMode);
      if (playing || syncCtrl.getState().wantPlaying) {
        scheduler.reschedule();
      }
    });

    return () => {
      scheduler.stop();
    };
  });

  // Update active sync mode when view / blink / altPeek changes without stopping playback
  $effect(() => {
    if (!isPairedVideo) return;
    const syncMode = computePairedSyncMode();
    activeSyncMode = syncMode;
    syncCtrl.setMode(syncMode);
    if (untrack(() => playing || syncCtrl.getState().wantPlaying)) {
      scheduler.reschedule();
    }
  });

  // Apply playbackRate & muted/loop to video elements without disturbing schedulers
  $effect(() => {
    if (isPairedVideo) {
      syncCtrl.setBaseRate(playbackRate);
      if (vanillaVideoEl) {
        vanillaVideoEl.muted = true;
        vanillaVideoEl.loop = looping;
      }
      if (beforeVideoEl) {
        beforeVideoEl.muted = true;
        beforeVideoEl.loop = looping;
      }
      if (afterVideoEl) {
        afterVideoEl.muted = muted || !hasAudio;
        afterVideoEl.loop = looping;
      }
    } else if (isSingleVideo && singleVideoEl) {
      singleVideoEl.playbackRate = playbackRate;
      singleVideoEl.muted = muted || !hasAudio;
      singleVideoEl.loop = looping;
    }
  });

  // Cleanup schedulers on destroy
  $effect(() => {
    return () => {
      scheduler.stop();
      singleScheduler.stop();
      syncCtrl.requestPause();
    };
  });

  function togglePlay() {
    if (isPairedVideo) {
      if (playing) {
        syncCtrl.requestPause();
        scheduler.stop();
        playing = false;
        showBuffering = false;
      } else {
        syncCtrl.requestPlay();
        playing = true;
        scheduler.reschedule();
      }
    } else if (isSingleVideo && singleVideoEl) {
      if (singleVideoEl.paused) {
        playing = true;
        void singleVideoEl.play().catch(() => {
          playing = false;
          singleScheduler.stop();
        });
        singleScheduler.reschedule();
      } else {
        singleVideoEl.pause();
        playing = false;
        singleScheduler.stop();
      }
    }
  }

  function seekTo(sec: number) {
    const dur = effectiveDuration;
    const clamped = dur > 0 ? Math.max(0, Math.min(dur, sec)) : Math.max(0, sec);
    currentTime = clamped;
    if (isPairedVideo) {
      syncCtrl.seek(clamped);
    } else if (isSingleVideo && singleVideoEl) {
      singleVideoEl.currentTime = clamped;
    }
  }

  function stepFrame(dir: -1 | 1) {
    if (playing) togglePlay();
    seekTo(currentTime + dir * (1 / 30));
  }

  function handleVideoMeta(ev: Event) {
    const v = ev.currentTarget as HTMLVideoElement;
    if (v.videoWidth > 0 && v.videoHeight > 0) {
      naturalWidth = v.videoWidth;
      naturalHeight = v.videoHeight;
    }
    if (Number.isFinite(v.duration) && v.duration > 0) {
      mediaDuration = v.duration;
    }
    if (!initialTimeApplied && initialTime !== null && initialTime > 0) {
      initialTimeApplied = true;
      seekTo(initialTime);
    }
  }

  function handleVideoDurationChange(ev: Event) {
    const v = ev.currentTarget as HTMLVideoElement;
    if (Number.isFinite(v.duration) && v.duration > 0) {
      mediaDuration = v.duration;
    }
  }

  function handleVideoSeeked(ev: Event, side?: "before" | "after" | "vanilla") {
    const v = ev.currentTarget as HTMLVideoElement;
    if (!side || v === getActivePairedLeader()) {
      if (Number.isFinite(v.currentTime)) currentTime = v.currentTime;
    }
    if (side) {
      syncCtrl.step();
    }
  }

  function handleVideoEnded(ev: Event, side?: "before" | "after" | "vanilla") {
    if (looping) return;
    const v = ev.currentTarget as HTMLVideoElement;
    if (!side) {
      playing = false;
      singleScheduler.stop();
      if (Number.isFinite(v.duration) && v.duration > 0) {
        mediaDuration = v.duration;
        currentTime = v.duration;
      } else if (Number.isFinite(v.currentTime)) {
        currentTime = v.currentTime;
      }
      return;
    }
    if (v === getActivePairedLeader()) {
      syncCtrl.requestPause();
      scheduler.stop();
      playing = false;
      showBuffering = false;
      if (Number.isFinite(v.duration) && v.duration > 0) {
        mediaDuration = v.duration;
        currentTime = v.duration;
      }
    }
  }

  function handleStillLoad(ev: Event) {
    const img = ev.currentTarget as HTMLImageElement;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      naturalWidth = img.naturalWidth;
      naturalHeight = img.naturalHeight;
    }
  }

  // Pixel-diff canvas rendering
  $effect(() => {
    if (view !== "diff" || !hasStillPair || !effectiveBeforeSrc || !effectiveAfterSrc || !diffCanvas) return;
    const canvas = diffCanvas;
    const gain = diffGain;
    let cancelled = false;

    const imgA = new Image();
    const imgB = new Image();
    imgA.crossOrigin = "anonymous";
    imgB.crossOrigin = "anonymous";

    Promise.all([
      new Promise<void>((res, rej) => {
        imgA.onload = () => res();
        imgA.onerror = rej;
        imgA.src = effectiveBeforeSrc;
      }),
      new Promise<void>((res, rej) => {
        imgB.onload = () => res();
        imgB.onerror = rej;
        imgB.src = effectiveAfterSrc;
      }),
    ])
      .then(() => {
        if (cancelled) return;
        const w = Math.min(imgA.naturalWidth, imgB.naturalWidth);
        const h = Math.min(imgA.naturalHeight, imgB.naturalHeight);
        if (w <= 0 || h <= 0) return;

        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const offCtx = off.getContext("2d", { willReadFrequently: true });
        if (!offCtx) return;

        offCtx.drawImage(imgA, 0, 0, w, h);
        const aData = offCtx.getImageData(0, 0, w, h).data;
        offCtx.clearRect(0, 0, w, h);
        offCtx.drawImage(imgB, 0, 0, w, h);
        const bData = offCtx.getImageData(0, 0, w, h).data;

        const out = ctx.createImageData(w, h);
        const d = out.data;
        let changed = 0;
        const total = w * h;

        for (let i = 0; i < d.length; i += 4) {
          const dr = Math.abs(aData[i]! - bData[i]!);
          const dg = Math.abs(aData[i + 1]! - bData[i + 1]!);
          const db = Math.abs(aData[i + 2]! - bData[i + 2]!);
          const maxDelta = Math.max(dr, dg, db);
          if (maxDelta > 1) changed += 1;
          d[i] = Math.min(255, dr * gain);
          d[i + 1] = Math.min(255, dg * gain);
          d[i + 2] = Math.min(255, db * gain);
          d[i + 3] = 255;
        }
        ctx.putImageData(out, 0, 0);
        diffPct = (changed / total) * 100;
      })
      .catch(() => {
        if (!cancelled) diffPct = null;
      });

    return () => {
      cancelled = true;
    };
  });

  // Pointer drag for wipe / vertical wipe
  function updateSplitFromPointer(clientX: number, clientY: number) {
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    if (view === "vwipe") {
      if (rect.height <= 0) return;
      setSplit(((clientY - rect.top) / rect.height) * 100);
    } else {
      if (rect.width <= 0) return;
      setSplit(((clientX - rect.left) / rect.width) * 100);
    }
  }

  function onStagePointerDown(ev: PointerEvent) {
    if (view !== "wipe" && view !== "vwipe") return;
    const target = ev.target as HTMLElement | null;
    if (target?.closest("button, input, a")) return;
    dragging = true;
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    updateSplitFromPointer(ev.clientX, ev.clientY);
  }

  function onStagePointerMove(ev: PointerEvent) {
    if (view !== "wipe" && view !== "vwipe") return;
    if (!dragging && !hoverScrub) return;
    updateSplitFromPointer(ev.clientX, ev.clientY);
  }

  function onStagePointerUp(ev: PointerEvent) {
    if (dragging) {
      dragging = false;
      try {
        (ev.currentTarget as HTMLElement).releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    }
  }

  function onStaticMediaPointerUp(ev: PointerEvent) {
    if (ev.button !== 0 || dragging) return;
    onExpand?.();
  }

  $effect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = studioShortcut(ev);
      if (!action) return;
      const target = ev.target instanceof Element ? ev.target : null;
      if (action === "peek") {
        altPeek = true;
        return;
      }
      if (view === "fade" && action === "play" && target?.closest("button")) return;
      if (action === "play" && isVideo) {
        ev.preventDefault();
        togglePlay();
      } else if (action === "back" && isVideo) {
        ev.preventDefault();
        stepFrame(-1);
      } else if (action === "forward" && isVideo) {
        ev.preventDefault();
        stepFrame(1);
      } else if (action === "left" && (view === "wipe" || view === "vwipe") && !target?.closest('[role="listbox"]')) {
        ev.preventDefault();
        setSplit(localSplit - (ev.shiftKey ? 10 : 2));
      } else if (action === "right" && (view === "wipe" || view === "vwipe") && !target?.closest('[role="listbox"]')) {
        ev.preventDefault();
        setSplit(localSplit + (ev.shiftKey ? 10 : 2));
      } else if (action === "center" && (view === "wipe" || view === "vwipe")) {
        setSplit(50);
      } else if (action === "blink" && (hasStillPair || isPairedVideo)) {
        if (view !== "blink") onViewChange("blink");
        else blinkShowBefore = !blinkShowBefore;
      } else if (action === "pixel" && onPixelChange) {
        onPixelChange(!pixel);
      } else if (action === "share" && isVideo && onCopyTimeUrl) {
        const url = onCopyTimeUrl(currentTime);
        void copyToClipboard(url, `Copied link at ${formatTimestamp(currentTime)}`);
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === shortcuts.peek.keys[0]) altPeek = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  });

  const wipeClipPath = $derived(
    view === "vwipe"
      ? `inset(${localSplit}% 0 0 0)`
      : `inset(0 0 0 ${localSplit}%)`,
  );

  const showBeforeVideo = $derived(
    view === "before" ||
      view === "side" ||
      view === "triple" ||
      view === "wipe" ||
      view === "vwipe" ||
      (view === "blink" && (blinkShowBefore || altPeek)),
  );

  const showAfterVideo = $derived(
    view === "after" ||
      view === "side" ||
      view === "triple" ||
      view === "wipe" ||
      view === "vwipe" ||
      (view === "blink" && !(blinkShowBefore || altPeek)),
  );

  const availableModes = $derived.by<Array<{ id: CompareStageView; label: string }>>(() => {
    if (isPairedVideo) {
      const list: Array<{ id: CompareStageView; label: string }> = [
        { id: "wipe", label: "Wipe" },
        { id: "side", label: "Side" },
        { id: "blink", label: "Blink" },
        { id: "before", label: "Before" },
        { id: "after", label: "After" },
      ];
      if (onFadeChange) list.splice(1, 0, { id: "fade", label: "Fade" });
      if (hasVanillaVideo) list.splice(2, 0, { id: "triple", label: "3-Up" });
      return list;
    }
    if (!hasStillPair) return [{ id: "after", label: isVideo ? "Clip" : "Image" }];
    const list: Array<{ id: CompareStageView; label: string }> = [
      { id: "wipe", label: "Wipe" },
      { id: "vwipe", label: "Split" },
      { id: "side", label: "Side" },
      { id: "blink", label: "Blink" },
      { id: "onion", label: "Onion" },
      { id: "diff", label: "Diff" },
    ];
    if (onFadeChange && hasStillPair) list.splice(1, 0, { id: "fade", label: "Fade" });
    if (hasVanillaStill) list.splice(3, 0, { id: "triple", label: "3-Up" });
    if (zoom || vanillaCrop) list.push({ id: "zoom", label: "2x Crop" });
    if (loopImageSrc) list.push({ id: "loop", label: "Loop" });
    return list;
  });

  const isSmallNativeStill = $derived(
    !isVideo && naturalWidth !== undefined && naturalWidth > 0 && naturalWidth <= 640,
  );
  const crispActive = $derived(pixel || isSmallNativeStill);

  // Stage Top Toolbar + tight wipe bounds helpers
  const primaryCrop = $derived(zoom ?? vanillaCrop);
  const zoomStyle = $derived.by(() => {
    if (!primaryCrop || primaryCrop.kind !== "region") return "";
    const sc = primaryCrop.scale ?? 2;
    const xPct = Math.round(primaryCrop.x * 100);
    const yPct = Math.round(primaryCrop.y * 100);
    return `transform: scale(${sc}); transform-origin: ${xPct}% ${yPct}%;`;
  });
</script>

<div class="flex shrink-0 flex-col gap-2 [@media(min-width:768px)_and_(min-height:700px)]:min-h-0 [@media(min-width:768px)_and_(min-height:700px)]:flex-1 [@media(min-width:768px)_and_(min-height:700px)]:shrink">
  <!-- Stage Top Toolbar -->
  <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/80 px-2.5 py-1.5 sm:flex-nowrap">
    {#if !hideHeader}
      <div class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <button
          type="button"
          onclick={() => onExpand?.()}
          class="min-w-0 max-w-full truncate text-left text-xs font-semibold text-foreground transition-colors hover:text-primary sm:text-[13px]"
          title="Click to inspect fullscreen"
        >
          {title}
        </button>
        {#if subtitle}
          <span class="hidden min-w-0 flex-1 truncate text-[11px] text-muted-foreground lg:inline">
            {subtitle}
          </span>
        {/if}
      </div>
    {:else}
      <div class="text-[11px] font-medium text-muted-foreground">Inspection Mode</div>
    {/if}

    <div class="flex max-w-full min-w-0 flex-wrap items-center gap-1.5 sm:shrink-0">
      {#if availableModes.length > 1}
        <ToggleGroup.Root
          type="single"
          value={view}
          onValueChange={(next) => {
            if (next) onViewChange(next as CompareStageView);
          }}
          variant="outline"
          size="sm"
          class="filmstrip-scroll max-w-full overflow-x-auto bg-muted/40 p-0.5"
        >
          {#each availableModes as m (m.id)}
            <ToggleGroup.Item value={m.id} class="h-6 gap-1 px-2 text-[11px]">
              {#if m.id === "wipe"}
                <FlipHorizontal2Icon class="size-3" />
              {:else if m.id === "vwipe"}
                <FlipVertical2Icon class="size-3" />
              {:else if m.id === "side"}
                <Columns2Icon class="size-3" />
              {:else if m.id === "blink"}
                <EyeIcon class="size-3" />
              {:else if m.id === "onion"}
                <LayersIcon class="size-3" />
              {:else if m.id === "diff"}
                <DiffIcon class="size-3" />
              {:else if m.id === "zoom"}
                <ZoomInIcon class="size-3" />
              {:else if m.id === "loop"}
                <SparklesIcon class="size-3" />
              {/if}
              <span>{m.label}</span>
            </ToggleGroup.Item>
          {/each}
        </ToggleGroup.Root>
      {/if}

      {#if (view === "wipe" || view === "vwipe") && (isPairedVideo || hasStillPair)}
        <Toggle
          size="sm"
          variant="outline"
          pressed={hoverScrub}
          onPressedChange={(p) => (hoverScrub = p)}
          class="h-6 px-2 text-[11px]"
          title="Scrub wipe on mouse hover"
        >
          Hover
        </Toggle>
      {/if}

      {#if onPixelChange && !isVideo}
        <Toggle
          size="sm"
          variant="outline"
          pressed={pixel}
          onPressedChange={onPixelChange}
          class="h-6 px-2 font-mono text-[11px]"
          title="Nearest-neighbor pixel crisp rendering (P)"
        >
          1:1
        </Toggle>
      {/if}

      {#if onExpand}
        <Button
          variant="ghost"
          size="icon-xs"
          onclick={onExpand}
          aria-label="Open fullscreen Lightbox"
          title="Fullscreen Lightbox"
        >
          <Maximize2Icon class="size-3.5" />
        </Button>
      {/if}
    </div>
  </div>

  <!-- Full A/B/C Ladder Bar (Vanilla -> Before -> After) when vanilla media is present -->
  {#if hasVanillaLadder && view !== "fade"}
    <div
      data-testid="ladder-controls"
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border bg-card/70 px-2.5 py-1 text-xs"
    >
      <span class="font-mono text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
        A/B/C Ladder
      </span>
      <div class="flex flex-wrap items-center gap-1">
        <Button
          variant={!fullLadder && ladderPair === "ac" ? "secondary" : "outline"}
          size="xs"
          data-testid="ladder-ac"
          class="h-6 px-2 font-mono text-[11px]"
          title={`${vanillaLabel} vs ${afterLabel}`}
          onclick={() => {
            ladderPair = "ac";
            if (view === "triple") onViewChange("wipe");
          }}
        >
          A &lt;-&gt; C
        </Button>
        <Button
          variant={!fullLadder && ladderPair === "bc" ? "secondary" : "outline"}
          size="xs"
          data-testid="ladder-bc"
          class="h-6 px-2 font-mono text-[11px]"
          title={`${beforeLabel} vs ${afterLabel}`}
          onclick={() => {
            ladderPair = "bc";
            if (view === "triple") onViewChange("wipe");
          }}
        >
          B &lt;-&gt; C
        </Button>
        <Button
          variant={!fullLadder && ladderPair === "ab" ? "secondary" : "outline"}
          size="xs"
          data-testid="ladder-ab"
          class="h-6 px-2 font-mono text-[11px]"
          title={`${vanillaLabel} vs ${beforeLabel}`}
          onclick={() => {
            ladderPair = "ab";
            if (view === "triple") onViewChange("wipe");
          }}
        >
          A &lt;-&gt; B
        </Button>
        <Button
          variant={view === "triple" ? "secondary" : "outline"}
          size="xs"
          data-testid="ladder-triple"
          class="h-6 px-2 font-mono text-[11px]"
          title={`3-Up: ${vanillaLabel} | ${beforeLabel} | ${afterLabel}`}
          onclick={() => onViewChange("triple")}
        >
          3-Up (A | B | C)
        </Button>
      </div>
    </div>
  {/if}

  <!-- Sub-controls for Diff gain / Onion opacity / Blink toggle -->
  {#if view === "diff" && hasStillPair}
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border bg-card/70 px-3 py-1.5 text-xs">
      <div class="flex items-center gap-2">
        <span class="text-muted-foreground">Diff Gain</span>
        <ToggleGroup.Root
          type="single"
          value={String(diffGain)}
          onValueChange={(v) => {
            if (v === "1" || v === "4" || v === "8" || v === "16") {
              diffGain = Number(v) as 1 | 4 | 8 | 16;
            }
          }}
          variant="outline"
          size="sm"
        >
          <ToggleGroup.Item value="1" class="h-6 px-2 font-mono text-[11px]">1x</ToggleGroup.Item>
          <ToggleGroup.Item value="4" class="h-6 px-2 font-mono text-[11px]">4x</ToggleGroup.Item>
          <ToggleGroup.Item value="8" class="h-6 px-2 font-mono text-[11px]">8x</ToggleGroup.Item>
          <ToggleGroup.Item value="16" class="h-6 px-2 font-mono text-[11px]">16x</ToggleGroup.Item>
        </ToggleGroup.Root>
      </div>
      {#if diffPct !== null}
        <Badge variant="secondary" class="font-mono text-[11px]">
          {diffPct.toFixed(2)}% pixels changed
        </Badge>
      {/if}
    </div>
  {:else if view === "onion" && hasStillPair}
    <div class="flex shrink-0 items-center gap-3 rounded-md border bg-card/70 px-3 py-1.5 text-xs">
      <span class="shrink-0 text-muted-foreground">{effectiveBeforeLabel}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        bind:value={onionOpacity}
        aria-label="Onion-skin opacity"
        class="h-1.5 max-w-xs flex-1 cursor-pointer accent-primary"
      />
      <span class="shrink-0 text-muted-foreground">{effectiveAfterLabel}</span>
      <span class="font-mono text-[11px] text-foreground">{onionOpacity}%</span>
    </div>
  {:else if view === "blink" && (hasStillPair || isPairedVideo)}
    <div class="flex shrink-0 items-center justify-between gap-2 rounded-md border bg-card/70 px-3 py-1.5 text-xs">
      <span class="text-muted-foreground">
        Showing: <strong class="text-foreground">{blinkShowBefore || altPeek ? effectiveBeforeLabel : effectiveAfterLabel}</strong>
      </span>
      <Button
        variant="secondary"
        size="xs"
        onclick={() => (blinkShowBefore = !blinkShowBefore)}
      >
        Swap A/B (T)
      </Button>
    </div>
  {/if}

  <!-- Main Neutral Grading Matte Viewport -->
  {#if view === "loop" && loopImageSrc}
    {#if AnimatedLoopPlayerComp}
      <AnimatedLoopPlayerComp
        src={loopImageSrc}
        alt={`${title} animated loop`}
        {pixel}
        {onExpand}
        onLoadDimensions={(w, h) => {
          naturalWidth = w;
          naturalHeight = h;
          onMediaInfo?.({ width: w, height: h, isMotion: true, resolution });
        }}
      />
    {:else}
      <div
        data-testid="stage-viewport"
        class="stage-viewport-fit relative flex min-h-[160px] shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-canvas p-2 [@media(min-width:768px)_and_(min-height:700px)]:min-h-[220px] [@media(min-width:768px)_and_(min-height:700px)]:flex-1 [@media(min-width:768px)_and_(min-height:700px)]:shrink"
      >
        <img
          crossorigin="anonymous"
          src={loopImageSrc}
          alt={`${title} animated loop`}
          onload={handleStillLoad}
          class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
        />
      </div>
    {/if}
  {:else}
  <div
    data-testid="stage-viewport"
    class="stage-viewport-fit relative flex min-h-[160px] shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-canvas p-2 [@media(min-width:768px)_and_(min-height:700px)]:min-h-[220px] [@media(min-width:768px)_and_(min-height:700px)]:flex-1 [@media(min-width:768px)_and_(min-height:700px)]:shrink"
  >
    {#if isPairedVideo}
      <!-- PERSISTENT PAIRED / TRIPLE <video> ELEMENTS: never unmounted across mode switches -->
      <div
        bind:this={stageEl}
        role="presentation"
        data-testid={view === "triple" && hasVanillaVideo ? "triple-ladder-stage" : undefined}
        data-dragging={dragging ? "true" : "false"}
        onpointerdown={onStagePointerDown}
        onpointermove={onStagePointerMove}
        onpointerup={onStagePointerUp}
        onpointercancel={onStagePointerUp}
        class={view === "fade" ? "invisible absolute inset-0 pointer-events-none" : view === "triple" && hasVanillaVideo
          ? "grid w-full grid-cols-1 gap-2 md:grid-cols-3"
          : view === "side"
            ? "grid w-full grid-cols-1 gap-2 md:grid-cols-2"
            : `relative inline-flex max-h-[var(--stage-media-max-h,66vh)] max-w-full items-center justify-center overflow-hidden rounded-lg bg-black ${
                view === "wipe" || view === "vwipe" ? "bof3-wipe-stage cursor-ew-resize" : ""
              }`}
      >
        <!-- Optional Vanilla (A) Video for 3-Up Synchronized Ladder (muted follower of C) -->
        {#if hasVanillaVideo}
          <div
            class={view === "triple"
              ? "relative flex items-center justify-center overflow-hidden rounded-lg border bg-black"
              : "pointer-events-none invisible absolute"}
          >
            <video
              crossorigin="anonymous"
              bind:this={vanillaVideoEl}
              src={vanillaVideoSrc}
              poster={vanillaPosterSrc ?? posterSrc}
              playsinline
              preload={fullLadder ? "auto" : "metadata"}
              onloadedmetadata={handleVideoMeta}
              ondurationchange={handleVideoDurationChange}
              onseeked={(e) => handleVideoSeeked(e, "vanilla")}
              onended={(e) => handleVideoEnded(e, "vanilla")}
              onwaiting={() => syncCtrl.handleMediaEvent("vanilla", "waiting")}
              onstalled={() => syncCtrl.handleMediaEvent("vanilla", "stalled")}
              oncanplay={() => syncCtrl.handleMediaEvent("vanilla", "canplay")}
              oncanplaythrough={() => syncCtrl.handleMediaEvent("vanilla", "canplaythrough")}
              onplaying={() => {
                syncCtrl.handleMediaEvent("vanilla", "playing");
                if (playing) scheduler.reschedule();
              }}
              class="max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain"
            >
              <track kind="captions" />
            </video>
            <span
              data-testid="stage-label-vanilla"
              title={vanillaLabel}
              class="pointer-events-none absolute top-2.5 left-2.5 max-w-[calc(100%-1.25rem)] truncate rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-sm sm:px-2 sm:text-[11px]"
            >
              A · {vanillaLabel}
            </span>
          </div>
        {/if}

        <!-- Before (B) Video (or active left stream in 2-way A<->C / A<->B) -->
        <div
          class={view === "side" || (view === "triple" && hasVanillaVideo)
            ? "relative flex items-center justify-center overflow-hidden rounded-lg border bg-black"
            : `relative flex max-h-[var(--stage-media-max-h,66vh)] items-center justify-center ${
                showBeforeVideo ? "" : "pointer-events-none invisible absolute"
              }`}
        >
          <video
            crossorigin="anonymous"
            bind:this={beforeVideoEl}
            src={effectiveBeforeVideoSrc}
            poster={effectiveLeftPoster}
            playsinline
            preload="auto"
            onloadedmetadata={handleVideoMeta}
            ondurationchange={handleVideoDurationChange}
            onseeked={(e) => handleVideoSeeked(e, "before")}
            onended={(e) => handleVideoEnded(e, "before")}
            onwaiting={() => syncCtrl.handleMediaEvent("before", "waiting")}
            onstalled={() => syncCtrl.handleMediaEvent("before", "stalled")}
            oncanplay={() => syncCtrl.handleMediaEvent("before", "canplay")}
            oncanplaythrough={() => syncCtrl.handleMediaEvent("before", "canplaythrough")}
            onplaying={() => {
              syncCtrl.handleMediaEvent("before", "playing");
              if (playing) scheduler.reschedule();
            }}
            class="max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain"
          >
            <track kind="captions" />
          </video>
          <span
            data-testid="stage-label-before"
            title={view === "triple" ? beforeLabel : effectiveBeforeLabel}
            class="pointer-events-none absolute top-2.5 left-2.5 z-20 max-w-[calc(50%-1rem)] truncate rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-sm sm:px-2 sm:text-[11px]"
          >
            {view === "triple" ? `B · ${beforeLabel}` : effectiveBeforeLabel}
          </span>
        </div>

        <!-- After (C) Video: Immutable Audio Master Clock -->
        <div
          class={view === "side" || (view === "triple" && hasVanillaVideo)
            ? "relative flex items-center justify-center overflow-hidden rounded-lg border bg-black"
            : view === "wipe" || view === "vwipe"
              ? "pointer-events-none absolute inset-0 flex items-center justify-center"
              : `absolute inset-0 flex items-center justify-center ${
                  showAfterVideo ? "" : "pointer-events-none invisible"
                }`}
        >
          <video
            crossorigin="anonymous"
            bind:this={afterVideoEl}
            style={view === "wipe" || view === "vwipe" ? `clip-path: ${wipeClipPath};` : ""}
            src={effectiveAfterVideoSrc}
            poster={posterSrc}
            playsinline
            preload="auto"
            onloadedmetadata={handleVideoMeta}
            ondurationchange={handleVideoDurationChange}
            onseeked={(e) => handleVideoSeeked(e, "after")}
            onended={(e) => handleVideoEnded(e, "after")}
            onwaiting={() => syncCtrl.handleMediaEvent("after", "waiting")}
            onstalled={() => syncCtrl.handleMediaEvent("after", "stalled")}
            oncanplay={() => syncCtrl.handleMediaEvent("after", "canplay")}
            oncanplaythrough={() => syncCtrl.handleMediaEvent("after", "canplaythrough")}
            onplaying={() => {
              syncCtrl.handleMediaEvent("after", "playing");
              if (playing) scheduler.reschedule();
            }}
            class="max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain"
          >
            <track kind="captions" />
          </video>
          <span
            data-testid="stage-label-after"
            title={view === "triple" ? afterLabel : effectiveAfterLabel}
            class="pointer-events-none absolute top-2.5 right-2.5 z-20 max-w-[calc(50%-1rem)] truncate rounded bg-primary/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary-foreground backdrop-blur-sm sm:px-2 sm:text-[11px]"
          >
            {view === "triple" ? `C · ${afterLabel}` : effectiveAfterLabel}
          </span>
        </div>

        {#if view === "wipe" || view === "vwipe"}
          {#if view === "vwipe"}
            <div
              class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.85)]"
              style={`top: ${localSplit}%;`}
            >
              <div class="bof3-handle absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
                <MoveVerticalIcon class="size-4" />
              </div>
            </div>
          {:else}
            <div
              class="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.85)]"
              style={`left: ${localSplit}%;`}
            >
              <div class="bof3-handle absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
                <MoveHorizontalIcon class="size-4" />
              </div>
            </div>
          {/if}
        {/if}
      </div>

      {#if showBuffering}
        <div class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-border bg-card/90 px-3 py-1 font-mono text-[11px] text-foreground shadow-lg backdrop-blur-md">
          Syncing A/B stream...
        </div>
      {/if}
    {/if}
    {#if view === "fade" && onFadeChange && (isPairedVideo || hasStillPair)}
      {#key [vanillaSrc, beforeSrc, afterSrc, vanillaVideoSrc, beforeVideoSrc, afterVideoSrc].join("|")}
        {#await import("./FadeStage.svelte") then module}
          <module.default
            videos={isPairedVideo ? [vanillaVideoEl, beforeVideoEl, afterVideoEl] : undefined}
            stills={[vanillaSrc, beforeSrc, afterSrc]}
            labels={[vanillaLabel, beforeLabel, afterLabel]}
            {title}
            {fadeAlgo}
            {fadePos}
            {onFadeChange}
            {crispActive}
            onload={handleStillLoad}
          />
        {/await}
      {/key}
    {:else if isSingleVideo}
      <div class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full items-center justify-center bg-black">
        <video
          crossorigin="anonymous"
          bind:this={singleVideoEl}
          src={clipSrc}
          poster={posterSrc}
          playsinline
          preload="metadata"
          onloadedmetadata={handleVideoMeta}
          ondurationchange={handleVideoDurationChange}
          onseeked={(e) => handleVideoSeeked(e)}
          onended={(e) => handleVideoEnded(e)}
          ontimeupdate={(e) => {
            currentTime = (e.currentTarget as HTMLVideoElement).currentTime;
          }}
          onplay={() => {
            playing = true;
            singleScheduler.reschedule();
          }}
          onpause={() => {
            playing = false;
            singleScheduler.stop();
          }}
          class="max-h-[var(--stage-media-max-h,66vh)] w-full object-contain"
        >
          <track kind="captions" />
        </video>
      </div>
    {:else if view === "diff" && hasStillPair}
      <div
        role="button"
        tabindex="0"
        onpointerup={onStaticMediaPointerUp}
        onkeydown={(e) => {
          if (e.key === "Enter") onExpand?.();
        }}
        class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full cursor-zoom-in items-center justify-center p-2"
      >
        <canvas
          bind:this={diffCanvas}
          class={`max-h-[var(--stage-media-max-h,66vh)] max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
        ></canvas>
      </div>
    {:else if view === "triple" && hasVanillaStill && vanillaSrc && beforeSrc && afterSrc}
      <div
        data-testid="triple-ladder-stage"
        class="grid w-full grid-cols-1 gap-2 p-2 md:grid-cols-3"
      >
        <div
          role="button"
          tabindex="0"
          onpointerup={onStaticMediaPointerUp}
          onkeydown={(e) => {
            if (e.key === "Enter") onExpand?.();
          }}
          class="relative flex cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border bg-black"
        >
          <img
            crossorigin="anonymous"
            src={vanillaSrc}
            alt={`${title} ${vanillaLabel}`}
            onload={handleStillLoad}
            class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${crispActive ? "pixel-crisp" : ""}`}
          />
          <span
            data-testid="stage-label-vanilla"
            class="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-1rem)] truncate rounded bg-black/75 px-2 py-0.5 font-mono text-[11px] text-white"
          >
            A · {vanillaLabel}
          </span>
        </div>
        <div
          role="button"
          tabindex="0"
          onpointerup={onStaticMediaPointerUp}
          onkeydown={(e) => {
            if (e.key === "Enter") onExpand?.();
          }}
          class="relative flex cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border bg-black"
        >
          <img
            crossorigin="anonymous"
            src={beforeSrc}
            alt={`${title} ${beforeLabel}`}
            class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${crispActive ? "pixel-crisp" : ""}`}
          />
          <span
            data-testid="stage-label-before"
            class="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-1rem)] truncate rounded bg-black/75 px-2 py-0.5 font-mono text-[11px] text-white"
          >
            B · {beforeLabel}
          </span>
        </div>
        <div
          role="button"
          tabindex="0"
          onpointerup={onStaticMediaPointerUp}
          onkeydown={(e) => {
            if (e.key === "Enter") onExpand?.();
          }}
          class="relative flex cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border bg-black"
        >
          <img
            crossorigin="anonymous"
            src={afterSrc}
            alt={`${title} ${afterLabel}`}
            class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${crispActive ? "pixel-crisp" : ""}`}
          />
          <span
            data-testid="stage-label-after"
            class="pointer-events-none absolute top-2 right-2 max-w-[calc(100%-1rem)] truncate rounded bg-primary/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground"
          >
            C · {afterLabel}
          </span>
        </div>
      </div>
    {:else if view === "zoom" && (zoom || vanillaCrop) && hasStillPair}
      {#if vanillaCrop?.kind === "image" && vanillaCrop.src && zoom?.kind === "image" && zoom.src}
        <div class="grid w-full grid-cols-1 gap-2 p-2 md:grid-cols-2">
          <div class="relative flex items-center justify-center overflow-hidden rounded-lg border bg-black">
            <img
              crossorigin="anonymous"
              src={vanillaCrop.src}
              alt={`${vanillaLabel} ${vanillaCrop.label}`}
              class={`max-h-[var(--stage-media-max-h,66vh)] w-auto object-contain ${pixel ? "pixel-crisp" : ""}`}
            />
            <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/80 px-2 py-0.5 font-mono text-[11px] text-white">
              {vanillaLabel} ({vanillaCrop.label})
            </span>
          </div>
          <div class="relative flex items-center justify-center overflow-hidden rounded-lg border bg-black">
            <img
              crossorigin="anonymous"
              src={zoom.src}
              alt={zoom.label}
              class={`max-h-[var(--stage-media-max-h,66vh)] w-auto object-contain ${pixel ? "pixel-crisp" : ""}`}
            />
            <span class="pointer-events-none absolute top-2 right-2 rounded bg-primary/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground">
              {afterLabel} ({zoom.label})
            </span>
          </div>
        </div>
      {:else if primaryCrop?.kind === "image" && primaryCrop.src}
        <div
          role="button"
          tabindex="0"
          onpointerup={onStaticMediaPointerUp}
          onkeydown={(e) => {
            if (e.key === "Enter") onExpand?.();
          }}
          class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full cursor-zoom-in items-center justify-center p-2"
        >
          <img
            crossorigin="anonymous"
            src={primaryCrop.src}
            alt={primaryCrop.label}
            class={`max-h-[var(--stage-media-max-h,66vh)] w-auto object-contain ${pixel ? "pixel-crisp" : ""}`}
          />
          <span class="pointer-events-none absolute top-2.5 right-2.5 rounded bg-black/80 px-2 py-0.5 font-mono text-[11px] text-white">
            {primaryCrop.label}
          </span>
        </div>
      {:else}
        <div class="grid w-full grid-cols-1 gap-2 p-2 md:grid-cols-2">
          <div class="relative overflow-hidden rounded-lg border bg-black">
            <img
              crossorigin="anonymous"
              src={effectiveBeforeSrc}
              alt={`${title} ${effectiveBeforeLabel} crop`}
              style={zoomStyle}
              class={`max-h-[var(--stage-media-max-h,66vh)] w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
            />
            <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 font-mono text-[11px] text-white">
              {effectiveBeforeLabel} ({(zoom ?? vanillaCrop)?.scale ?? 2}x)
            </span>
          </div>
          <div class="relative overflow-hidden rounded-lg border bg-black">
            <img
              crossorigin="anonymous"
              src={effectiveAfterSrc}
              alt={`${title} ${effectiveAfterLabel} crop`}
              style={zoomStyle}
              class={`max-h-[var(--stage-media-max-h,66vh)] w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
            />
            <span class="pointer-events-none absolute top-2 right-2 rounded bg-primary/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground">
              {effectiveAfterLabel} ({(zoom ?? vanillaCrop)?.scale ?? 2}x)
            </span>
          </div>
        </div>
      {/if}
    {:else if view === "side" && hasStillPair}
      <div
        class={aspectRatioSafe
          ? "flex w-full flex-col items-center justify-center gap-3 p-3 md:flex-row"
          : "grid w-full grid-cols-1 gap-2 p-2 md:grid-cols-2"}
      >
        <div
          role="button"
          tabindex="0"
          onpointerup={onStaticMediaPointerUp}
          onkeydown={(e) => {
            if (e.key === "Enter") onExpand?.();
          }}
          class="relative flex cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border bg-black"
        >
          <img
            crossorigin="anonymous"
            src={effectiveBeforeSrc}
            alt={`${title} ${effectiveBeforeLabel}`}
            onload={handleStillLoad}
            class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
          />
          <span class="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 font-mono text-[11px] text-white">
            {effectiveBeforeLabel}
          </span>
        </div>
        <div
          role="button"
          tabindex="0"
          onpointerup={onStaticMediaPointerUp}
          onkeydown={(e) => {
            if (e.key === "Enter") onExpand?.();
          }}
          class="relative flex cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border bg-black"
        >
          <img
            crossorigin="anonymous"
            src={effectiveAfterSrc}
            alt={`${title} ${effectiveAfterLabel}`}
            class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
          />
          <span class="pointer-events-none absolute top-2 right-2 rounded bg-primary/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground">
            {effectiveAfterLabel}
          </span>
        </div>
      </div>
    {:else if view === "blink" && hasStillPair}
      <div
        role="button"
        tabindex="0"
        onpointerup={onStaticMediaPointerUp}
        onkeydown={(e) => {
          if (e.key === "Enter") onExpand?.();
        }}
        class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full cursor-zoom-in items-center justify-center p-2"
      >
        <img
          crossorigin="anonymous"
          src={blinkShowBefore || altPeek ? effectiveBeforeSrc : effectiveAfterSrc}
          alt={`${title} ${blinkShowBefore || altPeek ? effectiveBeforeLabel : effectiveAfterLabel}`}
          onload={handleStillLoad}
          class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
        />
        <span
          class={`pointer-events-none absolute top-2.5 right-2.5 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
            blinkShowBefore || altPeek
              ? "bg-black/80 text-white"
              : "bg-primary/90 text-primary-foreground"
          }`}
        >
          {blinkShowBefore || altPeek ? effectiveBeforeLabel : effectiveAfterLabel}
        </span>
      </div>
    {:else if view === "onion" && hasStillPair}
      <div class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full items-center justify-center p-2">
        <img
          crossorigin="anonymous"
          src={effectiveBeforeSrc}
          alt={`${title} ${effectiveBeforeLabel}`}
          onload={handleStillLoad}
          class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
        />
        <img
          crossorigin="anonymous"
          src={effectiveAfterSrc}
          alt={`${title} ${effectiveAfterLabel}`}
          style={`opacity: ${onionOpacity / 100};`}
          class={`pointer-events-none absolute max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${pixel ? "pixel-crisp" : ""}`}
        />
      </div>
    {:else if hasStillPair}
      <!-- Default Wipe / Vertical Wipe on Paired Stills (divider bound tightly to frame) -->
      <div
        bind:this={stageEl}
        role="presentation"
        data-dragging={dragging ? "true" : "false"}
        onpointerdown={onStagePointerDown}
        onpointermove={onStagePointerMove}
        onpointerup={onStagePointerUp}
        onpointercancel={onStagePointerUp}
        class="bof3-wipe-stage relative inline-flex max-h-[var(--stage-media-max-h,66vh)] max-w-full cursor-ew-resize items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-black"
      >
        <img
          crossorigin="anonymous"
          src={effectiveBeforeSrc}
          alt={`${title} ${effectiveBeforeLabel}`}
          onload={handleStillLoad}
          draggable="false"
          class={`block max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${
            isSmallNativeStill ? "h-[min(56vh,520px)]" : ""
          } ${crispActive ? "pixel-crisp" : ""}`}
        />
        <img
          crossorigin="anonymous"
          src={effectiveAfterSrc}
          alt={`${title} ${effectiveAfterLabel}`}
          draggable="false"
          style={`clip-path: ${wipeClipPath};`}
          class={`pointer-events-none absolute inset-0 size-full object-contain ${
            crispActive ? "pixel-crisp" : ""
          }`}
        />
        <span
          data-testid="stage-label-before"
          title={effectiveBeforeLabel}
          class="pointer-events-none absolute top-2.5 left-2.5 z-20 max-w-[calc(50%-1rem)] truncate rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white backdrop-blur-sm sm:px-2 sm:text-[11px]"
        >
          {effectiveBeforeLabel}
        </span>
        <span
          data-testid="stage-label-after"
          title={effectiveAfterLabel}
          class="pointer-events-none absolute top-2.5 right-2.5 z-20 max-w-[calc(50%-1rem)] truncate rounded bg-primary/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary-foreground backdrop-blur-sm sm:px-2 sm:text-[11px]"
        >
          {effectiveAfterLabel}
        </span>
        {#if view === "vwipe"}
          <div
            class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.85)]"
            style={`top: ${localSplit}%;`}
          >
            <div class="bof3-handle absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
              <MoveVerticalIcon class="size-4" />
            </div>
          </div>
        {:else}
          <div
            class="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.85)]"
            style={`left: ${localSplit}%;`}
          >
            <div class="bof3-handle absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
              <MoveHorizontalIcon class="size-4" />
            </div>
          </div>
        {/if}
      </div>
    {:else if !isVideo && (afterSrc || beforeSrc || clipSrc)}
      <div
        role="button"
        tabindex="0"
        onpointerup={onStaticMediaPointerUp}
        onkeydown={(e) => {
          if (e.key === "Enter") onExpand?.();
        }}
        class="relative flex max-h-[var(--stage-media-max-h,66vh)] w-full cursor-zoom-in items-center justify-center p-2"
      >
        <img
          crossorigin="anonymous"
          src={afterSrc ?? beforeSrc ?? clipSrc}
          alt={title}
          onload={handleStillLoad}
          class={`max-h-[var(--stage-media-max-h,66vh)] w-auto max-w-full object-contain ${crispActive ? "pixel-crisp" : ""}`}
        />
      </div>
    {/if}
  </div>
  {/if}

  <!-- DaVinci-grade Video Transport Bar -->
  {#if isVideo}
    <div class="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border bg-card/85 px-2.5 py-1.5 text-xs">
      <div class="flex items-center gap-1">
        <Button
          variant="secondary"
          size="icon-xs"
          onclick={togglePlay}
          aria-label={playing ? "Pause (Space)" : "Play (Space)"}
          title="Play / Pause (Space)"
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
          aria-label="Previous frame (,)"
          title="Step back 1 frame (,)"
        >
          <SkipBackIcon class="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          onclick={() => stepFrame(1)}
          aria-label="Next frame (.)"
          title="Step forward 1 frame (.)"
        >
          <SkipForwardIcon class="size-3.5" />
        </Button>

        {#if hasAudio}
          <div class="ml-1 flex items-center gap-1 border-l pl-1.5">
            <Button
              variant={muted ? "outline" : "secondary"}
              size="xs"
              class="h-6 gap-1 px-1.5 text-[11px]"
              onclick={() => (muted = !muted)}
              aria-label={muted ? "Unmute engine audio" : "Mute engine audio"}
              aria-pressed={!muted}
              title={audioNote ?? "Original engine playback audio"}
            >
              {#if muted}
                <VolumeXIcon class="size-3" />
                <span class="hidden sm:inline">Muted</span>
              {:else}
                <Volume2Icon class="size-3 text-primary" />
                <span class="eq-bars text-primary" aria-hidden="true"><span></span><span></span><span></span></span>
              {/if}
            </Button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={muted ? 0 : volume}
              oninput={(e) => {
                const next = Number((e.currentTarget as HTMLInputElement).value);
                volume = next;
                muted = next <= 0.001;
              }}
              aria-label="Audio volume"
              title="Audio volume"
              class="h-1 w-14 cursor-pointer accent-primary"
            />
          </div>
        {:else}
          <Badge variant="outline" class="ml-1 h-6 font-mono text-[10px] text-muted-foreground">
            Silent
          </Badge>
        {/if}
      </div>

      <span class="min-w-20 font-mono text-[11px] tabular-nums text-muted-foreground">
        {formatTimestamp(currentTime)} / {formatTimestamp(effectiveDuration)}
      </span>

      <div class="relative flex min-w-28 flex-1 items-center">
        <input
          type="range"
          min={0}
          max={Math.max(effectiveDuration, 0.1)}
          step="any"
          value={currentTime}
          oninput={(e) => seekTo(Number((e.currentTarget as HTMLInputElement).value))}
          aria-label="Seek video timeline"
          aria-valuemin={0}
          aria-valuemax={Math.max(effectiveDuration, 0.1)}
          aria-valuenow={Number(currentTime.toFixed(3))}
          data-testid="video-scrubber"
          class="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-ring [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-ring [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-sm"
          style={`background: linear-gradient(to right, var(--color-primary) 0%, var(--color-primary) ${effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0}%, var(--color-muted) ${effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0}%, var(--color-muted) 100%);`}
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

        {#if onCopyTimeUrl}
          <Button
            variant="ghost"
            size="icon-xs"
            onclick={() => {
              const url = onCopyTimeUrl(currentTime);
              void copyToClipboard(url, `Copied link at ${formatTimestamp(currentTime)}`);
            }}
            aria-label="Copy link at current timestamp (S)"
            title="Copy timestamp link (S)"
          >
            <Link2Icon class="size-3.5" />
          </Button>
        {/if}
      </div>
    </div>
  {/if}
</div>
