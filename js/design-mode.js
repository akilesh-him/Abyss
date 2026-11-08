/* Switchable Ivy-inspired shell. The original design remains available. */
(function () {
  'use strict';
  var KEY = 'tardigrade-design-mode';
  function readMode() {
    try { return localStorage.getItem(KEY) || 'ivy'; } catch (e) { return 'ivy'; }
  }
  function setMode(mode) {
    mode = mode === 'original' ? 'original' : 'ivy';
    document.body.classList.toggle('ivy-mode', mode === 'ivy');
    try { localStorage.setItem(KEY, mode); } catch (e) {}
    document.querySelectorAll('[data-design-mode]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-design-mode') === mode));
    });
  }
  function addSidebar() {
    if (document.querySelector('.ivy-sidebar')) return;
    var side = document.createElement('aside');
    side.className = 'ivy-sidebar';
    side.setAttribute('aria-label', 'Main navigation');
    side.innerHTML =
      '<div class="ivy-side-brand"><img src="img/tardigrade-icon.svg" alt=""><span>Tardigrade</span></div>' +
      '<nav class="ivy-side-nav">' +
      '<a href="#home"><span class="ivy-side-icon">⌂</span>Home</a>' +
      '<a href="#games"><span class="ivy-side-icon">▣</span>Games</a>' +
      '<a href="#apps"><span class="ivy-side-icon">▦</span>Apps</a>' +
      '<a href="#movies"><span class="ivy-side-icon">▤</span>Movies</a>' +
      '<a href="#browser"><span class="ivy-side-icon">◎</span>Browser</a>' +
      '<a href="#ai"><span class="ivy-side-icon">✧</span>AI</a>' +
      '<a href="#chat"><span class="ivy-side-icon">▢</span>Chat</a>' +
      '</nav><div class="ivy-side-spacer"></div><div class="ivy-side-bottom">' +
      '<a href="#settings" style="display:flex;align-items:center;gap:10px;min-height:36px;padding:0 10px;color:rgba(235,247,240,.72);text-decoration:none;font:600 12px Inter,sans-serif"><span class="ivy-side-icon">⚙</span>Settings</a>' +
      '<a href="https://discord.gg/MTUV9d4GVS" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;gap:10px;min-height:36px;padding:0 10px;color:rgba(235,247,240,.72);text-decoration:none;font:600 12px Inter,sans-serif"><span class="ivy-side-icon">◉</span>Discord</a>' +
      '<button type="button" data-design-mode="original">↶ Original design</button></div>';
    document.body.appendChild(side);
    var online = document.getElementById('home-online-count');
    if (online) {
      var pill = document.createElement('div');
      pill.className = 'ivy-online';
      pill.textContent = online.textContent || 'Currently online';
      document.body.appendChild(pill);
      new MutationObserver(function () { pill.textContent = online.textContent || 'Currently online'; }).observe(online, {childList:true,subtree:true,characterData:true});
    }
    side.addEventListener('click', function (event) {
      var modeButton = event.target.closest('[data-design-mode]');
      if (modeButton) setMode(modeButton.getAttribute('data-design-mode'));
    });
    document.addEventListener('click', function (event) {
      var link = event.target.closest('.ivy-side-nav a');
      if (!link) return;
      side.querySelectorAll('.ivy-side-nav a').forEach(function (a) {
        if (a === link) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
      });
    });
  }
  function addSettingsControl() {
    var appearance = document.querySelector('#v-settings .settings > .card:nth-child(2)');
    if (!appearance || appearance.querySelector('.ivy-mode-settings')) return;
    var heading = document.createElement('h3');
    heading.className = 'settings-subhead';
    heading.textContent = 'Design';
    var copy = document.createElement('p');
    copy.className = 'muted';
    copy.textContent = 'Choose the Ivy-inspired interface or restore the original Tardigrade design. This setting is saved on this device.';
    var group = document.createElement('div');
    group.className = 'ivy-mode-settings';
    group.innerHTML = '<button type="button" data-design-mode="ivy">Ivy Mode</button><button type="button" data-design-mode="original">Original Mode</button>';
    appearance.appendChild(heading);
    appearance.appendChild(copy);
    appearance.appendChild(group);
    group.addEventListener('click', function (event) {
      var button = event.target.closest('[data-design-mode]');
      if (button) setMode(button.getAttribute('data-design-mode'));
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    addSidebar();
    addSettingsControl();
    setMode(readMode());
    window.addEventListener('hashchange', addSettingsControl);
  });
})();
