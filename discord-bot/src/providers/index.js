import { EmbedBuilder } from 'discord.js';
import { truncate } from '../config.js';
import { cleanError } from './shared.js';
import { deployBeacon } from './beacon.js';
import { deployVercel } from './vercel.js';
import { deployZeroDeploy } from './zerodeploy.js';
import { deployCool } from './cool.js';
import { deployBlue83 } from './blue83.js';
import { deployWhDrop } from './whdrop.js';
import { deployHereNow } from './herenow.js';
import { deployZipsite } from './zipsite.js';
import { deployAnyShare } from './anyshare.js';
import { deployFlypod } from './flypod.js';
import { deployHarvis } from './harvis.js';
import { deployDeedPage } from './deedpage.js';
import { deployWaft } from './waft.js';
import { deployShipStatic } from './shipstatic.js';
import { deployDropCat } from './dropcat.js';
import { checkSiteFilters, formatFilterLine } from './lockfilters.js';

/**
 * Provider registry. Each deploy function resolves to `{ url, note? }` or
 * throws with a message that is safe to show in Discord.
 *
 * Only hosts that need NO account, login, token or API key are registered.
 * beacon and Vercel temporary deploy the FULL dist/ (game covers, VM images,
 * cloak assets). The other hosts have lower size/file limits, so they use an
 * optimized build: cover art is compressed and inlined as data URLs (no
 * broken game pictures), heavy VM/terminal/BoxedWine files over 300 KB, the
 * large apps/wispcraft/ engine and docs/source maps are left out. The small
 * tier uses smaller covers so Flypod's and waft's 30 MB limits fit; the tiny
 * tier fits deed.page's 25 MB limit. See docs/DISCORD_BOT_PROVIDERS_AUDIT.md.
 */
export const PROVIDERS = {
  beacon: { label: 'beacon.host (no login, full build)', deploy: deployBeacon },
  vercel: { label: 'Vercel temporary (no login, full build)', deploy: deployVercel },
  zerodeploy: { label: 'ZeroDeploy (no login, optimized)', deploy: deployZeroDeploy },
  cool: { label: 'Cool Computers (no login, optimized)', deploy: deployCool },
  blue83: { label: '83blue (no login, optimized)', deploy: deployBlue83 },
  whdrop: { label: 'wh-drop xdr.no (no login, optimized)', deploy: deployWhDrop },
  herenow: { label: 'here.now (no login, optimized)', deploy: deployHereNow },
  zipsite: { label: 'zipsite.eu (no login, optimized)', deploy: deployZipsite },
  anyshare: { label: 'anyshare.ai (no login, optimized)', deploy: deployAnyShare },
  flypod: { label: 'flypod.dev (no login, small build)', deploy: deployFlypod },
  harvis: { label: 'harvis.dev (no login, optimized)', deploy: deployHarvis },
  deedpage: { label: 'deed.page (no login, tiny build)', deploy: deployDeedPage },
  waft: { label: 'waft.page (no login, small build)', deploy: deployWaft },
  shipstatic: { label: 'ShipStatic (no login, optimized)', deploy: deployShipStatic },
  dropcat: { label: 'DropCat (no login, optimized)', deploy: deployDropCat },
};

export const PROVIDER_NAMES = Object.keys(PROVIDERS);

function normalizeProviderList(providersList) {
  const requested = Array.isArray(providersList) ? providersList : [providersList];
  const flattened = requested
    .flatMap((name) => String(name ?? '').split(/[\s,]+/))
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);

  if (flattened.length === 0 || flattened.includes('all')) {
    return PROVIDER_NAMES.filter((name) => PROVIDERS[name].scheduled !== false);
  }

  return [...new Set(flattened)];
}

/**
 * Deploy the configured SITE_BUILD_DIR to every requested provider in
 * parallel. A failing provider never cancels the others; its error becomes a
 * row in the returned summary and in the Discord embed.
 */
const PROVIDER_TIMEOUT_MS = 35 * 60 * 1000;

