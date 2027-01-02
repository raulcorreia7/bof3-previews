/**
 * Live headless Chromium end-to-end verifier for BOF3 Studio.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:4173 node e2e/verify.ts
 *   BASE_URL=http://127.0.0.1:8765 E2E_SERVER_MODE=1 node e2e/verify.ts
 *
 * Environment variables:
 *   BASE_URL        Target origin to verify (default: http://127.0.0.1:4173)
 *   E2E_SERVER_MODE Set to "1" when verifying against a live Studio Server
 *                   (enforces zero /api/v1/* 404s across every route).
 *   CHROMIUM_BIN    Path to Chromium/Chrome executable (default: /usr/sbin/chromium)
 *   PLAYWRIGHT_CORE Path to playwright-core ESM entry (default: "playwright-core")
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:4173").replace(/\/+$/, "");
const SERVER_MODE = process.env.E2E_SERVER_MODE === "1";
const CHROMIUM_BIN = process.env.CHROMIUM_BIN ?? "/usr/sbin/chromium";
const PLAYWRIGHT_CORE = process.env.PLAYWRIGHT_CORE ?? "playwright-core";

interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

const results: CheckResult[] = [];
function record(name: string, pass: boolean, detail: string): void {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} [${name}] ${detail}`);
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { width, height };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

async function loadPlaywright(): Promise<{ chromium: { launch: (opts: Record<string, unknown>) => Promise<unknown> } }> {
  const spec =
    PLAYWRIGHT_CORE.startsWith("/") || PLAYWRIGHT_CORE.startsWith(".")
      ? pathToFileURL(path.resolve(PLAYWRIGHT_CORE)).href
      : PLAYWRIGHT_CORE;
  return (await import(spec)) as { chromium: { launch: (opts: Record<string, unknown>) => Promise<unknown> } };
}

async function checkCrawlerRoute(routePath: string): Promise<void> {
  const url = `${BASE_URL}${routePath}`;
  const res = await fetch(url);
  if (!res.ok) {
    record(`crawler:${routePath}`, false, `HTTP ${res.status}`);
    return;
  }
  const html = await res.text();
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const canonicals = [...html.matchAll(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/gi)].map(
    (m) => m[1]!,
  );
  const ogTitles = [...html.matchAll(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/gi)].map(
    (m) => m[1]!,
  );
  const ogImages = [...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)].map(
    (m) => m[1]!,
  );

  const issues: string[] = [];
  if (!titleMatch?.[1]) issues.push("missing <title>");
  if (canonicals.length !== 1) issues.push(`expected 1 canonical, got ${canonicals.length}`);
  if (ogTitles.length !== 1) issues.push(`expected 1 og:title, got ${ogTitles.length}`);
  if (ogImages.length !== 1) issues.push(`expected 1 og:image, got ${ogImages.length}`);

  if (routePath !== "/") {
    const unrewritten = [...html.matchAll(/(?:src|href)=["'](\.\/assets\/[^"']+)["']/gi)].map((m) => m[1]!);
    if (unrewritten.length > 0) {
      issues.push(`unrewritten ./assets/ refs: ${unrewritten.join(", ")}`);
    }
  }

  let ogInfo = "no og:image";
  const ogImage = ogImages[ogImages.length - 1];
  if (ogImage) {
    const relPath = ogImage.replace(/^https?:\/\/[^/]+(?:\/bof3-previews)?/, "");
    const localUrl = `${BASE_URL}${relPath.startsWith("/") ? relPath : `/${relPath}`}`;
    const imgRes = await fetch(localUrl);
    if (!imgRes.ok) {
      issues.push(`OG cover ${localUrl} returned HTTP ${imgRes.status}`);
    } else {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const dims = parseWebpDimensions(buf);
      if (!dims || dims.width !== 1200 || dims.height !== 630) {
        issues.push(`OG cover expected 1200x630 WebP, got ${dims ? `${dims.width}x${dims.height}` : "invalid"}`);
      } else {
        ogInfo = `1200x630 WebP (${buf.length} B)`;
      }
    }
  }

  record(
    `crawler:${routePath}`,
    issues.length === 0,
    issues.length === 0 ? `title="${titleMatch?.[1]}", ${ogInfo}` : issues.join("; "),
  );
}

type StudioHealth = { studio: boolean; default_engine: string | null; disc: boolean; slices: boolean };

async function checkStudioUnload(page: import("playwright-core").Page, health: StudioHealth): Promise<void> {
  if (health.default_engine !== "openbof3" || health.disc || health.slices) return;
  const live = page.getByRole("region", { name: "Live engine" });
  const loaded = live.getByText(/^State loaded/);
  const unloaded = live.getByText("State unloaded", { exact: true });
  const replay = live.getByRole("button", { name: /^Replay/ });
  const unload = live.getByRole("button", { name: "Unload" });
  await loaded.waitFor();
  for (const phase of ["pending", "completed"]) {
    if (phase === "pending") {
      // Both clicks must precede the iframe's asynchronous preview reply.
      await live.evaluate(region => {
        const buttons = Array.from(region.querySelectorAll("button"));
        const run = buttons.find(button => button.textContent.trim().startsWith("Replay"));
        const stop = buttons.find(button => button.textContent.trim() === "Unload");
        if (!run || !stop) throw new Error("Missing replay controls");
        run.click();
        stop.click();
      });
    } else {
      await replay.click();
      await live.locator("output").filter({ hasText: "Paused at tick" }).waitFor();
      await unload.click();
    }
    await unloaded.waitFor({ timeout: 5000 });
    await page.evaluate(() => new Promise<number>(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const stopped = await unloaded.isVisible() && await replay.isEnabled() && (await live.locator("output").count()) === 0;
    await live.getByRole("button", { name: "Reload Scene" }).click();
    await loaded.waitFor();
    record(`server:unload-${phase}`, stopped, "stays unloaded until Reload Scene");
  }
}

async function checkNativeControls(page: import("playwright-core").Page): Promise<void> {
  const { binary_ws } = await (await fetch(`${BASE_URL}/api/v1/capabilities`)).json();
  const pad = page.getByRole("button", { name: /^Pad / });
  const gpu = page.getByRole("button", { name: "GPU", exact: true });
  if (!binary_ws) {
    const frame = page.getByRole("img", { name: "Read-only engine frame" });
    record("desktop:studio-read-only", await frame.isVisible() && !await pad.count() && !await gpu.count(), "no native controls");
    return;
  }
  await page.getByText("Live preview", { exact: true }).waitFor();
  const original = page.viewportSize();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const settings = page.locator("summary").filter({ hasText: "Preview settings" });
    await settings.click();
    await pad.click();
    const confirm = await page.getByRole("button", { name: "Confirm", exact: true }).boundingBox();
    const step = await page.getByTitle("Step 1 Frame", { exact: true }).boundingBox();
    const replay = await page.getByTitle(/^Replay .* frames over WS$/).boundingBox();
    const fits = confirm && step && replay && confirm.y + confirm.height <= 844 && confirm.width >= 44 &&
      confirm.height >= 44 && step.y === replay.y && confirm.x + confirm.width <= width;
    record(`mobile:studio-native-${width}`, Boolean(fits) && await gpu.isEnabled(), "touch controls fit beside the D-pad");
    await pad.click();
    await settings.click();
  }
  if (original) await page.setViewportSize(original);
}

async function checkStudioRoutes(
  page: import("playwright-core").Page,
  resetErrors: () => void,
  assertClean: (label: string) => Promise<void>,
): Promise<void> {
  const health = SERVER_MODE ? await (await fetch(`${BASE_URL}/api/v1/health`)).json() as StudioHealth : null;
  for (const route of ["/studio/", "/studio/engine/", "/play/"]) {
    resetErrors();
    const editorStatus = route === "/studio/engine/" && health?.studio
      ? page.waitForResponse(`${BASE_URL}/api/v1/studio/engine/status`, { timeout: 10000 }).catch(() => null)
      : null;
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    await page.waitForSelector("header", { timeout: 10000 });
    if (editorStatus) {
      const response = await editorStatus;
      const status = response?.ok() ? await response.json() : null;
      record("desktop:studio-engine-status", Number.isInteger(status?.metrics?.frame_index), status?.backend ?? "no editor response");
      if (status?.backend === "dynamic_ffi") await checkNativeControls(page);
    }
    await assertClean(`desktop:${route}`);
  }
  if (health) await checkStudioUnload(page, health);
}

async function checkServerOverrides(page: import("playwright-core").Page) {
  const storedKey = "bof3-previews-inputs-v1";
  const staleServer = "http://127.0.0.1:8765/stale";
  await page.addInitScript(({ key, url }) => {
    localStorage.setItem(key, JSON.stringify({ studioServerUrl: url }));
  }, { key: storedKey, url: staleServer });
  const probes: string[] = [];
  page.on("request", (request: { url(): string }) => {
    if (request.url().endsWith("/api/v1/health")) probes.push(request.url());
  });
  await page.route(`${staleServer}/api/v1/health`, (route: { abort(): Promise<void> }) => route.abort());
  await page.goto(`${BASE_URL}/?studio=/explicit`, { waitUntil: "networkidle" });
  const savedServer = () => page.evaluate((key: string) => localStorage.getItem(key), storedKey);
  record(
    "desktop:explicit-studio-server",
    probes.join() === `${BASE_URL}/explicit/api/v1/health` && JSON.parse((await savedServer()) ?? "null")?.studioServerUrl === staleServer,
    probes.join(),
  );
  probes.length = 0;
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  record(
    "desktop:stale-studio-server",
    probes.join() === `${staleServer}/api/v1/health,${BASE_URL}/api/v1/health` && !(await savedServer()),
    probes.join(),
  );
  const fileGuard = await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.setData("text/plain", "ordinary text");
    const dispatch = (type: string) =>
      document.body.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    const textAllowed = dispatch("dragover") && dispatch("drop");
    transfer.items.add(new File(["test"], "test.bin"));
    return textAllowed && !dispatch("dragover") && !dispatch("drop");
  });
  record("desktop:file-drop-guard", fileGuard, "outside Studio drop targets");
}

function observePage(page: import("playwright-core").Page) {
  const errors: string[] = [];
  const failed404: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${String(err)}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = String(msg.text());
    errors.push(text);
  });
  page.on("response", (res) => {
    if (res.status() === 404) {
      failed404.push(String(res.url()));
    }
  });

  const resetErrors = () => {
    errors.length = 0;
    failed404.length = 0;
  };

  const assertClean = async (label: string) => {
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    const issues: string[] = [];
    if (overflow.scrollW > overflow.clientW + 1) {
      issues.push(`horizontal overflow (${overflow.scrollW} > ${overflow.clientW})`);
    }
    if (errors.length > 0) issues.push(`console errors: ${errors.join(" | ")}`);
    if (failed404.length > 0) issues.push(`404s: ${failed404.join(", ")}`);
    record(
      label,
      issues.length === 0,
      issues.length === 0 ? `0 errors, 0 404s, width ${overflow.scrollW}/${overflow.clientW}` : issues.join("; "),
    );
  };
  return { errors, failed404, resetErrors, assertClean };
}

async function installLadderFixture(page: import("playwright-core").Page, includeStills: boolean): Promise<void> {
  await page.route("**/compare-index.json", async (route) => {
    const resp = await route.fetch();
    const body = await resp.json();
    const manifest = body.manifests?.["boss-shadows-fix"];
    if (manifest?.entries) {
      for (const entry of manifest.entries) {
        if (entry.before_video && entry.after_video && !entry.vanilla_video) {
          entry.vanilla_video = entry.before_video;
          entry.vanilla_poster = entry.poster;
          entry.vanilla_label = "Vanilla PS1";
        }
        if (includeStills && entry.before && entry.after && !entry.vanilla) {
          entry.vanilla = entry.before;
          entry.vanilla_label = "Vanilla PS1";
        }
      }
    }
    if (body.shorts?.shorts) {
      for (const sh of body.shorts.shorts) {
        if (sh.related_track === "boss-shadows-fix" && sh.before_video && sh.after_video) {
          sh.vanilla_video = sh.before_video;
          sh.vanilla_poster = sh.poster;
          sh.vanilla_label = "Vanilla PS1";
        }
      }
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}

