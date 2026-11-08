import { access, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const DASHBOARD_URL =
  process.env.ADSTERRA_DASHBOARD_URL || "https://publishers.adsterra.com/";
const PROFILE_DIR =
  process.env.ADSTERRA_PROFILE_DIR ||
  join(homedir(), ".tardigrade", "adsterra-playwright-profile");
const SCREENSHOT_DIR =
  process.env.ADSTERRA_SCREENSHOT_DIR ||
  join(homedir(), ".tardigrade", "adsterra-playwright-screenshots");

async function hasUsableDisplay(env) {
  if (env.WAYLAND_DISPLAY && env.XDG_RUNTIME_DIR) {
    try {
      await access(resolve(env.XDG_RUNTIME_DIR, env.WAYLAND_DISPLAY));
      return true;
    } catch {}
  }

  const display = /^:(\d+)(?:\.\d+)?$/.exec(env.DISPLAY || "");
  if (!display) return false;
  try {
    await access(`/tmp/.X11-unix/X${display[1]}`);
    return true;
  } catch {
    return false;
  }
}

export async function getHeadlessMode(env = process.env) {
  const configured = env.ADSTERRA_HEADLESS;
  if (configured === "true") return true;
  if (configured === "false") {
    if (!(await hasUsableDisplay(env))) {
      throw new Error(
        "ADSTERRA_HEADLESS=false requires a running X11 or Wayland desktop, but none is available in this Codespace. Unset ADSTERRA_HEADLESS to use headless mode, or run the command on a computer with a desktop session.",
      );
    }
    return false;
  }
  if (configured !== undefined)
    throw new Error("ADSTERRA_HEADLESS must be 'true' or 'false'.");
  return !(await hasUsableDisplay(env));
}

function parseArgs(args) {
  const [action, ...rest] = args;
  const values = {};
  for (let index = 0; index < rest.length; index += 1) {
    const key = rest[index];
    if (!key.startsWith("--") || !rest[index + 1] || rest[index + 1].startsWith("--"))
      throw new Error(`Expected a value after ${key}.`);
    values[key.slice(2)] = rest[++index];
  }
  return { action, values };
}

function websiteURL(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Provide a complete website URL, including https://.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Website URL must use HTTP(S) and must not contain credentials.");
  return url.origin;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} in the environment before running this command.`);
  return value;
}

async function firstVisible(locators) {
  for (const locator of locators) {
    const count = await locator.count();
    for (let index = 0; index < count; index += 1) {
      const candidate = locator.nth(index);
      if (await candidate.isVisible()) return candidate;
    }
  }
  return null;
}

async function clickByName(page, role, name) {
  const locator = await firstVisible([
    page.getByRole(role, { name }),
    ...(role === "button" ? [page.getByRole("link", { name })] : []),
    page.getByText(name),
  ]);
  if (!locator) throw new Error(`Could not find the ${role} named "${name}".`);
  await locator.click();
}

async function findWebsitesNavigation(page) {
  return firstVisible([
    page.getByRole("link", { name: /websites/i }),
    page.getByRole("button", { name: /websites/i }),
    page.getByText(/^websites$/i),
  ]);
}

async function waitForDashboard(page, { allowInteractiveLogin = false } = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + (allowInteractiveLogin ? 300_000 : 45_000);
  let nextStatusAt = startedAt + 5_000;
  let interactivePromptShown = false;
  while (Date.now() < deadline) {
    const websites = await findWebsitesNavigation(page);
    if (websites) return;

    const challenge = await firstVisible([
      page.locator('iframe[src*="challenges.cloudflare.com"]'),
      page.locator(".cf-turnstile"),
      page.getByText(/verify you are human|checking your browser|security verification/i),
    ]);
    if (challenge) {
      if (!allowInteractiveLogin) {
        throw new Error(
          `Adsterra is requesting a security check at ${page.url()}. Headless mode cannot complete it; run this on a desktop with ADSTERRA_HEADLESS=false.`,
        );
      }
      if (!interactivePromptShown) {
        console.log("Complete the Adsterra security check in the open browser; waiting up to 5 minutes.");
        interactivePromptShown = true;
      }
    }

    if (Date.now() - startedAt >= 15_000) {
      const loginForm = await firstVisible([
        page.locator("#text-field-login"),
        page.locator('input[name="login"]'),
      ]);
      if (loginForm) {
        if (!allowInteractiveLogin) {
          throw new Error(
            `Adsterra is still on its login page at ${page.url()} after submitting. Headless mode cannot complete the login/security check; run this on a desktop with ADSTERRA_HEADLESS=false.`,
          );
        }
        if (!interactivePromptShown) {
          console.log("Finish signing in through the open browser; waiting up to 5 minutes.");
          interactivePromptShown = true;
        }
      }
    }

    if (Date.now() >= nextStatusAt) {
      console.log(`Still waiting for the Adsterra dashboard (${page.url()}).`);
      nextStatusAt += 5_000;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error(`Timed out after 45 seconds waiting for the Adsterra dashboard at ${page.url()}.`);
}

async function loginIfNeeded(page, options) {
  const username = requiredEnv("ADSTERRA_USER");
  const password = requiredEnv("ADSTERRA_PASS");
  const cookieConsent = await firstVisible([
    page.getByRole("button", { name: /^deny$/i }),
    page.locator("#CybotCookiebotDialogBodyButtonDecline"),
  ]);
  if (cookieConsent) await cookieConsent.click();

  const usernameInput = await firstVisible([
    page.getByLabel(/email|username|login/i),
    page.locator(
      'input[type="email"], input[autocomplete="username"], input[name*="email" i], input[name="login"], #text-field-login',
    ),
  ]);
  const passwordInput = await firstVisible([
    page.getByLabel(/password/i),
    page.locator('input[type="password"], input[name="signin"], #password-signin'),
  ]);

  if (usernameInput && passwordInput) {
    await usernameInput.fill(username);
    await passwordInput.fill(password);
    const submit = await firstVisible([
      page.getByRole("button", { name: /log ?in|sign ?in|continue/i }),
      page.locator('button[type="submit"], input[type="submit"]'),
    ]);
    if (!submit) throw new Error("Login form was found, but its submit button was not.");
    await submit.click();
  }

  await waitForDashboard(page, options);
}

async function openWebsites(page) {
  await clickByName(page, "link", /websites/i);
  await page.getByText(/websites/i).first().waitFor({ state: "visible" });
}

async function findInput(page, labels, selectors) {
  const input = await firstVisible([
    ...labels.map((label) => page.getByLabel(label)),
    ...selectors.map((selector) => page.locator(selector)),
  ]);
  if (!input) throw new Error("Could not locate a required form field by its label.");
  return input;
}

async function addWebsite(page, { url, category, adUnits }) {
  await openWebsites(page);
  await clickByName(page, "button", /add website/i);

  const urlInput = await findInput(page, [/website.*(url|address)|^url$/i], [
    'input[type="url"]',
    'input[name*="url" i]',
    'input[placeholder*="url" i]',
  ]);
  await urlInput.fill(url);

  const categoryInput = await findInput(page, [/category/i], [
    'select[name*="category" i]',
    'input[name*="category" i]',
    '[role="combobox"]',
  ]);
  if ((await categoryInput.evaluate((element) => element.tagName)) === "SELECT") {
    await categoryInput.selectOption({ label: category });
  } else {
    await categoryInput.fill(category);
    const option = page.getByRole("option", { name: new RegExp(category, "i") }).first();
    if (await option.count()) await option.click();
  }

  for (const unit of adUnits) {
    const checkbox = await firstVisible([
      page.getByRole("checkbox", { name: new RegExp(unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }),
      page.getByLabel(new RegExp(unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")),
    ]);
    if (!checkbox) throw new Error(`Could not find the "${unit}" ad-unit checkbox.`);
    await checkbox.check();
  }

  await clickByName(page, "button", /^add$/i);
  const row = findWebsiteRow(page, url);
  await row.waitFor({ state: "visible", timeout: 30_000 });
  const status = await row.innerText();
  if (!/\bpending\b/i.test(status))
    throw new Error(`Website was submitted, but its row did not show Pending: ${status}`);
  console.log(`${url} was submitted and is Pending.`);
}

function findWebsiteRow(page, url) {
  return page.getByRole("row").filter({ hasText: url }).last();
}

async function getApprovedRow(page, url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await openWebsites(page);
    const row = findWebsiteRow(page, url);
    if (await row.count()) {
      const text = await row.innerText();
      if (/\bapproved\b/i.test(text)) return row;
      if (!/\bpending\b/i.test(text))
        throw new Error(`Website status is neither Pending nor Approved: ${text}`);
    } else {
      console.log(`${url} is not listed yet; checking again.`);
    }
    console.log(`${url} is still Pending; checking again in 2 minutes.`);
    await page.waitForTimeout(Math.min(120_000, Math.max(0, deadline - Date.now())));
  }
  throw new Error(`Approval timed out while waiting for ${url}.`);
}

async function extractCodeFromDialog(page) {
  const dialog = page.getByRole("dialog").last();
  await dialog.waitFor({ state: "visible", timeout: 15_000 });
  const snippets = [];
  const codeFields = dialog.locator("textarea, pre, code");
  for (let index = 0; index < await codeFields.count(); index += 1) {
    const field = codeFields.nth(index);
    const value = await field.inputValue().catch(() => "");
    const text = await field.textContent().catch(() => "");
    const content = value || text || "";
    if (content.trim()) snippets.push(content.trim());
  }
  const visibleText = await dialog.innerText();
  const scriptBlock = visibleText.match(/<script\b[\s\S]*?<\/script>/i)?.[0];
  const code = snippets.find((snippet) => /<script\b/i.test(snippet)) || scriptBlock;
  if (!code) throw new Error("The ad-code dialog opened, but no script block was readable.");

  const close = dialog.getByRole("button", { name: /close|done/i }).first();
  if (await close.count()) await close.click();
  else await page.keyboard.press("Escape");
  return code;
}

async function scrapeAdCodes(page, { url, adUnits, timeoutMs, outputPath }) {
  const row = await getApprovedRow(page, url, timeoutMs);
  const expand = await firstVisible([
    row.getByRole("button", { name: /expand|show|placements|details/i }),
    row.getByRole("button"),
  ]);
  if (!expand) throw new Error("Could not find the website row's placement expand button.");
  await expand.click();

  const result = { website: url, status: "Approved", adUnits: {} };
  for (const unit of adUnits) {
    const escapedUnit = unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const label = row.getByText(new RegExp(escapedUnit, "i")).first();
    await label.waitFor({ state: "visible", timeout: 15_000 });
    const group = label.locator(
      "xpath=ancestor::*[.//button[contains(translate(normalize-space(.), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'get code')]][1]",
    );
    const getCode = group.getByRole("button", { name: /get code/i }).first();
    await getCode.click();
    result.adUnits[unit] = await extractCodeFromDialog(page);
  }

  const destination = resolve(outputPath);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(result, null, 2)}\n`, { flag: "wx" });
  console.log(`Saved ad codes to ${destination}`);
}

