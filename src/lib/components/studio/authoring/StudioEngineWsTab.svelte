<script lang="ts">
  import PauseIcon from "@lucide/svelte/icons/pause";
  import PlayIcon from "@lucide/svelte/icons/play";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import SkipForwardIcon from "@lucide/svelte/icons/skip-forward";
  import SquareIcon from "@lucide/svelte/icons/square";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { decodeB3frPacket } from "$lib/studio/b3fr.ts";
  import type { StudioApiClient } from "$lib/studioInputs.ts";

  interface Props {
    client: StudioApiClient;
    connected: boolean;
  }

  let { client, connected }: Props = $props();

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let wsStatus = $state<"disconnected" | "connecting" | "live" | "fallback">("disconnected");
  let frameIndex = $state(0);
  let playMode = $state("stopped");
  let lastBytes = $state(0);
  let ws: WebSocket | null = null;

  function sendCommand(op: string, extra: Record<string, unknown> = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ op, ...extra }));
      return;
    }
    if (op === "mode" && typeof extra.action === "string") {
      void client.setEngineMode(extra.action as "play" | "pause" | "stop" | "step" | "hot_reload");
    }
  }

  $effect(() => {
    if (!connected || typeof WebSocket === "undefined") {
      wsStatus = "disconnected";
      return;
    }
    const url = client.buildEngineWsUrl(320, 180, 30);
    if (!url) return;

    wsStatus = "connecting";
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    ws = socket;

    socket.onopen = () => {
      wsStatus = "live";
    };
    socket.onmessage = (ev) => {
      if (!(ev.data instanceof ArrayBuffer)) return;
      const packet = decodeB3frPacket(ev.data);
      if (!packet || packet.format !== "rgba8" || !canvasEl) return;
      if (canvasEl.width !== packet.width || canvasEl.height !== packet.height) {
        canvasEl.width = packet.width;
        canvasEl.height = packet.height;
      }
      const ctx = canvasEl.getContext("2d");
      if (!ctx) return;
      const pixels = new Uint8ClampedArray(packet.payload.byteLength);
      pixels.set(packet.payload);
      ctx.putImageData(new ImageData(pixels, packet.width, packet.height), 0, 0);
      frameIndex = packet.frameIndex;
      playMode = packet.mode;
      lastBytes = ev.data.byteLength;
    };
    socket.onerror = () => {
      wsStatus = "fallback";
    };
    socket.onclose = () => {
      if (ws === socket) ws = null;
      if (wsStatus === "live") wsStatus = "disconnected";
    };

    return () => {
      socket.close();
      if (ws === socket) ws = null;
    };
  });
</script>

<div class="mx-auto max-w-4xl space-y-3 text-xs">
  <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card/70 px-3 py-2">
    <div class="flex items-center gap-2">
      <Badge variant={wsStatus === "live" ? "default" : "outline"} class="font-mono text-[10px]">
        WS: {wsStatus}
      </Badge>
      <span class="font-mono text-[11px] text-muted-foreground">
        mode={playMode} frame=#{frameIndex} packet={lastBytes} B
      </span>
    </div>
    <div class="flex items-center gap-1">
      <Button variant="outline" size="xs" onclick={() => sendCommand("mode", { action: "play" })}>
        <PlayIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" onclick={() => sendCommand("mode", { action: "pause" })}>
        <PauseIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" onclick={() => sendCommand("mode", { action: "step" })}>
        <SkipForwardIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" onclick={() => sendCommand("mode", { action: "stop" })}>
        <SquareIcon class="size-3" />
      </Button>
      <Button variant="outline" size="xs" onclick={() => sendCommand("mode", { action: "hot_reload" })}>
        <RefreshCwIcon class="size-3" />
      </Button>
    </div>
  </div>

  <div class="flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border bg-black">
    {#if connected}
      <canvas
        bind:this={canvasEl}
        width="320"
        height="180"
        class="h-full w-full object-contain [image-rendering:pixelated]"
      ></canvas>
    {:else}
      <span class="text-muted-foreground">Connect a Rust Studio Server for live B3FR binary WebSocket frames.</span>
    {/if}
  </div>
</div>
