/* UBGForever profile and account settings. */
(function () {
  'use strict';
  var U = window.UBGUI, store = window.UBGStore, esc = U.escapeHtml, toast = U.toast, fmt = U.formatTime;
  var root = null, tab = 'overview';
  var TABS = ['Overview', 'Profile', 'Account', 'Avatar', 'Shop', 'Library', 'Social', 'Challenges', 'Customize', 'Tools', 'Updates'];
  var accountClient = window.UBG_SUPABASE;
  var accountAuthAvailable = accountClient && accountClient.auth &&
    typeof accountClient.auth.signInWithPassword === 'function' &&
    typeof accountClient.auth.signUp === 'function';
  var accountSnapshot = { status: accountClient ? 'Checking account session…' : 'Account sign-in is unavailable.', user: null };
  var accountSyncPromise = accountClient
    ? import('./account-sync.mjs').then(function (module) {
        return module.createAccountSync({
          client: accountClient,
          getData: function () { return JSON.parse(store.export()); },
          setData: function (data) {
            var previous = store.export();
            store.import(JSON.stringify(data));
            if (!store.save()) {
              store.import(previous);
              throw new Error('Browser storage is full or unavailable. Account data was not loaded.');
            }
          },
          onStatus: function (next) {
            accountSnapshot = next;
            updateAccountPanel();
            updateAccountPage();
            updateSettingsAccount();
          }
        });
      }).catch(function (error) {
        accountSnapshot = { status: 'Account sync could not start: ' + error.message, user: null };
        updateAccountPanel();
        updateAccountPage();
        updateSettingsAccount();
        return null;
      })
    : Promise.resolve(null);

  function state() { return store.get(); }
  function download(name, data, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: type })); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
  }
  function applySettings() {
    var s = state().settings || {};
    document.body.classList.toggle('compact', !!s.compact);
    document.documentElement.classList.toggle('reduce-motion', !!s.reducedMotion);
  }
  function achievements() {
    var s = state();
    return [s.history.length >= 1 && 'First launch', s.history.length >= 5 && 'Getting started', s.favorites.length >= 5 && 'Curator', s.collections.length >= 1 && 'Collector', s.profile.xp >= 500 && 'XP hunter'].filter(Boolean);
  }
  function uniqueToday() { return new Set(state().history.filter(function (x) { return Date.now() - x.time < 86400000; }).map(function (x) { return x.name; })).size; }
  function row(left, right) { return '<div class="p-row"><span>' + left + '</span>' + (right || '') + '</div>'; }
  function empty(t) { return '<p>' + t + '</p>'; }
  function updateAccountPanel() {
    if (!root || root.hidden || tab !== 'account') return;
    var status = root.querySelector('#p-account-status');
    var form = root.querySelector('#p-account-form');
    var session = root.querySelector('#p-account-session');
    var email = root.querySelector('#p-account-email');
    if (status) status.textContent = accountSnapshot.status;
    if (form) form.hidden = !!accountSnapshot.user;
    if (session) session.hidden = !accountSnapshot.user;
    if (email) email.textContent = accountSnapshot.user ? accountSnapshot.user.email || '' : '';
  }
  function updateAccountPage() {
    var page = document.getElementById('v-account');
    if (!page) return;
    var status = page.querySelector('#account-page-status');
    var form = page.querySelector('#account-page-form');
    var session = page.querySelector('#account-page-session');
    var email = page.querySelector('#account-page-email');
    var nav = document.querySelector('.account-nav');
    if (status) status.textContent = accountSnapshot.status;
    if (form) form.hidden = !!accountSnapshot.user;
    if (session) session.hidden = !accountSnapshot.user;
    if (email) email.textContent = accountSnapshot.user ? accountSnapshot.user.email || '' : '';
    if (nav) nav.textContent = accountSnapshot.user ? 'Account' : 'Sign in';
  }
  function updateSettingsAccount() {
    var status = document.getElementById('settings-account-status');
    var link = document.getElementById('settings-account-link');
    if (status) status.textContent = accountSnapshot.user
      ? 'Signed in as ' + (accountSnapshot.user.email || 'your account') + '.'
      : accountSnapshot.status;
    if (link) link.textContent = accountSnapshot.user ? 'Manage account' : 'Sign in or create an account';
  }

  var panels = {
    overview: function () {
      var s = state(), xp = s.profile.xp || 0, lvl = s.profile.level || 1;
      var rec = (s.history.length ? s.history.map(function (x) { return x.name; }) : []);
      rec = rec.filter(function (n, i) { return rec.indexOf(n) === i; }).slice(0, 5);
      var counts = s.history.reduce(function (a, x) { a[x.name] = (a[x.name] || 0) + 1; return a; }, {});
      var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
      return '<div class="p-grid">' +
        '<div class="p-card"><span class="p-pill">Level ' + lvl + '</span><div class="p-stat">' + xp + ' XP</div><div class="p-meter"><i style="width:' + ((xp % 250) / 250 * 100) + '%"></i></div><p style="margin-top:10px">' + (250 - (xp % 250)) + ' XP until the next level.</p></div>' +
        '<div class="p-card"><h3>Favorites</h3><div class="p-stat">' + s.favorites.length + '</div><p>Games you marked to revisit.</p></div>' +
        '<div class="p-card"><h3>Play history</h3><div class="p-stat">' + s.history.length + '</div><p>Recent games tracked on this device.</p></div>' +
        '<div class="p-card wide"><h3>Play again</h3><div class="p-list">' + (rec.map(function (n) { return row(esc(n), '<span class="p-pill">Recent</span>'); }).join('') || empty('Play a few games and they will show up here.')) + '</div></div>' +
        '<div class="p-card"><h3>Top game</h3><p>' + (top ? esc(top) + ': ' + counts[top] + ' play' + (counts[top] === 1 ? '' : 's') + '.' : 'Start playing to build mastery.') + '</p></div>' +
        '<div class="p-card"><h3>Daily challenge</h3><p>Play 3 different games today: ' + Math.min(uniqueToday(), 3) + '/3</p></div></div>';
    },
    profile: function () {
      var s = state();
      return '<div class="p-grid"><div class="p-card wide"><h3>Player profile</h3>' +
        '<label class="p-label">Name<input class="input" id="p-name" maxlength="40" value="' + esc(s.profile.name) + '"></label>' +
        '<div class="p-picture-field"><span class="p-label">Profile picture</span><button class="p-btn p-picture-upload" id="p-open-avatar" type="button">Open Avatar Studio</button><p class="muted">Build a portrait, add cosmetics and save it on this browser.</p></div>' +
        '<label class="p-label">Bio<input class="input" id="p-bio" value="' + esc(s.profile.bio) + '"></label>' +
        '<div class="p-actions"><button class="p-btn primary" id="p-save" type="button">Save profile</button><button class="p-btn" id="p-export" type="button">Export profile</button></div></div>' +
        '<div class="p-card"><h3>Streak</h3><div class="p-stat">' + (s.profile.streak || 0) + ' days</div><p>Your local play streak.</p></div>' +
        '<div class="p-card"><h3>Achievements</h3><div class="p-stat">' + achievements().length + '</div><p>Milestones unlock automatically.</p></div></div>';
    },
    account: function () {
      return '<div class="p-grid"><div class="p-card wide"><h3>Tardigrade account</h3><p>Create an account or sign in with email and password to keep your profile data across devices. This does not use Google sign-in.</p><p><a class="p-account-link" href="#account/signin">Open the sign-in page →</a></p>' +
        (accountAuthAvailable
          ? '<form id="p-account-form" class="p-account-form"><label class="p-label">Email<input class="input" id="p-account-email-input" type="email" autocomplete="email" maxlength="254" required></label>' +
        '<label class="p-label">Password<input class="input" id="p-account-password" type="password" autocomplete="current-password" minlength="8" required></label>' +
        '<div class="p-actions"><button class="p-btn primary" id="p-account-signin" type="submit">Sign in</button><a class="p-btn" href="#account/signup">Create account</a></div></form>' +
        '<div id="p-account-session" class="p-account-session" hidden><p>Signed in as <strong id="p-account-email"></strong></p><button class="p-btn" id="p-account-signout" type="button">Sign out</button></div>'
          : '<p class="p-account-unavailable">Account sign-in is unavailable because the Supabase client did not load.</p>') +
        '<p id="p-account-status" class="p-account-status" role="status">' + esc(accountSnapshot.status) + '</p>' +
        '<p class="p-account-note">Your profile, progress, cosmetics, favorites, collections, history and settings sync to your account. Email verification may be required by the Supabase project settings. A project admin must run <code>supabase-account-data.sql</code> before cloud sync works. Account data is private and is not public leaderboard data.</p></div></div>';
    },
    library: function () {
      var s = state();
      return '<div class="p-grid">' +
        '<div class="p-card wide"><h3>Favorites</h3><div class="p-list">' + (s.favorites.map(function (n) { return row(esc(n), '<button class="p-btn" data-remove="' + esc(n) + '" type="button">Remove</button>'); }).join('') || empty('No favorites yet. Tap the star on any game.')) + '</div></div>' +
        '<div class="p-card wide"><h3>Recent history</h3><div class="p-list">' + (s.history.slice(0, 12).map(function (x) { return row(esc(x.name), '<small>' + fmt(x.time) + '</small>'); }).join('') || empty('No play history yet.')) + '</div></div>' +
        '<div class="p-card"><h3>Collections</h3><input class="input" id="p-coll" placeholder="New collection"><div class="p-actions"><button class="p-btn primary" id="p-coll-add" type="button">Create</button></div>' +
        '<div class="p-list">' + (s.collections.map(function (c) { return row(esc(c)); }).join('') || empty('No collections yet.')) + '</div></div></div>';
    },
    social: function () {
      var s = state();
      return '<div class="p-grid">' +
        '<div class="p-card"><h3>Friends</h3><input class="input" id="p-friend" placeholder="Friend name"><div class="p-actions"><button class="p-btn primary" id="p-friend-add" type="button">Add friend</button></div><div class="p-list">' + (s.friends.map(function (x) { return row(esc(x)); }).join('') || empty('Your friend list is empty.')) + '</div></div>' +
        '<div class="p-card"><h3>Leaderboard</h3><div class="p-actions"><button class="p-btn" id="p-leaderboard" type="button">View top ten</button></div></div>' +
        '<div class="p-card"><h3>Activity</h3><div class="p-list">' + (s.activity.slice(0, 8).map(function (x) { return row(esc(x.text), '<small>' + fmt(x.time) + '</small>'); }).join('') || empty('No activity yet.')) + '</div></div></div>';
    },
    challenges: function () {
      var s = state(), ach = achievements();
      return '<div class="p-grid"><div class="p-card wide"><h3>Challenges</h3><div class="p-list">' +
        row('Play 3 different games today', '<b>' + Math.min(uniqueToday(), 3) + '/3</b>') + row('Reach 50 XP', '<b>' + Math.min(s.profile.xp, 50) + '/50</b>') + '</div></div>' +
        window.SlipstreamLeaderboard.panel() + '<div class="p-card wide"><h3>Achievements</h3><div class="p-list">' + (ach.map(function (a) { return row(esc(a), '<span class="p-pill">Unlocked</span>'); }).join('') || empty('Keep playing to unlock achievements.')) + '</div></div></div>';
    },
    customize: function () {
      var s = state(), st = s.settings || {};
      return '<div class="p-grid"><div class="p-card wide"><h3>Theme</h3><p>Choose a color theme for the whole site.</p><div class="theme-grid">' +
        Object.keys(window.UBG.themes).map(function (k) { var t = window.UBG.themes[k]; return '<button type="button" class="theme-card' + (window.UBG.settings.theme === k ? ' on' : '') + '" data-theme-key="' + k + '"><span class="prev"><i style="background:' + t.bg + '"></i><i style="background:' + t.panel + '"></i><i style="background:' + t.accent + '"></i><i style="background:' + t.accent2 + '"></i></span><b>' + t.name + '</b></button>'; }).join('') + '</div></div>' +
        '<div class="p-card"><h3>Interface</h3><label class="p-check"><input type="checkbox" id="p-compact" ' + (st.compact ? 'checked' : '') + '> Compact layout</label><label class="p-check"><input type="checkbox" id="p-motion" ' + (st.reducedMotion ? 'checked' : '') + '> Reduced motion</label></div>' +
        '<div class="p-card"><h3>Share your setup</h3><p>Export your interface settings, or import a file from another install.</p><div class="p-actions"><button class="p-btn" id="p-theme-export" type="button">Export</button><button class="p-btn" id="p-theme-import" type="button">Import</button></div><input type="file" id="p-theme-file" accept="application/json" hidden></div></div>';
    },
    avatar: function () {
      return '<div class="p-grid"><div class="p-card wide"><h3>Avatar Studio</h3><p>Build a portrait and layer on the cosmetics you have unlocked.</p><div class="p-avatar-studio">' +
        '<div class="p-avatar-preview-wrap"><img class="p-avatar-preview" id="p-avatar-preview" alt="Live avatar preview"><p class="muted" id="p-avatar-status" role="status">Your changes stay on this browser until saved.</p></div>' +
        '<div class="p-avatar-controls"><label class="p-label">Portrait source<select class="input" id="p-avatar-source"><option value="built-in">Built-in portrait</option><option value="upload">Your picture</option></select></label>' +
        '<label class="p-label" id="p-avatar-template-wrap">Built-in portrait<select class="input" id="p-avatar-template"></select></label>' +
        '<div class="p-picture-field" id="p-avatar-upload-wrap" hidden><input id="p-avatar-file" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose profile picture" hidden><button class="p-btn p-picture-upload" id="p-avatar-choose" type="button">Choose picture</button><p class="muted">JPG, PNG or WebP · Maximum 8 MB</p></div>' +
        '<label class="p-label">Background<select class="input" id="p-avatar-background"></select></label>' +
        '<label class="p-label">Frame<select class="input" id="p-avatar-frame"></select></label>' +
        '<label class="p-label">Accessory<select class="input" id="p-avatar-accessory"></select></label>' +
        '<div class="p-actions"><button class="p-btn primary" id="p-avatar-save" type="button">Save avatar</button></div></div></div></div>' +
        '<div class="p-card"><h3>Made for your profile</h3><p>Avatars are generated in your browser. Uploaded pictures are cropped locally and are not sent to a server.</p></div></div>';
    },
    shop: function () {
      return '<div class="p-grid"><div class="p-card wide"><div class="p-shop-heading"><div><h3>Cosmetic Shop</h3><p>Unlock portraits, backgrounds, frames and accessories with play coins.</p></div><div class="p-shop-balance"><strong id="p-shop-coins">0</strong><span>coins</span></div></div>' +
        '<p class="p-shop-earn">Earn 15 coins each time you launch a game. Coins and cosmetics stay on this browser; they have no cash value.</p><div class="p-shop-grid" id="p-shop-items"></div></div></div>';
    },
    tools: function () {
      var used = 0; try { used = JSON.stringify(localStorage).length; } catch (e) {}
      return '<div class="p-grid">' +
        '<div class="p-card"><h3>Diagnostics</h3><p>Viewport: ' + innerWidth + ' × ' + innerHeight + '</p><p>Storage: ' + (used / 1024).toFixed(1) + ' KB used on this device.</p><div class="p-actions"><button class="p-btn" id="p-diag" type="button">Run check</button></div></div>' +
        '<div class="p-card"><h3>Performance</h3><p>Run a short device computation check.</p><div class="p-actions"><button class="p-btn" id="p-perf" type="button">Run test</button></div><p id="p-perf-out"></p></div>' +
        '<div class="p-card"><h3>Data</h3><p>Back up or restore your local profile.</p><div class="p-actions"><button class="p-btn" id="p-data-export" type="button">Export</button><button class="p-btn" id="p-data-import" type="button">Import</button><button class="p-btn" id="p-data-reset" type="button">Reset</button></div><input type="file" id="p-data-file" accept="application/json" hidden></div>' +
        '<div class="p-card wide"><h3>Request a game</h3><input class="input" id="p-request" placeholder="Name of a game you want added"><div class="p-actions"><button class="p-btn primary" id="p-request-send" type="button">Submit request</button></div></div></div>';
    },
    updates: function () {
      return '<div class="p-grid"><div class="p-card wide"><h3>Tardigrade</h3><div class="p-list">' +
        row('Floating glass taskbar', '') + row('Game artwork, favorites and recents', '') +
        row('Eight color themes', '') + row('Search across games and apps', '') + '</div></div></div>';
    }
  };

  var avatarToolsPromise = import('./profile-picture.mjs');
  function restoreProfile(profile, previous) {
    Object.keys(profile).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(previous, key)) delete profile[key];
    });
    Object.assign(profile, previous);
  }
  async function commitAvatar(profile, settings, tools) {
    var previous = JSON.parse(JSON.stringify(profile));
    var image = await tools.renderAvatarImage(settings);
    profile.avatarSettings = settings;
    profile.avatarUrl = image;
    if (!store.save()) {
      restoreProfile(profile, previous);
      renderSettingsProfile();
      throw new Error('Browser storage is full or unavailable. Your avatar could not be saved.');
    }
    renderSettingsProfile();
    toast('Avatar saved on this browser');
  }
  function fillCosmeticSelect(select, category, selected, settings, tools) {
    select.innerHTML = tools.avatarCosmetics
      .filter(function (item) { return item.category === category && settings.owned.includes(item.id); })
      .map(function (item) { return '<option value="' + item.id + '">' + esc(item.label) + '</option>'; })
      .join('');
    select.value = selected;
  }
  function wireAvatarStudio(el, tools) {
    var profile = state().profile;
    var settings = tools.createAvatarSettings(profile);
    var q = function (id) { return el.querySelector('#' + id); };
    var source = q('p-avatar-source');
    var template = q('p-avatar-template');
    var templateWrap = q('p-avatar-template-wrap');
    var uploadWrap = q('p-avatar-upload-wrap');
    var file = q('p-avatar-file');
    var choose = q('p-avatar-choose');
    var preview = q('p-avatar-preview');
    var status = q('p-avatar-status');
    var save = q('p-avatar-save');
    var background = q('p-avatar-background');
    var frame = q('p-avatar-frame');
    var accessory = q('p-avatar-accessory');
    var generation = 0;
    fillCosmeticSelect(template, 'avatar', settings.template, settings, tools);
    fillCosmeticSelect(background, 'background', settings.background, settings, tools);
    fillCosmeticSelect(frame, 'frame', settings.frame, settings, tools);
    fillCosmeticSelect(accessory, 'accessory', settings.accessory, settings, tools);
    source.value = settings.source;
    function syncSettings() {
      settings.source = source.value;
      settings.template = template.value;
      settings.background = background.value;
      settings.frame = frame.value;
      settings.accessory = accessory.value;
      templateWrap.hidden = settings.source !== 'built-in';
      uploadWrap.hidden = settings.source !== 'upload';
      if (settings.source === 'upload' && !settings.upload)
        status.textContent = 'Choose a picture to use as your portrait.';
      else
        status.textContent = 'Your changes stay on this browser until saved.';
    }
    function updatePreview() {
      syncSettings();
      var current = ++generation;
      tools.renderAvatarImage(settings).then(function (image) {
        if (current === generation && preview.isConnected) preview.src = image;
      }).catch(function (error) {
        if (current === generation && status.isConnected) status.textContent = error.message;
      });
    }
    [source, template, background, frame, accessory].forEach(function (control) {
      control.onchange = updatePreview;
    });
    choose.onclick = function () { file.click(); };
    file.onchange = async function () {
      var selected = file.files[0];
      if (!selected) return;
      choose.disabled = true;
      status.textContent = 'Preparing picture…';
      try {
        settings.upload = await tools.prepareProfilePicture(selected);
        source.value = 'upload';
        updatePreview();
      } catch (error) {
        status.textContent = error.message || 'Could not load this picture.';
      } finally {
        choose.disabled = false;
        file.value = '';
      }
    };
    save.onclick = async function () {
      syncSettings();
      if (settings.source === 'upload' && !settings.upload) {
        status.textContent = 'Choose a picture before saving this portrait.';
        return;
      }
      save.disabled = true;
      try {
        await commitAvatar(profile, settings, tools);
      } catch (error) {
        toast(error.message);
      } finally {
        if (save.isConnected) save.disabled = false;
      }
    };
    updatePreview();
  }
  function renderSettingsProfile() {
    var target = document.getElementById('settings-profile');
    if (!target) return;
    var profile = state().profile;
    var avatar = /^(https:\/\/|data:image\/(webp|png|jpeg);base64,)/i.test(profile.avatarUrl || '')
      ? '<img src="' + esc(profile.avatarUrl) + '" alt="" referrerpolicy="no-referrer">'
      : esc((profile.name || 'P').charAt(0).toUpperCase());
    target.innerHTML =
      '<h2>Profile</h2><p class="muted">Update the name and avatar saved with your progress.</p>' +
      '<div class="settings-profile-row"><div class="p-avatar">' + avatar + '</div>' +
        '<label class="p-label" for="settings-profile-name">Player name<input class="input" id="settings-profile-name" maxlength="40" value="' + esc(profile.name) + '"></label></div>' +
      '<div class="p-actions"><button class="btn accent" id="settings-profile-save" type="button">Save profile</button>' +
        '<button class="btn outline" id="settings-avatar-toggle" type="button" aria-expanded="false" aria-controls="settings-avatar-editor">Edit avatar</button></div>' +
      '<div id="settings-avatar-editor" hidden>' + panels.avatar() + '</div>' +
      '<hr><h3 class="settings-subhead">Account</h3><p class="muted" id="settings-account-status"></p>' +
      '<a class="btn outline" id="settings-account-link" href="#account/signin">Sign in or create an account</a>' +
      '<hr><h3 class="settings-subhead">Back up your data</h3><p class="muted">Export or restore your profile, progress, favorites, and settings on this device.</p>' +
      '<div class="p-actions"><button class="btn outline" id="settings-data-export" type="button">Export data</button>' +
        '<button class="btn outline" id="settings-data-import" type="button">Import data</button></div>' +
      '<input type="file" id="settings-data-file" accept="application/json" hidden>' +
      '<p class="muted" id="settings-profile-status" role="status" aria-live="polite"></p>';

    updateSettingsAccount();
    target.querySelector('#settings-profile-save').onclick = function () {
      var previous = profile.name;
      profile.name = target.querySelector('#settings-profile-name').value.trim() || 'Player';
      if (!store.save()) {
        profile.name = previous;
        renderSettingsProfile();
        toast('Browser storage is full or unavailable. Your profile could not be saved.');
        return;
      }
      toast('Profile saved');
    };
    var avatarToggle = target.querySelector('#settings-avatar-toggle');
    var avatarEditor = target.querySelector('#settings-avatar-editor');
    avatarToggle.onclick = function () {
      avatarEditor.hidden = !avatarEditor.hidden;
      avatarToggle.setAttribute('aria-expanded', String(!avatarEditor.hidden));
      avatarToggle.textContent = avatarEditor.hidden ? 'Edit avatar' : 'Hide avatar editor';
      if (avatarEditor.hidden || avatarEditor.dataset.ready) return;
      avatarEditor.dataset.ready = 'true';
      avatarToolsPromise.then(function (tools) {
        if (avatarEditor.isConnected) wireAvatarStudio(avatarEditor, tools);
      }).catch(function (error) {
        var status = avatarEditor.querySelector('#p-avatar-status');
        if (status) status.textContent = error.message || 'Avatar features are unavailable.';
      });
    };
    target.querySelector('#settings-data-export').onclick = function () {
      download('tardigrade-profile.json', store.export(), 'application/json');
    };
    var file = target.querySelector('#settings-data-file');
    target.querySelector('#settings-data-import').onclick = function () { file.click(); };
    file.onchange = function () {
      var selected = file.files[0];
      if (!selected) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var previous = store.export();
          store.import(reader.result);
          if (!store.save()) {
            store.import(previous);
            throw new Error('Browser storage is full or unavailable.');
          }
          toast('Profile data imported');
        } catch (error) {
          var status = document.getElementById('settings-profile-status');
          if (status) status.textContent = error.message === 'Browser storage is full or unavailable.'
            ? 'Browser storage is full or unavailable. Your previous data was restored.'
            : 'Could not import this file. Choose a valid Tardigrade backup.';
        }
      };
      reader.onerror = function () {
        var status = document.getElementById('settings-profile-status');
        if (status) status.textContent = 'Could not read the selected backup file.';
      };
      reader.readAsText(selected);
      file.value = '';
    };
  }
  function cosmeticEquipped(settings, item) {
    return item.category === 'avatar'
      ? settings.source === 'built-in' && settings.template === item.id
      : settings[item.category] === item.id;
  }
  function wireAvatarShop(el, tools) {
    var profile = state().profile;
    var settings = tools.createAvatarSettings(profile);
    var balance = el.querySelector('#p-shop-coins');
    var items = el.querySelector('#p-shop-items');
    var coinBalance = Math.max(0, Math.floor(Number(profile.coins) || 0));
    balance.textContent = String(coinBalance);
    items.innerHTML = tools.avatarCosmetics.map(function (item) {
      var owned = settings.owned.includes(item.id);
      var equipped = owned && cosmeticEquipped(settings, item);
      var swatchStyle = item.colors
        ? 'background:linear-gradient(135deg,' + item.colors[0] + ',' + item.colors[1] + ')'
        : '';
      var action = owned
        ? '<button class="p-btn' + (equipped ? ' primary' : '') + '" data-equip-cosmetic="' + item.id + '" type="button"' + (equipped ? ' disabled' : '') + '>' + (equipped ? 'Equipped' : 'Equip') + '</button>'
        : '<button class="p-btn primary" data-buy-cosmetic="' + item.id + '" type="button"' + (coinBalance < item.price ? ' disabled' : '') + '>Unlock · ' + item.price + ' coins</button>';
      return '<article class="p-shop-item"><div class="p-shop-swatch p-shop-' + item.category + ' p-shop-' + item.id + '" style="' + swatchStyle + '"></div><div class="p-shop-copy"><span class="p-shop-category">' + esc(item.category) + '</span><h4>' + esc(item.label) + '</h4><p>' + esc(item.description) + '</p><div class="p-actions">' + action + '</div></div></article>';
    }).join('');
    items.querySelectorAll('[data-buy-cosmetic]').forEach(function (button) {
      button.onclick = function () {
        var previous = JSON.parse(JSON.stringify(profile));
        var result = tools.purchaseCosmetic(profile, button.getAttribute('data-buy-cosmetic'));
        if (!result.ok) {
          toast(result.reason === 'insufficient' ? 'Play games to earn more coins.' : 'That cosmetic is already unlocked.');
          return;
        }
        if (!store.save()) {
          restoreProfile(profile, previous);
          render();
          toast('Browser storage is full or unavailable. This cosmetic could not be unlocked.');
          return;
        }
        toast(result.item.label + ' unlocked');
      };
    });
    items.querySelectorAll('[data-equip-cosmetic]').forEach(function (button) {
      button.onclick = async function () {
        var draft = tools.createAvatarSettings(profile);
        try {
          tools.equipCosmetic(draft, button.getAttribute('data-equip-cosmetic'));
          await commitAvatar(profile, draft, tools);
        } catch (error) {
          toast(error.message);
        }
      };
    });
  }
  function wireAccount(el) {
    var form = el.querySelector('#p-account-form');
    var email = el.querySelector('#p-account-email-input');
    var password = el.querySelector('#p-account-password');
    var status = el.querySelector('#p-account-status');
    function show(message) {
      accountSnapshot = { status: message, user: accountSnapshot.user };
      if (status) status.textContent = message;
    }
    function credentials() {
      if (!form.reportValidity()) return null;
      var address = email.value.trim();
      if (!address || !password.value) {
        show('Enter your email and password.');
        return null;
      }
      if (password.value.length < 8) {
        show('Use a password with at least 8 characters.');
        return null;
      }
      return { email: address, password: password.value };
    }
    function busy(value) {
      el.querySelectorAll('#p-account-signin').forEach(function (button) {
        button.disabled = value;
      });
    }
    form.onsubmit = async function (event) {
      event.preventDefault();
      var details = credentials();
      if (!details) return;
      busy(true);
      show('Signing in…');
      try {
        var result = await accountClient.auth.signInWithPassword(details);
        if (result.error) throw result.error;
        password.value = '';
        show('Signed in. Loading your account data…');
      } catch (error) {
        show(error.message || 'Could not sign in.');
      } finally {
        busy(false);
      }
    };
    el.querySelector('#p-account-signout').onclick = async function (event) {
      event.currentTarget.disabled = true;
      show('Signing out…');
      try {
        var result = await accountClient.auth.signOut();
        if (result.error) throw result.error;
        show('Signed out. This device keeps its local profile.');
      } catch (error) {
        show(error.message || 'Could not sign out.');
      } finally {
        event.currentTarget.disabled = false;
      }
    };
    accountSyncPromise.then(function () {
      updateAccountPanel();
    });
  }
  function renderAccountPage(mode) {
    var page = document.getElementById('v-account');
    if (!page) return;
    mode = mode === 'signup' ? 'signup' : 'signin';
    var creating = mode === 'signup';
    page.innerHTML =
      '<div class="account-page">' +
        '<a class="account-back" href="#home">← Back to Tardigrade</a>' +
        '<section class="account-page-card" aria-labelledby="account-page-title">' +
          '<a class="account-page-brand" href="#home"><img src="img/tardigrade-icon.svg" alt="" width="44" height="44"><span>Tardigrade</span></a>' +
          '<p class="eyebrow">Your account</p>' +
          '<h1 id="account-page-title">' + (creating ? 'Create your account' : 'Welcome back') + '</h1>' +
          '<p class="account-page-intro">Sign in with email and password to keep your profile and progress synced across devices. No Google sign-in required.</p>' +
          '<div class="account-page-switch" aria-label="Account action">' +
            '<a href="#account/signin" class="' + (!creating ? 'on' : '') + '"' + (!creating ? ' aria-current="page"' : '') + '>Sign in</a>' +
            '<a href="#account/signup" class="' + (creating ? 'on' : '') + '"' + (creating ? ' aria-current="page"' : '') + '>Create account</a>' +
          '</div>' +
          (accountAuthAvailable
            ? '<form id="account-page-form" class="account-page-form">' +
                (creating
                  ? '<label class="p-label" for="account-page-display-name">Display name</label>' +
                    '<input class="input" id="account-page-display-name" type="text" name="display-name" autocomplete="nickname" minlength="2" maxlength="24" placeholder="How others will see you" required>' +
                    '<p class="account-page-name-note">This becomes your permanent public chat name and cannot be changed later.</p>'
                  : '') +
                '<label class="p-label" for="account-page-email-input">Email address</label>' +
                '<input class="input" id="account-page-email-input" type="email" name="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required>' +
                '<label class="p-label" for="account-page-password">Password</label>' +
                '<input class="input" id="account-page-password" type="password" name="password" autocomplete="' + (creating ? 'new-password' : 'current-password') + '" minlength="8" placeholder="At least 8 characters" required>' +
                '<button class="btn accent account-page-submit" id="account-page-submit" type="submit">' + (creating ? 'Create account' : 'Sign in') + '</button>' +
              '</form>' +
            '<div id="account-page-session" class="account-page-session" hidden><p>You are signed in as <strong id="account-page-email"></strong>.</p><button class="btn outline" id="account-page-signout" type="button">Sign out</button></div>'
            : '<p class="account-page-unavailable" role="alert">Account sign-in is unavailable because the Supabase client did not load. Refresh the page and try again.</p>') +
          '<p id="account-page-status" class="account-page-status" role="status" aria-live="polite">' + esc(accountSnapshot.status) + '</p>' +
          '<p class="account-page-note">Your account keeps private profile, progress, cosmetics, favorites, collections, history and settings data. Email confirmation may be required by the project settings. A project admin must apply the account-data migration before cloud sync is available.</p>' +
        '</section>' +
      '</div>';
    wireAccountPage(page, creating);
    updateAccountPage();
    accountSyncPromise.then(updateAccountPage);
  }
  function wireAccountPage(page, creating) {
    var form = page.querySelector('#account-page-form');
    if (form) {
      var email = page.querySelector('#account-page-email-input');
      var password = page.querySelector('#account-page-password');
      var displayName = creating ? page.querySelector('#account-page-display-name') : null;
      var submit = page.querySelector('#account-page-submit');
      var status = page.querySelector('#account-page-status');
      form.onsubmit = async function (event) {
        event.preventDefault();
        if (!form.reportValidity()) return;
        var credentials = { email: email.value.trim(), password: password.value };
        var chosenDisplayName = displayName ? displayName.value.trim() : '';
        if (!credentials.email || credentials.password.length < 8) {
          status.textContent = 'Enter a valid email address and a password with at least 8 characters.';
          return;
        }
        if (creating && (chosenDisplayName.length < 2 || chosenDisplayName.length > 24)) {
          status.textContent = 'Choose a display name between 2 and 24 characters.';
          return;
        }
        if (creating && !window.confirm('Your display name "' + chosenDisplayName + '" will be public in chat and cannot be changed later. Continue?')) return;
        submit.disabled = true;
        status.textContent = creating ? 'Creating your account…' : 'Signing in…';
        try {
          var result = creating
            ? await accountClient.auth.signUp({
                ...credentials,
                options: { data: { display_name: chosenDisplayName } }
              })
            : await accountClient.auth.signInWithPassword(credentials);
          if (result.error) throw result.error;
          password.value = '';
          status.textContent = creating
            ? (result.data.session
              ? 'Account created. Loading your account data…'
              : 'Account created. Check your email to confirm it, then sign in.')
            : 'Signed in. Loading your account data…';
        } catch (error) {
          status.textContent = error.message || (creating ? 'Could not create your account.' : 'Could not sign in.');
        } finally {
          submit.disabled = false;
        }
      };
    }
    var signout = page.querySelector('#account-page-signout');
    if (signout) signout.onclick = async function () {
      signout.disabled = true;
      var status = page.querySelector('#account-page-status');
      status.textContent = 'Signing out…';
      try {
        var result = await accountClient.auth.signOut();
        if (result.error) throw result.error;
        status.textContent = 'Signed out. Your local profile remains on this device.';
      } catch (error) {
        status.textContent = error.message || 'Could not sign out.';
      } finally {
        signout.disabled = false;
      }
    };
  }
  function wire(el) {
    var s = state(), q = function (id) { return el.querySelector('#' + id); };
    var on = function (id, fn) { var n = q(id); if (n) n.onclick = fn; };
    on('p-save', function () { s.profile.name = q('p-name').value.trim() || 'Player'; s.profile.bio = q('p-bio').value.trim();  store.save(); toast('Profile saved'); render(); });
    on('p-open-avatar', function () { tab = 'avatar'; render(); });
    if (tab === 'account' && accountAuthAvailable) wireAccount(el);
    if (tab === 'avatar' || tab === 'shop') {
      avatarToolsPromise.then(function (tools) {
        if (!el.isConnected) return;
        if (tab === 'avatar') wireAvatarStudio(el, tools);
        else wireAvatarShop(el, tools);
      }).catch(function (error) {
        if (el.isConnected) {
          var status = el.querySelector('#p-avatar-status') || el.querySelector('#p-shop-items');
          if (status) status.textContent = error.message || 'Avatar features are unavailable.';
        }
      });
    }
    on('p-avatar-shop', function () { tab = 'shop'; render(); });
    on('p-leaderboard', function () { tab = 'challenges'; render(); });
    on('p-export', function () { download('ubg-profile.json', store.export(), 'application/json'); });
    el.querySelectorAll('[data-remove]').forEach(function (b) { b.onclick = function () { store.toggleFavorite(b.getAttribute('data-remove')); render(); }; });
    on('p-coll-add', function () { var v = q('p-coll').value.trim(); if (v) { store.addCollection(v); toast('Collection created'); render(); } });
    on('p-friend-add', function () { var v = q('p-friend').value.trim(); if (v && s.friends.indexOf(v) === -1) { s.friends.push(v); store.addActivity('Added ' + v + ' as a friend'); store.save(); toast('Friend added'); render(); } });
    el.querySelectorAll('[data-theme-key]').forEach(function (b) { b.onclick = function () { window.UBG.setSiteTheme(b.getAttribute('data-theme-key')); }; });
    var c = q('p-compact'), m = q('p-motion');
    if (c) c.onchange = function (e) { s.settings.compact = e.target.checked; store.save(); applySettings(); };
    if (m) m.onchange = function (e) { s.settings.reducedMotion = e.target.checked; store.save(); applySettings(); };
    on('p-theme-export', function () { download('ubg-settings.json', JSON.stringify(s.settings, null, 2), 'application/json'); });
    on('p-theme-import', function () { q('p-theme-file').click(); });
    var tf = q('p-theme-file'); if (tf) tf.onchange = function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { try { s.settings = Object.assign(s.settings, JSON.parse(r.result)); store.save(); applySettings(); render(); toast('Settings imported'); } catch (_) { toast('Invalid settings file'); } }; r.readAsText(f); };
    on('p-diag', function () {
      var unavailable = [];
      if (!navigator.serviceWorker) unavailable.push('Browser needs localhost or HTTPS');
      if (typeof WebSocket === 'undefined') unavailable.push('WebSocket is unavailable');
      try {
        var key = 'slipstream-storage-check';
        localStorage.setItem(key, 'ready');
        if (localStorage.getItem(key) !== 'ready') unavailable.push('Storage is unavailable');
        localStorage.removeItem(key);
      } catch (error) {
        unavailable.push('Storage is unavailable');
      }
      toast(unavailable.length ? unavailable.join('. ') : 'Browser and device storage are available');
    });
    on('p-perf', function () { var t0 = performance.now(), n = 0; for (var i = 0; i < 300000; i++) n += Math.sqrt(i); q('p-perf-out').textContent = 'Benchmark: ' + (performance.now() - t0).toFixed(1) + ' ms'; });
    on('p-data-export', function () { download('ubgforever-data.json', store.export(), 'application/json'); });
    on('p-data-import', function () { q('p-data-file').click(); });
    var df = q('p-data-file'); if (df) df.onchange = function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { try { store.import(r.result); render(); toast('Data imported'); } catch (_) { toast('Invalid backup file'); } }; r.readAsText(f); };
    on('p-data-reset', function () { if (confirm('Reset your profile, favorites and history on this device?')) { store.reset(); render(); toast('Profile reset'); } });
    on('p-request-send', function () { var v = q('p-request').value.trim(); if (v) { store.addActivity('Requested game: ' + v); q('p-request').value = ''; toast('Request saved. Thanks!'); } });
  }

  function render() {
    root = root || document.getElementById('v-profile'); if (!root) return;
    var s = state(), xp = s.profile.xp || 0, lvl = s.profile.level || 1;
    var avatar = /^(https:\/\/|data:image\/(webp|png|jpeg);base64,)/i.test(s.profile.avatarUrl || '')
      ? '<img src="' + esc(s.profile.avatarUrl) + '" alt="" referrerpolicy="no-referrer">'
      : esc((s.profile.name || 'P').charAt(0).toUpperCase());
    root.innerHTML =
      '<div class="p-hero"><div class="p-avatar">' + avatar + '</div><div><p class="eyebrow">Level ' + lvl + '</p><h1>' + esc(s.profile.name) + '</h1><p class="muted">' + esc(s.profile.bio === 'Ready to play.' ? '' : (s.profile.bio || '')) + '</p><div class="p-meter"><i style="width:' + ((xp % 250) / 250 * 100) + '%"></i></div></div></div>' +
      '<div class="p-tabs" role="tablist">' + TABS.map(function (t) { var k = t.toLowerCase(); return '<button type="button" role="tab" id="p-tab-' + k + '" aria-controls="p-panel" tabindex="' + (k === tab ? 0 : -1) + '" aria-selected="' + (k === tab) + '" class="p-tab' + (k === tab ? ' on' : '') + '" data-tab="' + k + '">' + t + '</button>'; }).join('') + '</div>' +
      '<div id="p-panel" role="tabpanel" aria-labelledby="p-tab-' + tab + '">' + panels[tab]() + '</div>';
    root.querySelectorAll('.p-tab').forEach(function (button, index) {
      button.onclick = function () {
        tab = button.getAttribute('data-tab');
        render();
        root.querySelector('.p-tab[aria-selected="true"]').focus();
      };
      button.onkeydown = function (event) {
        var next;
        if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
        if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = TABS.length - 1;
        if (next === undefined) return;
        event.preventDefault();
        tab = TABS[next].toLowerCase();
        render();
        root.querySelector('.p-tab[aria-selected="true"]').focus();
      };
    });
    var panel = root.querySelector('#p-panel');
    wire(panel);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !document.body.classList.contains('effects-reduced') && !document.documentElement.classList.contains('reduce-motion')) {
      panel.animate([{ opacity: .5, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out' });
    }
    if (tab === 'challenges') window.SlipstreamLeaderboard.mount();
    window.dispatchEvent(new CustomEvent('ubgtheme-refresh'));
  }

  window.addEventListener('ubgstatechange', function () { if (root && !root.hidden) render(); });
  window.addEventListener('ubgstatechange', function () {
    var settingsView = document.getElementById('v-settings');
    if (settingsView && !settingsView.hidden) renderSettingsProfile();
  });
  window.addEventListener('ubgtheme', function () { if (root && !root.hidden && tab === 'customize') render(); });
  document.addEventListener('DOMContentLoaded', applySettings);
  window.UBGProfile = {
    render: render,
    renderSettings: renderSettingsProfile,
    renderAccount: renderAccountPage,
    applySettings: applySettings
  };
})();
