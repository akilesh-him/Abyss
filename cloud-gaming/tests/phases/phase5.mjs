const SAMPLE_URL = "https://example.com/";

export async function run({ openPage, record, delay }) {
  const page = await openPage();

  await page.click("#settings-open");
  await page.click("#benchmark-run");
  await page.waitForFunction(() => !document.querySelector("#benchmark-run").disabled, null, { timeout: 30000 });
  const benchmark = await page.evaluate(() => ({
    status: document.querySelector("#benchmark-status").textContent,
    rows: [...document.querySelectorAll("#benchmark-table tbody tr")].length,
    fastest: document.querySelector("#benchmark-table tbody tr")?.className === "is-fastest",
    useButtons: document.querySelectorAll("#benchmark-table tbody button").length,
  }));
  record(
    "Wisp benchmarker ranks relays with a selectable fastest node",
    benchmark.rows >= 1 && benchmark.fastest && benchmark.useButtons >= 1 && /Fastest:/.test(benchmark.status),
    benchmark.status
  );
  await page.click("#settings-cancel");

  await page.fill("#url-input", SAMPLE_URL);
  await page.click("#launch");
  await page.waitForEvent("framenavigated", {
    predicate: (candidate) => candidate.url().includes("/scramjet/"),
    timeout: 45000,
  });

  await page.selectOption("#viewport-select", "720p");
  await delay(300);
  const viewport = await page.evaluate(() => {
    const frame = document.querySelector("#frame");
    return { width: frame.style.width, height: frame.style.height };
  });
  record("HUD viewport scaler constrains the active iframe", viewport.width === "1280px" && viewport.height === "720px", JSON.stringify(viewport));

  await page.click("#new-session");
  await page.click("#preset-add");
  await page.fill("#preset-name", "Mobile");
  await page.fill("#preset-url", SAMPLE_URL);
  await page.selectOption("#preset-ua", "mobile-touch");
  await page.click("#preset-form button[type=submit]");

  await page.locator(".preset-card", { hasText: "Mobile" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".session-tab").length === 2, null, { timeout: 45000 });
  await delay(1500);
  const proxiedFrames = page.frames().filter((frame) => frame.url().includes("/scramjet/"));
  const mobileFrame = proxiedFrames[proxiedFrames.length - 1];
  const ua = await mobileFrame.evaluate(() => ({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    touch: navigator.maxTouchPoints,
  }));
  record(
    "Per-preset user-agent and platform spoofing reaches the proxied iframe",
    /iPhone/.test(ua.userAgent) && ua.platform === "iPhone" && ua.touch === 5,
    JSON.stringify(ua)
  );

  record(
    "Stream watchdog banner is present and idle while frames update",
    await page.evaluate(() => document.querySelector("#stall-banner").hidden === true),
    "hidden"
  );
  await page.evaluate(() => {
    document.querySelector("#stall-banner").hidden = false;
  });
  await page.click("#soft-reconnect");
  await delay(200);
  record(
    "Soft reconnect action clears the stall banner without reloading the HUD",
    await page.evaluate(() => document.querySelector("#stall-banner").hidden === true),
    "soft reconnect"
  );

  await page.close();
}
