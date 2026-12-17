import { EmbedBuilder } from 'discord.js';
import { env, truncate } from '../config.js';
import { cleanError } from './shared.js';
import { deployCloudflare } from './cloudflare.js';
import { deployWasmer } from './wasmer.js';
import { deploySurge } from './surge.js';
import { deployNovence } from './novence.js';
import { deployNetlify } from './netlify.js';
import { deployHereNow } from './herenow.js';
import { deployShipPage } from './shippage.js';
import { deployShipStatic } from './shipstatic.js';
import { deployShipSite } from './shipsite.js';
import { deployDropHtml } from './drophtml.js';
import { deployStasho } from './stasho.js';
import { deployBrewPage } from './brewpage.js';
import { deployDeed } from './deed.js';
import { checkSiteFilters, formatFilterLine } from './lockfilters.js';

/**
 * Provider registry. Each deploy function resolves to `{ url, note? }` or
 * throws with a message that is safe to show in Discord.
 */
export const PROVIDERS = {
  cloudflare: { label: 'Cloudflare Pages', deploy: deployCloudflare },
  wasmer: { label: 'Wasmer Edge', deploy: deployWasmer },
  surge: { label: 'Surge', deploy: deploySurge },
  // Free plan allows 20 deploys a month, so this one runs only when asked.
  novence: { label: 'Novence (on demand)', deploy: deployNovence, scheduled: false },
  // A production deploy costs credits, so this one runs only when asked.
  netlify: { label: 'Netlify (on demand)', deploy: deployNetlify, scheduled: false },
  // A permanent Site (API key + fixed slug) does not expire, so drop the (24h).
  herenow: {
    label: env('HERENOW_API_KEY') && env('HERENOW_SLUG') ? 'here.now' : 'here.now (24h)',
    deploy: deployHereNow,
  },
  // Single-file build in a one-file ZIP; anonymous drops last 7 days.
  shippage: {
    label: 'ship.page',
    deploy: deployShipPage,
  },
  // Lite mirror under ShipStatic's 50 MB / 500 file free limits; 3 days if anonymous.
  shipstatic: {
    label: 'ShipStatic',
    deploy: deployShipStatic,
  },
  // API-compatible with here.now; anonymous sites last 24 hours.
  shipsite: {
    label: 'ShipSite (24h)',
    deploy: deployShipSite,
  },
  // 7-day single-file drops on drophtml.run.
  drophtml: {
    label: 'DropHTML (7d)',
    deploy: deployDropHtml,
  },
  // IPFS drop, 4-hour claim window.
  stasho: {
    label: 'Stasho (4h)',
    deploy: deployStasho,
  },
  // Private 1-day lite mirror.
  brewpage: {
    label: 'BrewPage (1d)',
    deploy: deployBrewPage,
  },
  // Permanent site; keeps the same slug/token for the life of the process.
  deed: {
    label: 'deed.page',
    deploy: deployDeed,
  },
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
const PROVIDER_TIMEOUT_MS = 9 * 60 * 1000;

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
  const title = trigger === 'manual' ? '🚀 Manual deployment' : trigger === 'startup' ? '🛰️ Bot online — links deployed' : '🛰️ Hourly link refresh';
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
    .setFooter({ text: trigger === 'manual' ? 'Triggered with /deploy' : 'Refreshes every hour' })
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
