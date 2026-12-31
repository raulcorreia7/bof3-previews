import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ABVideoSyncController,
  computeDriftRateFactor,
  isLoopWrapTransition,
  type SyncMediaElement,
  type VideoFrameCallbackElement,
  VideoSyncScheduler,
} from "../src/lib/abVideoSync.ts";

class MockMediaElement implements SyncMediaElement {
  private _currentTime = 0;
  duration: number;
  paused = true;
  readyState: number;
  seeking = false;
  playbackRate = 1;
  playCalls = 0;
  pauseCalls = 0;
  seekCalls = 0;
  seekHistory: number[] = [];

  constructor(opts: { duration?: number; readyState?: number; currentTime?: number } = {}) {
    this.duration = opts.duration ?? 5;
    this.readyState = opts.readyState ?? 4;
    this._currentTime = opts.currentTime ?? 0;
  }

  get currentTime(): number {
    return this._currentTime;
  }

  set currentTime(value: number) {
    this._currentTime = value;
    this.seekCalls += 1;
    this.seekHistory.push(value);
  }

  advance(dtSec: number): void {
    if (this.paused) return;
    this._currentTime += dtSec * this.playbackRate;
    if (this.duration > 0 && this._currentTime >= this.duration) {
      this._currentTime = this._currentTime % this.duration;
    }
  }

  play(): Promise<void> {
    this.playCalls += 1;
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }
}

test("dual-stream buffer barrier holds playback until both streams reach readyState >= 3 and delays indicator by 250ms", () => {
  let clockMs = 1000;
  const before = new MockMediaElement({ readyState: 4 });
  const after = new MockMediaElement({ readyState: 1 }); // still loading over Tailscale

  const ctrl = new ABVideoSyncController({ now: () => clockMs });
  ctrl.attach(before, after);
  ctrl.requestPlay();

  assert.equal(before.paused, true, "before must wait at barrier while after readyState < 3");
  assert.equal(after.paused, true);
  assert.equal(ctrl.getState().buffering, true);
  assert.equal(ctrl.getState().showBuffering, false, "calm indicator stays hidden <= 250ms");

  clockMs += 200;
  ctrl.step();
  assert.equal(ctrl.getState().showBuffering, false);

  clockMs += 60; // 260ms total
  ctrl.step();
  assert.equal(ctrl.getState().showBuffering, true, "indicator appears after > 250ms buffering");

  // B-side finishes buffering
  after.readyState = 3;
  ctrl.handleMediaEvent("after", "canplay");

  assert.equal(before.paused, false, "both streams start together once ready");
  assert.equal(after.paused, false);
  assert.equal(ctrl.getState().buffering, false);
  assert.equal(ctrl.getState().showBuffering, false);
  assert.equal(after.seekCalls, 0);
});

test("Tailscale B-side stall mid-playback pauses A-side peer and resumes both together on canplay with 0 seeks", () => {
  let clockMs = 0;
  const before = new MockMediaElement({ readyState: 4, currentTime: 1.5 });
  const after = new MockMediaElement({ readyState: 4, currentTime: 1.5 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs });
  ctrl.attach(before, after);
  ctrl.requestPlay();
  assert.equal(before.paused, false);
  assert.equal(after.paused, false);

  // Mid-playback stall on B-side (after)
  clockMs = 100;
  after.readyState = 2;
  ctrl.handleMediaEvent("after", "waiting");

  assert.equal(before.paused, true, "A-side must pause immediately when B-side stalls");
  assert.equal(after.paused, true);
  assert.equal(ctrl.getState().buffering, true);
  assert.equal(ctrl.getState().showBuffering, false);

  // Wait 300ms while Tailscale delivers next range chunk
  clockMs = 400;
  ctrl.step();
  assert.equal(ctrl.getState().showBuffering, true);
  assert.equal(before.paused, true);

  // B-side recovers
  clockMs = 500;
  after.readyState = 3;
  ctrl.handleMediaEvent("after", "canplaythrough");

  assert.equal(before.paused, false, "A-side resumes together with B-side");
  assert.equal(after.paused, false, "B-side resumes together with A-side");
  assert.equal(ctrl.getState().buffering, false);
  assert.equal(ctrl.getState().showBuffering, false);
  assert.equal(after.seekCalls, 0, "zero seeks during stall recovery");
});

