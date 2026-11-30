import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const apiv2 = require("firebase-tools/lib/apiv2");
const auth = require("firebase-tools/lib/auth");

apiv2.setRefreshToken(auth.getGlobalDefaultAccount().tokens.refresh_token);
const client = new apiv2.Client({
  urlPrefix: "https://firebasehosting.googleapis.com",
  apiVersion: "v1beta1",
});
const site = "/projects/-/sites/abyss-cc";

async function listAll(path, key) {
  const items = [];
  let pageToken;
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await client.get(`${path}?${query}`);
    items.push(...(response.body[key] || []));
    pageToken = response.body.nextPageToken;
  } while (pageToken);
  return items;
}

const releases = await listAll(site + "/releases", "releases");
const versions = await listAll(site + "/versions", "versions");
const live = releases.reduce((a, b) => (!a || (b.releaseTime || "") > (a.releaseTime || "") ? b : a), null);
if (!live?.version?.name) throw new Error("No live version found; refusing to delete anything.");
const liveVersion = live.version.name;
console.log(`releases: ${releases.length}, versions: ${versions.length}`);
console.log(`live version: ${liveVersion.split("/").pop()}`);

const failures = [];
let deleted = 0;
for (const version of versions) {
  if (version.name === liveVersion) continue;
  const id = version.name.split("/").pop();
  try {
    await client.delete(`/projects/-/sites/abyss-cc/versions/${id}`);
    deleted++;
  } catch (error) {
    failures.push(`${id}: ${error.status || ""} ${error.message}`);
  }
}
console.log(`deleted ${deleted} of ${versions.length - 1} non-live versions`);
for (const failure of failures.slice(0, 10)) console.log("failed:", failure);
if (failures.length > 10) console.log(`... and ${failures.length - 10} more failures`);
