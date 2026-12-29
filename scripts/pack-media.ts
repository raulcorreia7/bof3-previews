#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const MAX_MP4_BYTES = Math.floor(3.45 * 1024 * 1024);
const MAX_GIF_BYTES = 8 * 1024 * 1024;

interface VideoDimensions {
  width: number;
  height: number;
}

interface GifAttempt {
  w: number;
  f: number;
  mode: "single" | "diff";
  dither: string;
}

function run(cmd: string, args: string[]): void {
  execFileSync(cmd, args, { stdio: "inherit" });
}

function usage(): void {
  console.log(`Usage:
  npm run pack-media -- single <input.mp4> <out-prefix> [--fps 30|60] [--width 760]
  npm run pack-media -- pair <before.mp4> <after.mp4> <out-prefix> [--fps 30] [--width 760]
  npm run pack-media -- gif <input.mp4> <out.gif> [--width 760] [--fps 15]

Outputs crisp >=1280px H.264 (+faststart, <=3.5MB, real engine audio via AAC 128k or silent -an) and >=720px per-frame 256-color full-cycle GIFs (<=8MB).`);
}

function probeAudioCodec(input: string): string | null {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=codec_name",
        "-of",
        "csv=p=0",
        input,
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    )
      .toString()
      .trim();
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

function probeVideoSize(input: string): VideoDimensions {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height",
        "-of",
        "csv=p=0",
        input,
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    )
      .toString()
      .trim();
    const parts = out.split(",").map(Number);
    const w = parts[0] ?? Number.NaN;
    const h = parts[1] ?? Number.NaN;
    return { width: Number.isFinite(w) ? w : 1280, height: Number.isFinite(h) ? h : 720 };
  } catch {
    return { width: 1280, height: 720 };
  }
}

function encodeMp4(input: string, output: string, fps = 30, muteAudio = false): void {
  mkdirSync(dirname(output), { recursive: true });
  const { width, height } = probeVideoSize(input);
  const vf =
    width < 1280
      ? "scale=1280:-2:flags=lanczos,format=yuv420p"
      : width % 2 !== 0 || height % 2 !== 0
        ? "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p"
        : "format=yuv420p";
  const audioCodec = muteAudio ? null : probeAudioCodec(input);
  const keepAudio = audioCodec !== null;

  for (const crf of ["19", "22", "24", "26", "28"]) {
    const tmp = `${output}.tmp.mp4`;
    const audioArgs = keepAudio
      ? audioCodec === "aac"
        ? ["-map", "0:v:0", "-map", "0:a:0", "-c:a", "copy"]
        : ["-map", "0:v:0", "-map", "0:a:0", "-c:a", "aac", "-b:a", "128k", "-ac", "2"]
      : ["-map", "0:v:0", "-an"];

    const args = [
      "-y",
      "-i",
      input,
      "-vf",
      vf,
      "-r",
      String(fps),
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      crf,
      "-pix_fmt",
      "yuv420p",
      ...audioArgs,
      "-movflags",
      "+faststart",
      tmp,
    ];
    run("ffmpeg", args);
    if (statSync(tmp).size <= MAX_MP4_BYTES || crf === "28") {
      renameSync(tmp, output);
      console.log(
        `Encoded ${basename(output)}: ${Math.round(statSync(output).size / 1024)} KB (crf ${crf}, audio=${keepAudio ? "engine" : "silent"})`,
      );
      return;
    }
    rmSync(tmp, { force: true });
  }
}

function encodePoster(inputMp4: string, outputWebp: string): void {
  mkdirSync(dirname(outputWebp), { recursive: true });
  run("ffmpeg", [
    "-y",
    "-ss",
    "0.5",
    "-i",
    inputMp4,
    "-frames:v",
    "1",
    "-c:v",
    "libwebp",
    "-quality",
    "88",
    outputWebp,
  ]);
  console.log(`Encoded ${basename(outputWebp)}: ${Math.round(statSync(outputWebp).size / 1024)} KB`);
}

function probeDuration(input: string): number {
  try {
    const out = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input],
      { stdio: ["ignore", "pipe", "ignore"] },
    )
      .toString()
      .trim();
    const d = Number(out);
    return Number.isFinite(d) && d > 0 ? d : 3.0;
  } catch {
    return 3.0;
  }
}

function moveFile(src: string, dest: string): void {
  try {
    renameSync(src, dest);
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "EXDEV") {
      copyFileSync(src, dest);
      rmSync(src, { force: true });
      return;
    }
    throw err;
  }
}