test("zero-seek playbackRate drift-lock smoothly converges 180ms drift to deadband with muted before chasing audio-master after", () => {
  let clockMs = 0;
  const before = new MockMediaElement({ readyState: 4, currentTime: 2.0 });
  const after = new MockMediaElement({ readyState: 4, currentTime: 2.18 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs, baseRate: 1 });
  ctrl.attach(before, after);
  ctrl.requestPlay();

  // Master is after (2.18s), follower is muted before (2.0s) -> factor = clamp(1 + 0.5 * 0.18, 0.92, 1.08) = 1.08
  assert.equal(after.seekCalls, 0);
  assert.equal(before.seekCalls, 0);
  assert.equal(after.playbackRate, 1, "audio-bearing after stays locked at baseRate");
  assert.equal(before.playbackRate, 1.08, "muted before nudges to catch up to after");

  // Simulate 60fps frames for 3 seconds
  const dt = 1 / 60;
  for (let i = 0; i < 180; i++) {
    clockMs += 1000 / 60;
    before.advance(dt);
    after.advance(dt);
    ctrl.step();
    assert.equal(after.playbackRate, 1, "after.playbackRate must never be nudged");
    assert.equal(after.seekCalls, 0, "after must never be hard-seeked during drift control");
  }

  const finalDiff = Math.abs(after.currentTime - before.currentTime);
  assert.ok(finalDiff <= 0.045, `expected drift <= 0.045s after convergence, got ${finalDiff}`);
  assert.equal(before.playbackRate, 1, "before.playbackRate restored to baseRate inside deadband");
  assert.equal(before.seekCalls, 0, "converged with ZERO seeks");
});

test("rate-nudge scales with non-1x baseRate and clamps symmetrically to [0.92, 1.08] while keeping after locked", () => {
  assert.equal(computeDriftRateFactor(2.0, 1.0), 1.08);
  assert.equal(computeDriftRateFactor(1.0, 2.0), 0.92);
  assert.ok(Math.abs(computeDriftRateFactor(2.1, 2.0) - 1.05) < 1e-9);

  let clockMs = 0;
  const before = new MockMediaElement({ readyState: 4, currentTime: 1.1 }); // muted before is ahead by 0.1s
  const after = new MockMediaElement({ readyState: 4, currentTime: 1.0 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs, baseRate: 2 });
  ctrl.attach(before, after);
  ctrl.requestPlay();

  // factor = 1 + 0.5 * (-0.1) = 0.95 -> before.playbackRate = 2 * 0.95 = 1.9, after stays at 2
  assert.ok(Math.abs(before.playbackRate - 1.9) < 1e-9);
  assert.equal(after.playbackRate, 2);
  assert.equal(after.seekCalls, 0);
  assert.equal(before.seekCalls, 0);
});

test("guarded hard seek targets muted before, requires readyState >= 3, !seeking, and enforces 600ms cooldown", () => {
  let clockMs = 1000;
  const before = new MockMediaElement({ readyState: 4, currentTime: 2.0 }); // 1.0s behind master after
  const after = new MockMediaElement({ readyState: 4, currentTime: 3.0 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs });
  ctrl.attach(before, after);

  // Blocked while before is already seeking
  before.seeking = true;
  ctrl.requestPlay();
  assert.equal(before.seekCalls, 0, "must never seek while before.seeking is true");
  assert.equal(after.seekCalls, 0);

  // Unblocked once seeking finishes -> performs 1 guarded hard seek on muted before
  before.seeking = false;
  clockMs = 1016;
  ctrl.step();
  assert.equal(before.seekCalls, 1);
  assert.equal(before.currentTime, 3.0);
  assert.equal(after.seekCalls, 0, "audio master after is never hard-seeked");
  assert.equal(ctrl.getState().hardSeekCount, 1);

  // Simulate sudden large drift again 200ms later (within 600ms cooldown) -> NO seek!
  after.currentTime = 4.5;
  before.currentTime = 3.2;
  const seeksBeforeCooldownCheck = before.seekCalls;
  const afterSeeksBeforeCooldown = after.seekCalls;
  clockMs = 1216;
  ctrl.step();
  assert.equal(before.seekCalls, seeksBeforeCooldownCheck, "must respect 600ms seek cooldown");
  assert.equal(after.seekCalls, afterSeeksBeforeCooldown);

  // After 600ms cooldown elapses -> second hard seek allowed on muted before
  clockMs = 1650;
  ctrl.step();
  assert.equal(before.seekCalls, seeksBeforeCooldownCheck + 1);
  assert.equal(before.currentTime, 4.5);
  assert.equal(after.seekCalls, afterSeeksBeforeCooldown);
  assert.equal(ctrl.getState().hardSeekCount, 2);
});

