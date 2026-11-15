/* Verifies the remote Docker engines configured in VM_DOCKER_HOSTS.
 *
 * Usage:
 *   node --env-file=.env tools/verify-docker-hosts.mjs
 *
 * Reports, for every configured engine, whether it answers, how many managed
 * user containers it holds, and how much of the per-VM capacity is used.
 */
import * as docker from "../vm-docker.mjs";

const targets = docker.getDockerTargets();
const limits = docker.getDockerLimits();

if (!targets.length) {
  console.error("No Docker engines are configured. Set VM_DOCKER_HOSTS.");
  process.exit(1);
}

console.log(`Per-VM capacity: ${limits.capacity} containers`);
console.log(`Per-container caps: memory=${limits.memory} nanoCpus=${limits.nanoCpus} pids=${limits.pidsLimit}`);
console.log("");

let healthy = 0;
for (const target of targets) {
  const label = `${target.id} (${target.kind})`;
  const started = Date.now();
  let ok = false;
  try {
    ok = await (async () => {
      const reachable = await docker.healthyDockerTargets();
      return reachable.some((entry) => entry.id === target.id);
    })();
  } catch {
    ok = false;
  }

  if (!ok) {
    console.log(`✖ ${label.padEnd(34)} unreachable`);
    continue;
  }
  healthy += 1;

  const containers = await docker.listManagedContainers(target);
  const used = containers.length;
  const pct = Math.round((used / limits.capacity) * 100);
  console.log(
    `✔ ${label.padEnd(34)} ${String(used).padStart(2)}/${limits.capacity} containers (${pct}%) in ${Date.now() - started}ms`,
  );
  for (const container of containers.slice(0, 20)) {
    console.log(`    - ${container.name} [${container.state}] owner=${container.labels["tardigrade.owner"] || "-"}`);
  }
}

console.log("");
console.log(`${healthy}/${targets.length} engine(s) reachable.`);
process.exit(healthy ? 0 : 1);
