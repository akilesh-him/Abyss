import { transportManager } from './transport-manager.js';
import { encodePath } from './url-codec.js';

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('session-form');
  const input = document.getElementById('session-input');
  const statusEl = document.getElementById('system-status');

  // Update status indicator
  setInterval(() => {
    const active = transportManager.getActiveNode();
    if (statusEl) {
      statusEl.textContent = `Node: ${active.id} (${active.latency}ms - ${active.status})`;
      statusEl.className = `status-badge status-${active.status}`;
    }
  }, 3000);

  if (form && input) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      let val = input.value.trim();
      if (!val) return;

      if (!val.startsWith('http://') && !val.startsWith('https://')) {
        if (val.includes('.') && !val.includes(' ')) {
          val = 'https://' + val;
        } else {
          val = 'https://www.google.com/search?q=' + encodeURIComponent(val);
        }
      }

      const encoded = encodePath(val);
      const targetPath = `/assets/v2/data/${encoded}`;
      window.location.href = targetPath;
    });
  }

  // Panic Cloak Mechanism (Escape x2)
  let lastEscapeTime = 0;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const now = Date.now();
      if (now - lastEscapeTime < 400) {
        triggerPanicCloak();
      }
      lastEscapeTime = now;
    }
  });

  function triggerPanicCloak() {
    document.title = 'Google Docs - Untitled Document';
    const link = document.querySelector("link[rel*='icon']") || document.createElement('link');
    link.type = 'image/x-icon';
    link.rel = 'shortcut icon';
    link.href = 'https://ssl.gstatic.com/docs/documents/images/kix-favicon7.ico';
    document.getElementsByTagName('head')[0].appendChild(link);

    document.body.innerHTML = `
      <div style="font-family: Arial, sans-serif; padding: 40px; max-width: 800px; margin: 0 auto; color: #202124;">
        <div style="border-bottom: 1px solid #dadce0; padding-bottom: 12px; margin-bottom: 24px; font-size: 18px; font-weight: 500;">
          📄 Untitled Document <span style="font-size: 12px; color: #5f6368; margin-left: 12px;">All changes saved in Drive</span>
        </div>
        <div style="color: #5f6368; font-size: 14px; line-height: 1.6;">
          <p>Welcome to Google Docs. Start typing your notes, reports, or documentation here.</p>
          <div style="border: 1px solid #dadce0; border-radius: 4px; padding: 24px; min-height: 300px; margin-top: 16px; background: #fff;">
            <p style="color: #9aa0a6;">Type @ to insert...</p>
          </div>
        </div>
      </div>
    `;
    localStorage.clear();
    sessionStorage.clear();
    indexedDB.databases?.().then(dbs => {
      dbs.forEach(db => indexedDB.deleteDatabase(db.name));
    }).catch(() => {});
  }
});
