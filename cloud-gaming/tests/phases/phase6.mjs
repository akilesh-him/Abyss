const SAMPLE_URL = "https://example.com/";

export async function run({ openPage, record, delay }) {
  const page = await openPage();

  await page.click("#preset-add");
  await page.fill("#preset-name", "Example");
  await page.fill("#preset-url", SAMPLE_URL);
  await page.click("#preset-form button[type=submit]");
  await page.waitForFunction(
    () => [...document.querySelectorAll(".preset-card strong")].some((el) => el.textContent === "Example")
  );

  await page.locator(".preset-card", { hasText: "Example" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".session-tab").length === 1, null, { timeout: 45000 });
  await delay(2600);
  await page.locator(".session-tab .session-close").click();
  await delay(500);

  const stats = await page.evaluate(() => {
    const raw = localStorage.getItem("cloud-gaming-shell:stats");
    return raw ? JSON.parse(raw) : null;
  });
  const statEntry = stats ? Object.entries(stats).find(([key]) => key.startsWith("preset:")) : null;
  record(
    "Playtime is tracked per preset under cloud-gaming-shell:stats",
    Boolean(statEntry) && statEntry[1].playedMs >= 1000 && statEntry[1].lastPlayed > 0,
    statEntry ? JSON.stringify(statEntry[1]) : "no entry"
  );

  const badges = await page.evaluate(() => {
    const card = [...document.querySelectorAll(".preset-card")].find((entry) => entry.textContent.includes("Example"));
    return card?.querySelector(".preset-badges")?.textContent || "";
  });
  record(
    "Preset cards show playtime and Last Played badges",
    /played \d+[smh]/.test(badges) && /last /.test(badges),
    badges
  );

  const keys = await page.evaluate(() => Object.keys(localStorage));
  record(
    "All shell storage keys use the cloud-gaming-shell: prefix",
    keys.length > 0 && keys.every((key) => key.startsWith("cloud-gaming-shell:")),
    JSON.stringify(keys)
  );

  const frameNavigated = page.waitForEvent("framenavigated", {
    predicate: (candidate) => candidate.url().includes("/scramjet/"),
    timeout: 45000,
  });
  await page.locator(".preset-card", { hasText: "Example" }).click();
  const proxiedFrame = await frameNavigated;
  await proxiedFrame.waitForLoadState("domcontentloaded", { timeout: 45000 });
  record("A preset card doubles as quick resume", proxiedFrame.url().includes("/scramjet/"), proxiedFrame.url());

  await page.close();
}
