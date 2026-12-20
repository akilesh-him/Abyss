#!/usr/bin/env node
import http from 'node:http';
import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';
import { env, envList, resolveBuildDir, truncate } from './config.js';
import {
  PROVIDERS,
  PROVIDER_NAMES,
  buildDeployEmbed,
  deployProviders,
  formatSummary,
} from './providers/index.js';

const token = env('DISCORD_BOT_TOKEN');
const clientId = env('DISCORD_CLIENT_ID');
const guildId = env('DISCORD_GUILD_ID');
const channelId = env('DISCORD_CHANNEL_ID');
const allowedUserIds = new Set(envList('ALLOWED_USER_IDS'));
const rawInterval = env('DEPLOY_INTERVAL_MS', '3600000');
const intervalMs = Number.parseInt(rawInterval, 10);
// GitHub Actions runs one deploy cycle and exits: `node src/index.js --once`.
const once = process.argv.includes('--once');

if (!token) {
  console.error('DISCORD_BOT_TOKEN is missing. Copy discord-bot/.env.example to discord-bot/.env and fill it in.');
  process.exit(1);
}
if (!Number.isFinite(intervalMs) || intervalMs < 0) {
  console.error(`DEPLOY_INTERVAL_MS must be 0 or a positive number, got "${rawInterval}".`);
  process.exit(1);
}

/** The run currently in progress, if any. Guards against overlapping deploys. */
let activeRun = null;
let lastRun = null;
let timer = null;

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const deployCommand = new SlashCommandBuilder()
  .setName('deploy')
  .setDescription('Deploy the site now and post fresh live links.')
  .setDMPermission(false)
  .addStringOption((option) =>
    option
      .setName('provider')
      .setDescription('Which host to deploy to')
      .setRequired(true)
      .addChoices(
        { name: 'All providers', value: 'all' },
        ...PROVIDER_NAMES.map((name) => ({
          name: PROVIDERS[name].label.slice(0, 100),
          value: name,
        })),
      ),
  );

function isAllowed(userId) {
  return allowedUserIds.size === 0 || allowedUserIds.has(userId);
}

async function notifyChannel(run, trigger) {
  if (!channelId) {
    console.warn('DISCORD_CHANNEL_ID is not set; links were not posted to Discord.');
    return;
  }

  const channel = await client.channels.fetch(channelId).catch((error) => {
    console.error(`Could not fetch channel ${channelId}: ${error.message}`);
    return null;
  });
  if (!channel?.isTextBased()) {
    console.error(`Channel ${channelId} is missing or not text based.`);
    return;
  }

  await channel.send({ embeds: [await buildDeployEmbed(run, { trigger })] });
}

/**
 * Run one deployment across the requested providers, then post the result.
 * Returns `{ skipped: true }` when another deployment is already running.
 */
async function runDeployment({ trigger = 'scheduled', providers = ['all'], notify = trigger !== 'manual' } = {}) {
  if (activeRun) {
    return { skipped: true, activeSince: activeRun.startedAt };
  }

  activeRun = { trigger, providers, startedAt: Date.now() };
  try {
    const run = await deployProviders(providers);
    lastRun = { ...run, trigger };
    console.log(formatSummary(run));
    if (notify) {
      await notifyChannel(run, trigger).catch((error) => console.error(`Posting to Discord failed: ${error.message}`));
    }
    return run;
  } finally {
    activeRun = null;
  }
}

/** Schedule the next run only after the current one settles (no overlap). */
function scheduleNext() {
  if (intervalMs === 0) {
    console.log('Automatic posting is disabled (DEPLOY_INTERVAL_MS=0).');
    return;
  }

  timer = setTimeout(async () => {
    try {
      const result = await runDeployment({ trigger: 'scheduled' });
      if (result.skipped) console.warn('Skipped scheduled run: a deployment is already in progress.');
    } catch (error) {
      console.error(`Scheduled deployment failed: ${truncate(error.message || error, 400)}`);
    }
    scheduleNext();
  }, intervalMs);

  console.log(`Next automatic deployment in ${(intervalMs / 60_000).toFixed(0)} minute(s).`);
}

