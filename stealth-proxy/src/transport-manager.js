import { UPSTREAMS, CONFIG } from './upstreams.js';

class TransportManager {
  constructor() {
    this.nodes = UPSTREAMS.map(node => ({
      ...node,
      latency: 0,
      status: 'unknown', // 'healthy', 'degraded', 'dead'
      failures: 0
    }));
    this.activeNodeIndex = 0;
    this.initHealthCheck();
  }

  async initHealthCheck() {
    await this.checkAllHealth();
    setInterval(() => this.checkAllHealth(), CONFIG.healthCheckIntervalMs);
  }

  async checkAllHealth() {
    for (let node of this.nodes) {
      const start = performance.now();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.timeoutMs);

        let pingUrl = node.url;
        if (node.type === 'wisp') {
          pingUrl = node.url.replace(/^wss?:\/\//, 'https://') + '/ping';
        } else if (node.type === 'bare') {
          pingUrl = node.url + 'metadata';
        }

        const res = await fetch(pingUrl, { method: 'HEAD', signal: controller.signal }).catch(() => null);
        clearTimeout(timeoutId);

        const latency = Math.round(performance.now() - start);
        node.latency = latency;

        if (res && (res.ok || res.status < 500)) {
          node.status = 'healthy';
          node.failures = 0;
        } else {
          node.failures++;
          node.status = node.failures > 2 ? 'dead' : 'degraded';
        }
      } catch {
        node.failures++;
        node.latency = 9999;
        node.status = 'dead';
      }
    }
    // Sort nodes by status and latency
    this.nodes.sort((a, b) => {
      const score = (n) => (n.status === 'healthy' ? 0 : n.status === 'degraded' ? 1 : 2);
      if (score(a) !== score(b)) return score(a) - score(b);
      return a.latency - b.latency;
    });
  }

  getActiveNode(targetDomain = null) {
    // Check domain pinning
    if (targetDomain) {
      const pinned = this.nodes.find(n => n.pinnedDomains && n.pinnedDomains.includes(targetDomain) && n.status !== 'dead');
      if (pinned) return pinned;
    }

    // Find best healthy node
    const healthy = this.nodes.find(n => n.status === 'healthy' || n.status === 'degraded');
    return healthy || this.nodes[0];
  }

  async executeWithFailover(taskFn, targetDomain = null) {
    let lastError = null;
    for (let attempt = 0; attempt < CONFIG.maxRetries; attempt++) {
      const node = this.getActiveNode(targetDomain);
      try {
        const result = await taskFn(node);
        return result;
      } catch (err) {
        lastError = err;
        console.warn(`Upstream node ${node.id} failed (attempt ${attempt + 1}):`, err);
        node.failures++;
        if (node.failures >= 2) {
          node.status = 'dead';
        }
      }
    }
    throw lastError || new Error('All upstream transport nodes exhausted.');
  }
}

export const transportManager = new TransportManager();