test("audio master clock (after) stays locked at baseRate and is never hard-seeked across 50ms..600ms drift", () => {
  for (const baseRate of [1, 2]) {
    let clockMs = 1000;
    const before = new MockMediaElement({ readyState: 4, currentTime: 2.0 });
    const after = new MockMediaElement({ readyState: 4, currentTime: 2.0 });

    const ctrl = new ABVideoSyncController({ now: () => clockMs, baseRate });
    ctrl.attach(before, after);
    ctrl.requestPlay();

    const driftCasesSec = [0.05, -0.08, 0.18, -0.22, 0.38, 0.5, -0.6];
    for (const drift of driftCasesSec) {
      clockMs += 700;
      const beforeSeeksPrior = before.seekCalls;
      // Move muted before relative to master after (without mutating after.seekCalls)
      before.currentTime = after.currentTime - drift;
      const beforeSeeksAfterSetup = before.seekCalls;
      ctrl.step();

      assert.equal(
        after.playbackRate,
        baseRate,
        `after.playbackRate must stay locked at ${baseRate} for drift=${drift}s`,
      );
      assert.equal(
        after.seekCalls,
        0,
        `after must never be hard-seeked for drift=${drift}s`,
      );
      assert.equal(ctrl.getCurrentTime(), after.currentTime, "dual mode playhead tracks after");

      if (Math.abs(drift) > 0.4) {
        assert.equal(
          before.seekCalls,
          beforeSeeksAfterSetup + 1,
          `muted before should hard-seek for large drift=${drift}s`,
        );
        assert.equal(before.currentTime, after.currentTime);
        assert.equal(before.playbackRate, baseRate);
      } else {
        assert.equal(before.seekCalls, beforeSeeksAfterSetup, `no hard seek for drift=${drift}s`);
        assert.ok(beforeSeeksPrior >= 0);
        assert.notEqual(before.playbackRate, baseRate, `muted before should rate-nudge for drift=${drift}s`);
      }
    }
  }
});

test("loop-wrap coordination tolerates 1-2 frame wrap skew without triggering a seek storm", () => {
  assert.equal(isLoopWrapTransition(4.97, 0.02, 5.0, 5.0), true);
  assert.equal(isLoopWrapTransition(0.03, 4.96, 5.0, 5.0), true);
  assert.equal(isLoopWrapTransition(2.5, 1.0, 5.0, 5.0), false);

  let clockMs = 1000;
  const before = new MockMediaElement({ duration: 5.0, readyState: 4, currentTime: 0.02 });
  const after = new MockMediaElement({ duration: 5.0, readyState: 4, currentTime: 4.97 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs });
  ctrl.attach(before, after);
  ctrl.requestPlay();

  // Even though |0.02 - 4.97| = 4.95s > 0.40s, loop-wrap grace suppresses hard seek!
  assert.equal(before.seekCalls, 0, "no hard seek during natural loop wrap");
  assert.equal(after.seekCalls, 0, "no hard seek during natural loop wrap");
  assert.equal(before.playbackRate, 1);
  assert.equal(after.playbackRate, 1);

  // Two frames later (33ms), after wraps naturally too
  clockMs += 33;
  before.advance(0.033);
  after.advance(0.033); // wraps past 5.0 to ~0.003
  ctrl.step();

  assert.equal(before.seekCalls, 0, "zero seeks across full loop wrap");
  assert.equal(after.seekCalls, 0, "zero seeks across full loop wrap");
  assert.ok(Math.abs(before.currentTime - after.currentTime) < 0.06);
});

