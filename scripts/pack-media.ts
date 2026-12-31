#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_MP4_BYTES = 8 * 1024 * 1024;
export const MP4_CRF_LADDER = ["19", "22", "24", "26", "28"] as const;

interface VideoDimensions {
  width: number;
  height: number;
}

function run(cmd: string, args: string[]): void {
  execFileSync(cmd, args, { stdio: "inherit" });
}

function hasCommand(cmd: string): boolean {
  try {
    execFileSync(cmd, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function usage(): void {
  console.log(`Usage:
  npm run pack-media -- single <input.mp4> <out-prefix> [--fps 30|60]
  npm run pack-media -- pair <before.mp4> <after.mp4> <out-prefix> [--fps 30|60]
  npm run pack-media -- ladder <vanilla.mp4> <before.mp4> <after.mp4> <out-prefix> [--fps 30|60]
  npm run pack-media -- still <input.png|webp> <output.webp>

Outputs >=1280px H.264 (-preset slow +faststart <=8.0MB, engine AAC 128k or silent -an),
high-efficiency WebP posters (-compression_level 6 / -m 6), and lossless WebP stills/crops (-z 9 / -compression_level 6).`);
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

export function buildMp4EncodeArgs(opts: {
  input: string;
  output: string;
  vf: string;
  fps: number;
  crf: string;
  audioCodec: string | null;
}): string[] {
  const audioArgs =
    opts.audioCodec !== null
      ? opts.audioCodec === "aac"
        ? ["-map", "0:v:0", "-map", "0:a:0", "-c:a", "copy"]
        : ["-map", "0:v:0", "-map", "0:a:0", "-c:a", "aac", "-b:a", "128k", "-ac", "2"]
      : ["-map", "0:v:0", "-an"];

  return [
    "-y",
    "-i",
    opts.input,
    "-vf",
    opts.vf,
    "-r",
    String(opts.fps),
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    opts.crf,
    "-pix_fmt",
    "yuv420p",
    ...audioArgs,
    "-movflags",
    "+faststart",
    opts.output,
  ];
}

export function buildPosterEncodeArgs(inputMp4: string, outputWebp: string): string[] {
  return [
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
    "-compression_level",
    "6",
    outputWebp,
  ];
}

export function buildLosslessStillArgs(
  input: string,
  outputWebp: string,
  useCwebp: boolean,
): { cmd: string; args: string[] } {
  if (useCwebp) {
    return {
      cmd: "cwebp",
      args: ["-quiet", "-lossless", "-z", "9", input, "-o", outputWebp],
    };
  }
  return {
    cmd: "ffmpeg",
    args: [
      "-y",
      "-i",
      input,
      "-frames:v",
      "1",
      "-c:v",
      "libwebp",
      "-lossless",
      "1",
      "-compression_level",
      "6",
      outputWebp,
    ],
  };
}

function encodeMp4(input: string, output: string, fps = 30): void {
  mkdirSync(dirname(output), { recursive: true });
  const { width, height } = probeVideoSize(input);
  const vf =
    width < 1280
      ? "scale=1280:-2:flags=lanczos,format=yuv420p"
      : width % 2 !== 0 || height % 2 !== 0
        ? "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p"
        : "format=yuv420p";
  const audioCodec = probeAudioCodec(input);
  const keepAudio = audioCodec !== null;

  for (const crf of MP4_CRF_LADDER) {
    const tmp = `${output}.tmp.mp4`;
    run("ffmpeg", buildMp4EncodeArgs({ input, output: tmp, vf, fps, crf, audioCodec }));
    if (statSync(tmp).size <= MAX_MP4_BYTES || crf === MP4_CRF_LADDER[MP4_CRF_LADDER.length - 1]) {
      renameSync(tmp, output);
      console.log(
        `Encoded ${basename(output)}: ${Math.round(statSync(output).size / 1024)} KB (crf ${crf}, preset slow, audio=${keepAudio ? "engine" : "silent"})`,
      );
      return;
    }
    rmSync(tmp, { force: true });
  }
}

function encodePoster(inputMp4: string, outputWebp: string): void {
  mkdirSync(dirname(outputWebp), { recursive: true });
  run("ffmpeg", buildPosterEncodeArgs(inputMp4, outputWebp));
  console.log(`Encoded ${basename(outputWebp)}: ${Math.round(statSync(outputWebp).size / 1024)} KB`);
}

function encodeLosslessStill(input: string, outputWebp: string): void {
  mkdirSync(dirname(outputWebp), { recursive: true });
  const spec = buildLosslessStillArgs(input, outputWebp, hasCommand("cwebp"));
  run(spec.cmd, spec.args);
  console.log(
    `Encoded lossless ${basename(outputWebp)}: ${Math.round(statSync(outputWebp).size / 1024)} KB (${spec.cmd})`,
  );
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const [, , cmd, ...rest] = process.argv;
  if (!cmd || cmd === "--help" || cmd === "-h") {
    usage();
    process.exit(0);
  }

  const fpsIdx = rest.indexOf("--fps");
  const fps = fpsIdx >= 0 ? Number(rest[fpsIdx + 1] ?? 30) : 30;

  if (cmd === "single" && rest.length >= 2) {
    const input = resolve(rest[0]!);
    const prefix = resolve(rest[1]!);
    if (!existsSync(input)) throw new Error(`Missing input: ${input}`);
    encodeMp4(input, `${prefix}.mp4`, fps);
    encodePoster(`${prefix}.mp4`, `${prefix}-poster.webp`);
  } else if (cmd === "pair" && rest.length >= 3) {
    const beforeIn = resolve(rest[0]!);
    const afterIn = resolve(rest[1]!);
    const prefix = resolve(rest[2]!);
    encodeMp4(beforeIn, `${prefix}-before.mp4`, fps);
    encodeMp4(afterIn, `${prefix}-after.mp4`, fps);
    encodePoster(`${prefix}-after.mp4`, `${prefix}-poster.webp`);
  } else if (cmd === "ladder" && rest.length >= 4) {
    const vanillaIn = resolve(rest[0]!);
    const beforeIn = resolve(rest[1]!);
    const afterIn = resolve(rest[2]!);
    const prefix = resolve(rest[3]!);
    encodeMp4(vanillaIn, `${prefix}-vanilla.mp4`, fps);
    encodeMp4(beforeIn, `${prefix}-before.mp4`, fps);
    encodeMp4(afterIn, `${prefix}-after.mp4`, fps);
    encodePoster(`${prefix}-after.mp4`, `${prefix}-poster.webp`);
  } else if (cmd === "still" && rest.length >= 2) {
    const input = resolve(rest[0]!);
    const output = resolve(rest[1]!);
    if (!existsSync(input)) throw new Error(`Missing input: ${input}`);
    encodeLosslessStill(input, output);
  } else {
    usage();
    process.exit(1);
  }
}