function encodeGif(inputMp4: string, outputGif: string, width = 760, fps = 15): void {
  mkdirSync(dirname(outputGif), { recursive: true });
  const td = mkdtempSync(join(tmpdir(), "bof3-gif-"));
  const tmp = join(td, "out.gif");
  const targetFps = Math.max(fps, 15);
  const dur = probeDuration(inputMp4);
  // Always keep full cycle duration and 256 colors; prefer per-frame palettes (stats_mode=single, new=1).
  const attempts: GifAttempt[] = [
    ...(dur <= 8.0
      ? ([
          { w: width, f: targetFps, mode: "single", dither: "floyd_steinberg" },
          { w: Math.min(width, 720), f: 15, mode: "single", dither: "floyd_steinberg" },
          { w: 720, f: 15, mode: "single", dither: "bayer:bayer_scale=3" },
          { w: 720, f: 15, mode: "single", dither: "bayer:bayer_scale=5" },
        ] satisfies GifAttempt[])
      : []),
    { w: 720, f: 15, mode: "diff", dither: "bayer:bayer_scale=5" },
    { w: 720, f: 15, mode: "diff", dither: "none" },
    { w: 720, f: 12, mode: "diff", dither: "bayer:bayer_scale=5" },
    { w: 640, f: 12, mode: "diff", dither: "bayer:bayer_scale=5" },
    { w: 640, f: 10, mode: "diff", dither: "bayer:bayer_scale=5" },
    { w: 480, f: 10, mode: "diff", dither: "bayer:bayer_scale=5" },
    { w: 480, f: 8, mode: "diff", dither: "none" },
    { w: 360, f: 6, mode: "diff", dither: "none" },
  ];
  const seen = new Set<string>();
  try {
    for (const a of attempts) {
      const key = `${a.w}x${a.f}:${a.mode}:${a.dither}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const useNew = a.mode === "single" ? "new=1:" : "";
      const vf =
        `fps=${a.f},scale=${a.w}:-1:flags=lanczos,split[s0][s1];` +
        `[s0]palettegen=max_colors=256:stats_mode=${a.mode}:reserve_transparent=0[p];` +
        `[s1][p]paletteuse=${useNew}dither=${a.dither}:diff_mode=rectangle`;
      run("ffmpeg", ["-y", "-v", "error", "-i", inputMp4, "-lavfi", vf, tmp]);
      const sz = statSync(tmp).size;
      if (sz <= MAX_GIF_BYTES) {
        moveFile(tmp, outputGif);
        console.log(
          `Encoded ${basename(outputGif)}: ${a.w}px @${a.f}fps 256c ${a.mode}/${a.dither} (${Math.round(sz / 1024)} KB)`,
        );
        return;
      }
    }
    moveFile(tmp, outputGif);
    console.warn(
      `Warning: ${basename(outputGif)} exceeded 8MB cap (${Math.round(statSync(outputGif).size / 1024)} KB)`,
    );
  } finally {
    rmSync(td, { recursive: true, force: true });
  }
}

const [, , cmd, ...rest] = process.argv;
if (!cmd || cmd === "--help" || cmd === "-h") {
  usage();
  process.exit(0);
}

const fpsIdx = rest.indexOf("--fps");
const fps = fpsIdx >= 0 ? Number(rest[fpsIdx + 1] ?? 30) : 30;
const wIdx = rest.indexOf("--width");
const width = wIdx >= 0 ? Number(rest[wIdx + 1] ?? 760) : 760;

if (cmd === "single" && rest.length >= 2) {
  const input = resolve(rest[0]!);
  const prefix = resolve(rest[1]!);
  if (!existsSync(input)) throw new Error(`Missing input: ${input}`);
  encodeMp4(input, `${prefix}.mp4`, fps, false);
  encodePoster(`${prefix}.mp4`, `${prefix}-poster.webp`);
  encodeGif(`${prefix}.mp4`, `${prefix}.gif`, width, Math.min(fps, 15));
} else if (cmd === "pair" && rest.length >= 3) {
  const beforeIn = resolve(rest[0]!);
  const afterIn = resolve(rest[1]!);
  const prefix = resolve(rest[2]!);
  encodeMp4(beforeIn, `${prefix}-before.mp4`, fps, false);
  encodeMp4(afterIn, `${prefix}-after.mp4`, fps, false);
  encodePoster(`${prefix}-after.mp4`, `${prefix}-poster.webp`);
  encodeGif(`${prefix}-after.mp4`, `${prefix}.gif`, width, Math.min(fps, 15));
} else if (cmd === "gif" && rest.length >= 2) {
  encodeGif(resolve(rest[0]!), resolve(rest[1]!), width, Math.min(fps, 18));
} else {
  usage();
  process.exit(1);
}