async function checkSharePages(): Promise<void> {
  for (const route of [
    "/",
    "/p/boss-shadows-fix/",
    "/p/luminous-materials/",
    "/p/openbof3-stage3-zero-limits/",
    "/studio/",
    "/studio/engine/",
    "/play/",
  ]) {
    await checkCrawlerRoute(route);
  }

  if (SERVER_MODE) {
    const requiredOg = [
      "/og/index.webp",
      "/og/studio.webp",
      "/og/play.webp",
      "/og/rmlui-classic-skin.webp",
      "/og/openbof3-stage3-zero-limits.webp",
    ];
    const ogIssues: string[] = [];
    for (const ogPath of requiredOg) {
      const res = await fetch(`${BASE_URL}${ogPath}`);
      const ctype = res.headers.get("content-type") ?? "";
      if (res.status !== 200) {
        ogIssues.push(`${ogPath} HTTP ${res.status}`);
        continue;
      }
      if (!ctype.toLowerCase().includes("image/webp")) {
        ogIssues.push(`${ogPath} content-type "${ctype}" (expected image/webp)`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const dims = parseWebpDimensions(buf);
      if (buf.length === 0 || !dims || dims.width !== 1200 || dims.height !== 630) {
        ogIssues.push(
          `${ogPath} invalid WebP (${buf.length} B, dims=${dims ? `${dims.width}x${dims.height}` : "invalid"})`,
        );
      }
    }
    record(
      "server:og-covers",
      ogIssues.length === 0,
      ogIssues.length === 0 ? `${requiredOg.length}/${requiredOg.length} 1200x630 image/webp` : ogIssues.join("; "),
    );
  }
}

async function checkDesktopRoutes(desktopCtx: import("playwright-core").BrowserContext): Promise<void> {
  const shortsRes = await fetch(`${BASE_URL}/shorts/manifest.json`);
  let singleVideoTrack = "";
  let singleVideoShort = "";
  if (shortsRes.ok) {
    const shortsManifest = (await shortsRes.json()) as {
      shorts?: Array<{
        id: string;
        related_track?: string;
        video?: string;
        before_video?: string;
        after_video?: string;
      }>;
    };
    const single = (shortsManifest.shorts ?? []).find(
      (s) => s.video && !s.before_video && !s.after_video && s.related_track,
    );
    if (single?.related_track) {
      singleVideoTrack = single.related_track;
      singleVideoShort = single.id;
    }
  }

  const page = await desktopCtx.newPage();

  const { resetErrors, assertClean } = observePage(page);

  // Root route
  resetErrors();
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForSelector("header", { timeout: 10000 });
  await assertClean("desktop:root");

  // Nested /p/boss-shadows-fix/ with paired video progress dot + mode & rate switches
  resetErrors();
  await page.goto(`${BASE_URL}/p/boss-shadows-fix/`, { waitUntil: "networkidle" });
  await page.waitForSelector("header", { timeout: 10000 });
  await page.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });

  const crumbs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('nav[aria-label="breadcrumb" i] button')).map((el) =>
      (el.textContent ?? "").trim(),
    ),
  );
  record("desktop:breadcrumbs", crumbs.length >= 3, `${crumbs.length} crumbs: ${crumbs.join(" > ")}`);

  // Filmstrip scroll + keyboard 'j' step + ArrowRight/ArrowLeft navigation
  const filmstripInfo = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll("button")).filter((b) =>
      b.querySelector("img") && /overflow-x-auto/.test(b.parentElement?.className ?? ""),
    );
    const scroller = buttons[0]?.parentElement ?? null;
    return { count: buttons.length, hasScroller: Boolean(scroller) };
  });
  await page.keyboard.press("j");
  await page.waitForTimeout(250);
  record("desktop:filmstrip", filmstripInfo.count >= 2 && filmstripInfo.hasScroller, `${filmstripInfo.count} thumbs`);

  const filmstripBox = page.locator('[role="listbox"][aria-label="Track media gallery"]').first();
  const activeBeforeArrow = await page.evaluate(
    () => (document.querySelector('[data-active-thumb="true"]')?.textContent ?? "").trim(),
  );
  await filmstripBox.focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  const activeAfterRight = await page.evaluate(
    () => (document.querySelector('[data-active-thumb="true"]')?.textContent ?? "").trim(),
  );
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(200);
  const activeAfterLeft = await page.evaluate(
    () => (document.querySelector('[data-active-thumb="true"]')?.textContent ?? "").trim(),
  );
  const arrowsOk =
    Boolean(activeBeforeArrow) &&
    activeAfterRight !== activeBeforeArrow &&
    activeAfterLeft === activeBeforeArrow;
  record(
    "desktop:filmstrip-arrows",
    arrowsOk,
    `start="${activeBeforeArrow.slice(0, 28)}", right="${activeAfterRight.slice(0, 28)}", left="${activeAfterLeft.slice(0, 28)}"`,
  );

  // Play paired video and verify progress dot + currentTime advance across mode & rate switches
  const playBtn = page.locator('button[aria-label*="Play"]').first();
  await playBtn.click();
  await page.waitForTimeout(350);
  const t1 = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
    const v = document.querySelector("video") as HTMLVideoElement | null;
    return { slider: Number(s?.value ?? 0), video: v?.currentTime ?? 0, paused: v?.paused ?? true };
  });
  await page.waitForTimeout(550);
  const t2 = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
    const v = document.querySelector("video") as HTMLVideoElement | null;
    return { slider: Number(s?.value ?? 0), video: v?.currentTime ?? 0, paused: v?.paused ?? true };
  });
  // Switch view to Side and playback rate to 2x while playing. The dot must keep advancing
  const sideBtn = page.locator("button", { hasText: /^Side$/ }).first();
  if (await sideBtn.isVisible().catch(() => false)) await sideBtn.click();
  const rate2x = page.locator("button", { hasText: /^2x$/ }).first();
  if (await rate2x.isVisible().catch(() => false)) await rate2x.click();
  await page.waitForTimeout(500);
  const t3 = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
    const v = document.querySelector("video") as HTMLVideoElement | null;
    return { slider: Number(s?.value ?? 0), video: v?.currentTime ?? 0, paused: v?.paused ?? true };
  });
  const pairedAdvancing =
    !t2.paused && !t3.paused && (t2.slider > t1.slider + 0.05 || t3.slider !== t2.slider) && t2.video > 0.1;
  record(
    "desktop:paired-video-progress",
    pairedAdvancing,
    `t1=${t1.slider.toFixed(3)}s, t2=${t2.slider.toFixed(3)}s (paused=${t2.paused}), t3=${t3.slider.toFixed(3)}s (after Side+2x)`,
  );

  // Pause, scrub to 1.0s via user input event, and switch to a different video thumbnail in the filmstrip
  await page.locator('button[aria-label*="Pause"]').first().click().catch(() => {});
  const scrubResult = await page.evaluate(async () => {
    const s = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
    if (!s) return { ok: false, t: 0 };
    s.value = "1.0";
    s.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 250));
    const v = document.querySelector("video") as HTMLVideoElement | null;
    return { ok: Boolean(v && v.currentTime >= 0.7 && v.currentTime <= 1.4), t: v?.currentTime ?? 0 };
  });
  const thirdThumb = page.locator('[role="listbox"][aria-label="Track media gallery"] [role="option"]').nth(2);
  await thirdThumb.click();
  await page.waitForTimeout(300);
  const switchedTitle = await page.evaluate(
    () => (document.querySelector('[data-active-thumb="true"]')?.textContent ?? "").trim(),
  );
  record(
    "desktop:video-scrub",
    scrubResult.ok && /Gaist/i.test(switchedTitle),
    `scrubbed=${scrubResult.t.toFixed(3)}s, switched="${switchedTitle.slice(0, 32)}"`,
  );
  // Keyboard accessibility check: focus Run in Game on cold page, wait 450ms, verify focus stays on BUTTON, press Enter
  const runInGameBtn = page.locator("button", { hasText: /Run in Game/i }).first();
  await runInGameBtn.focus();
  await page.waitForTimeout(450);
  const activeAfterFocus = await page.evaluate(() => ({
    tag: document.activeElement?.tagName ?? "",
    text: (document.activeElement?.textContent ?? "").trim(),
  }));
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  const popoverState = await page.evaluate(() => {
    const bodyText = document.body.innerText;
    return {
      opened: bodyText.includes("CLI Command") && bodyText.includes("Copy CLI Command"),
      hasBadge: bodyText.includes("bof3-enhanced"),
    };
  });
  const kbdPass =
    activeAfterFocus.tag === "BUTTON" &&
    /Run in Game/i.test(activeAfterFocus.text) &&
    popoverState.opened &&
    popoverState.hasBadge;
  record(
    "desktop:run-in-game-keyboard",
    kbdPass,
    `activeAfter450ms=${activeAfterFocus.tag}("${activeAfterFocus.text}"), opened=${popoverState.opened}, badge=${popoverState.hasBadge}`,
  );
  await page.keyboard.press("Escape");

  // Breadcrumb back-navigation: Track crumb toggles Contact Sheet, Domain crumb filters Explorer & clears track
  const crumbButtons = page.locator('nav[aria-label="breadcrumb" i] button');
  await crumbButtons.nth(2).click();
  await page.waitForTimeout(200);
  const contactSheetOpened = await page.evaluate(() =>
    document.body.innerText.includes("Contact Sheet") ||
    document.querySelectorAll('[role="option"]').length === 0,
  );
  await crumbButtons.nth(1).click();
  await page.waitForTimeout(250);
  const urlAfterDomainCrumb = page.url();
  const breadcrumbBackOk =
    contactSheetOpened &&
    urlAfterDomainCrumb.includes("cat=") &&
    !urlAfterDomainCrumb.includes("track=boss-shadows-fix");
  record(
    "desktop:breadcrumb-back",
    breadcrumbBackOk,
    `contactSheet=${contactSheetOpened}, domainUrl=${urlAfterDomainCrumb}`,
  );

  await assertClean("desktop:/p/boss-shadows-fix/");

  // Single-video clip progress check
  if (singleVideoTrack && singleVideoShort) {
    resetErrors();
    await page.goto(
      `${BASE_URL}/?track=${encodeURIComponent(singleVideoTrack)}&short=${encodeURIComponent(singleVideoShort)}`,
      { waitUntil: "networkidle" },
    );
    await page.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });
    await page.locator('button[aria-label*="Play"]').first().click();
    await page.waitForTimeout(350);
    const s1 = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
      const v = document.querySelector("video") as HTMLVideoElement | null;
      return { slider: Number(s?.value ?? 0), video: v?.currentTime ?? 0, paused: v?.paused ?? true };
    });
    await page.waitForTimeout(550);
    const s2 = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
      const v = document.querySelector("video") as HTMLVideoElement | null;
      return { slider: Number(s?.value ?? 0), video: v?.currentTime ?? 0, paused: v?.paused ?? true };
    });
    const singleAdvancing = !s2.paused && s2.slider > s1.slider + 0.05 && s2.video > 0.1;
    record(
      "desktop:single-video-progress",
      singleAdvancing,
      `${singleVideoShort}: s1=${s1.slider.toFixed(3)}s, s2=${s2.slider.toFixed(3)}s (paused=${s2.paused})`,
    );
    await assertClean("desktop:single-video-page");
  }

  await checkStudioRoutes(page, resetErrors, assertClean);

  // StudioInputsSheet check (Server / Folder / Engine / Mod Catalog / Self-Host)
  resetErrors();
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.locator("header button", { hasText: /Inputs/i }).first().click();
  await page.waitForTimeout(300);
  const sheetText = await page.evaluate(() => document.body.innerText);
  const missingSections = [
    "Connect Server",
    "Data Folder",
    "Engine",
    "Mod Catalog",
    "Self-Host",
  ].filter((label) => !sheetText.includes(label));
  record(
    "desktop:StudioInputsSheet",
    missingSections.length === 0,
    missingSections.length === 0 ? "all 5 sections rendered" : `missing: ${missingSections.join(", ")}`,
  );
  await assertClean("desktop:StudioInputsSheet-clean");
}