test("switching between before-only and dual mode pauses hidden stream and aligns cleanly on return", () => {
  let clockMs = 1000;
  const before = new MockMediaElement({ readyState: 4, currentTime: 1.0 });
  const after = new MockMediaElement({ readyState: 4, currentTime: 1.0 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs });
  ctrl.attach(before, after);
  ctrl.requestPlay();
  assert.equal(before.paused, false);
  assert.equal(after.paused, false);

  // Switch to before-only
  ctrl.setMode("before");
  assert.equal(after.paused, true, "after pauses when hidden in before-only mode");
  assert.equal(before.paused, false);

  // Before advances while after is hidden
  before.advance(1.5);
  clockMs += 1500;
  ctrl.step();

  // Switch back to dual -> aligns after once cleanly and resumes both
  ctrl.setMode("dual");
  assert.equal(after.seekCalls, 1);
  assert.equal(after.currentTime, before.currentTime);
  assert.equal(before.paused, false);
  assert.equal(after.paused, false);
});

test("switching solo views preserves the visible time and recovers from late waiting", () => {
  const before = new MockMediaElement({ readyState: 4 });
  const after = new MockMediaElement({ readyState: 4 });
  const ctrl = new ABVideoSyncController();
  ctrl.attach(before, after);
  ctrl.requestPlay();
  ctrl.setMode("after");
  after.advance(1.25);
  ctrl.setMode("before");
  assert.equal(before.currentTime, after.currentTime);
  assert.equal(before.paused, false);
  assert.equal(after.paused, true);
  before.advance(0.5);
  ctrl.setMode("after");
  assert.equal(after.currentTime, before.currentTime);
  ctrl.setMode("dual");
  after.readyState = 2;
  ctrl.handleMediaEvent("after", "waiting");
  assert.ok(before.paused);
  after.readyState = 3;
  ctrl.step();
  ctrl.handleMediaEvent("after", "waiting");
  assert.ok(!before.paused && !after.paused);
  ctrl.requestPause();
  ctrl.setMode("before");
  assert.ok(before.paused && after.paused);
});

class MockVideoFrameElement extends MockMediaElement implements VideoFrameCallbackElement {
  private nextHandle = 1;
  pendingVfc = new Map<number, (now: number, metadata: unknown) => void>();
  vfcCalls = 0;
  cancelVfcCalls = 0;

  requestVideoFrameCallback(cb: (now: number, metadata: unknown) => void): number {
    this.vfcCalls += 1;
    const handle = this.nextHandle++;
    this.pendingVfc.set(handle, cb);
    return handle;
  }

  cancelVideoFrameCallback(handle: number): void {
    this.cancelVfcCalls += 1;
    this.pendingVfc.delete(handle);
  }

  flushVfc(): void {
    const entries = [...this.pendingVfc.entries()];
    this.pendingVfc.clear();
    for (const [, cb] of entries) {
      cb(0, {});
    }
  }
}

test("VideoSyncScheduler uses requestVideoFrameCallback when playing, falls back to rAF, and stops while paused", () => {
  const leader = new MockVideoFrameElement({ readyState: 4 });
  leader.paused = false;

  let running = true;
  let ticks = 0;
  let rafCalls = 0;
  let cancelRafCalls = 0;
  const pendingRaf = new Map<number, FrameRequestCallback>();
  let nextRaf = 1;

  const scheduler = new VideoSyncScheduler({
    getLeader: () => leader,
    shouldRun: () => running,
    onTick: () => {
      ticks += 1;
    },
    requestAnimationFrame: (cb) => {
      rafCalls += 1;
      const id = nextRaf++;
      pendingRaf.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id) => {
      cancelRafCalls += 1;
      pendingRaf.delete(id);
    },
  });

  // Active playback schedules via requestVideoFrameCallback (zero rAF)
  scheduler.start();
  assert.equal(ticks, 1);
  assert.equal(leader.vfcCalls, 1);
  assert.equal(rafCalls, 0);
  assert.equal(scheduler.isActive(), true);

  // Firing rVFC triggers next tick and reschedules via rVFC
  leader.flushVfc();
  assert.equal(ticks, 2);
  assert.equal(leader.vfcCalls, 2);
  assert.equal(rafCalls, 0);

  // Pausing stops polling completely and cancels pending rVFC handle
  running = false;
  scheduler.stop();
  assert.equal(scheduler.isActive(), false);
  assert.equal(leader.cancelVfcCalls, 1);
  assert.equal(leader.pendingVfc.size, 0);
  assert.equal(pendingRaf.size, 0);

  // Starting while paused is a no-op
  scheduler.start();
  assert.equal(ticks, 2);
  assert.equal(leader.vfcCalls, 2);
  assert.equal(rafCalls, 0);

  // Fallback to rAF when leader lacks requestVideoFrameCallback (or is buffering/paused)
  const fallbackEl = new MockMediaElement({ readyState: 4 });
  fallbackEl.paused = false;
  let fallbackTicks = 0;
  const fallbackScheduler = new VideoSyncScheduler({
    getLeader: () => fallbackEl,
    shouldRun: () => true,
    onTick: () => {
      fallbackTicks += 1;
    },
    requestAnimationFrame: (cb) => {
      rafCalls += 1;
      const id = nextRaf++;
      pendingRaf.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id) => {
      cancelRafCalls += 1;
      pendingRaf.delete(id);
    },
  });

  fallbackScheduler.start();
  assert.equal(fallbackTicks, 1);
  assert.equal(rafCalls, 1);
  fallbackScheduler.stop();
  assert.equal(cancelRafCalls, 1);
  assert.equal(pendingRaf.size, 0);
});

