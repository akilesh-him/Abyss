/*
 * Compatibility sweep: loads a list of sites through the proxy in headless
 * Chromium and records what actually arrived. Results are written to
 * COMPAT_REPORT.md so regressions show up as a diff.
 *
 *   node tests/compat.mjs                 # the default list
 *   node tests/compat.mjs https://a https://b
 *   COMPAT_CONCURRENCY=2 node tests/compat.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const reportPath = path.join(appRoot, "COMPAT_REPORT.md");

const DEFAULT_TARGETS = [
  "https://example.com/",
  "https://en.wikipedia.org/wiki/Cloud_gaming",
  "https://github.com/",
  "https://news.ycombinator.com/",
  "https://stackoverflow.com/",
  "https://www.google.com/",
  "https://duckduckgo.com/",
  "https://www.youtube.com/",
  "https://twitch.tv/",
  "https://www.reddit.com/",
  "https://x.com/",
  "https://www.spotify.com/",
  "https://store.steampowered.com/",
  "https://www.epicgames.com/store/en-US/",
  "https://itch.io/",
  "https://now.gg/",
  "https://krunker.io/",
  "https://shellshock.io/",
  "https://www.coolmathgames.com/",
  "https://archive.org/",
  "https://www.netflix.com/",
  "https://discord.com/login",
  "https://play.geforcenow.com/",
];

const CHALLENGE_PATTERNS = [
  /just a moment/i,
  /verify you are human/i,
  /attention required/i,
  /access denied/i,
  /checking your browser/i,
  /enable javascript and cookies to continue/i,
  /request unsuccessful/i,
  /cf-error-details/i,
];

const targets = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_TARGETS;
const concurrency = Math.max(1, Number(process.env.COMPAT_CONCURRENCY) || 3);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/healthz`);
      if (response.ok) return;
    } catch {
      /* not listening yet */
    }
    await delay(150);
  }
  throw new Error("server did not become ready");
}

async function startServer() {
  const port = await getFreePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (chunk) => (log += chunk));
  child.stderr.on("data", (chunk) => (log += chunk));
  const base = `http://127.0.0.1:${port}`;
  await waitForHealth(base);
  return { child, base, log: () => log };
}

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ua = process.env.COMPAT_UA === "headless" ? undefined : DESKTOP_UA;

async function probe(browser, base, target) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ...(ua ? { userAgent: ua } : {}),
  });
  const page = await context.newPage();
  const errors = [];
  const failed = [];
  let docStatus = null;

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text().replace(/\s+/g, " ").slice(0, 160);
      if (!errors.includes(text)) errors.push(text);
    }
  });
  page.on("requestfailed", (req) => {
    const failure = req.failure()?.errorText || "failed";
    const url = req.url();
    if (/net::ERR_ABORTED/.test(failure) && /blob:/.test(url)) return;
    failed.push({ host: safeHost(url), failure });
  });
  page.on("response", (res) => {
    if (res.request().resourceType() === "document" && res.url().includes("/scramjet/")) {
      docStatus = res.status();
    }
  });

  const result = {
    target,
    ok: false,
    status: null,
    ms: 0,
    title: "",
    textLength: 0,
    challenge: null,
    frames: 0,
    errors: [],
    failedHosts: [],
    note: "",
  };

  const started = Date.now();
  try {
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForFunction(
      () => document.querySelector("#status")?.dataset.state === "ready",
      null,
      { timeout: 25000 }
    );

    await page.fill("#url-input", target);
    await page.click("#launch");

    const deadline = Date.now() + 30000;
    let frame = null;
    let text = "";
    while (Date.now() < deadline) {
      await delay(600);
      const appFrame = page.frames().find((f) => f.url().includes("/scramjet/"));
      if (!appFrame) continue;
      try {
        text = (await appFrame.evaluate(() => document.body?.innerText || "")).trim();
      } catch {
        continue;
      }
      if (text.length > 0) {
        frame = appFrame;
        if (text.length > 400 || CHALLENGE_PATTERNS.some((p) => p.test(text))) break;
      }
    }

    result.ms = Date.now() - started;
    result.frames = page.frames().length;
    result.status = docStatus;

    if (frame) {
      result.title = (await frame.title().catch(() => "")) || "";
      result.textLength = text.length;
      result.challenge = CHALLENGE_PATTERNS.find((p) => p.test(text))?.source || null;
      result.ok = text.length >= 200 && !result.challenge;
      if (result.challenge && text.length >= 200) result.note = "bot wall served instead of the site";
    } else {
      result.note = "no proxied document with text";
    }
  } catch (error) {
    result.note = error.message.split("\n")[0].slice(0, 120);
  } finally {
    const hosts = {};
    for (const item of failed) hosts[item.host] = (hosts[item.host] || 0) + 1;
    result.failedHosts = Object.entries(hosts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([host, count]) => `${host}(${count})`);
    result.errors = errors.slice(0, 4);
    result.ms = result.ms || Date.now() - started;
    await context.close().catch(() => {});
  }

  const icon = result.ok ? "PASS" : result.challenge ? "WALL" : "FAIL";
  console.log(
    `${icon}  ${target} — ${result.ms}ms, ${result.textLength} chars, doc:${result.status ?? "?"}, frames:${result.frames}` +
      (result.challenge ? ` [challenge: ${result.challenge}]` : "") +
      (result.note ? ` (${result.note})` : "")
  );
  if (!result.ok) {
    for (const line of result.errors) console.log(`        console: ${line}`);
    if (result.failedHosts.length) console.log(`        failed: ${result.failedHosts.join(", ")}`);
  }
  return result;
}

async function writeReport(results, base, targets) {
  const passed = results.filter((r) => r.ok).length;
  const walls = results.filter((r) => !r.ok && r.challenge).length;
  const rows = results.map(
    (r) =>
      `| ${r.ok ? "PASS" : r.challenge ? "WALL" : "FAIL"} | ${r.target} | ${r.status ?? "—"} | ${r.textLength} | ${r.title ? r.title.replace(/\|/g, "/").slice(0, 44) : "—"} | ${r.ms} | ${r.failedHosts.join(", ") || "—"} |`
  );
  const body = `# Proxy compatibility report

Generated by \`node tests/compat.mjs\` against ${base}.

**${passed}/${results.length} pages rendered** (${walls} returned a bot wall / challenge).

| Result | URL | Doc status | Text | Title | ms | Failing hosts |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join("\n")}

## Failures in detail

${
  results
    .filter((r) => !r.ok)
    .map(
      (r) =>
        `### ${r.target} — ${r.challenge ? "challenge page" : "did not render"}\n\n` +
        `- ${r.textLength} chars, doc status ${r.status ?? "none"}, ${r.frames} frames, ${r.ms} ms\n` +
        `- note: ${r.note || "n/a"}\n` +
        r.errors.map((e) => `- console: ${e}`).join("\n") +
        "\n"
    )
    .join("\n") || "None."
}
`;
  await fs.writeFile(reportPath, body, "utf8");
}

const server = await startServer();
const browser = await chromium.launch({ headless: true });
const results = [];

try {
  for (let i = 0; i < targets.length; i += concurrency) {
    const batch = targets.slice(i, i + concurrency);
    results.push(...(await Promise.all(batch.map((target) => probe(browser, server.base, target)))));
  }
} finally {
  await browser.close().catch(() => {});
  server.child.kill();
  await writeReport(results, server.base, targets);
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} rendered. Report: ${path.relative(process.cwd(), reportPath)}`);
process.exit(0);

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "invalid";
  }
}
