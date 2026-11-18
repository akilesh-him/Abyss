// Temporary performance probe: drives headless Chrome over CDP and reports
// main-thread cost per phase on the real page.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";

const CHROME =
  process.env.CHROME_PATH ||
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 9333;
const URL_TO_MEASURE = process.env.PERF_URL || "http://127.0.0.1:5186/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "perf-probe-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--window-size=1440,900",
    "about:blank",
  ],
  { stdio: "ignore" },
);

let ws;
let nextId = 1;
const pending = new Map();
const errors = [];
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => reject(new Error("timeout " + method)), 30000);
  });
}

async function main() {
  let target;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, {
        method: "PUT",
      });
      target = await res.json();
      if (target.webSocketDebuggerUrl) break;
    } catch {}
    await sleep(250);
  }
  if (!target?.webSocketDebuggerUrl) throw new Error("chrome did not start");

  ws = new WebSocket(target.webSocketDebuggerUrl, {
    maxPayload: 64 * 1024 * 1024,
  });
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      errors.push(msg.params.exceptionDetails.text + " " + (msg.params.exceptionDetails.exception?.description || ""));
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      errors.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
    }
  });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Performance.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Emulation.setCPUThrottlingRate", { rate: 2 });

  await send("Page.navigate", { url: URL_TO_MEASURE });
  await new Promise((resolve) => {
    const onMsg = (raw) => {
      if (JSON.parse(raw.toString()).method === "Page.loadEventFired") {
        ws.off("message", onMsg);
        resolve();
      }
    };
    ws.on("message", onMsg);
    setTimeout(resolve, 25000);
  });

  const metrics = (result) =>
    Object.fromEntries(result.metrics.map((m) => [m.name, m.value]));
  const snap = async () => metrics(await send("Performance.getMetrics"));
  const count = async (expr) =>
    (await send("Runtime.evaluate", { expression: expr, returnByValue: true }))
      .result.value;
  const evaluate = (expression, awaitPromise = false) =>
    send("Runtime.evaluate", { expression, awaitPromise });

  const phase = async (label, waitMs, action) => {
    if (action) await evaluate(action);
    await sleep(waitMs);
    const after = await snap();
    return { label, after };
  };

  await sleep(1500);
  const loadState = {
    nodes: await count("document.getElementsByTagName('*').length"),
    tiles: await count("document.querySelectorAll('#games-lumin .tile').length"),
    metrics: await snap(),
  };

  const phases = [];
  let before = loadState.metrics;
  const record = async (label, waitMs, action) => {
    await phase(label, waitMs, action);
    const after = await snap();
    phases.push({
      phase: label,
      taskMs: Math.round((after.TaskDuration - before.TaskDuration) * 1000),
      scriptMs: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000),
      layoutMs: Math.round((after.LayoutDuration - before.LayoutDuration) * 1000),
      styleMs: Math.round((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000),
      nodes: await count("document.getElementsByTagName('*').length"),
      tiles: await count("document.querySelectorAll('#games-lumin .tile').length"),
      totalGames: await count("(window.UBGGames && window.UBGGames.total()) || 0"),
      gamesHidden: await count("!!document.getElementById('v-games').hidden"),
    });
    before = after;
  };

  await record("enter + idle home", 3000, "if (window.enterUBGMain) window.enterUBGMain(); 1");
  await record("open games", 2500, "location.hash = '#games'; 1");
  const diag = await count(`JSON.stringify({
    grid: (document.getElementById('games-lumin') || {}).children ? document.getElementById('games-lumin').children.length : -1,
    countText: (document.getElementById('g-count') || {}).textContent || null,
    rootHidden: document.getElementById('v-games').hidden,
    manual: (() => { try { window.UBGGames.openWith(''); return (document.getElementById('games-lumin') || {}).children ? document.getElementById('games-lumin').children.length : -1; } catch (e) { return 'ERR ' + e.message; } })(),
    afterManual: (() => { try { return document.getElementById('games-lumin').children.length; } catch (e) { return 'ERR ' + e.message; } })()
  })`);
  await record(
    "scroll games",
    2500,
    `(async () => {
      for (let i = 0; i < 8; i++) {
        window.scrollBy(0, 900);
        await new Promise((r) => requestAnimationFrame(r));
        await new Promise((r) => setTimeout(r, 120));
      }
    })()`,
  );
  await record("open apps", 1500, "location.hash = '#apps'; 1");
  await record("back home", 1500, "location.hash = '#home'; 1");

  const nav = JSON.parse(
    await count("JSON.stringify(performance.getEntriesByType('navigation')[0])"),
  );
  console.log(
    JSON.stringify(
      {
        loadMs: Math.round(nav.domContentLoadedEventEnd),
        nodesAtLoad: loadState.nodes,
        tilesAtLoad: loadState.tiles,
        phases,
        diag: JSON.parse(diag),
        errors: errors.slice(0, 8),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error("probe failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    try { ws?.close(); } catch {}
    chrome.kill();
  });