async function checkTimeline(page: import("playwright-core").Page) {
  const catalog = await (await fetch(`${BASE_URL}/catalog.json`)).json() as {
    tracks: { id: string; updated_at?: string }[];
  };
  // Serve the same build at a nested mount so root-relative mistakes cannot pass at /.
  const mount = `${BASE_URL}/bof3-previews/`;
  await page.route(mount + "**", route => route.continue({
    url: route.request().url().replace(mount, BASE_URL + "/"),
  }));
  await page.goto(mount + "p/boss-shadows-fix/", { waitUntil: "networkidle" });
  for (const tab of ["PR", "Rel", "Tree", "Domain", "Timeline"]) {
    await page.locator("aside").getByText(tab, { exact: true }).click();
  }
  const links = page.locator('aside a[href*="/p/"]');
  const ids = await links.evaluateAll(nodes => nodes.map(node =>
    (node as HTMLAnchorElement).pathname.split("/p/")[1]!.split("/")[0]!));
  const times = new Map(catalog.tracks.map(t => [t.id, Date.parse(t.updated_at ?? "") || 0]));
  record("timeline:all-projects", ids.length === times.size && new Set(ids).size === times.size &&
    ids.every((id, i) => times.has(id) && (!i || times.get(id)! <= times.get(ids[i - 1]!)!)),
    `${ids.length} tracks, newest first`);
  return { ids, links };
}

