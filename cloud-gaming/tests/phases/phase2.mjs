const SAMPLE_URL = "https://example.com/";

export async function run({ context, openPage, record, delay }) {
  const page = await openPage();

  const initialPresets = await page.locator(".preset-card").count();
  record("Quick-launch presets render on the home screen", initialPresets >= 2, `${initialPresets} cards`);

  await page.click("#preset-add");
  await page.fill("#preset-name", "Example");
  await page.fill("#preset-url", SAMPLE_URL);
  await page.click("#preset-form button[type=submit]");
  await page.waitForFunction(
    () => [...document.querySelectorAll(".preset-card strong")].some((el) => el.textContent === "Example")
  );
  record(
    "Editable preset persists with the shell storage prefix",
    await page.evaluate(() => {
      const raw = localStorage.getItem("cloud-gaming-shell:presets");
      return typeof raw === "string" && raw.includes("Example");
    }),
    "cloud-gaming-shell:presets"
  );

  await page.fill("#url-input", SAMPLE_URL);
  const popupPromise = context.waitForEvent("page", { timeout: 20000 }).catch(() => null);
  await page.click("#cloaked-launch");
  const popup = await popupPromise;
  if (!popup) {
    record("about:blank launcher opens a cloaked window", false, "no popup");
  } else {
    await delay(1500);
    const popupLoaded = await popup
      .waitForFunction(() => document.querySelector("#frame")?.src.includes("/scramjet/"), null, { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    const popupFrames = popup.frames().filter((frame) => frame.url().includes("/scramjet/"));
    let popupText = "";
    try {
      popupText = await popupFrames[0]?.locator("body").innerText({ timeout: 20000 });
    } catch {
      popupText = "";
    }
    record(
      "about:blank launcher proxies the URL in the popup shell",
      popupLoaded && /example domain|documentation examples/i.test(popupText),
      popupFrames[0]?.url() || "no proxied frame"
    );
    record(
      "Cloaked popup title follows the tab cloak",
      (await popup.title()) === "Cloud Gaming Browser",
      await popup.title()
    );
    await popup.close();
  }

  const frameNavigated = page.waitForEvent("framenavigated", {
    predicate: (candidate) => candidate.url().includes("/scramjet/"),
    timeout: 45000,
  });
  await page.locator(".preset-card", { hasText: "Example" }).click();
  const proxiedFrame = await frameNavigated;
  await proxiedFrame.waitForLoadState("domcontentloaded", { timeout: 45000 });
  const bodyText = await proxiedFrame.locator("body").innerText({ timeout: 45000 });
  record("Preset launches through the Scramjet proxy", /example domain|documentation examples/i.test(bodyText), proxiedFrame.url());

  const shortcutBlocked = await proxiedFrame.evaluate(() => {
    const event = new KeyboardEvent("keydown", {
      key: "r",
      code: "KeyR",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    return !window.dispatchEvent(event);
  });
  record("Browser reload shortcut is captured inside the proxied frame", shortcutBlocked, "Ctrl+R");

  await page.click("#telemetry-toggle");
  await page
    .waitForFunction(() => /FPS \d+/.test(document.querySelector("#t-fps")?.textContent ?? ""), null, { timeout: 12000 })
    .catch(() => {});
  await delay(600);
  const telemetry = await page.evaluate(() => ({
    visible: document.querySelector("#telemetry").classList.contains("is-visible"),
    text: document.querySelector("#telemetry").textContent.replace(/\s+/g, " ").trim(),
  }));
  record(
    "Telemetry pill shows FPS, ping, jitter and buffer state",
    telemetry.visible && /FPS \d+/.test(telemetry.text) && /Ping \d+ ms/.test(telemetry.text) && /Buf \d+ B/.test(telemetry.text),
    telemetry.text
  );

  await page.click("#settings-open");
  await page.selectOption("#setting-cloak", "new-tab");
  await page.click("#settings-form button[type=submit]");
  record("Tab cloak preset changes the document title", (await page.title()) === "New Tab", await page.title());

  await page.click("#new-session");
  const downloadPromise = page.waitForEvent("download", { timeout: 10000 }).catch(() => null);
  await page.click("#config-export");
  const download = await downloadPromise;
  const configPath = download ? await download.path() : null;
  record("Config export downloads a JSON backup", Boolean(configPath), download ? await download.suggestedFilename() : "no download");

  if (configPath) {
    await page.evaluate(() => localStorage.removeItem("cloud-gaming-shell:presets"));
    await page.setInputFiles("#config-file", configPath);
    await page.waitForFunction(() => document.querySelector("#conn-pill")?.dataset.state === "ready", null, {
      timeout: 45000,
    });
    const restored = await page.evaluate(() => {
      const raw = localStorage.getItem("cloud-gaming-shell:presets");
      return typeof raw === "string" && raw.includes("Example");
    });
    record("Config import restores prefixed settings", restored, "reloaded after import");
  }

  record("Wake Lock API is available for active sessions", await page.evaluate(() => "wakeLock" in navigator), "navigator.wakeLock");

  await page.close();
}
