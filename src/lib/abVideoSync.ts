export type SyncSide = "before" | "after";

export type SyncMediaEvent = "waiting" | "stalled" | "canplay" | "canplaythrough" | "playing";

export type ActiveSyncMode = "dual" | "before" | "after";

export interface SyncMediaElement {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly readyState: number;
  readonly seeking: boolean;
  playbackRate: number;
  play(): Promise<void> | void;
  pause(): void;
}

export interface ABVideoSyncState {
  wantPlaying: boolean;
  playing: boolean;
  buffering: boolean;
  showBuffering: boolean;
  hardSeekCount: number;
}

export interface ABVideoSyncOptions {
  baseRate?: number;
  mode?: ActiveSyncMode;
  readyStateMin?: number;
  driftDeadbandSec?: number;
  hardSeekThresholdSec?: number;
  rateNudgeGain?: number;
  rateNudgeMin?: number;
  rateNudgeMax?: number;
  hardSeekCooldownMs?: number;
  bufferIndicatorDelayMs?: number;
  loopWrapEdgeSec?: number;
  loopWrapGraceMs?: number;
  now?: () => number;
  onStateChange?: (state: ABVideoSyncState) => void;
}

export const DEFAULT_READY_STATE_MIN = 3; // HAVE_FUTURE_DATA
export const DEFAULT_DRIFT_DEADBAND_SEC = 0.045;
export const DEFAULT_HARD_SEEK_THRESHOLD_SEC = 0.4;
export const DEFAULT_RATE_NUDGE_GAIN = 0.5;
export const DEFAULT_RATE_NUDGE_MIN = 0.92;
export const DEFAULT_RATE_NUDGE_MAX = 1.08;
export const DEFAULT_HARD_SEEK_COOLDOWN_MS = 600;
export const DEFAULT_BUFFER_INDICATOR_DELAY_MS = 250;
export const DEFAULT_LOOP_WRAP_EDGE_SEC = 0.35;
export const DEFAULT_LOOP_WRAP_GRACE_MS = 350;

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function computeDriftRateFactor(
  masterTime: number,
  followerTime: number,
  gain = DEFAULT_RATE_NUDGE_GAIN,
  minFactor = DEFAULT_RATE_NUDGE_MIN,
  maxFactor = DEFAULT_RATE_NUDGE_MAX,
): number {
  return clampNumber(1 + gain * (masterTime - followerTime), minFactor, maxFactor);
}

export function isLoopWrapTransition(
  beforeTime: number,
  afterTime: number,
  beforeDuration: number,
  afterDuration: number,
  edgeSec = DEFAULT_LOOP_WRAP_EDGE_SEC,
): boolean {
  const durations: number[] = [];
  if (Number.isFinite(beforeDuration) && beforeDuration > 1) durations.push(beforeDuration);
  if (Number.isFinite(afterDuration) && afterDuration > 1) durations.push(afterDuration);
  if (durations.length === 0) return false;

  const refDuration = Math.min(...durations);
  if (refDuration <= edgeSec * 2) return false;

  const beforeNearEnd = beforeTime >= refDuration - edgeSec;
  const beforeNearStart = beforeTime <= edgeSec;
  const afterNearEnd = afterTime >= refDuration - edgeSec;
  const afterNearStart = afterTime <= edgeSec;

  return (beforeNearEnd && afterNearStart) || (afterNearEnd && beforeNearStart);
}

function safePlay(el: SyncMediaElement): void {
  try {
    const res = el.play();
    if (res && typeof res.catch === "function") {
      void res.catch(() => {});
    }
  } catch {
    /* ignore autoplay rejection */
  }
}

function safeSeek(el: SyncMediaElement, sec: number): boolean {
  if (!Number.isFinite(sec)) return false;
  try {
    el.currentTime = Math.max(0, sec);
    return true;
  } catch {
    return false;
  }
}