async function registerCommands() {
  const body = deployCommand.toJSON();
  if (guildId) {
    await client.application.commands.set([body], guildId);
    console.log(`Registered /deploy in guild ${guildId}.`);
  } else {
    await client.application.commands.set([body]);
    console.log('Registered /deploy globally (can take up to an hour to appear).');
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'deploy') return;

  if (!isAllowed(interaction.user.id)) {
    await interaction.reply({
      content: 'You are not allowed to deploy. Ask the bot owner to add your user ID to ALLOWED_USER_IDS.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const provider = interaction.options.getString('provider', true);

  if (activeRun) {
    await interaction.reply({
      content: `A ${activeRun.trigger} deployment is already running (started ${Math.round((Date.now() - activeRun.startedAt) / 1000)}s ago). Try again when it finishes.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply();
  try {
    const run = await runDeployment({ trigger: 'manual', providers: [provider] });
    await interaction.editReply({ embeds: [await buildDeployEmbed(run, { trigger: 'manual' })] });

    // Also drop the links in the configured channel when that is a different one.
    if (channelId && channelId !== interaction.channelId) {
      await notifyChannel(run, 'manual').catch((error) => console.error(`Posting to Discord failed: ${error.message}`));
    }
  } catch (error) {
    console.error(`Manual deployment failed: ${error.message}`);
    await interaction.editReply({ content: `Deployment failed: ${truncate(error.message || error, 1500)}` });
  }
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}.`);
  console.log(`Deploying from ${resolveBuildDir()}`);

  if (once) {
    const requested = envList('DEPLOY_PROVIDERS');
    let exitCode = 0;
    try {
      const run = await runDeployment({
        trigger: env('DEPLOY_TRIGGER', 'scheduled'),
        providers: requested.length ? requested : ['all'],
        notify: true,
      });
      if (run.skipped) {
        console.warn('Deployment skipped: another run is in progress.');
      } else if (run.successes === 0) {
        console.error('No provider succeeded.');
        exitCode = 1;
      }
    } catch (error) {
      console.error(`Deployment failed: ${truncate(error.message || error, 400)}`);
      exitCode = 1;
    }
    client.destroy();
    process.exit(exitCode);
  }

  try {
    await registerCommands();
  } catch (error) {
    console.error(`Slash command registration failed: ${error.message}`);
  }

  scheduleNext();

  // One immediate deployment on boot, then the hourly loop above.
  try {
    const run = await runDeployment({ trigger: 'startup' });
    if (run.skipped) console.warn('Startup deployment skipped: another run is in progress.');
  } catch (error) {
    console.error(`Startup deployment failed: ${truncate(error.message || error, 400)}`);
  }
});

client.on(Events.Error, (error) => console.error(`Discord client error: ${error.message}`));

// Long-running mode exposes a tiny health endpoint. One-shot runs (GitHub
// Actions) do not open a port, so the job can exit as soon as the deploy ends.
// The repo's own .env uses PORT for the site dev server, so use BOT_PORT or 3000.
const port = Number.parseInt(env('BOT_PORT', '3000'), 10);
let healthServer = null;

if (!once) {
  healthServer = http.createServer((req, res) => {
    const body = JSON.stringify({
      ok: true,
      uptimeSeconds: Math.round(process.uptime()),
      deploying: Boolean(activeRun),
      providers: PROVIDER_NAMES,
      lastRun: lastRun
        ? {
            trigger: lastRun.trigger,
            finishedAt: new Date(lastRun.finishedAt).toISOString(),
            live: lastRun.successes,
            total: lastRun.results.length,
            failures: lastRun.results
              .filter((row) => !row.ok)
              .map((row) => ({ provider: row.provider, error: truncate(row.error, 160) })),
          }
        : null,
    });

    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  });

  healthServer.on('error', (error) => {
    console.error(`Health server could not bind port ${port}: ${error.message}`);
  });

  healthServer.listen(port, () => {
    const address = healthServer.address();
    const boundPort = typeof address === 'object' && address ? address.port : port;
    console.log(`Health check listening on http://0.0.0.0:${boundPort}/`);
  });
}

function shutdown(signal) {
  console.log(`\n${signal} received, shutting down.`);
  if (timer) clearTimeout(timer);
  if (healthServer) healthServer.close();
  client.destroy();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

client.login(token).catch((error) => {
  console.error(`Discord login failed: ${error.message}`);
  console.error('Check DISCORD_BOT_TOKEN and that the bot is invited to your server.');
  // Tear down the gateway client and the listener, then let the event loop
  // drain naturally (calling process.exit here trips a libuv assertion on Windows).
  client.destroy();
  if (healthServer) {
    healthServer.close(() => {
      process.exitCode = 1;
    });
  } else {
    process.exitCode = 1;
  }
});

if (!clientId) {
  console.warn('DISCORD_CLIENT_ID is not set; only the logged-in client is used for command registration.');
}