async function withDashboard(task) {
  if (!process.env.ADSTERRA_USER || !process.env.ADSTERRA_PASS)
    throw new Error("Set ADSTERRA_USER and ADSTERRA_PASS in the environment.");
  await mkdir(PROFILE_DIR, { recursive: true });
  const headless = await getHeadlessMode();
  if (headless)
    console.log("Launching Chromium headless; no usable desktop display is available.");
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless,
    viewport: { width: 1440, height: 900 },
  });
  const page = context.pages()[0] || await context.newPage();
  try {
    await page.goto(DASHBOARD_URL, { waitUntil: "domcontentloaded" });
    await loginIfNeeded(page, { allowInteractiveLogin: !headless });
    await task(page);
  } catch (error) {
    await mkdir(SCREENSHOT_DIR, { recursive: true });
    const screenshot = join(SCREENSHOT_DIR, `failure-${Date.now()}.png`);
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => {});
    console.error(`Dashboard automation failed. Screenshot: ${screenshot}`);
    if (headless)
      console.error("If Adsterra needs manual CAPTCHA/MFA, rerun with a desktop display and ADSTERRA_HEADLESS=false.");
    throw error;
  } finally {
    await context.close();
  }
}

function usage() {
  console.error(
    "Usage:\n" +
      "  npm run adsterra -- add --url https://example.com --category Games --units \"Popunder,Native Banners\"\n" +
      "  npm run adsterra -- scrape --url https://example.com --units \"Popunder,Native Banners\" --timeout-minutes 60 --output ad-codes.json",
  );
  process.exitCode = 1;
}

async function main() {
  const { action, values } = parseArgs(process.argv.slice(2));
  if (!["add", "scrape"].includes(action)) return usage();
  const url = websiteURL(values.url || "");
  const adUnits = (values.units || "").split(",").map((unit) => unit.trim()).filter(Boolean);
  if (!adUnits.length) throw new Error("Provide one or more ad-unit names with --units.");

  if (action === "add") {
    if (!values.category) throw new Error("Provide a website category with --category.");
    await withDashboard((page) => addWebsite(page, {
      url,
      category: values.category,
      adUnits,
    }));
    return;
  }

  const timeoutMinutes = Number(values["timeout-minutes"] || 60);
  if (!Number.isInteger(timeoutMinutes) || timeoutMinutes < 1 || timeoutMinutes > 720)
    throw new Error("--timeout-minutes must be an integer from 1 to 720.");
  await withDashboard((page) => scrapeAdCodes(page, {
    url,
    adUnits,
    timeoutMs: timeoutMinutes * 60_000,
    outputPath: values.output || join(homedir(), ".tardigrade", "adsterra-ad-codes.json"),
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
