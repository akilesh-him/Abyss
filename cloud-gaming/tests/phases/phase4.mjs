const SAMPLE_URL = "https://example.com/";

export async function run({ openPage, record, delay }) {
  const page = await openPage();

  await page.evaluate(() => {
    window.__pad = {
      connected: true,
      id: "Fake Pad",
      axes: [0.5, 0.9, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => [window.__pad],
    });
  });

  await page.click("#settings-open");
  await delay(250);
  const tester = await page.evaluate(() => ({
    buttons: document.querySelectorAll("#test-buttons span").length,
    readout: document.querySelector("#controller-readout").textContent,
    left: document.querySelector("#test-left").style.transform,
  }));
  record(
    "Controller tester visualizes sticks and buttons",
    tester.buttons === 16 && /Fake Pad/.test(tester.readout) && tester.left.includes("translate"),
    tester.readout
  );

  await page.evaluate(() => {
    window.__pad.buttons[0].pressed = true;
  });
  await page.fill("#setting-deadzone", "30");
  await page.dispatchEvent("#setting-deadzone", "input");
  await page.check("#setting-invert-y");
  await delay(180);
  const tuned = await page.evaluate(() => ({
    left: document.querySelector("#test-left").style.transform,
    readout: document.querySelector("#controller-readout").textContent,
    pressed: document.querySelector('#test-buttons span[data-button="0"]').classList.contains("is-pressed"),
  }));
  record(
    "Deadzone, Y inversion and button state apply live",
    /deadzone 30%/.test(tuned.readout) && /Y inverted/.test(tuned.readout) && tuned.left.includes("-") && tuned.pressed,
    JSON.stringify(tuned)
  );

  await page.uncheck("#setting-invert-y");
  await page.check("#setting-vpad-enabled");
  await page.click("#settings-form button[type=submit]");

  await page.fill("#url-input", SAMPLE_URL);
  await page.click("#launch");
  const proxiedFrame = await page.waitForEvent("framenavigated", {
    predicate: (candidate) => candidate.url().includes("/scramjet/"),
    timeout: 45000,
  });
  await proxiedFrame.waitForLoadState("domcontentloaded", { timeout: 45000 });
  await delay(400);

  const padIds = await proxiedFrame.evaluate(() => navigator.getGamepads().map((pad) => pad?.id));
  record(
    "Keyboard virtual gamepad is injected into the proxied frame",
    padIds.includes("Cloud Gaming Virtual Gamepad (keyboard)"),
    JSON.stringify(padIds)
  );

  await proxiedFrame.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "w", code: "KeyW", bubbles: true })));
  await delay(60);
  const axis = await proxiedFrame.evaluate(() => navigator.getGamepads()[0]?.axes[1]);
  await proxiedFrame.evaluate(() => window.dispatchEvent(new KeyboardEvent("keyup", { key: "w", code: "KeyW", bubbles: true })));
  await proxiedFrame.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true })));
  await delay(60);
  const jump = await proxiedFrame.evaluate(() => navigator.getGamepads()[0]?.buttons[0]?.pressed);
  await proxiedFrame.evaluate(() => window.dispatchEvent(new KeyboardEvent("keyup", { key: " ", code: "Space", bubbles: true })));
  record("WASD and Space map to virtual stick and A button", typeof axis === "number" && axis < 0 && jump === true, `axis ${axis}, A ${jump}`);

  await proxiedFrame.evaluate(() => {
    const video = document.createElement("video");
    video.id = "audio-probe";
    document.body.append(video);
  });
  await page.click("#audio-mute");
  await delay(2300);
  const muted = await proxiedFrame.evaluate(() => document.querySelector("#audio-probe")?.muted);
  await page.click("#audio-mute");
  await delay(2300);
  const unmuted = await proxiedFrame.evaluate(() => ({
    muted: document.querySelector("#audio-probe")?.muted,
    volume: document.querySelector("#audio-probe")?.volume,
  }));
  record("Audio mute toggle reaches the proxied media element", muted === true && unmuted.muted === false, JSON.stringify(unmuted));

  await page.click("#panic");
  await delay(250);
  const panicMuted = await proxiedFrame.evaluate(() => document.querySelector("#audio-probe")?.muted);
  record("Panic mode auto-mutes session audio", panicMuted === true, "decoy active");

  await page.keyboard.press("Escape");
  await delay(2300);
  const restored = await proxiedFrame.evaluate(() => document.querySelector("#audio-probe")?.muted);
  record("Restoring from panic unmutes session audio", restored === false, "shell restored");

  await page.close();
}
