# Adsterra dashboard automation

This local Playwright utility submits a website and requested ad units through the visible publisher dashboard, then polls for approval and saves the displayed ad snippets as JSON. It uses the dashboard's visible UI, not an undocumented API. Dashboard markup can change; selector failures save a screenshot under `~/.tardigrade/adsterra-playwright-screenshots/`.

## Setup

1. Install the project dependencies with `npm install`.
2. Install Playwright's Chromium browser and system dependencies with `npx playwright install --with-deps chromium`.
3. Set `ADSTERRA_USER` and `ADSTERRA_PASS` in the shell environment. Never put them in frontend code or commit them.
4. The browser profile is persisted under `~/.tardigrade/adsterra-playwright-profile/` so the login session can be reused. Keep that folder private. `ADSTERRA_PROFILE_DIR` can override it.

The script uses a headed browser only when it detects an active local X11 or Wayland display; otherwise it runs headless. Set `ADSTERRA_HEADLESS=true` to force headless mode. `ADSTERRA_HEADLESS=false` requires a real desktop session and now fails with a clear error if one is unavailable. It does not use stealth plugins or bypass CAPTCHA/MFA. If a security check needs user interaction, run on a computer with a desktop session, complete the check, and the saved browser profile can be reused. Optional `ADSTERRA_DASHBOARD_URL`, `ADSTERRA_PROFILE_DIR`, and `ADSTERRA_SCREENSHOT_DIR` environment variables can customize the dashboard URL and local storage paths.

## Add a website

```sh
npm run adsterra -- add \
  --url https://example.com \
  --category Games \
  --units "Popunder,Native Banners"
```

The command confirms when the dashboard shows the submitted website as Pending. Choose category and ad-unit names exactly as shown in the dashboard.

## Retrieve approved ad code

```sh
npm run adsterra -- scrape \
  --url https://example.com \
  --units "Popunder,Native Banners" \
  --timeout-minutes 60 \
  --output "$HOME/.tardigrade/adsterra-ad-codes.json"
```

The scraper checks every two minutes until approval or timeout. By default it writes to `~/.tardigrade/adsterra-ad-codes.json`; `--output` can select another local path. It does not upload the snippets anywhere. Avoid committing the generated file unless you have reviewed its contents and intended to publish those placements.
