import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";

const files = readdirSync(new URL("../tests", import.meta.url)).filter(f => f.endsWith(".test.mjs"));
const timeoutMs = 20000;

for (const f of files) {
  const name = f;
  const start = Date.now();
  const proc = spawn("node", ["--test", `tests/${f}`], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "", stderr = "", killed = false;
  const timer = setTimeout(() => { killed = true; proc.kill("SIGKILL"); }, timeoutMs);
  let done = false;
  await new Promise((resolve) => {
    proc.on("close", () => { if (!done) { done = true; clearTimeout(timer); resolve(); } });
    proc.stdout.on("data", d => { stdout += d.toString(); });
    proc.stderr.on("data", d => { stderr += d.toString(); });
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  const passMatch = stdout.match(/^# tests (\d+)/m);
  const failMatch = stdout.match(/^# fail (\d+)/m);
  const cancelMatch = stdout.match(/^# cancelled (\d+)/m);
  const pass = passMatch ? passMatch[1] : "?";
  const fail = failMatch ? failMatch[1] : "?";
  const cancel = cancelMatch ? cancelMatch[1] : "?";
  const status = killed ? "HANG" : (Number(fail) > 0 ? "FAIL" : "OK");
  console.log(`${status.padEnd(6)} ${name.padEnd(32)} ${elapsed}s tests=${pass} fail=${fail} cancelled=${cancel}`);
  if (killed) {
    console.log("  -> stdout tail: " + stdout.split("\n").slice(-5).join(" | ").slice(0, 300));
    console.log("  -> stderr tail: " + stderr.split("\n").slice(-5).join(" | ").slice(0, 300));
  }
}