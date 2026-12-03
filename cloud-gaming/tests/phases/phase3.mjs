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

  await page.fill("#url-input", SAMPLE_URL);
  await page.click("#launch");
  await page.waitForFunction(() => document.querySelectorAll(".session-tab").length === 1, null, { timeout: 45000 });
  await delay(1200);

  record(
    "First session gets a HUD tab and split stays disabled",
    (await page.locator(".session-tab").count()) === 1 && (await page.locator("#split-toggle").isDisabled()),
    "1 session"
  );

  await page.click("#new-session");
  record("New Session opens the launcher over existing sessions", await page.locator("#empty").isVisible(), "launcher visible");
  await page.locator(".preset-card", { hasText: "Example" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".session-tab").length === 2, null, { timeout: 45000 });
  await delay(1200);
  record(
    "A second proxied session runs concurrently",
    (await page.locator(".session-tab").count()) === 2 && (await page.locator("#stage iframe").count()) === 2,
    "2 sessions"
  );

  await page.click("#split-toggle");
  await delay(300);
  const split = await page.evaluate(() => ({
    on: document.querySelector("#split-toggle").classList.contains("is-on"),
    frames: [...document.querySelectorAll("#stage iframe")].map((frame) => ({
      display: frame.style.display,
      left: frame.style.left,
      width: frame.style.width,
    })),
  }));
  record(
    "Split view lays two sessions out at 75/25",
    split.on && split.frames.filter((frame) => frame.display === "block").length === 2 && split.frames.some((frame) => frame.width === "75%") && split.frames.some((frame) => frame.width === "25%"),
    JSON.stringify(split.frames)
  );

  await page.locator(".session-tab").first().click();
  await delay(300);
  const switched = await page.evaluate(() => ({
    active: document.querySelector(".session-tab.is-active span")?.textContent,
    frames: [...document.querySelectorAll("#stage iframe")].map((frame) => ({ left: frame.style.left, width: frame.style.width })),
  }));
  record(
    "Tab switching swaps the active split pane",
    switched.active === "example.com" && switched.frames[0].width === "75%",
    JSON.stringify(switched)
  );

  await page.click("#settings-open");
  await page.selectOption("#setting-theme", "neon");
  await page.click("#settings-form button[type=submit]");
  const theme = await page.evaluate(() => ({
    stored: localStorage.getItem("cloud-gaming-shell:theme"),
    bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
    accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
  }));
  record(
    "Theme engine persists a built-in theme under cloud-gaming-shell:theme",
    /"name":"neon"/.test(theme.stored || "") && theme.bg === "#07040f" && theme.accent === "#ff5cf6",
    JSON.stringify(theme)
  );

  await page.evaluate(() => {
    window.__pad = {
      connected: true,
      id: "Fake Pad",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => [window.__pad],
    });
  });
  await page.click("#settings-open");
  await delay(200);
  await page.evaluate(() => {
    window.__pad.buttons[1].pressed = true;
  });
  await delay(120);
  await page.evaluate(() => {
    window.__pad.buttons[1].pressed = false;
  });
  await delay(220);
  record(
    "Gamepad B closes an open menu",
    !(await page.evaluate(() => document.querySelector("#settings-dialog")?.open)),
    "B / Circle"
  );

  await page.locator(".session-tab .session-close").first().click();
  await delay(400);
  record(
    "Closing a session tears down its iframe and split mode",
    (await page.locator(".session-tab").count()) === 1 && (await page.locator("#stage iframe").count()) === 1 && !(await page.locator("#split-toggle").evaluate((el) => el.classList.contains("is-on"))),
    "1 session"
  );

  await page.close();
}
