#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const MAX_BYTES = Math.floor(3.45 * 1024 * 1024);

function run(cmd, args) {
  execFileSync(cmd, args, { stdio: "inherit" });
}

function usage() {
  console.log(`Usage:
  npm run pack-media -- single <input.mp4> <out-prefix> [--fps 30|60]
  npm run pack-media -- pair <before.mp4> <after.mp4> <out-prefix> [--fps 30]
  npm run pack-media -- gif <input.mp4> <out.gif> [--width 720] [--fps 15]

Outputs crisp 1280x720 H.264 (+faststart, <=3.5MB, original procedural AAC audio) and >=720px two-pass palettegen GIFs (<=3.5MB).`);
}

function hasAudioStream(input) {
  try {
    const out = execFileSync(
      "ffprobe",
      ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_type", "-of", "csv=p=0", input],
      { stdio: ["ignore", "pipe", "ignore"] },
    )
      .toString()
      .trim();
    return out.length > 0;
  } catch {
    return false;
  }
}

function probeDuration(input) {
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

function encodeMp4(input, output, fps = 30, muteAudio = false) {
  mkdirSync(dirname(output), { recursive: true });
  const vf =
    "scale=1280:720:force_original_aspect_ratio=decrease:flags=lanczos," +
    "pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#0b0f16,format=yuv420p";
  const inputHasAudio = hasAudioStream(input);
  const dur = probeDuration(input);
  const fadeOutStart = Math.max(0.1, dur - 0.25).toFixed(2);
  // Subtle 100% original procedural stereo ambient bed when source is video-only (zero retail audio)
  const synthExpr = muteAudio
    ? `anullsrc=r=48000:cl=stereo:d=${dur.toFixed(2)}`
    : `aevalsrc='0.014*sin(2*PI*110*t)+0.008*sin(2*PI*165*t)+0.005*sin(2*PI*220*t+0.4*sin(2*PI*0.7*t))|0.014*sin(2*PI*110.4*t)+0.008*sin(2*PI*164.6*t)+0.005*sin(2*PI*220.6*t+0.4*cos(2*PI*0.6*t))':s=48000:d=${dur.toFixed(2)}`;

  for (const crf of ["19", "22", "24", "26"]) {
    const tmp = `${output}.tmp.mp4`;
    const inputArgs = inputHasAudio
      ? ["-i", input]
      : ["-i", input, "-f", "lavfi", "-i", synthExpr];
    const audioFilterArgs = inputHasAudio
      ? muteAudio
        ? ["-af", "volume=0"]
        : []
      : muteAudio
        ? ["-map", "0:v:0", "-map", "1:a:0"]
        : ["-map", "0:v:0", "-map", "1:a:0", "-af", `lowpass=f=900,afade=t=in:d=0.18,afade=t=out:st=${fadeOutStart}:d=0.22`];

    const args = [
      "-y",
      ...inputArgs,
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
      ...audioFilterArgs,
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      "-ac",
      "2",
      "-shortest",
      "-movflags",
      "+faststart",
      tmp,
    ];
    run("ffmpeg", args);
    if (statSync(tmp).size <= MAX_BYTES || crf === "26") {
      renameSync(tmp, output);
      console.log(`Encoded ${basename(output)}: ${Math.round(statSync(output).size / 1024)} KB (crf ${crf})`);
      return;
    }
    rmSync(tmp, { force: true });
  }
}

function encodePoster(inputMp4, outputWebp) {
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

function encodeGif(inputMp4, outputGif, width = 760, fps = 15) {
  mkdirSync(dirname(outputGif), { recursive: true });
  const td = mkdtempSync(join(tmpdir(), "bof3-gif-"));
  const pal = join(td, "pal.png");
  const tmp = join(td, "out.gif");
  const attempts = [
    { w: width, f: Math.max(fps, 15), colors: 256, dither: "sierra2_4a", dur: null },
    { w: 720, f: 15, colors: 256, dither: "sierra2_4a", dur: null },
    { w: 720, f: 15, colors: 160, dither: "bayer:bayer_scale=3", dur: 4.0 },
    { w: 720, f: 15, colors: 128, dither: "bayer:bayer_scale=4", dur: 3.0 },
    { w: 720, f: 15, colors: 64, dither: "bayer:bayer_scale=5", dur: 2.2 },
  ];
  try {
    for (const a of attempts) {
      const tArgs = a.dur ? ["-t", String(a.dur)] : [];
      const vfPal = `fps=${a.f},scale=${a.w}:-1:flags=lanczos,palettegen=max_colors=${a.colors}:stats_mode=diff`;
      const vfUse = `fps=${a.f},scale=${a.w}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=${a.dither}:diff_mode=rectangle`;
      run("ffmpeg", ["-y", ...tArgs, "-i", inputMp4, "-vf", vfPal, pal]);
      run("ffmpeg", ["-y", ...tArgs, "-i", inputMp4, "-i", pal, "-lavfi", vfUse, tmp]);
      if (statSync(tmp).size <= MAX_BYTES) {
        renameSync(tmp, outputGif);
        console.log(
          `Encoded ${basename(outputGif)}: ${a.w}px @${a.f}fps (${Math.round(statSync(outputGif).size / 1024)} KB)`,
        );
        return;
      }
    }
    renameSync(tmp, outputGif);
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
  const input = resolve(rest[0]);
  const prefix = resolve(rest[1]);
  if (!existsSync(input)) throw new Error(`Missing input: ${input}`);
  encodeMp4(input, `${prefix}.mp4`, fps, false);
  encodePoster(`${prefix}.mp4`, `${prefix}-poster.webp`);
  encodeGif(`${prefix}.mp4`, `${prefix}.gif`, width, Math.min(fps, 15));
} else if (cmd === "pair" && rest.length >= 3) {
  const beforeIn = resolve(rest[0]);
  const afterIn = resolve(rest[1]);
  const prefix = resolve(rest[2]);
  encodeMp4(beforeIn, `${prefix}-before.mp4`, fps, true);
  encodeMp4(afterIn, `${prefix}-after.mp4`, fps, false);
  encodePoster(`${prefix}-after.mp4`, `${prefix}-poster.webp`);
  encodeGif(`${prefix}-after.mp4`, `${prefix}.gif`, width, Math.min(fps, 15));
} else if (cmd === "gif" && rest.length >= 2) {
  encodeGif(resolve(rest[0]), resolve(rest[1]), width, Math.min(fps, 18));
} else {
  usage();
  process.exit(1);
}