async function checkNavigation(context: import("playwright-core").BrowserContext) {
  const page = await context.newPage();
  const { assertClean, errors } = observePage(page);
  page.on("response", r => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", r => {
    if (r.failure()?.errorText !== "net::ERR_ABORTED") errors.push(`${r.failure()?.errorText} ${r.url()}`);
  });
  const { ids, links } = await checkTimeline(page);
  const search = page.locator('aside input[type="search"]');
  await search.fill("Gaist");
  await page.waitForFunction(n => document.querySelectorAll('aside a[href*="/p/"]').length < n, ids.length);
  await search.fill("");
  await page.waitForFunction(n => document.querySelectorAll('aside a[href*="/p/"]').length === n, ids.length);
  for (const i of [1, 0, ids.length - 1, ids.indexOf("boss-shadows-fix")]) {
    await links.nth(i).evaluate(el => (el as HTMLElement).click());
    if (new URL(page.url()).searchParams.get("track") !== ids[i]) errors.push("stale track");
  }
  const shots = page.locator("[data-active-thumb]");
  await shots.nth(2).click();
  await page.goBack();
  await page.locator('[data-active-thumb="true"]:first-child').waitFor();
  await page.goForward();
  await page.locator('[data-active-thumb="true"]:nth-child(3)').waitFor();
  for (const i of [6, 0, 4, 1, 2]) await shots.nth(i).evaluate(el => (el as HTMLElement).click());
  for (const key of ["j", "k", "PageDown", "PageUp"]) await page.keyboard.press(key);
  await page.waitForFunction(() => {
    const videos = document.querySelectorAll("main video");
    return videos.length >= 2 && [...videos].every(v => v instanceof HTMLVideoElement &&
      v.readyState >= 2 && !v.error && v.src === v.currentSrc && v.src.includes("/bof3-previews/shorts/") && v.src.includes("gaist"));
  });
  await page.getByText("Contact Sheet", { exact: true }).click();
  await page.locator("main button:has(img)").first().click();
  await shots.first().waitFor();
  for (const mode of ["Matrix", "Spells", "Studio", "Compare"]) {
    await page.locator("header").getByText(mode, { exact: true }).click();
  }
  await shots.first().waitFor();
  const broken = await page.evaluate(() => [...document.images].filter(i => i.complete && !i.naturalWidth).length);
  record("timeline:rapid-navigation", !broken && new URL(page.url()).searchParams.get("group") === "timeline",
    `${broken} broken images after history, keys and workspace changes`);
  await assertClean("timeline:media");
  await page.close();
}

async function checkStudioSelections(page: import("playwright-core").Page) {
  const workspace = page.getByLabel("Studio workspace", { exact: true });
  const slow = Promise.withResolvers<void>();
  const first = Promise.withResolvers<void>();
  await page.route("**/studio/assets*", async route => {
    const query = new URL(route.request().url()).searchParams.get("q");
    if (query === "old") await slow.promise;
    await route.fulfill({ json: [{ path: `${query}-one` }, { path: `${query}-two` }] });
  });
  await page.route("**/asset/hex?*", async route => {
    const path = new URL(route.request().url()).searchParams.get("path");
    if (path === "new-one") await first.promise;
    await route.fulfill({ json: { hex_dump: path } });
  });
  await workspace.selectOption("catalog");
  const input = page.getByPlaceholder("Filter workspace assets", { exact: false });
  const requested = page.waitForRequest("**/studio/assets?q=old");
  await input.fill("old");
  await requested;
  await input.fill("new");
  await page.getByText("new-one").click();
  await page.getByText("new-two").click();
  await page.locator("pre").getByText("new-two").waitFor();
  const completed = page.waitForResponse("**/asset/hex?path=new-one*");
  first.resolve();
  await (await completed).finished();
  const stale = page.waitForResponse("**/studio/assets?q=old");
  slow.resolve();
  await (await stale).finished();
  await page.waitForLoadState("networkidle");
  record("studio:latest-selection", await page.locator("pre").innerText() === "new-two" &&
    await page.getByText("new-one").isVisible(), "Reversed search and inspector responses");

  let installs = 0;
  const install = Promise.withResolvers<void>();
  await page.route("**/mods/catalog", route => route.fulfill({ json: {
    packs: [{ id: "example", enabled: installs > 0 }],
  } }));
  await page.route("**/mods/install", async route => {
    installs++;
    await install.promise;
    await route.fulfill({ json: { ok: true } });
  });
  await workspace.selectOption("mods");
  await page.getByText("Enable", { exact: true }).dblclick();
  install.resolve();
  await page.getByText("Enabled", { exact: true }).waitFor();
  record("studio:single-install", installs === 1, `${installs} install request after double click`);
}

async function checkStudioKeys(context: import("playwright-core").BrowserContext): Promise<void> {
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.routeWebSocket("**/api/v1/studio/engine/ws**", () => {});
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (/\/(health|capabilities)$/.test(path)) return route.fulfill({ json: { ok: true, studio: true } });
    if (path.endsWith("/history")) return route.fulfill({ json: { undo: ["edit"], redo: ["edit"] } });
    return route.fulfill({ status: 204 });
  });
  await page.goto(`${BASE_URL}/p/boss-shadows-fix/?studio=${encodeURIComponent(BASE_URL)}`, { waitUntil: "networkidle" });
  const guarded = await page.evaluate(() => {
    const start = location.href;
    for (const tag of ["input", "textarea", "iframe"]) {
      const field = document.body.appendChild(document.createElement(tag));
      field.focus();
      if (document.activeElement !== field) return false;
      for (const key of ["1", "2", "3", "4", " ", ",", ".", "ArrowLeft", "ArrowRight", "0", "t", "p", "s", "j", "k", "f"]) {
        const event = new KeyboardEvent("keydown", { key, cancelable: true });
        if (!window.dispatchEvent(event) || location.href !== start) return false;
      }
      field.remove();
    }
    return true;
  });
  record("desktop:input-guards", guarded, "Typing and iframe focus leave the stage alone");
  await page.keyboard.press("f");
  await page.locator('[aria-label="Exit Focus Mode"]').waitFor();
  await page.keyboard.press("Escape");
  await page.locator('[aria-label="Enter Focus Mode"]').waitFor();
  await page.keyboard.press("Control+k");
  const palette = page.getByPlaceholder("Find a tool", { exact: false });
  await palette.waitFor();
  await page.keyboard.press("Escape");
  await palette.waitFor({ state: "hidden" });
  const tabs = ["overview", "sprites", "engine", "data", "audio", "pipeline"];
  for (const [index, tab] of tabs.entries()) {
    await page.keyboard.press(`Alt+${index + 1}`);
    await page.waitForFunction(value =>
      document.querySelector<HTMLSelectElement>('select[aria-label="Studio workspace"]')?.value === value, tab);
    if (tab === "overview") {
      await page.getByText("Undo (1)", { exact: true }).waitFor();
      for (const [key, action] of [["Control+z", "undo"], ["Meta+Shift+z", "redo"], ["Control+y", "redo"]] as const) {
        const response = page.waitForResponse(`**/history/${action}`);
        await page.keyboard.press(key);
        await response;
      }
    } else if (tab === "engine") {
      await page.getByLabel("Luau script").focus();
      const download = page.waitForEvent("download");
      await page.keyboard.press("Control+s");
      const script = await download;
      record("desktop:save", script.suggestedFilename() === "scene.luau", script.suggestedFilename());
      await page.getByLabel("Luau script").blur();
    }
  }
  record("desktop:studio-keys", await page.getByLabel("Studio workspace", { exact: true }).inputValue() === "pipeline", "Focus, palette, 6 presets, undo and both redo bindings");
  await checkStudioSelections(page);
  await page.close();
}

async function checkEngineSelection(desktopCtx: import("playwright-core").BrowserContext): Promise<void> {
  // Multi-engine <Select> switching between bof3-enhanced and openbof3
  const multiEnginePage = await desktopCtx.newPage();
  await multiEnginePage.route("**/api/v1/health", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        disc: false,
        studio: false,
        mods: false,
        slices: false,
        default_engine: "bof3-enhanced",
        engine_url: "/engines/enhanced/",
      }),
    }),
  );
  await multiEnginePage.route("**/api/v1/engines", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        default: "bof3-enhanced",
        engines: [
          { id: "bof3-enhanced", label: "BOF3 Enhanced (WASM)", url: "/engines/enhanced/" },
          { id: "openbof3", label: "OpenBOF3 (WASM)", url: "/engines/openbof3/" },
        ],
      }),
    }),
  );
  await checkServerOverrides(multiEnginePage);
  await multiEnginePage.locator("header button", { hasText: /Inputs/i }).first().click();
  await multiEnginePage.waitForSelector('[data-testid="engine-runtime-select"]', { timeout: 10000 });
  await multiEnginePage.locator('[data-testid="engine-runtime-select"]').click();
  await multiEnginePage.locator('[role="option"]', { hasText: /OpenBOF3 \(WASM\)/i }).first().click();
  await multiEnginePage.waitForTimeout(200);
  const activeAfterOpen = await multiEnginePage.evaluate(() => document.body.innerText.includes("Active: OpenBOF3 (WASM)"));
  await multiEnginePage.locator('[data-testid="engine-runtime-select"]').click();
  await multiEnginePage.locator('[role="option"]', { hasText: /BOF3 Enhanced \(WASM\)/i }).first().click();
  await multiEnginePage.waitForTimeout(200);
  const activeAfterEnh = await multiEnginePage.evaluate(() =>
    document.body.innerText.includes("Active: BOF3 Enhanced (WASM)"),
  );
  record(
    "desktop:multi-engine-select",
    activeAfterOpen && activeAfterEnh,
    `switchedOpen=${activeAfterOpen}, switchedEnhanced=${activeAfterEnh}`,
  );
  await multiEnginePage.goto(`${BASE_URL}/play/?studio=${encodeURIComponent(BASE_URL)}`, { waitUntil: "networkidle" });
  await multiEnginePage.getByText("Select a game disc for BOF3 Enhanced").waitFor();
  const frames = await multiEnginePage.locator("main iframe").count();
  await multiEnginePage.locator("header").getByText("Compare", { exact: true }).click();
  await multiEnginePage.locator('[data-testid="stage-viewport"]').waitFor();
  record("desktop:live-without-disc", frames === 0, "Disc prompt and return to captured media");
  await multiEnginePage.close();
}

