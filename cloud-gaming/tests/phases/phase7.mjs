/*
 * Phase 7 — direct (unproxied) streaming surface.
 *
 * The smoke server is started without provider credentials, so this phase pins
 * the "nothing configured" behavior: the page must still load, explain itself,
 * and never ask the browser for a secret.
 */
export async function run({ context, baseUrl, record, delay }) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(`${baseUrl}/direct.html`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelectorAll("#provider option").length > 0 || document.querySelector("#status")?.dataset.state === "error",
    null,
    { timeout: 15000 }
  );

  record(
    "Direct stream page loads",
    (await page.title()).includes("Direct stream"),
    await page.title()
  );

  const options = await page.evaluate(() =>
    [...document.querySelectorAll("#provider option")].map((option) => ({
      value: option.value,
      disabled: option.disabled,
    }))
  );
  record(
    "Direct stream provider picker lists the broker's providers",
    options.length === 3 &&
      ["gamelift", "generic", "host"].every((id) => options.some((option) => option.value === id)),
    JSON.stringify(options)
  );

  const status = await page.evaluate(() => {
    const pill = document.querySelector("#status");
    return { text: pill.textContent.trim(), state: pill.dataset.state };
  });
  record(
    "Direct stream page reports its configuration state",
    status.state === "error" && /not configured/i.test(status.text),
    `${status.text} (${status.state})`
  );

  const hint = await page.textContent("#setup-hint");
  record(
    "Unconfigured page names the env vars to set",
    /GAMELIFT_STREAMS_|STREAM_OFFER_URL|AWS_/.test(hint || ""),
    hint?.slice(0, 120) || "(empty)"
  );

  const reachable = await page.evaluate(async () => {
    const response = await fetch("/api/stream/providers");
    return { ok: response.ok, body: await response.json() };
  });
  record(
    "Direct stream broker answers with provider state",
    reachable.ok &&
      Array.isArray(reachable.body.providers) &&
      reachable.body.providers.length === 3 &&
      ["gamelift", "generic", "host"].every((id) =>
        reachable.body.providers.some((provider) => provider.id === id)
      ),
    JSON.stringify(reachable.body.providers.map((provider) => provider.id))
  );

  const serialized = JSON.stringify(reachable.body);
  record(
    "Direct stream broker never returns credentials",
    !/"(accessKeyId|secretAccessKey|sessionToken|token|authorization)"/i.test(serialized),
    "no credential fields in the payload"
  );

  await page.click("#start");
  await delay(400);
  const afterStart = await page.evaluate(() => ({
    startDisabled: document.querySelector("#start").disabled,
    log: document.querySelector("#log").textContent,
  }));
  record(
    "Start without a configured provider fails without breaking the page",
    afterStart.startDisabled === false && pageErrors.length === 0,
    pageErrors.join(" | ") || "no page errors"
  );

  const shell = await page.evaluate(async () => {
    const response = await fetch("/");
    return response.ok ? await response.text() : "";
  });
  record(
    "Home screen links to the direct stream page",
    shell.includes("./direct.html"),
    "launcher action present"
  );

  await page.close();
}
