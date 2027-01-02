<script lang="ts">
  import type { Axis, Geometry, FieldProjection } from "$lib/studio/workspaces/editorClient.ts";

  let { mesh, projection, handles, nudge }: {
    mesh: Geometry | null;
    handles: boolean;
    projection: FieldProjection | null;
    nudge: (axis: Axis, delta: number) => void;
  } = $props();

  let viewportHeight = $state(0);
  const wire = $derived.by(() => {
    if (!mesh) return null;
    const points = mesh.vertices.map(({ screen }) => screen && `${screen[0]*1600} ${screen[1]*900}`);
    const edges = mesh.triangles.map(([a,b,c]) =>
      points[a] && points[b] && points[c] ? `M${points[a]}L${points[b]}L${points[c]}Z` : "");
    return {
      edges: edges.join(""),
      dots: points.map(p => p ? `M${p}h0.01` : "").join(""),
    };
  });

  const axes: Axis[] = ["x", "y", "z"];
  let moving = $state<{axis: Axis; x: number; y: number; dx: number; dy: number; delta: number} | null>(null);

  let viewportWidth = $state(0);
  const handleLayout = $derived.by(() => {
    if (!handles || !projection || !viewportWidth || !viewportHeight) return null;
    const layout = { ...projection };
    const [x, y] = projection.origin;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    const radius = viewportWidth < 640 ? 44 : 30;
    const marginX = radius / (2 * viewportWidth);
    const marginY = radius / (2 * viewportHeight);
    for (const axis of axes) {
      const dx = projection[axis][0] - x;
      const dy = projection[axis][1] - y;
      const length = Math.hypot(dx * viewportWidth, dy * viewportHeight);
      if (!length) continue;
      const scale = Math.max(1, radius / length);
      const endX = x + dx * scale;
      const endY = y + dy * scale;
      const flip = endX < marginX || endX > 1 - marginX || endY < marginY || endY > 1 - marginY;
      layout[axis] = [
        Math.max(marginX, Math.min(1 - marginX, flip ? x - dx * scale : endX)),
        Math.max(marginY, Math.min(1 - marginY, flip ? y - dy * scale : endY)),
      ];
    }
    return layout;
  });

  function startMove(event: PointerEvent, axis: Axis) {
    if (!projection || !event.isPrimary || event.button !== 0) return;
    const dx = (projection[axis][0] - projection.origin[0]) * viewportWidth;
    const dy = (projection[axis][1] - projection.origin[1]) * viewportHeight;
    if (Math.hypot(dx, dy) < 1) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    moving = { axis, x: event.clientX, y: event.clientY, dx, dy, delta: 0 };
  }

  function dragAxis(event: PointerEvent) {
    if (!moving || !event.isPrimary) return;
    const { x, y, dx, dy } = moving;
    moving.delta = Math.round(((event.clientX - x) * dx + (event.clientY - y) * dy) * 8 / (dx * dx + dy * dy)) / 8;
  }

  function commitMove(event: PointerEvent) {
    if (!moving || !event.isPrimary) return;
    if (moving.delta && projection) nudge(moving.axis, moving.delta);
    moving = null;
  }

</script>

{#snippet outline(box: [number, number, number, number], kind: "model" | "party" | "sprite" = "model")}
  <rect x={1600 * box[0]} y={900 * box[1]} width={1600 * (box[2] - box[0])} height={900 * (box[3] - box[1])}
    stroke="white" stroke-dasharray={kind === "model" ? undefined : kind === "party" ? "12 6" : "3 5"}
    opacity={kind === "sprite" ? 0.8 : 1} />
{/snippet}

{#snippet transformTools(data: FieldProjection)}
  <svg aria-hidden="true" class="pointer-events-none absolute inset-0 size-full drop-shadow-[0_1px_1px_black]"
    viewBox="0 0 1600 900" fill="none" stroke-width="3">
    {#if data.bounds && !mesh}
      {@render outline(data.bounds)}
    {/if}
    {#each mesh ? [] : data.actors ?? [] as actor}
      {@render outline(actor.bounds, actor.party ? "party" : "sprite")}
    {/each}
    {#each axes as axis}
      {#if data.model || axis === "y"}
        <line x1={data.origin[0]*1600} y1={data.origin[1]*900}
          x2={data[axis][0]*1600} y2={data[axis][1]*900} stroke={`var(--axis-${axis})`} stroke-width="5" />
      {/if}
    {/each}
  </svg>
  {#each axes as axis}
    {#if data.model || axis === "y"}
      <button type="button" class="pointer-events-auto absolute grid size-7 -translate-1/2 touch-none place-items-center rounded-full max-sm:size-11"
        style:left={`${data[axis][0]*100}%`} style:top={`${data[axis][1]*100}%`}
        aria-label={`Move along ${axis.toUpperCase()} axis`}
        onpointerdown={e => startMove(e, axis)} onpointermove={dragAxis} onpointerup={commitMove}
        onpointercancel={() => moving = null}
        onkeydown={e => {
          if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          nudge(axis, e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.125 : 0.125);
        }}>
        <span class="pointer-events-none grid size-6 place-items-center rounded-full border border-black font-bold text-black shadow-md"
          style:background={`var(--axis-${axis})`}>{axis.toUpperCase()}</span>
      </button>
    {/if}
  {/each}
  {#if moving}
    <output class="absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-black/90 px-2 py-1 text-white">{moving.axis.toUpperCase()} {moving.delta}</output>
  {/if}
{/snippet}

<div class="pointer-events-none absolute inset-0" bind:clientWidth={viewportWidth} bind:clientHeight={viewportHeight}>
  {#if wire}
    <svg aria-hidden="true" class="size-full drop-shadow-[0_1px_1px_black]" viewBox="0 0 1600 900" fill="none" stroke="white">
      <path d={wire.edges} opacity="0.44" stroke-width="1" vector-effect="non-scaling-stroke" />
      <path d={wire.dots} stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    </svg>
  {/if}
  {#if handleLayout}
    {@render transformTools(handleLayout)}
  {/if}
  {#if mesh && projection}
    <span class="absolute size-3 -translate-1/2 rounded-full border-2 border-black bg-white"
      style:left={`${projection.origin[0]*100}%`} style:top={`${projection.origin[1]*100}%`}></span>
  {/if}
</div>