async function checkDiscPersistence(desktopCtx: import("playwright-core").BrowserContext): Promise<void> {
  // Shared OPFS disc cache (bof3-disc-cache/v1/manifest.json + v1/files/<path>) reload auto-restore + byte check + Forget
  const opfsPage = await desktopCtx.newPage();
  await opfsPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  const seededOpfs = await opfsPage.evaluate(async () => {
    if (!navigator.storage?.getDirectory) return false;
    const root = await navigator.storage.getDirectory();
    const cacheRoot = await root.getDirectoryHandle("bof3-disc-cache", { create: true });
    const v1 = await cacheRoot.getDirectoryHandle("v1", { create: true });
    const filesDir = await v1.getDirectoryHandle("files", { create: true });
    const payload = new Uint8Array([0x42, 0x4f, 0x46, 0x33, 0x01, 0x02, 0x03, 0x04]);
    const fh = await filesDir.getFileHandle("bof3-test.bin", { create: true });
    const fw = await fh.createWritable();
    await fw.write(payload);
    await fw.close();
    const mh = await v1.getFileHandle("manifest.json", { create: true });
    const mw = await mh.createWritable();
    await mw.write(
      JSON.stringify({
        version: 1,
        name: "bof3-test.bin",
        kind: "image",
        entryPath: "bof3-test.bin",
        totalBytes: payload.byteLength,
        savedAt: Date.now(),
        files: [{ path: "bof3-test.bin", size: payload.byteLength }],
      }),
    );
    await mw.close();
    return true;
  });
  await opfsPage.reload({ waitUntil: "networkidle" });
  await opfsPage.locator('header button[aria-label="Configure Studio Inputs"]').click();
  await opfsPage.waitForSelector('[data-testid="opfs-cached-badge"]', { timeout: 10000 });
  const badgeText = ((await opfsPage.locator('[data-testid="opfs-cached-badge"]').textContent()) ?? "").trim();
  const sheetState = await opfsPage.evaluate(async () => {
    const hasAttachedDisc = document.body.innerText.includes("Change .bin / .cue") && document.body.innerText.includes("bof3-test.bin");
    const root = await navigator.storage.getDirectory();
    const v1 = await (await root.getDirectoryHandle("bof3-disc-cache", { create: false })).getDirectoryHandle("v1", { create: false });
    const fh = await (await v1.getDirectoryHandle("files", { create: false })).getFileHandle("bof3-test.bin", { create: false });
    const bytes = Array.from(new Uint8Array(await (await fh.getFile()).arrayBuffer()));
    return { hasAttachedDisc, bytes };
  });
  await opfsPage.locator('[data-testid="forget-disc-cache"]').click();
  await opfsPage.locator('[data-testid="opfs-cached-badge"]').waitFor({ state: "detached" });
  const clearedOpfs = await opfsPage.evaluate(async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const cacheRoot = await root.getDirectoryHandle("bof3-disc-cache", { create: false });
      const v1 = await cacheRoot.getDirectoryHandle("v1", { create: false });
      await v1.getFileHandle("manifest.json", { create: false });
      return false;
    } catch {
      return true;
    }
  });
  const badgeGone = (await opfsPage.locator('[data-testid="opfs-cached-badge"]').count()) === 0;
  const bytesMatch = JSON.stringify(sheetState.bytes) === JSON.stringify([0x42, 0x4f, 0x46, 0x33, 0x01, 0x02, 0x03, 0x04]);
  record(
    "desktop:opfs-disc-persistence",
    seededOpfs && badgeText.includes("bof3-test.bin") && sheetState.hasAttachedDisc && bytesMatch && clearedOpfs && badgeGone,
    `seeded=${seededOpfs}, badge="${badgeText}", attached=${sheetState.hasAttachedDisc}, bytesOk=${bytesMatch}, clearedOpfs=${clearedOpfs}, badgeGone=${badgeGone}`,
  );
  await opfsPage.close();
}

async function checkSpells(desktopCtx: import("playwright-core").BrowserContext): Promise<void> {
  // Always-visible playback controls on Spells (MP4 default + Peak Still toggle + Animated WebP ImageDecoder controls)
  // + data-driven live spell count placeholder and dynamic Matrix/Spells tab visibility
  const spellsRes = await fetch(`${BASE_URL}/spells/manifest.json`);
  const liveSpellCount = spellsRes.ok
    ? (((await spellsRes.json()) as { spells?: unknown[] }).spells?.length ?? 0)
    : 0;
  const indexRes = await fetch(`${BASE_URL}/compare-index.json`);
  const indexMeta = indexRes.ok
    ? (((await indexRes.json()) as { meta?: { matrixProjects?: string[]; spellProjects?: string[] } }).meta ?? {})
    : {};

  const spellsPage = await desktopCtx.newPage();
  await spellsPage.goto(`${BASE_URL}/?view=spells&spell=105-kyrie`, { waitUntil: "networkidle" });
  await spellsPage.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });
  const spellPlaceholder =
    (await spellsPage.locator('aside input[type="search"]').first().getAttribute("placeholder")) ?? "";
  const spellPlaceholderOk =
    liveSpellCount > 0 && spellPlaceholder === `Filter ${liveSpellCount} spells...`;
  const kyrieHasVideoDefault = (await spellsPage.locator('[data-testid="video-scrubber"]').count()) > 0;
  await spellsPage.locator('[data-testid="spell-media-toggle"]').click();
  await spellsPage.waitForTimeout(200);
  const kyrieSwitchedToStill = (await spellsPage.locator('[data-testid="video-scrubber"]').count()) === 0;
  await spellsPage.locator('[data-testid="spell-media-toggle"]').click();
  await spellsPage.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });
  const kyrieBackToVideo = (await spellsPage.locator('[data-testid="video-scrubber"]').count()) > 0;

  await spellsPage.goto(`${BASE_URL}/?view=spells&spell=001-nue-stomp`, { waitUntil: "networkidle" });
  await spellsPage.waitForSelector('[data-testid="spell-media-toggle"]', { timeout: 10000 });
  let nueMotionOk = false;
  let nueMotionDetail = "";
  if ((await spellsPage.locator('[data-testid="video-scrubber"]').count()) > 0) {
    const scrub = spellsPage.locator('[data-testid="video-scrubber"]');
    await scrub.evaluate((el: HTMLInputElement) => {
      el.value = "0.5";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await spellsPage.waitForTimeout(150);
    const scrubbedVal = Number(await scrub.inputValue());
    await spellsPage.locator('[data-testid="spell-media-toggle"]').click();
    await spellsPage.waitForTimeout(150);
    const switchedStill = (await spellsPage.locator('[data-testid="video-scrubber"]').count()) === 0;
    await spellsPage.locator('[data-testid="spell-media-toggle"]').click();
    await spellsPage.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });
    const backToVideo = (await spellsPage.locator('[data-testid="video-scrubber"]').count()) > 0;
    nueMotionOk = scrubbedVal > 0 && switchedStill && backToVideo;
    nueMotionDetail = `pairedVideoScrub=${scrubbedVal.toFixed(2)}s, toggleStill=${switchedStill}, backToVideo=${backToVideo}`;
  } else {
    await spellsPage.locator('[data-testid="spell-media-toggle"]').click();
    await spellsPage.waitForSelector('[data-testid="loop-scrubber"]', { timeout: 10000 });
    await spellsPage.locator('button[aria-label="Pause animation"]').click();
    const frameBefore = ((await spellsPage.locator('[data-testid="loop-frame-counter"]').textContent()) ?? "").trim();
    await spellsPage.locator('button[aria-label="Next frame"]').click();
    await spellsPage.waitForTimeout(150);
    const frameAfter = ((await spellsPage.locator('[data-testid="loop-frame-counter"]').textContent()) ?? "").trim();
    nueMotionOk = Boolean(frameBefore && frameAfter && frameBefore !== frameAfter);
    nueMotionDetail = `loopStep="${frameBefore}"->"${frameAfter}"`;
  }
  record(
    "desktop:spells-playback",
    spellPlaceholderOk && kyrieHasVideoDefault && kyrieSwitchedToStill && kyrieBackToVideo && nueMotionOk,
    `placeholder="${spellPlaceholder}", kyrieDefaultVideo=${kyrieHasVideoDefault}, toggleStill=${kyrieSwitchedToStill}, backToVideo=${kyrieBackToVideo}, ${nueMotionDetail}`,
  );

  // Verify dynamic Matrix/Spells tab availability across projects matches compare-index.json meta
  const tabIssues: string[] = [];
  for (const proj of ["enhanced", "assets", "openbof3"]) {
    await spellsPage.goto(`${BASE_URL}/?project=${proj}`, { waitUntil: "networkidle" });
    await spellsPage.waitForSelector("header", { timeout: 10000 });
    const hasMatrixTab = (await spellsPage.locator('header button:has-text("Matrix")').count()) > 0;
    const hasSpellsTab = (await spellsPage.locator('header button:has-text("Spells")').count()) > 0;
    const wantMatrix = (indexMeta.matrixProjects ?? []).includes(proj);
    const wantSpells = (indexMeta.spellProjects ?? []).includes(proj);
    if (hasMatrixTab !== wantMatrix) {
      tabIssues.push(`${proj}: Matrix tab=${hasMatrixTab}, expected ${wantMatrix}`);
    }
    if (hasSpellsTab !== wantSpells) {
      tabIssues.push(`${proj}: Spells tab=${hasSpellsTab}, expected ${wantSpells}`);
    }
  }
  record(
    "desktop:data-driven-tabs",
    tabIssues.length === 0,
    tabIssues.length === 0
      ? `matrix=[${(indexMeta.matrixProjects ?? []).join(",")}], spells=[${(indexMeta.spellProjects ?? []).join(",")}]`
      : tabIssues.join("; "),
  );
  await spellsPage.close();
}

