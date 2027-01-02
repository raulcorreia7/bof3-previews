import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cyclePosition, cycleTime, dissolveMs, dwellMs, labToLms, lmsToLab, lmsToRgb, rgbToLms, srgb,
} from "../src/lib/fade.ts";

function transform(matrix: number[], color: number[]) {
  return [0, 3, 6].map((row) =>
    color.reduce((sum, channel, i) => sum + channel * matrix[row + i]!, 0));
}

test("IEC sRGB and OKLab round trip across both transfer branches and gamut corners", () => {
  const { slope, gamma, offset, encoded, linear } = srgb;
  const decode = (v: number) => v <= encoded ? v / slope : ((v + offset) / (1 + offset)) ** gamma;
  const encode = (v: number) => v <= linear ? v * slope : (1 + offset) * v ** (1 / gamma) - offset;
  assert.equal(Math.round(encode(0.5) * 255), 188);
  for (let i = 0; i <= 255; i++) {
    assert.ok(Math.abs(encode(decode(i / 255)) - i / 255) < 1e-12);
  }
  for (const color of [[1,0,0], [0,1,0], [0,0,1], [1,1,1], [0,0,0], [0.04,0.5,0.95]]) {
    const lab = transform(lmsToLab, transform(rgbToLms, color.map(decode)).map(Math.cbrt));
    const result = transform(lmsToRgb, transform(labToLms, lab).map(v => v ** 3)).map(encode);
    color.forEach((v, i) => assert.ok(Math.abs(result[i]! - v) < 1e-4));
  }
});

test("dwell and quintic dissolve hold each endpoint, resume and loop", () => {
  for (const last of [1, 2]) {
    const end = cycleTime(last) + dwellMs;
    for (let ms = 1; ms < end; ms++) {
      assert.ok(cyclePosition(ms, last) >= cyclePosition(ms - 1, last));
    }
    for (let i = 0; i < last; i++) {
      const start = cycleTime(i) + dwellMs;
      assert.equal(cyclePosition(start, last), i);
      assert.equal(cyclePosition(start + dissolveMs / 2, last), i + 0.5);
      assert.ok(cyclePosition(start + 1, last) - i < 1e-8);
      assert.ok(i + 1 - cyclePosition(start + dissolveMs - 1, last) < 1e-8);
      assert.ok(Math.abs(cyclePosition(cycleTime(i + 0.37), last) - i - 0.37) < 1e-6);
    }
    assert.equal(cyclePosition(end - 1, last), last);
    assert.equal(cyclePosition(end, last), 0);
  }
});
