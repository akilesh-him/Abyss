import { spawnSync } from "node:child_process";
import { SURGE_MIRROR_HOSTS } from "../static/shared/surge-mirrors.mjs";

// A single unreachable host (Surge cert hiccup, stale name claim) should not
// abandon the mirrors that come after it, so every host gets an attempt and
// the run fails once at the end with the list of what did not publish.
const failed = [];

for (const host of SURGE_MIRROR_HOSTS) {
  console.log(`Deploying https://${host}`);
  const result = spawnSync("npx", ["--yes", "surge", "./dist", host, "--token", process.env.SURGE_TOKEN], { stdio: "inherit", shell: true });
  if (result.error) {
    console.error(`Surge deployment for ${host} could not start: ${result.error.message}`);
    failed.push(host);
    continue;
  }
  if (result.status !== 0) {
    console.error(`Surge deployment failed for ${host} with exit code ${result.status}.`);
    failed.push(host);
  }
}

const ok = SURGE_MIRROR_HOSTS.length - failed.length;
console.log(`\nSurge deploy summary: ${ok}/${SURGE_MIRROR_HOSTS.length} mirrors published.`);
if (failed.length) {
  console.error(`Failed hosts:\n  ${failed.join("\n  ")}`);
  process.exit(1);
}