async function checkFade(context: import("playwright-core").BrowserContext): Promise<void> {
  const page = await context.newPage();
  const { assertClean } = observePage(page);
  const clip = "/p/luminous-materials/?item=luminous-materials/diorama-49-motion";
  await page.goto(BASE_URL + clip + "&split=5", { waitUntil: "networkidle" });
  const labels = await page.locator(".bof3-wipe-stage [data-testid^=stage-label]:visible").evaluateAll(
    (nodes) => nodes.map((node) => {
      const parent = node.parentElement!;
      const divider = node.closest(".bof3-wipe-stage")!.querySelector(".bof3-handle")!.parentElement!;
      return node.scrollWidth <= node.clientWidth && getComputedStyle(parent).clipPath === "none"
        && Number(getComputedStyle(node).zIndex) > Number(getComputedStyle(divider).zIndex)
        && divider.style.left === "5%";
    }),
  );
  record("desktop:narrow-wipe", labels.length === 2 && labels.every(Boolean), "both labels above 5% divider");

  await page.getByText("Fade", { exact: true }).click();
  const canvas = page.locator('[data-testid="stage-viewport"] canvas');
  const slider = page.getByLabel("Fade position");
  const frames: Buffer[] = [];
  for (const stage of ["A", "B", "C"]) {
    await page.getByRole("button", { name: new RegExp("^" + stage + " ·") }).click();
    await page.waitForFunction(() => document.querySelector("canvas")!.width >= 1280);
    frames.push(await canvas.screenshot());
  }
  const gpu = await canvas.evaluate((el: HTMLCanvasElement) => {
    const gl = el.getContext("webgl2");
    return gl && !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
  });
  const distinct = frames.every((frame, i) => frame.length > 10000 &&
    frames.slice(0, i).every((prev) => !prev.equals(frame)));
  record("desktop:fade-abc", Boolean(gpu && distinct), `WebGL2=${gpu}, PNG bytes=${frames.map(f => f.length)}`);

  await slider.press("Home");
  await page.getByRole("button", { name: "Play cycle" }).click();
  await page.getByLabel("Play (Space)", { exact: true }).click();
  await page.waitForFunction(() => {
    const range = document.querySelector<HTMLInputElement>('[aria-label="Fade position"]');
    return range && range.valueAsNumber > 1 && range.valueAsNumber < 2;
  }, undefined, { timeout: 8000 });
  await page.getByRole("button", { name: "Pause cycle" }).click();
  const times = await page.locator('[data-testid="stage-viewport"] video').evaluateAll(
    nodes => nodes.map(v => (v as HTMLVideoElement).currentTime));
  record("desktop:fade-sync", times.length === 3 && Math.min(...times) > 0 &&
    Math.max(...times) - Math.min(...times) < 0.1, times.join(", "));

  await page.goto(BASE_URL + "/p/mount-lighting/?item=mount-lighting/area-039-90-67-mount-lighting&mode=fade&fadeAlgo=oklab&fadePos=0.5",
    { waitUntil: "networkidle" });
  const algorithm = page.getByLabel("Fade algorithm");
  const restored = await slider.getAttribute("max") === "1" && await slider.inputValue() === "0.5"
    && await algorithm.inputValue() === "oklab";
  const lab = await canvas.screenshot();
  await algorithm.selectOption("feathered");
  const wipe = await canvas.screenshot();
  record("desktop:fade-webp", restored && lab.length > 10000 && !lab.equals(wipe)
    && page.url().includes("fadeAlgo=feathered"), `restored=${restored}, bytes=${lab.length},${wipe.length}`);
  await assertClean("desktop:fade-errors");
  await page.goto(BASE_URL + "/p/shadow-sovereignty/?item=shadow-sovereignty/01-whelp&mode=fade");
  const webp = page.locator('[data-testid="stage-viewport"] img[src$="/01-whelp.webp"]');
  const width = await webp.evaluate(async (el: HTMLImageElement) => { await el.decode(); return el.naturalWidth; });
  record("desktop:standalone-webp", width > 0, `decoded width=${width}`);
  await page.close();
}