/**
 * Coordinated A/B dual-video sync controller designed for WAN/Tailscale streaming:
 * - Video-follows-Audio-Clock rule: in dual mode, the audio-bearing `after` stream is the
 *   immutable master clock (never rate-nudged or hard-seeked during drift control), while
 *   muted `before` smoothly chases `after` so engine audio plays with zero WSOLA warble or clicks.
 * - Dual-stream buffer barrier: waits until both streams reach HAVE_FUTURE_DATA (readyState >= 3)
 *   before starting/resuming playback, and pauses the peer if either side stalls.
 * - Zero-seek playbackRate drift-lock: corrects 45ms..400ms drift smoothly via +/-8% playbackRate
 *   nudging on muted `before` without flushing decoders or aborting HTTP 206 Range requests.
 * - Guarded hard seek: only seeks muted `before` when drift > 400ms, both sides are ready and
 *   not seeking, outside natural loop-wrap skew, and >= 600ms since the last catch-up seek.
 */
export class ABVideoSyncController {
  private before: SyncMediaElement | null = null;
  private after: SyncMediaElement | null = null;

  private baseRate: number;
  private mode: ActiveSyncMode;
  private readonly readyStateMin: number;
  private readonly driftDeadbandSec: number;
  private readonly hardSeekThresholdSec: number;
  private readonly rateNudgeGain: number;
  private readonly rateNudgeMin: number;
  private readonly rateNudgeMax: number;
  private readonly hardSeekCooldownMs: number;
  private readonly bufferIndicatorDelayMs: number;
  private readonly loopWrapEdgeSec: number;
  private readonly loopWrapGraceMs: number;
  private readonly now: () => number;
  private readonly onStateChange?: (state: ABVideoSyncState) => void;

  private wantPlaying = false;
  private buffering = false;
  private showBuffering = false;
  private bufferingSinceMs: number | null = null;
  private lastHardSeekMs = -Infinity;
  private loopWrapSinceMs: number | null = null;
  private hardSeekCount = 0;

  private lastNotifiedKey = "";

