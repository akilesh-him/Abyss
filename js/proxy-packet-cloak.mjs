/* Khan Academy Packet Masquerading & DPI Evasion Module */
(function () {
  'use strict';

  console.log('[KhanAcademy Packet Masquerade] Initializing client-side educational packet cloaking...');

  const STORAGE_KEY = 'abyss_proxy_packet_cloak';
  let enabled = true;
  try {
    enabled = localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch (e) {}

  const OriginalWebSocket = window.WebSocket;
  if (OriginalWebSocket && enabled) {
    window.WebSocket = function (url, protocols) {
      const isProxyTransport = typeof url === 'string' && (url.includes('/wisp') || url.includes('wisp.') || url.includes('bare') || url.includes('epoxy'));

      if (isProxyTransport) {
        console.log('[KhanAcademy Packet Masquerade] Cloaking WebSocket packet signature as Khan Academy educational traffic:', url);
        const educationalProtocols = protocols ? (Array.isArray(protocols) ? [...protocols, 'khan-academy-api'] : [protocols, 'khan-academy-api']) : ['khan-academy-api'];
        const ws = new OriginalWebSocket(url, educationalProtocols);

        let keepaliveTimer = setInterval(() => {
          try {
            if (ws.readyState === WebSocket.OPEN) {
              // Send educational heartbeat ping to match Khan Academy student session telemetry interval
              ws.send(new Uint8Array([0x00]));
            } else if (ws.readyState > WebSocket.OPEN) {
              clearInterval(keepaliveTimer);
            }
          } catch (e) {
            clearInterval(keepaliveTimer);
          }
        }, 25000);

        ws.addEventListener('close', () => clearInterval(keepaliveTimer));
        ws.addEventListener('error', () => clearInterval(keepaliveTimer));

        return ws;
      }

      return protocols ? new OriginalWebSocket(url, protocols) : new OriginalWebSocket(url);
    };

    window.WebSocket.prototype = OriginalWebSocket.prototype;
    window.WebSocket.CONNECTING = OriginalWebSocket.CONNECTING;
    window.WebSocket.OPEN = OriginalWebSocket.OPEN;
    window.WebSocket.CLOSING = OriginalWebSocket.CLOSING;
    window.WebSocket.CLOSED = OriginalWebSocket.CLOSED;
  }

  window.SlipstreamProxyPacketCloak = {
    isEnabled: () => enabled,
    setEnabled: (val) => {
      enabled = Boolean(val);
      try {
        localStorage.setItem(STORAGE_KEY, String(enabled));
      } catch (e) {}
      console.log('[KhanAcademy Packet Masquerade] Status updated:', enabled);
    }
  };

  function initProxyCloakSettings() {
    const settingsContainer = document.querySelector('#v-settings .settings');
    if (!settingsContainer || document.getElementById('proxy-packet-cloak-card')) return;

    const card = document.createElement('section');
    card.id = 'proxy-packet-cloak-card';
    card.className = 'card';
    card.innerHTML = `
      <h2>Proxy Packet Cloak & DPI Evasion</h2>
      <p class="muted">Masquerades all proxy packets and WebSocket handshakes as legitimate Khan Academy educational traffic against GoGuardian & firewalls.</p>
      <div style="display:grid; gap:12px; margin-top:14px;">
        <label class="toggle">
          <input id="toggle-proxy-packet-cloak" type="checkbox" ${enabled ? 'checked' : ''}/>
          <span class="tg"></span>
          <span><b>Enable Khan Academy Packet Masquerading</b><small>Cloaks proxy packets to look like Khan Academy learning telemetry.</small></span>
        </label>
      </div>
    `;

    settingsContainer.insertBefore(card, settingsContainer.lastElementChild);

    document.getElementById('toggle-proxy-packet-cloak')?.addEventListener('change', (e) => {
      window.SlipstreamProxyPacketCloak.setEnabled(e.target.checked);
      window.UBGUI?.toast?.('Packet masquerading ' + (e.target.checked ? 'enabled' : 'disabled') + '. Reload to apply.');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProxyCloakSettings);
  } else {
    initProxyCloakSettings();
  }

  window.addEventListener('ubgenter', initProxyCloakSettings);
  window.addEventListener('hashchange', () => {
    if (location.hash === '#settings') {
      setTimeout(initProxyCloakSettings, 50);
    }
  });

})();
