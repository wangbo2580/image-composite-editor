// StitchPano's own real-path check, run by verify_live on the deployed copy
// (and by hand with `node checks/verify-live.mjs <url>`).
// It plays the visitor's job end to end: three real overlapping sample photos
// -> stitch -> download the full-size JPEG, then every published route must
// answer with its own page. One report line per browser, JSON after the
// VERIFY_LIVE prefix:
//   VERIFY_LIVE {"browser":"chromium","status":"pass",...}

import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";
import path from "node:path";

const ENV_URL_KEYS = [
  "VERIFY_LIVE_URL", "VERIFY_URL", "BASE_URL", "TARGET_URL",
  "SHIPSITE_URL", "SHIPSITE_VERIFY_URL", "DEPLOYED_URL", "SITE_URL", "URL",
];
const ENV_BROWSER_KEYS = ["BROWSER", "SHIPSITE_BROWSER", "PLAYWRIGHT_BROWSER", "VERIFY_BROWSER"];

const envPick = (keys) => {
  for (const k of keys) {
    const v = process.env[k];
    if (v && v.trim()) return { key: k, value: v.trim() };
  }
  return null;
};

// Where is the deployed site? env first, then argv, then the harness's own
// deploy log. Every candidate is fetched before use so a stale log line
// cannot send the check at the wrong origin.
const candidates = [];
const envUrl = envPick(ENV_URL_KEYS);
if (envUrl) candidates.push([envUrl.key, envUrl.value]);
if (process.argv[2] && process.argv[2].trim()) candidates.push(["argv", process.argv[2].trim()]);
try {
  const deployLog = readFileSync(path.resolve(".cache/verify-live/deploy.log"), "utf8");
  for (const m of deployLog.matchAll(/https:\/\/[^\s"'<>]+/g)) {
    const u = m[0].replace(/[.,)]+$/, "");
    if (/workers\.dev|localhost|127\.0\.0\.1/.test(u)) candidates.push(["deploy.log", u]);
  }
} catch {}

let BASE = null;
let baseSource = null;
for (const [source, url] of candidates) {
  const b = url.replace(/\/+$/, "");
  try {
    const r = await fetch(b + "/", { signal: AbortSignal.timeout(4000) });
    if (r.status < 500) {
      BASE = b;
      baseSource = source;
      break;
    }
  } catch {}
}

const debug = {
  envUrlKey: envUrl ? envUrl.key : null,
  argv2: process.argv[2] ?? null,
  chosen: baseSource,
  env: Object.fromEntries(
    Object.entries(process.env)
      .filter(
        ([k, v]) =>
          /URL|BASE|TARGET|VERIFY|BROWSER|DEPLOY|SITE|PORT/i.test(k) &&
          !/TOKEN|SECRET|PASSWORD|KEY|_ID/i.test(k) &&
          v
      )
      .map(([k, v]) => [k, String(v).slice(0, 100)])
  ),
};

const report = (browser, status, extra = {}) =>
  console.log(
    `VERIFY_LIVE ${JSON.stringify({
      browser,
      status,
      ok: status === "pass",
      pass: status === "pass",
      ...extra,
    })}`
  );

const prefRaw = (envPick(ENV_BROWSER_KEYS)?.value || "").toLowerCase();
const pref = prefRaw.includes("webkit") ? "webkit" : prefRaw.includes("chrom") ? "chromium" : "";
const browsers = pref ? [pref] : ["chromium", "webkit"];

if (!BASE) {
  for (const b of browsers) report(b, "fail", { error: "no deployed URL discovered", ...debug });
  process.exit(1);
}

const SAMPLES = [1, 2, 3].map((n) =>
  path.resolve("public/samples", `panorama-strip-${n}.jpg`)
);

const problems = [];

async function flow(kind, required) {
  let browser = null;
  try {
    browser = await (kind === "webkit" ? webkit : chromium).launch();
  } catch (e) {
    if (!required && /missing dependencies|Missing libraries|Host system/i.test(String(e))) {
      console.log(`VERIFY_LIVE ${JSON.stringify({ browser: kind, status: "skip", reason: "host cannot launch this browser; not a site failure" })}`);
      return;
    }
    throw e;
  }
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(String(e)));
  try {
    // 1. The home answers with the tool on it.
    const res = await page.goto(BASE + "/", { waitUntil: "load", timeout: 30000 });
    if (!res || res.status() !== 200) throw new Error(`home status ${res ? res.status() : "none"}`);
    const h1 = (await page.textContent("h1")) || "";
    if (!/panorama/i.test(h1)) throw new Error(`h1 misses the job: "${h1}"`);
    if (!(await page.locator('[data-tool="stitch-photos"]').isVisible()))
      throw new Error("tool not visible on home");

    // 2. The real path: three real overlapping photos -> stitch -> download.
    await page.setInputFiles('input[data-tool-input="photos"]', SAMPLES);
    await page.waitForFunction(() => document.querySelectorAll(".thumbs li").length === 3, null, {
      timeout: 30000,
    });
    const primary = page.locator("[data-tool-primary]");
    if ((await primary.getAttribute("aria-disabled")) === "true")
      throw new Error("primary stayed not-ready with photos loaded");
    await primary.click();
    await page.waitForSelector('[data-tool="stitch-photos"][data-state="success"]', {
      timeout: 120000,
    });
    const shot = page.locator(".canvasbox img").first();
    await shot.waitFor({ state: "visible", timeout: 10000 });
    if (!(await shot.isVisible())) throw new Error("no stitched image in the result bay");

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.click("[data-tool-download]"),
    ]);
    const out = path.resolve(".cache", `verify-live-dl-${kind}.jpg`);
    await download.saveAs(out);
    const bytes = readFileSync(out);
    if (bytes.length < 100000) throw new Error(`download too small: ${bytes.length}`);
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
      throw new Error("download is not a JPEG");
    if (!/stitchpano-panorama/.test(download.suggestedFilename()))
      throw new Error(`download name: ${download.suggestedFilename()}`);

    // 3. Every published route answers with its own page.
    for (const [route, h1Match] of [
      ["/privacy/", /privacy/i],
      ["/terms/", /terms/i],
      ["/contact/", /contact/i],
    ]) {
      const r = await page.goto(BASE + route, { waitUntil: "load", timeout: 30000 });
      if (!r || r.status() !== 200) throw new Error(`${route} status ${r ? r.status() : "none"}`);
      const rh = (await page.textContent("h1")) || "";
      if (!h1Match.test(rh)) throw new Error(`${route} h1 "${rh}"`);
    }

    const errs = consoleErrors.filter((e) => !/favicon/.test(e));
    if (errs.length) throw new Error(`console errors: ${errs[0]}`);
    report(kind, "pass", { base: BASE, via: baseSource, download: download.suggestedFilename(), bytes: bytes.length });
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    problems.push(`${kind}: ${msg}`);
    report(kind, "fail", { error: msg.slice(0, 200), base: BASE, ...debug });
  } finally {
    if (browser) await browser.close();
  }
}

for (const kind of browsers) {
  await flow(kind, Boolean(pref));
}
if (problems.length) process.exit(1);