  constructor(options: ABVideoSyncOptions = {}) {
    this.baseRate = options.baseRate ?? 1;
    this.mode = options.mode ?? "dual";
    this.readyStateMin = options.readyStateMin ?? DEFAULT_READY_STATE_MIN;
    this.driftDeadbandSec = options.driftDeadbandSec ?? DEFAULT_DRIFT_DEADBAND_SEC;
    this.hardSeekThresholdSec = options.hardSeekThresholdSec ?? DEFAULT_HARD_SEEK_THRESHOLD_SEC;
    this.rateNudgeGain = options.rateNudgeGain ?? DEFAULT_RATE_NUDGE_GAIN;
    this.rateNudgeMin = options.rateNudgeMin ?? DEFAULT_RATE_NUDGE_MIN;
    this.rateNudgeMax = options.rateNudgeMax ?? DEFAULT_RATE_NUDGE_MAX;
    this.hardSeekCooldownMs = options.hardSeekCooldownMs ?? DEFAULT_HARD_SEEK_COOLDOWN_MS;
    this.bufferIndicatorDelayMs =
      options.bufferIndicatorDelayMs ?? DEFAULT_BUFFER_INDICATOR_DELAY_MS;
    this.loopWrapEdgeSec = options.loopWrapEdgeSec ?? DEFAULT_LOOP_WRAP_EDGE_SEC;
    this.loopWrapGraceMs = options.loopWrapGraceMs ?? DEFAULT_LOOP_WRAP_GRACE_MS;
    this.now =
      options.now ??
      (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
    this.onStateChange = options.onStateChange;
  }

  private resetPlaybackTrackers(clearBuffering: boolean): void {
    if (clearBuffering) {
      this.buffering = false;
      this.showBuffering = false;
      this.bufferingSinceMs = null;
      this.lastHardSeekMs = -Infinity;
    }
    this.loopWrapSinceMs = null;
    if (this.before) this.before.playbackRate = this.baseRate;
    if (this.after) this.after.playbackRate = this.baseRate;
    this.emitState();
  }

  attach(before: SyncMediaElement | null, after: SyncMediaElement | null): void {
    if (this.before === before && this.after === after) return;
    this.before = before;
    this.after = after;
    this.resetPlaybackTrackers(false);
  }

  resetForSourceChange(): void {
    this.resetPlaybackTrackers(true);
  }

  setBaseRate(rate: number): void {
    if (!Number.isFinite(rate) || rate <= 0) return;
    this.baseRate = rate;
    if (this.before) this.before.playbackRate = rate;
    if (this.after) this.after.playbackRate = rate;
  }

  setMode(nextMode: ActiveSyncMode): void {
    const prevMode = this.mode;
    if (prevMode === nextMode) return;
    this.mode = nextMode;
    this.loopWrapSinceMs = null;

    // The visible side owns the playhead, even when switching directly between solo views.
    if (prevMode !== "dual" && this.before && this.after) {
      const leader = prevMode === "after" ? this.after : this.before;
      const follower = prevMode === "after" ? this.before : this.after;
      if (Math.abs(leader.currentTime - follower.currentTime) > this.driftDeadbandSec &&
          safeSeek(follower, leader.currentTime)) {
        this.lastHardSeekMs = this.now();
      }
    }
    if (nextMode === "before") this.after?.pause();
    if (nextMode === "after") this.before?.pause();
    if (this.before) this.before.playbackRate = this.baseRate;
    if (this.after) this.after.playbackRate = this.baseRate;

    this.step();
  }

  requestPlay(): void {
    this.wantPlaying = true;
    this.step();
  }

  requestPause(): void {
    this.wantPlaying = false;
    this.buffering = false;
    this.showBuffering = false;
    this.bufferingSinceMs = null;
    this.loopWrapSinceMs = null;
    if (this.before && !this.before.paused) this.before.pause();
    if (this.after && !this.after.paused) this.after.pause();
    if (this.before) this.before.playbackRate = this.baseRate;
    if (this.after) this.after.playbackRate = this.baseRate;
    this.emitState();
  }

  seek(sec: number): void {
    const clamped = Math.max(0, sec);
    if (this.before) {
      safeSeek(this.before, clamped);
      this.before.playbackRate = this.baseRate;
    }
    if (this.after) {
      safeSeek(this.after, clamped);
      this.after.playbackRate = this.baseRate;
    }
    this.loopWrapSinceMs = null;
    this.lastHardSeekMs = this.now();
    this.step();
  }

  handleMediaEvent(side: SyncSide, _event: SyncMediaEvent): void {
    // Events can arrive after the next decoder state. A latched waiting flag would
    // permanently stall both clips when no further canplay event is dispatched.
    if (this.mode === "dual" || this.mode === side) this.step();
  }

  getCurrentTime(): number {
    if (this.mode === "before") {
      return this.before?.currentTime ?? this.after?.currentTime ?? 0;
    }
    return this.after?.currentTime ?? this.before?.currentTime ?? 0;
  }

  getState(): ABVideoSyncState {
    return {
      wantPlaying: this.wantPlaying,
      playing: this.wantPlaying && !this.buffering,
      buffering: this.buffering,
      showBuffering: this.showBuffering,
      hardSeekCount: this.hardSeekCount,
    };
  }

  step(nowMs = this.now()): void {
    const active = this.getActiveElements();
    if (active.length === 0) {
      this.clearBuffering();
      this.emitState();
      return;
    }
    if (!this.wantPlaying) {
      this.stepPaused(active);
      return;
    }
    if (this.mode === "dual" && this.before && this.after) {
      this.stepDual(this.before, this.after, nowMs);
      return;
    }
    this.stepSingle(active[0]!, nowMs);
  }

  private stepPaused(active: SyncMediaElement[]): void {
    for (const el of active) {
      if (!el.paused) el.pause();
    }
    this.clearBuffering();
    this.emitState();
  }

  private isInLoopWrapGrace(
    before: SyncMediaElement,
    after: SyncMediaElement,
    nowMs: number,
  ): boolean {
    const wrapping = isLoopWrapTransition(
      before.currentTime,
      after.currentTime,
      before.duration,
      after.duration,
      this.loopWrapEdgeSec,
    );
    if (!wrapping) {
      this.loopWrapSinceMs = null;
      return false;
    }
    if (this.loopWrapSinceMs === null) this.loopWrapSinceMs = nowMs;
    return nowMs - this.loopWrapSinceMs < this.loopWrapGraceMs;
  }

  private applyDualDriftControl(
    before: SyncMediaElement,
    after: SyncMediaElement,
    nowMs: number,
  ): void {
    // Audio-bearing `after` is the immutable master clock: never nudge its rate or hard-seek it.
    if (after.playbackRate !== this.baseRate) after.playbackRate = this.baseRate;
    const absDiff = Math.abs(after.currentTime - before.currentTime);
    if (absDiff <= this.driftDeadbandSec) {
      before.playbackRate = this.baseRate;
      return;
    }
    if (absDiff <= this.hardSeekThresholdSec) {
      const factor = computeDriftRateFactor(
        after.currentTime,
        before.currentTime,
        this.rateNudgeGain,
        this.rateNudgeMin,
        this.rateNudgeMax,
      );
      before.playbackRate = this.baseRate * factor;
      return;
    }
    before.playbackRate = this.baseRate;
    if (
      nowMs - this.lastHardSeekMs >= this.hardSeekCooldownMs &&
      safeSeek(before, after.currentTime)
    ) {
      this.lastHardSeekMs = nowMs;
      this.hardSeekCount += 1;
      this.loopWrapSinceMs = null;
    }
  }

  private stepDual(before: SyncMediaElement, after: SyncMediaElement, nowMs: number): void {
    if (before.readyState < this.readyStateMin || after.readyState < this.readyStateMin) {
      this.enterBuffering(nowMs);
      return;
    }
    this.clearBuffering();
    if (after.playbackRate !== this.baseRate) after.playbackRate = this.baseRate;
    if (after.paused) safePlay(after);
    if (before.paused) safePlay(before);

    const canTrack =
      !before.seeking &&
      !after.seeking &&
      Number.isFinite(before.currentTime) &&
      Number.isFinite(after.currentTime) &&
      !this.isInLoopWrapGrace(before, after, nowMs);

    if (canTrack) {
      this.applyDualDriftControl(before, after, nowMs);
    } else {
      before.playbackRate = this.baseRate;
    }
    this.emitState();
  }

  private stepSingle(primary: SyncMediaElement, nowMs: number): void {
    if (primary.readyState < this.readyStateMin) {
      this.enterBuffering(nowMs);
      return;
    }
    this.clearBuffering();
    primary.playbackRate = this.baseRate;
    if (primary.paused) safePlay(primary);
    this.emitState();
  }

  private getActiveElements(): SyncMediaElement[] {
    if (this.mode === "before") {
      return this.before ? [this.before] : [];
    }
    if (this.mode === "after") {
      return this.after ? [this.after] : [];
    }
    const list: SyncMediaElement[] = [];
    if (this.before) list.push(this.before);
    if (this.after) list.push(this.after);
    return list;
  }

  private enterBuffering(nowMs: number): void {
    if (!this.buffering) {
      this.buffering = true;
      this.bufferingSinceMs = nowMs;
    }
    if (this.before && !this.before.paused) this.before.pause();
    if (this.after && !this.after.paused) this.after.pause();
    if (this.before) this.before.playbackRate = this.baseRate;
    if (this.after) this.after.playbackRate = this.baseRate;

    if (
      this.bufferingSinceMs !== null &&
      nowMs - this.bufferingSinceMs >= this.bufferIndicatorDelayMs
    ) {
      this.showBuffering = true;
    }
    this.emitState();
  }

  private clearBuffering(): void {
    this.buffering = false;
    this.showBuffering = false;
    this.bufferingSinceMs = null;
  }

  private emitState(): void {
    if (!this.onStateChange) return;
    const state = this.getState();
    const key = `${state.wantPlaying}|${state.playing}|${state.buffering}|${state.showBuffering}|${state.hardSeekCount}`;
    if (key === this.lastNotifiedKey) return;
    this.lastNotifiedKey = key;
    this.onStateChange(state);
  }
}

export interface VideoFrameCallbackElement extends SyncMediaElement {
  requestVideoFrameCallback?(callback: (now: number, metadata: unknown) => void): number;
  cancelVideoFrameCallback?(handle: number): void;
}

export interface VideoSyncSchedulerOptions {
  getLeader: () => VideoFrameCallbackElement | null;
  shouldRun: () => boolean;
  onTick: () => void;
  requestAnimationFrame?: (cb: FrameRequestCallback) => number;
  cancelAnimationFrame?: (handle: number) => void;
}

/**
 * Frame-accurate sync loop driver:
 * - Uses `video.requestVideoFrameCallback()` when available and actively playing.
 * - Falls back to `requestAnimationFrame` when buffering or when rVFC is unsupported.
 * - Stops completely while paused (`shouldRun() === false`) so idle pages do zero polling.
 */
export class VideoSyncScheduler {
  private readonly getLeader: () => VideoFrameCallbackElement | null;
  private readonly shouldRun: () => boolean;
  private readonly onTick: () => void;
  private readonly requestRaf: (cb: FrameRequestCallback) => number;
  private readonly cancelRaf: (handle: number) => void;