test("VideoSyncScheduler reschedules onto new live leader when mode switch pauses previous leader", () => {
  const before = new MockVideoFrameElement({ readyState: 4, currentTime: 0.5 });
  const after = new MockVideoFrameElement({ readyState: 4, currentTime: 0.5 });
  before.paused = false;
  after.paused = false;

  let activeMode: "before" | "after" = "before";
  let currentTime = 0;
  const scheduler = new VideoSyncScheduler({
    getLeader: () => (activeMode === "after" ? after : before),
    shouldRun: () => true,
    onTick: () => {
      const leader = activeMode === "after" ? after : before;
      currentTime = leader.currentTime;
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });

  scheduler.start();
  assert.equal(before.vfcCalls, 1);
  assert.equal(after.vfcCalls, 0);

  // Switching to "after" pauses before (leaving its old rVFC dead unless cancelled & rescheduled)
  activeMode = "after";
  before.pause();
  after.advance(0.4);
  scheduler.start();

  assert.equal(before.cancelVfcCalls, 1, "must cancel pending rVFC on newly paused previous leader");
  assert.equal(after.vfcCalls, 1, "must schedule rVFC on the live active leader");
  assert.ok(Math.abs(currentTime - 0.9) < 1e-9);

  // Subsequent frames on after advance currentTime smoothly
  after.advance(0.25);
  after.flushVfc();
  assert.ok(Math.abs(currentTime - 1.15) < 1e-9);

  // Swapping element ref dynamically (no stale closure capture)
  const replacementAfter = new MockVideoFrameElement({ readyState: 4, currentTime: 2.0 });
  replacementAfter.paused = false;
  let liveAfter: MockVideoFrameElement = after;
  let liveTime = 0;
  const liveRefScheduler = new VideoSyncScheduler({
    getLeader: () => liveAfter,
    shouldRun: () => true,
    onTick: () => {
      liveTime = liveAfter.currentTime;
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  liveRefScheduler.start();
  assert.ok(Math.abs(liveTime - 1.15) < 1e-9);

  liveAfter = replacementAfter;
  liveRefScheduler.reschedule();
  assert.equal(liveTime, 2.0);
  assert.equal(replacementAfter.vfcCalls, 1);

  scheduler.stop();
  liveRefScheduler.stop();
});

test("triple 3-Up A | B | C sync keeps audio-bearing after (C) immutable while muted vanilla (A) and before (B) chase C", () => {
  let clockMs = 1000;
  const vanilla = new MockMediaElement({ readyState: 1, currentTime: 2.0 });
  const before = new MockMediaElement({ readyState: 4, currentTime: 2.0 });
  const after = new MockMediaElement({ readyState: 4, currentTime: 2.0 });

  const ctrl = new ABVideoSyncController({ now: () => clockMs, mode: "triple", baseRate: 1 });
  ctrl.attach(before, after, vanilla);
  ctrl.requestPlay();

  // Barrier holds all 3 while vanilla readyState < 3
  assert.equal(vanilla.paused, true);
  assert.equal(before.paused, true);
  assert.equal(after.paused, true);
  assert.equal(ctrl.getState().buffering, true);

  // Vanilla finishes buffering -> all 3 start together
  vanilla.readyState = 4;
  ctrl.handleMediaEvent("vanilla", "canplay");
  assert.equal(vanilla.paused, false);
  assert.equal(before.paused, false);
  assert.equal(after.paused, false);
  assert.equal(ctrl.getState().buffering, false);

  // Drift on BOTH muted followers (vanilla behind 180ms, before ahead 550ms):
  // audio master `after` stays strictly at baseRate with 0 hard seeks.
  clockMs = 2000;
  vanilla.currentTime = 1.82;
  before.currentTime = 2.55;
  const vanillaSeeksPrior = vanilla.seekCalls;
  const beforeSeeksPrior = before.seekCalls;
  ctrl.step();

  assert.equal(after.playbackRate, 1, "after (C) playbackRate must stay locked at baseRate");
  assert.equal(after.seekCalls, 0, "after (C) must never be hard-seeked in 3-Up mode");
  assert.equal(vanilla.playbackRate, 1.08, "muted vanilla (A) nudges up to chase C");
  assert.equal(vanilla.seekCalls, vanillaSeeksPrior, "180ms drift on vanilla uses rate-nudge, 0 seeks");
  assert.equal(before.seekCalls, beforeSeeksPrior + 1, "550ms drift on before triggers guarded hard seek");
  assert.equal(before.currentTime, after.currentTime);

  // Switching triple -> dual pauses vanilla cleanly without touching after
  ctrl.setMode("dual");
  assert.equal(vanilla.paused, true);
  assert.equal(after.paused, false);
  assert.equal(after.seekCalls, 0);

  // Switching dual -> triple aligns lagging vanilla onto after without seeking after
  after.advance(0.6);
  clockMs += 600;
  const vanillaSeeksBeforeReenter = vanilla.seekCalls;
  ctrl.setMode("triple");
  assert.equal(after.seekCalls, 0, "returning to 3-Up never seeks audio master after");
  assert.equal(vanilla.seekCalls, vanillaSeeksBeforeReenter + 1);
  assert.equal(vanilla.currentTime, after.currentTime);
  assert.equal(vanilla.paused, false);
});

test("MediaCompareStage keeps paired attach effect decoupled and wires all video lifecycle events", () => {
  const stagePath = fileURLToPath(
    new URL("../src/lib/components/studio/MediaCompareStage.svelte", import.meta.url),
  );
  const src = readFileSync(stagePath, "utf8");

  assert.match(src, /const singleScheduler = new VideoSyncScheduler/, "single-video must use VideoSyncScheduler");
  assert.equal((src.match(/ondurationchange=\{handleVideoDurationChange\}/g) ?? []).length, 4);
  assert.equal((src.match(/onseeked=\{\(e\) => handleVideoSeeked/g) ?? []).length, 4);
  assert.equal((src.match(/onended=\{\(e\) => handleVideoEnded/g) ?? []).length, 4);

  // Verify the attach $effect block wraps mode/rate reads inside untrack()
  const attachIdx = src.indexOf("syncCtrl.attach(beforeVideoEl, afterVideoEl, vanillaVideoEl)");
  assert.ok(attachIdx > 0, "expected paired/triple attach effect");
  const attachBlock = src.slice(attachIdx - 120, attachIdx + 360);
  assert.match(attachBlock, /untrack\(\(\) => \{/, "attach effect must untrack mode/rate updates");

  // Timeline scrubber must be a continuous native range input (never bits-ui Slider onValueChange -> seekTo)
  assert.match(src, /data-testid="video-scrubber"/, "expected continuous native video-scrubber input");
  assert.match(src, /step="any"/, "video-scrubber must use continuous step=\"any\"");
  assert.doesNotMatch(
    src,
    /<Slider[\s\S]*?onValueChange=\{\(v\) => seekTo\(v\)\}/,
    "bits-ui Slider onValueChange must not drive seekTo (causes programmatic seek-to-step loop)",
  );

  // Paired leader must track audio-bearing afterVideoEl in dual & triple modes (only beforeVideoEl in solo before mode)
  assert.match(
    src,
    /function getActivePairedLeader\(\)[\s\S]*?activeSyncMode === "before"\s*\?\s*\(beforeVideoEl \?\? afterVideoEl\)\s*:\s*\(afterVideoEl \?\? beforeVideoEl\)/,
    "getActivePairedLeader must return afterVideoEl in dual/triple modes so video follows the audio master clock",
  );
});
