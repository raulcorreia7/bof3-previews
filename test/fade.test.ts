import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { build } from "vite";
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

test("Fade uploads two cross-origin stills and draws a linear-light midpoint in WebGL2", async (t) => {
  const chrome = process.env.CHROMIUM_BIN ?? [
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].find(path => existsSync(path));
  if (!chrome) return t.skip("Set CHROMIUM_BIN to run the browser check");

  async function serve(handler: RequestListener) {
    const server = createServer(handler);
    await new Promise<void>(ready => server.listen(0, "127.0.0.1", ready));
    t.after(() => { server.close(); });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    return "http://127.0.0.1:" + address.port;
  }

  const origins: (string | undefined)[] = [];
  const media = await serve((req, res) => {
    origins.push(req.headers.origin);
    res.writeHead(200, { "Content-Type": "image/svg+xml", "Access-Control-Allow-Origin": "*" });
    const fill = req.url === "/before" ? "red" : "blue";
    res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="${fill}"/></svg>`);
  });
  const entry = `
    import { mount } from "svelte";
    import FadeStage from "$lib/components/studio/FadeStage.svelte";
    window.onerror = message => document.title = message;
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawArrays;
    gl.drawArrays = function(...args) {
      draw.apply(this, args);
      const pixel = new Uint8Array(4);
      this.readPixels(0, 0, 1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
      document.title = pixel.join(",");
    };
    mount(FadeStage, { target: document.body, props: {
      stills: [undefined, "${media}/before", "${media}/after"], labels: ["", "Before", "After"],
      title: "Fade", fadeAlgo: "optical", fadePos: 0.5, crispActive: false, onload() {}, onFadeChange() {}
    } });
  `;
  const result = await build({
    configFile: false, logLevel: "error", publicDir: false,
    resolve: { alias: { $lib: resolve("src/lib") } },
    plugins: [svelte(), {
      name: "fade-test",
      resolveId: id => id === "test-fade" ? id : null,
      load: id => id === "test-fade" ? entry : null,
    }],
    build: { write: false, rollupOptions: { input: "test-fade" } },
  });
  assert.ok(!Array.isArray(result) && "output" in result);
  const chunk = result.output[0];
  const app = await serve((_, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><body><script type="module">${chunk.code}</script>`);
  });
  const profile = mkdtempSync(resolve(tmpdir(), "fade-"));
  t.after(() => rmSync(profile, { recursive: true, force: true }));
  const { stdout } = await promisify(execFile)(chrome, [
    ...(process.env.GITHUB_ACTIONS ? ["--no-sandbox"] : []),
    "--headless=new", "--mute-audio", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
    "--user-data-dir=" + profile, "--dump-dom", "--virtual-time-budget=5000", app,
  ], { timeout: 30000 });
  assert.match(stdout.match(/<title>(.*?)<\/title>/)?.[1] ?? "No draw", /^18[78],0,18[78],255$/);
  assert.deepEqual(origins, [app, app]);
});