  private active = false;
  private rafHandle: number | null = null;
  private vfcHandle: number | null = null;
  private vfcElement: VideoFrameCallbackElement | null = null;

  constructor(options: VideoSyncSchedulerOptions) {
    this.getLeader = options.getLeader;
    this.shouldRun = options.shouldRun;
    this.onTick = options.onTick;
    this.requestRaf =
      options.requestAnimationFrame ??
      ((cb) => window.requestAnimationFrame(cb));
    this.cancelRaf =
      options.cancelAnimationFrame ??
      ((id) => window.cancelAnimationFrame(id));
  }

  start(): void {
    if (!this.shouldRun()) return;
    if (this.active) {
      const leader = this.getLeader();
      if (this.vfcElement && (this.vfcElement !== leader || this.vfcElement.paused)) {
        this.cancelPending();
        this.tick();
      }
      return;
    }
    this.active = true;
    this.tick();
  }

  reschedule(): void {
    if (!this.shouldRun()) {
      this.stop();
      return;
    }
    this.cancelPending();
    this.active = true;
    this.tick();
  }

  stop(): void {
    this.active = false;
    this.cancelPending();
  }

  isActive(): boolean {
    return this.active;
  }

  private cancelPending(): void {
    if (this.rafHandle !== null) {
      this.cancelRaf(this.rafHandle);
      this.rafHandle = null;
    }
    if (this.vfcHandle !== null && this.vfcElement) {
      this.vfcElement.cancelVideoFrameCallback?.(this.vfcHandle);
      this.vfcHandle = null;
      this.vfcElement = null;
    }
  }

  private tick = (): void => {
    this.rafHandle = null;
    this.vfcHandle = null;
    this.vfcElement = null;

    if (!this.active) return;
    if (!this.shouldRun()) {
      this.active = false;
      return;
    }

    this.onTick();

    if (!this.active || !this.shouldRun()) {
      this.active = false;
      return;
    }

    const leader = this.getLeader();
    if (leader && !leader.paused && typeof leader.requestVideoFrameCallback === "function") {
      this.vfcElement = leader;
      this.vfcHandle = leader.requestVideoFrameCallback(() => this.tick());
    } else {
      this.rafHandle = this.requestRaf(() => this.tick());
    }
  };
}
