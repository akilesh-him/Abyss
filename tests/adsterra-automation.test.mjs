import { test } from "node:test";
import assert from "node:assert/strict";
import { getHeadlessMode } from "../tools/adsterra-automation.mjs";

test("Adsterra automation requires a real display for headed mode", async () => {
  assert.equal(await getHeadlessMode({}), true);
  assert.equal(await getHeadlessMode({ ADSTERRA_HEADLESS: "true" }), true);
  await assert.rejects(
    getHeadlessMode({ ADSTERRA_HEADLESS: "false" }),
    /requires a running X11 or Wayland desktop/,
  );
  await assert.rejects(
    getHeadlessMode({ ADSTERRA_HEADLESS: "invalid" }),
    /ADSTERRA_HEADLESS must be 'true' or 'false'/,
  );
});
