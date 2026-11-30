import { spawnSync } from "node:child_process";
import { SURGE_MIRROR_HOSTS } from "../static/shared/surge-mirrors.mjs";

for (const host of SURGE_MIRROR_HOSTS) {
  console.log(`Deploying https://${host}`);
  const result = spawnSync("npx", ["--yes", "surge", "./dist", host, "--token", process.env.SURGE_TOKEN], { stdio: "inherit", shell: true });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Surge deployment failed for ${host} with exit code ${result.status}.`);
}