/** Reject after `ms` so one slow host cannot hold up the whole refresh. */
function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function deployProviders(providersList = PROVIDER_NAMES, { log = console.log } = {}) {
  const names = normalizeProviderList(providersList);
  const startedAt = Date.now();

  const settled = await Promise.allSettled(
    names.map(async (name) => {
      const provider = PROVIDERS[name];
      if (!provider) throw new Error(`Unknown provider "${name}". Valid: all, ${PROVIDER_NAMES.join(', ')}`);
      log(`[${name}] deploying…`);
      const result = await withTimeout(provider.deploy(), PROVIDER_TIMEOUT_MS, provider.label);
      log(`[${name}] live at ${result.url}${result.note ? ` (${result.note})` : ''}`);
      return { name, provider, result };
    }),
  );

  const results = settled.map((outcome, index) => {
    const name = names[index];
    const label = PROVIDERS[name]?.label ?? name;

    if (outcome.status === 'fulfilled') {
      return {
        provider: name,
        label,
        ok: true,
        url: outcome.value.result.url,
        note: outcome.value.result.note ?? '',
        error: '',
      };
    }

    const reason = outcome.reason;
    const message = reason instanceof Error ? reason.message : String(reason);
    const cleaned = cleanError(message, 300) || 'unknown error';
    log(`[${name}] failed: ${cleaned}`);
    return { provider: name, label, ok: false, url: '', note: '', error: cleaned };
  });

  const successes = results.filter((row) => row.ok).length;

  return {
    results,
    successes,
    failures: results.length - successes,
    startedAt,
    finishedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    summary: formatSummary({ results, successes, durationMs: Date.now() - startedAt }),
  };
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Build the Discord embed for a deploy run. */
export async function buildDeployEmbed(run, { trigger = 'scheduled' } = {}) {
  const title =
    trigger === 'manual' || trigger === 'workflow'
      ? '🚀 Manual deployment'
      : trigger === 'startup'
        ? '🛰️ Bot online — links deployed'
        : '🛰️ Hourly link refresh';
  const color = run.failures === 0 ? 0x57f287 : run.successes > 0 ? 0xf0b232 : 0xed4245;
  const total = run.results.length;
  const seconds = (run.durationMs / 1000).toFixed(0);
  const headline =
    run.failures === 0
      ? `All ${total} host${total === 1 ? '' : 's'} updated`
      : run.successes === 0
        ? `Nothing deployed`
        : `${run.successes} of ${total} hosts updated`;
  const failed = run.results.filter((row) => !row.ok);

  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(color)
    .setDescription(
      [
        `**${headline}** in ${seconds}s`,
        failed.length ? `Failed: ${failed.map((row) => row.label).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({
      text:
        trigger === 'manual'
          ? 'Triggered with /deploy'
          : trigger === 'workflow'
            ? 'Triggered from GitHub Actions'
            : 'Refreshes every hour',
    })
    .setTimestamp(new Date(run.finishedAt ?? Date.now()));

  const filterResults = await Promise.all(
    run.results.map((row) => (row.ok ? checkSiteFilters(row.url) : Promise.resolve(null))),
  );

  for (let index = 0; index < run.results.length; index += 1) {
    const row = run.results[index];
    const filterLine = formatFilterLine(filterResults[index]);
    const value = row.ok
      ? [
          `**[${hostOf(row.url)}](${row.url})**`,
          row.note ? `-# ${truncate(row.note, 180)}` : '',
          filterLine ? `-# ${filterLine}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : `-# ${truncate(row.error || 'unknown error', 300)}`;
    embed.addFields({ name: `${row.ok ? '✅' : '❌'} ${row.label}`, value });
  }

  return embed;
}

/** Plain-text version of a run, used for logs and non-Discord callers. */
export function formatSummary(run) {
  const lines = run.results.map((row) =>
    row.ok ? `  ✅ ${row.label}: ${row.url}${row.note ? ` — ${row.note}` : ''}` : `  ❌ ${row.label}: ${row.error}`,
  );
  return [`Deployment finished in ${(run.durationMs / 1000).toFixed(0)}s (${run.successes}/${run.results.length} live):`, ...lines].join('\n');
}
