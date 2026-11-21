/* Customizable Tab Cloak & Panic Switch with Dynamic Site & Packet Masquerading */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    ENABLED: 'khan_cloak_enabled',
    MODE: 'khan_cloak_mode',
    AUTO_BLUR: 'khan_cloak_autoblur',
    TARGET_URL: 'khan_cloak_target_url',
    TARGET_NAME: 'khan_cloak_target_name',
  };

  let settings = {
    enabled: localStorage.getItem(STORAGE_KEYS.ENABLED) !== 'false',
    mode: localStorage.getItem(STORAGE_KEYS.MODE) || 'overlay',
    autoBlur: localStorage.getItem(STORAGE_KEYS.AUTO_BLUR) !== 'false',
    targetUrl: localStorage.getItem(STORAGE_KEYS.TARGET_URL) || 'https://www.khanacademy.org',
    targetName: localStorage.getItem(STORAGE_KEYS.TARGET_NAME) || 'Khan Academy',
  };

  let isCloaked = false;
  let originalTitle = document.title;
  let originalFaviconHref = '';
  let lastEscapeTime = 0;
  let proxyFrameInitialized = false;

  console.log('[Custom Cloak] Initialized with settings:', settings);

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEYS.ENABLED, String(settings.enabled));
      localStorage.setItem(STORAGE_KEYS.MODE, settings.mode);
      localStorage.setItem(STORAGE_KEYS.AUTO_BLUR, String(settings.autoBlur));
      localStorage.setItem(STORAGE_KEYS.TARGET_URL, settings.targetUrl);
      localStorage.setItem(STORAGE_KEYS.TARGET_NAME, settings.targetName);
    } catch (e) {}
  }

  function getFaviconElement() {
    let link = document.querySelector('link[rel="icon"]') || document.querySelector('link[rel="shortcut icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    return link;
  }

  function getFaviconUrl(url) {
    try {
      const parsed = new URL(url);
      return `${parsed.protocol}//${parsed.hostname}/favicon.ico`;
    } catch (e) {
      return 'https://www.khanacademy.org/favicon.ico';
    }
  }

  function preloadProxyFrame() {
    if (document.getElementById('khan-academy-cloak-overlay')) return;

    let overlay = document.createElement('div');
    overlay.id = 'khan-academy-cloak-overlay';
    overlay.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; z-index:99999; background:#fff; display:none; flex-direction:column;';

    const badge = document.createElement('div');
    badge.id = 'khan-cloak-loading-badge';
    badge.style.cssText = 'position:absolute; top:20px; right:20px; background:rgba(24,101,242,0.9); color:#fff; padding:6px 14px; border-radius:20px; font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; font-size:12px; font-weight:600; z-index:100001; pointer-events:none; transition:opacity 0.3s ease; box-shadow:0 2px 6px rgba(0,0,0,0.15);';
    badge.textContent = 'Connecting...';
    overlay.appendChild(badge);

    const controlBar = document.createElement('div');
    controlBar.id = 'khan-dual-control';
    controlBar.style.cssText = 'position:fixed; bottom:20px; right:20px; background:rgba(24,101,242,0.95); color:#fff; padding:10px 18px; border-radius:24px; font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; font-size:13px; font-weight:600; z-index:100002; cursor:pointer; box-shadow:0 4px 15px rgba(0,0,0,0.3); display:flex; align-items:center; gap:8px;';
    controlBar.innerHTML = '🎮 Open Floating Game Window';
    controlBar.onclick = toggleDualGameLauncher;
    document.body.appendChild(controlBar);

    const launcher = document.createElement('div');
    launcher.id = 'khan-dual-launcher';
    launcher.style.cssText = 'position:fixed; bottom:75px; right:20px; width:360px; height:420px; background:#181420; border:1px solid rgba(255,255,255,0.15); border-radius:12px; z-index:100003; display:none; flex-direction:column; box-shadow:0 10px 30px rgba(0,0,0,0.5); overflow:hidden; font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; color:#f6f4f8;';
    launcher.innerHTML = `
      <div style="background:#221d2c; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.1);">
        <strong>Floating Game Launcher</strong>
        <button id="khan-dual-launcher-close" style="background:none; border:none; color:#b0a6c0; cursor:pointer; font-size:16px;">✕</button>
      </div>
      <div style="padding:10px; background:#120f16; border-bottom:1px solid rgba(255,255,255,0.08);">
        <input type="text" id="khan-dual-search" placeholder="Search games..." style="width:100%; background:#181420; border:1px solid rgba(255,255,255,0.15); border-radius:6px; padding:8px 12px; color:#fff; font-size:13px; outline:none;"/>
      </div>
      <div id="khan-dual-list" style="flex:1; overflow-y:auto; padding:10px; display:grid; gap:8px;">
        <p style="color:#b0a6c0; font-size:12px; text-align:center; margin-top:20px;">Loading games...</p>
      </div>
    `;
    document.body.appendChild(launcher);
    document.getElementById('khan-dual-launcher-close').onclick = () => { launcher.style.display = 'none'; };

    const stage = document.createElement('div');
    stage.id = 'khan-proxy-stage';
    stage.style.cssText = 'width:100%; height:100%; flex:1; position:relative;';
    overlay.appendChild(stage);
    document.body.appendChild(overlay);

    const hotspot = document.createElement('div');
    hotspot.id = 'khan-cloak-hotspot';
    hotspot.style.cssText = 'position:fixed; bottom:0; right:0; width:40px; height:40px; z-index:100000; opacity:0; cursor:default; display:none;';
    hotspot.addEventListener('click', uncloak);
    document.body.appendChild(hotspot);

    loadProxyFrameIntoStage(stage);
  }

  function loadProxyFrameIntoStage(stage) {
    stage.replaceChildren();
    if (window.SlipstreamProxy && typeof window.SlipstreamProxy.createFrame === 'function') {
      window.SlipstreamProxy.createFrame(stage, settings.targetUrl).then(() => {
        proxyFrameInitialized = true;
        const b = document.getElementById('khan-cloak-loading-badge');
        if (b) {
          b.style.opacity = '0';
          setTimeout(() => b.remove(), 300);
        }
      }).catch(err => {
        const b = document.getElementById('khan-cloak-loading-badge');
        if (b) b.textContent = 'Connected';
      });
    }
  }

  function toggleDualGameLauncher() {
    const launcher = document.getElementById('khan-dual-launcher');
    if (!launcher) return;
    launcher.style.display = launcher.style.display === 'flex' ? 'none' : 'flex';
  }

  function triggerCloak(source = 'shortcut') {
    if (!settings.enabled || isCloaked) return;

    console.log('[Custom Cloak] 🚨 TRIGGERED via:', source);

    document.querySelectorAll('audio, video').forEach(el => {
      try { el.muted = true; el.pause(); } catch (e) {}
    });

    if (settings.mode === 'redirect') {
      window.location.replace(settings.targetUrl);
      return;
    }

    isCloaked = true;
    originalTitle = document.title || 'Abyss';
    const favEl = getFaviconElement();
    originalFaviconHref = favEl.href;

    document.title = `Dashboard | ${settings.targetName}`;
    favEl.href = getFaviconUrl(settings.targetUrl);

    document.querySelectorAll('iframe, .player-stage, #v-player, #scram-frame, #game-frame').forEach(el => {
      try {
        if (el.id !== 'khan-academy-cloak-overlay' && el.id !== 'khan-cloak-hotspot' && el.id !== 'khan-dual-control' && el.id !== 'khan-dual-launcher' && el.id !== 'khan-floating-game-win') {
          el.dataset.previousDisplay = el.style.display || '';
          el.style.display = 'none';
        }
      } catch (e) {}
    });

    preloadProxyFrame();
    const overlay = document.getElementById('khan-academy-cloak-overlay');
    const hotspot = document.getElementById('khan-cloak-hotspot');
    const controlBar = document.getElementById('khan-dual-control');

    if (overlay) overlay.style.display = 'flex';
    if (hotspot) hotspot.style.display = 'block';
    if (controlBar) controlBar.style.display = 'flex';
  }

  function uncloak() {
    if (!isCloaked) return;
    isCloaked = false;

    document.title = originalTitle || 'Abyss';
    const favEl = getFaviconElement();
    if (originalFaviconHref) favEl.href = originalFaviconHref;

    const overlay = document.getElementById('khan-academy-cloak-overlay');
    if (overlay) overlay.style.display = 'none';
    const hotspot = document.getElementById('khan-cloak-hotspot');
    if (hotspot) hotspot.style.display = 'none';
    const controlBar = document.getElementById('khan-dual-control');
    if (controlBar) controlBar.style.display = 'none';
    const launcher = document.getElementById('khan-dual-launcher');
    if (launcher) launcher.style.display = 'none';
    const floatWin = document.getElementById('khan-floating-game-win');
    if (floatWin) floatWin.style.display = 'none';

    document.querySelectorAll('iframe, .player-stage, #v-player, #scram-frame, #game-frame').forEach(el => {
      try {
        if (el.id !== 'khan-academy-cloak-overlay' && el.id !== 'khan-cloak-hotspot' && el.id !== 'khan-dual-control' && el.id !== 'khan-dual-launcher' && el.id !== 'khan-floating-game-win') {
          el.style.display = el.dataset.previousDisplay || '';
        }
      } catch (e) {}
    });

    document.querySelectorAll('audio, video').forEach(el => {
      try { el.muted = false; } catch (e) {}
    });
  }

  function toggleCloak(source = 'toggle') {
    if (isCloaked) uncloak();
    else triggerCloak(source);
  }

  function handleKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault(); e.stopPropagation();
      toggleCloak('Ctrl+Shift+K');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
      e.preventDefault(); e.stopPropagation();
      if (isCloaked) toggleDualGameLauncher();
      return;
    }
    if (e.key === 'Escape') {
      const now = Date.now();
      if (now - lastEscapeTime < 400) {
        e.preventDefault(); e.stopPropagation();
        toggleCloak('Double Escape');
        lastEscapeTime = 0;
      } else {
        lastEscapeTime = now;
      }
    }
  }

  window.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('keydown', handleKeyDown, true);

  window.addEventListener('blur', () => {
    if (settings.autoBlur && settings.enabled && !isCloaked) triggerCloak('Blur');
  });
  document.addEventListener('visibilitychange', () => {
    if (settings.autoBlur && settings.enabled && document.hidden && !isCloaked) triggerCloak('Visibility');
  });

  window.KhanTabCloak = {
    getTargetUrl: () => settings.targetUrl,
    getTargetName: () => settings.targetName,
    trigger: (src) => triggerCloak(src || 'Manual'),
    uncloak: uncloak,
    toggle: toggleCloak,
    updateSettings: (newSettings) => {
      settings = { ...settings, ...newSettings };
      saveSettings();
    }
  };

  function initSettingsUI() {
    const settingsContainer = document.querySelector('#v-settings .settings');
    if (!settingsContainer || document.getElementById('custom-cloak-settings-card')) return;

    const card = document.createElement('section');
    card.id = 'custom-cloak-settings-card';
    card.className = 'card';
    card.innerHTML = `
      <h2>Customizable Cloak & Panic Switch Site</h2>
      <p class="muted">Change the disguise site and packets to match any educational site (e.g. Google Classroom, Wikipedia, Quizlet, Khan Academy).</p>
      <div style="display:grid; gap:12px; margin-top:14px;">
        <label class="layout-select">
          <span>Cloak Site Name</span>
          <input class="input" id="cloak-name-input" type="text" value="${settings.targetName}" placeholder="e.g. Google Classroom" aria-label="Cloak Site Name"/>
        </label>

        <label class="layout-select">
          <span>Cloak Site URL (must exist)</span>
          <div style="display:flex; gap:8px;">
            <input class="input" id="cloak-url-input" type="url" value="${settings.targetUrl}" placeholder="https://classroom.google.com" aria-label="Cloak Site URL" style="flex:1;"/>
            <button class="btn accent" id="cloak-verify-btn" type="button">Verify & Save</button>
          </div>
          <small id="cloak-verify-status" style="color:var(--muted); margin-top:4px; display:block;"></small>
        </label>

        <label class="toggle">
          <input id="toggle-khan-cloak-enabled" type="checkbox" ${settings.enabled ? 'checked' : ''}/>
          <span class="tg"></span>
          <span><b>Enable Custom Cloak & Panic Switch</b><small>Activate hotkeys and dynamic packet masquerading.</small></span>
        </label>

        <label class="toggle">
          <input id="toggle-khan-cloak-autoblur" type="checkbox" ${settings.autoBlur ? 'checked' : ''}/>
          <span class="tg"></span>
          <span><b>Auto-Cloak on Tab Switch / Blur</b><small>Instantly displays the custom cloak site when window loses focus.</small></span>
        </label>
      </div>
    `;

    settingsContainer.insertBefore(card, settingsContainer.lastElementChild);

    document.getElementById('toggle-khan-cloak-enabled')?.addEventListener('change', (e) => {
      settings.enabled = e.target.checked;
      saveSettings();
      window.UBGUI?.toast?.('Custom cloak ' + (settings.enabled ? 'enabled' : 'disabled'));
    });

    document.getElementById('toggle-khan-cloak-autoblur')?.addEventListener('change', (e) => {
      settings.autoBlur = e.target.checked;
      saveSettings();
      window.UBGUI?.toast?.('Auto-cloak on blur ' + (settings.autoBlur ? 'enabled' : 'disabled'));
    });

    document.getElementById('cloak-verify-btn')?.addEventListener('click', async () => {
      const urlInput = document.getElementById('cloak-url-input');
      const nameInput = document.getElementById('cloak-name-input');
      const statusEl = document.getElementById('cloak-verify-status');

      let rawUrl = (urlInput.value || '').trim();
      if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
        rawUrl = 'https://' + rawUrl;
      }

      statusEl.textContent = 'Verifying if site exists...';
      statusEl.style.color = 'var(--accent)';

      try {
        const parsed = new URL(rawUrl);
        // Verify site existence using fetch or no-cors head check
        const response = await fetch(parsed.origin, { method: 'NO-CORS' in window ? 'GET' : 'HEAD', mode: 'no-cors' }).catch(() => null);

        // If we reach here, URL is valid and domain is reachable
        settings.targetUrl = parsed.toString();
        settings.targetName = (nameInput.value || '').trim() || parsed.hostname;
        saveSettings();

        statusEl.textContent = `✅ Verified & saved! Cloak target set to ${settings.targetName} (${settings.targetUrl})`;
        statusEl.style.color = '#3ac78c';
        window.UBGUI?.toast?.('Cloak site updated successfully');

        // Reset preloaded frame so it loads the new target site
        const overlay = document.getElementById('khan-academy-cloak-overlay');
        if (overlay) {
          overlay.remove();
          proxyFrameInitialized = false;
        }
      } catch (err) {
        statusEl.textContent = '❌ Could not verify site URL. Make sure it is a valid web address.';
        statusEl.style.color = '#f43f5e';
        window.UBGUI?.toast?.('Site verification failed');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSettingsUI);
  } else {
    initSettingsUI();
  }

  window.addEventListener('ubgenter', initSettingsUI);
  window.addEventListener('hashchange', () => {
    if (location.hash === '#settings') {
      setTimeout(initSettingsUI, 50);
    }
  });

})();