async function checkLadder(desktopCtx: import("playwright-core").BrowserContext): Promise<void> {
  // Full A/B/C Comparison Ladder (Vanilla -> Before -> After): test instant A<->C, B<->C, A<->B & 3-Up video + still views
  const ladderPage = await desktopCtx.newPage();
  const ladderErrors: string[] = [];
  ladderPage.on("pageerror", (err) => ladderErrors.push(String(err)));
  await installLadderFixture(ladderPage, true);
  await ladderPage.goto(`${BASE_URL}/p/boss-shadows-fix/`, { waitUntil: "networkidle" });
  await ladderPage.waitForSelector('[data-testid="ladder-controls"]', { timeout: 10000 });
  await ladderPage.locator('[data-testid="ladder-ac"]').click();
  await ladderPage.waitForTimeout(150);
  const acLeftLabel = ((await ladderPage.locator('[data-testid="stage-label-before"]').textContent()) ?? "").trim();

  await ladderPage.locator('[data-testid="ladder-ab"]').click();
  await ladderPage.waitForTimeout(150);
  const abLeftLabel = ((await ladderPage.locator('[data-testid="stage-label-before"]').textContent()) ?? "").trim();
  const abRightLabel = ((await ladderPage.locator('[data-testid="stage-label-after"]').textContent()) ?? "").trim();

  await ladderPage.locator('[data-testid="ladder-triple"]').click();
  await ladderPage.waitForSelector('[data-testid="triple-ladder-stage"]', { timeout: 10000 });
  await ladderPage.locator('button[aria-label="Play (Space)"]').click();
  await ladderPage.waitForTimeout(700);
  const tripleVideoState = await ladderPage.evaluate(() => {
    const stage = document.querySelector('[data-testid="triple-ladder-stage"]');
    const vids = stage ? Array.from(stage.querySelectorAll("video")) : [];
    return {
      videoCount: vids.length,
      vanillaMuted: vids[0]?.muted ?? false,
      beforeMuted: vids[1]?.muted ?? false,
      afterRate: vids[2]?.playbackRate ?? 0,
      afterTime: vids[2]?.currentTime ?? 0,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  const ladderOk =
    acLeftLabel === "Vanilla PS1" &&
    abLeftLabel === "Vanilla PS1" &&
    abRightLabel.length > 0 &&
    tripleVideoState.videoCount === 3 &&
    tripleVideoState.vanillaMuted &&
    tripleVideoState.beforeMuted &&
    tripleVideoState.afterRate === 1 &&
    tripleVideoState.afterTime > 0.1 &&
    !tripleVideoState.overflow &&
    ladderErrors.length === 0;
  record(
    "desktop:abc-ladder",
    ladderOk,
    `acLeft="${acLeftLabel}", ab="${abLeftLabel} vs ${abRightLabel}", tripleVids=${tripleVideoState.videoCount}, muted=[${tripleVideoState.vanillaMuted},${tripleVideoState.beforeMuted}], afterRate=${tripleVideoState.afterRate}, t=${tripleVideoState.afterTime.toFixed(2)}s, errors=${ladderErrors.length}`,
  );
  await ladderPage.close();
}

async function checkMobileRoutes(browser: import("playwright-core").Browser): Promise<void> {
  // 2. Mobile (390x844)
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mobileCtx.newPage();
  const mobile = observePage(mPage);
  for (const route of ["/", "/p/boss-shadows-fix/", "/studio/", "/play/"]) {
    mobile.resetErrors();
    await mPage.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    await mPage.waitForSelector("header", { timeout: 10000 });
    await mobile.assertClean(`mobile:${route}`);
  }
  await mobileCtx.close();
}

function auditHeader() {
  const issues: string[] = [];
  const vw = window.innerWidth;
  const scrollW = document.documentElement.scrollWidth;
  if (scrollW > vw + 1) issues.push(`horizontal overflow (${scrollW} > ${vw})`);

  // 1. Header brand hit-test & zero button collisions
  const brand = document.querySelector('header button[aria-label="BOF3 Studio home"]') as HTMLElement | null;
  if (!brand) {
    issues.push("missing brand button");
  } else {
    const br = brand.getBoundingClientRect();
    if (br.width <= 0 || br.height <= 0) {
      issues.push("brand button has zero size");
    } else {
      const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
      if (!hit || !brand.contains(hit)) {
        issues.push(
          `brand center hit ${hit ? `${hit.tagName}(${hit.getAttribute("aria-label") ?? hit.textContent?.trim() ?? ""})` : "null"}`,
        );
      }
    }
  }

  const headerButtons = Array.from(document.querySelectorAll("header button"))
    .map((el) => ({
      label: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName,
      rect: el.getBoundingClientRect(),
    }))
    .filter((b) => b.rect.width > 0 && b.rect.height > 0);
  for (let i = 0; i < headerButtons.length; i += 1) {
    for (let j = i + 1; j < headerButtons.length; j += 1) {
      const a = headerButtons[i]!.rect;
      const b = headerButtons[j]!.rect;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 1 && oy > 1) {
        issues.push(`header overlap: "${headerButtons[i]!.label}" vs "${headerButtons[j]!.label}" (${Math.round(ox)}x${Math.round(oy)}px)`);
      }
    }
  }
  return issues;
}

function auditStage() {
  const issues: string[] = [];
  // 2. Stage media hit-test, non-overlapping filmstrip, zero vertical auto-scroll, zero label overlap, zero vertical crop
  const headerEl = document.querySelector("header") as HTMLElement | null;
  const compareScrollEl = document.querySelector("main > div") as HTMLElement | null;
  if (compareScrollEl && compareScrollEl.scrollTop > 1) {
    issues.push(`workspace auto-scrolled vertically on load (scrollTop=${Math.round(compareScrollEl.scrollTop)}px)`);
  }

  const viewportEl = document.querySelector('[data-testid="stage-viewport"]') as HTMLElement | null;
  const filmstripEl = document.querySelector('[role="listbox"][aria-label="Track media gallery"]') as HTMLElement | null;
  const mediaEl = (viewportEl?.querySelector("video") ??
    viewportEl?.querySelector(".bof3-wipe-stage img") ??
    viewportEl?.querySelector("img")) as HTMLElement | null;

  if (!viewportEl || !mediaEl) {
    issues.push("missing stage viewport or media element");
  } else {
    const vr = viewportEl.getBoundingClientRect();
    const mr = mediaEl.getBoundingClientRect();
    if (mr.width <= 0 || mr.height <= 0) {
      issues.push("stage media has zero size");
    } else {
      if (headerEl && mr.top < headerEl.getBoundingClientRect().bottom - 1) {
        issues.push(`stage media hidden behind header (media.top=${Math.round(mr.top)} < header.bottom=${Math.round(headerEl.getBoundingClientRect().bottom)})`);
      }
      if (mr.top < vr.top - 1 || mr.bottom > vr.bottom + 1) {
        issues.push(`stage media vertically cropped by viewport (media=${Math.round(mr.top)}..${Math.round(mr.bottom)}, viewport=${Math.round(vr.top)}..${Math.round(vr.bottom)})`);
      }
      const mHit = document.elementFromPoint(mr.left + mr.width / 2, mr.top + mr.height / 2);
      if (!mHit || !viewportEl.contains(mHit)) {
        issues.push(
          `media center hit outside stage (${mHit ? `${mHit.tagName}` : "null"})`,
        );
      }
      if (filmstripEl && mHit && filmstripEl.contains(mHit)) {
        issues.push("filmstrip overlays stage media");
      }
    }
    if (filmstripEl) {
      const fr = filmstripEl.getBoundingClientRect();
      if (fr.top < vr.bottom - 1) {
        issues.push(`filmstrip overlaps stage viewport (filmstrip.top=${Math.round(fr.top)} < viewport.bottom=${Math.round(vr.bottom)})`);
      }
    }
  }
  return issues;
}

function auditStageControls() {
  const issues: string[] = [];
  const vw = window.innerWidth;
  const viewportEl = document.querySelector('[data-testid="stage-viewport"]');
  // 2b. Wipe Before/After labels must never overlap horizontally
  const lblBefore = document.querySelector('[data-testid="stage-label-before"]') as HTMLElement | null;
  const lblAfter = document.querySelector('[data-testid="stage-label-after"]') as HTMLElement | null;
  if (lblBefore && lblAfter) {
    const lb = lblBefore.getBoundingClientRect();
    const la = lblAfter.getBoundingClientRect();
    if (lb.width > 0 && la.width > 0 && lb.right > la.left + 1) {
      issues.push(`before/after labels overlap by ${Math.round(lb.right - la.left)}px`);
    }
  }

  // 3. Stage toolbar buttons stay within viewport width
  const toolbar = viewportEl?.previousElementSibling as HTMLElement | null;
  if (toolbar) {
    const tr = toolbar.getBoundingClientRect();
    if (tr.right > vw + 1) {
      issues.push(`stage toolbar overflows viewport right (${Math.round(tr.right)} > ${vw})`);
    }
  }
  return issues;
}

function auditScrubber() {
  const issues: string[] = [];
  const vh = window.innerHeight;
  const filmstripEl = document.querySelector('[role="listbox"][aria-label="Track media gallery"]');
  const scrub = document.querySelector('[data-testid="video-scrubber"]') as HTMLInputElement | null;
  if (!scrub) {
    issues.push("missing video-scrubber");
  } else {
    if (filmstripEl) {
      const srBefore = scrub.getBoundingClientRect();
      const frBefore = filmstripEl.getBoundingClientRect();
      if (srBefore.bottom > frBefore.top + 1) {
        issues.push(`scrubber overlaps filmstrip (scrubber.bottom=${Math.round(srBefore.bottom)} > filmstrip.top=${Math.round(frBefore.top)})`);
      }
    }
    scrub.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
    const sr = scrub.getBoundingClientRect();
    if (sr.top < 0 || sr.bottom > vh + 1) {
      issues.push(`scrubber offscreen after scrollIntoView (y=${Math.round(sr.top)}..${Math.round(sr.bottom)}, vh=${vh})`);
    } else {
      const sHit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + sr.height / 2);
      if (!sHit || (sHit !== scrub && !scrub.contains(sHit) && !scrub.parentElement?.contains(sHit))) {
        issues.push(`scrubber center hit ${sHit ? sHit.tagName : "null"}`);
      }
    }
  }
  return issues;
}

async function checkResponsiveLayout(browser: import("playwright-core").Browser): Promise<void> {
  // 3. Responsive geometry & hit-test guards (320x568 portrait, 844x390 landscape, 390x844 portrait, 1280x720 desktop)
  const responsiveViewports = [
    { name: "mobile-320", width: 320, height: 568, hasTouch: true },
    { name: "landscape-844", width: 844, height: 390, hasTouch: true },
    { name: "mobile-390", width: 390, height: 844, hasTouch: true },
    { name: "desktop-1280", width: 1280, height: 720, hasTouch: false },
  ];
  const responsiveRoutes = ["/p/boss-shadows-fix/", "/p/openbof3-stage3-zero-limits/"];

  for (const vp of responsiveViewports) {
    const rCtx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.hasTouch,
      isMobile: vp.hasTouch,
    });
    const rPage = await rCtx.newPage();
    const { errors: rErrors, failed404: r404 } = observePage(rPage);

    for (const route of responsiveRoutes) {
      rErrors.length = 0;
      r404.length = 0;
      await rPage.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      await rPage.waitForSelector('header button[aria-label="BOF3 Studio home"]', { timeout: 10000 });
      await rPage.waitForSelector('[data-testid="stage-viewport"]', { timeout: 10000 });
      if (route === "/p/boss-shadows-fix/") {
        await rPage.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });
      }
      await rPage.waitForTimeout(200);

      const issues = await rPage.evaluate(auditHeader);
      issues.push(...await rPage.evaluate(auditStage), ...await rPage.evaluate(auditStageControls));
      if (route === "/p/boss-shadows-fix/") issues.push(...await rPage.evaluate(auditScrubber));

      if (rErrors.length > 0) issues.push(`console errors: ${rErrors.join(" | ")}`);
      if (r404.length > 0) issues.push(`404s: ${r404.join(", ")}`);
      record(
        `responsive:${vp.name}:${route}`,
        issues.length === 0,
        issues.length === 0
          ? `${vp.width}x${vp.height} clean (brand, media, filmstrip${route === "/p/boss-shadows-fix/" ? ", scrubber" : ""})`
          : issues.join("; "),
      );
    }
    await rCtx.close();
  }
}

