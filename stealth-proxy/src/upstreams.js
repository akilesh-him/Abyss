/**
 * Upstream Registry & Backup Pool Configuration
 *
 * Instructions:
 * Plug in your backup transport servers below. Supported types:
 * - 'wisp': Multiplexed WebSocket transport URL (e.g., wss://node-1.example.com/ws/sync)
 * - 'bare': Bare transport server endpoint (e.g., https://node-2.example.com/bare/)
 * - 'relay': Secondary Cloudflare Worker relay endpoint (e.g., https://worker-relay.example.com/api/)
 */

export const UPSTREAMS = [
  {
    id: 'primary-wisp-node',
    type: 'wisp',
    url: 'wss://primary.telemetry-sync.net/ws/sync',
    priority: 1,
    weight: 10,
    pinnedDomains: ['api.github.com', 'auth.service.com']
  },
  {
    id: 'backup-wisp-node',
    type: 'wisp',
    url: 'wss://backup.telemetry-sync.net/ws/sync', // <-- PASTE YOUR WISP BACKUP URL HERE
    priority: 2,
    weight: 5,
    pinnedDomains: []
  },
  {
    id: 'relay-worker-node',
    type: 'relay',
    url: 'https://backup-worker.your-subdomain.workers.dev/api/v1/stream', // <-- PASTE YOUR CLOUDFLARE WORKER RELAY HERE
    priority: 3,
    weight: 3,
    pinnedDomains: []
  },
  {
    id: 'bare-upstream-node',
    type: 'bare',
    url: 'https://bare.your-domain.com/bare/', // <-- PASTE YOUR BARE SERVER URL HERE
    priority: 4,
    weight: 2,
    pinnedDomains: []
  }
];

export const CONFIG = {
  healthCheckIntervalMs: 30000,
  timeoutMs: 5000,
  maxRetries: 3
};