function inspectVisibleVideos() {
  const issues: string[] = [];
  const vw = window.innerWidth;
  if (document.documentElement.scrollWidth > vw + 1) {
    issues.push(`horizontal overflow (${document.documentElement.scrollWidth} > ${vw})`);
  }
  const viewportEl = document.querySelector('[data-testid="stage-viewport"]') as HTMLElement | null;
  const vids = viewportEl
    ? Array.from(viewportEl.querySelectorAll("video")).filter((v) => {
        const r = v.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
    : [];
  if (!viewportEl) {
    issues.push("missing stage viewport");
  } else {
    // First verify every video's bounds against stage-viewport at the same scroll position (no stale rects)
    const vr = viewportEl.getBoundingClientRect();
    vids.forEach((vid, i) => {
      const r = vid.getBoundingClientRect();
      if (r.top < vr.top - 1 || r.bottom > vr.bottom + 1) {
        issues.push(
          `video[${i}] clipped by stage-viewport (vid=${Math.round(r.top)}..${Math.round(r.bottom)}, vp=${Math.round(vr.top)}..${Math.round(vr.bottom)})`,
        );
      }
    });
    // Then scroll each video into view and verify its center hit-tests itself
    vids.forEach((vid, i) => {
      vid.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      const rc = vid.getBoundingClientRect();
      const hit = document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
      if (!hit || (hit !== vid && !vid.parentElement?.contains(hit))) {
        issues.push(`video[${i}] center hit ${hit ? hit.tagName : "null"}`);
      }
    });
  }
  return {
    issues,
    videos: vids.map(({ muted, playbackRate, currentTime }) => ({ muted, playbackRate, currentTime })),
  };
}

async function checkStage(page: import("playwright-core").Page, expected: 2 | 3) {
  const { issues, videos } = await page.evaluate(inspectVisibleVideos);
  if (videos.length !== expected) {
    issues.push(`expected ${expected} visible videos inside stage-viewport, got ${videos.length}`);
  } else if (expected === 3) {
    const [a, b, c] = videos;
    if (!a?.muted || !b?.muted) issues.push(`A/B must be muted (got [${a?.muted},${b?.muted}])`);
    if (c?.playbackRate !== 1) issues.push(`C audio master rate=${c?.playbackRate} (expected 1)`);
    if ((c?.currentTime ?? 0) <= 0.08) issues.push(`C video did not advance (t=${c?.currentTime})`);
  }
  issues.push(...await page.evaluate(auditTransport));
  return { issues, afterTime: videos.at(-1)?.currentTime ?? 0 };
}

function auditTransport() {
  const issues: string[] = [];
  const filmstripEl = document.querySelector('[role="listbox"][aria-label="Track media gallery"]') as HTMLElement | null;
  const scrub = document.querySelector('[data-testid="video-scrubber"]') as HTMLElement | null;
  const transportBar = scrub?.closest(".rounded-lg") as HTMLElement | null;
  if (!transportBar) {
    issues.push("missing transport bar");
  } else {
    if (filmstripEl) {
      const tr = transportBar.getBoundingClientRect();
      const fr = filmstripEl.getBoundingClientRect();
      if (tr.bottom > fr.top + 1) {
        issues.push(`transport bar overlaps filmstrip (transport.bottom=${Math.round(tr.bottom)} > filmstrip.top=${Math.round(fr.top)})`);
      }
    }
    const targets: Array<{ label: string; el: HTMLElement | null }> = [
      { label: "scrubber", el: scrub },
      { label: "Toggle loop", el: transportBar.querySelector('button[aria-label="Toggle loop"]') },
      ...Array.from(transportBar.querySelectorAll("button"))
        .filter((b) => ["0.25x", "0.5x", "1x", "2x"].includes((b.textContent ?? "").trim()))
        .map((b) => ({ label: (b.textContent ?? "").trim(), el: b as HTMLElement })),
    ];
    for (const t of targets) {
      if (!t.el) {
        issues.push(`missing transport control ${t.label}`);
        continue;
      }
      t.el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      const r = t.el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || (hit !== t.el && !t.el.contains(hit))) {
        issues.push(`control "${t.label}" center hit ${hit ? hit.tagName : "null"}`);
      }
    }
  }
  return issues;
}

async function checkTouchLayouts(browser: import("playwright-core").Browser): Promise<void> {
  // 4. Small-width / touch 2-row Side (unmodified) & 3-row 3-Up containment + transport hit-tests
  const mobileMultiRowViewports = [
    { name: "mobile-390", width: 390, height: 844, hasTouch: true },
    { name: "mobile-412", width: 412, height: 915, hasTouch: true },
    { name: "mobile-320", width: 320, height: 568, hasTouch: true },
    { name: "landscape-844", width: 844, height: 390, hasTouch: true },
  ];

  for (const vp of mobileMultiRowViewports) {
    const mCtx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.hasTouch,
      isMobile: vp.hasTouch,
    });

    // 4a. Unmodified 2-row Side mode on real /p/boss-shadows-fix/ (zero route interception)
    const sPage = await mCtx.newPage();
    const { errors: sErrors, failed404: s404 } = observePage(sPage);

    await sPage.goto(`${BASE_URL}/p/boss-shadows-fix/`, { waitUntil: "networkidle" });
    await sPage.waitForSelector('[data-testid="video-scrubber"]', { timeout: 10000 });
    await sPage.locator('button:has-text("Side"), [role="radio"]:has-text("Side")').first().click();
    await sPage.waitForTimeout(250);
    const sideAudit = await checkStage(sPage, 2);
    if (sErrors.length > 0) sideAudit.issues.push(`console errors: ${sErrors.join(" | ")}`);
    if (s404.length > 0) sideAudit.issues.push(`404s: ${s404.join(", ")}`);
    record(
      `responsive:${vp.name}:side-unmodified`,
      sideAudit.issues.length === 0,
      sideAudit.issues.length === 0
        ? `${vp.width}x${vp.height} Side contained (2/2 vids unclipped & hittable, transport 0.25x..2x/Loop/scrubber clear of filmstrip)`
        : sideAudit.issues.join("; "),
    );
    await sPage.close();

    // 4b. Fixture-backed 3-row 3-Up A | B | C mode on /p/boss-shadows-fix/
    const tPage = await mCtx.newPage();
    const { errors: tErrors, failed404: t404 } = observePage(tPage);
    await installLadderFixture(tPage, false);
    await tPage.goto(`${BASE_URL}/p/boss-shadows-fix/`, { waitUntil: "networkidle" });
    await tPage.waitForSelector('[data-testid="ladder-triple"]', { timeout: 10000 });
    await tPage.locator('[data-testid="ladder-triple"]').click();
    await tPage.waitForSelector('[data-testid="triple-ladder-stage"]', { timeout: 10000 });
    await tPage.locator('button[aria-label="Play (Space)"]').click();
    await tPage.waitForTimeout(600);

    const tripleAudit = await checkStage(tPage, 3);
    if (tErrors.length > 0) tripleAudit.issues.push(`console errors: ${tErrors.join(" | ")}`);
    if (t404.length > 0) tripleAudit.issues.push(`404s: ${t404.join(", ")}`);
    record(
      `responsive:${vp.name}:abc-ladder-3up`,
      tripleAudit.issues.length === 0,
      tripleAudit.issues.length === 0
        ? `${vp.width}x${vp.height} 3-Up contained (3/3 vids unclipped & hittable, transport 0.25x..2x/Loop/scrubber clear of filmstrip, t=${tripleAudit.afterTime.toFixed(2)}s)`
        : tripleAudit.issues.join("; "),
    );
    await tPage.close();
    await mCtx.close();
  }
}

console.log(`\n=== BOF3 Studio E2E Verification (${BASE_URL}, serverMode=${SERVER_MODE}) ===\n`);

await checkSharePages();
const { chromium } = await loadPlaywright();
const launchOpts: Record<string, unknown> = {
  headless: true,
  args: ["--no-sandbox", "--headless=new", "--mute-audio", "--enable-gpu", "--use-angle=gl"],
};
if (fs.existsSync(CHROMIUM_BIN)) launchOpts.executablePath = CHROMIUM_BIN;
const browser = await chromium.launch(launchOpts) as import("playwright-core").Browser;
try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await checkDesktopRoutes(desktop);
  await checkNavigation(desktop);
  await checkStudioKeys(desktop);
  await checkEngineSelection(desktop);
  await checkDiscPersistence(desktop);
  await checkSpells(desktop);
  await checkLadder(desktop);
  await checkFade(desktop);
  await desktop.close();
  await checkMobileRoutes(browser);
  await checkResponsiveLayout(browser);
  await checkTouchLayouts(browser);
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.pass).length;
const failed = results.filter((r) => !r.pass).length;
console.log(`\n=== E2E Summary: ${passed} PASS, ${failed} FAIL ===`);
if (failed > 0) process.exit(1);
