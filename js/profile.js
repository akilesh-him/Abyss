/* UBGForever profile and account settings. */
(function () {
  'use strict';
  var U = window.UBGUI, store = window.UBGStore, esc = U.escapeHtml, toast = U.toast, fmt = U.formatTime;
  var root = null, tab = 'overview';
  var TABS = ['Overview', 'Profile & Account', 'Avatar', 'Shop', 'Social', 'Challenges', 'Updates'];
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
    if (!root || root.hidden || tab !== 'profile & account') return;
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
    var status = page.querySelector('#p-account-status');
    var form = page.querySelector('#p-account-form');
    var session = page.querySelector('#p-account-session');
    var email = page.querySelector('#p-account-email');
    var nav = document.querySelector('.account-nav');
    if (status) status.textContent = accountSnapshot.status;
    if (form) form.hidden = !!accountSnapshot.user;
    if (session) session.hidden = !accountSnapshot.user;
    if (email) email.textContent = accountSnapshot.user ? accountSnapshot.user.email || '' : '';
    if (nav) nav.textContent = accountSnapshot.user ? 'Account' : 'Sign in';
  }

  function renderSettingsProfile() {
    // The global settings page is rendered by app.js; this keeps account status
    // in sync without depending on a profile-only renderer that no longer exists.
    updateSettingsAccount();
    applySettings();
  }

  function updateSettingsAccount() {
    var status = document.getElementById('settings-account-status');
    var link = document.getElementById('settings-account-link');
    var description = document.getElementById('settings-account-description');
    var signout = document.getElementById('settings-account-signout');
    var signedIn = !!accountSnapshot.user;
    if (status) status.textContent = signedIn
      ? accountSnapshot.status
      : accountSnapshot.status;
    if (link) {
      link.textContent = signedIn ? 'Manage account' : 'Create account / Sign in';
      link.href = signedIn ? '#profile/account' : '#account/signin';
      link.hidden = false;
    }
    if (description) description.textContent = signedIn
      ? 'Your Tardigrade account is connected. Cloud Sync keeps your profile and progress backed up across devices.'
      : 'Sign in or create a free Tardigrade account to unlock AI, Chat, and Cloud Sync.';
    if (signout) signout.hidden = !signedIn;
  }

  async function signOutFromSettings() {
    if (!accountClient || !accountClient.auth) return;
    var button = document.getElementById('settings-account-signout');
    if (button) { button.disabled = true; button.textContent = 'Signing out…'; }
    try {
      var result = await accountClient.auth.signOut();
      if (result.error) throw result.error;
      accountSnapshot = { status: 'Not signed in.', user: null };
      updateSettingsAccount();
      toast('Signed out of your Tardigrade account.');
    } catch (error) {
      toast(error.message || 'Could not sign out.');
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Sign out'; }
    }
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
    'profile & account': function () {
      var s = state();
      return '<div class="p-grid">' +
        '<div class="p-card wide"><h3>Player profile</h3>' +
        '<label class="p-label">Name<input class="input" id="p-name" maxlength="40" value="' + esc(s.profile.name) + '"></label>' +
        '<div class="p-picture-field"><span class="p-label">Profile picture</span><button class="p-btn p-picture-upload" id="p-open-avatar" type="button">Open Avatar Studio</button><p class="muted">Build a portrait, add cosmetics and save it on this browser.</p></div>' +
        '<label class="p-label">Bio<input class="input" id="p-bio" value="' + esc(s.profile.bio) + '"></label>' +
        '<div class="p-actions"><button class="p-btn primary" id="p-save" type="button">Save profile</button><button class="p-btn" id="p-export" type="button">Export profile</button></div></div>' +
        '<div class="p-card wide"><h3>Tardigrade account & Cloud Sync</h3><p>Sign in with email and password to keep your profile data synced across devices.</p>' +
        (accountAuthAvailable
          ? '<form id="p-account-form" class="p-account-form"><label class="p-label">Email<input class="input" id="p-account-email-input" type="email" autocomplete="email" maxlength="254" required></label>' +
        '<label class="p-label">Password<input class="input" id="p-account-password" type="password" autocomplete="current-password" minlength="8" required></label>' +
        '<div class="p-actions"><button class="p-btn primary" id="p-account-signin" type="submit">Sign in</button><a class="p-btn" href="#account/signup">Create account</a></div></form>' +
        '<div id="p-account-session" class="p-account-session" hidden><p>Signed in as <strong id="p-account-email"></strong></p><button class="p-btn" id="p-account-signout" type="button">Sign out</button></div>'
          : '<p class="p-account-unavailable">Account sign-in is unavailable because the Supabase client did not load.</p>') +
        '<p id="p-account-status" class="p-account-status" role="status">' + esc(accountSnapshot.status) + '</p></div>' +
        '<div class="p-card"><h3>Streak</h3><div class="p-stat">' + (s.profile.streak || 0) + ' days</div><p>Your local play streak.</p></div>' +
        '<div class="p-card"><h3>Achievements</h3><div class="p-stat">' + achievements().length + '</div><p>Milestones unlock automatically.</p></div></div>';
    },
    social: function () {
      var s = state();
      return '<div class="p-grid">' +
        '<div class="p-card wide"><h3>Directory & People</h3><p>Select any user from the global roster to call or interact with.</p>' +
          '<div class="field-row" style="margin-top:12px;gap:8px;">' +
            '<select class="input" id="p-social-people-select" style="flex:1;"><option value="">Loading people…</option></select>' +
            '<button class="p-btn primary" id="p-social-call-btn" type="button">📞 Call User</button>' +
          '</div>' +
        '</div>' +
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
    var uploadReader = new FileReader();
    uploadReader.onload = function (event) {
      settings.upload = String(event.target.result || '');
      updatePreview();
    };
    if (file) file.onchange = function (event) {
      var f = event.target.files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) {
        status.textContent = 'Pictures must be smaller than 8 MB.';
        return;
      }
      uploadReader.readAsDataURL(f);
    };
    if (choose) choose.onclick = function () { file.click(); };
    if (save) save.onclick = async function () {
      save.disabled = true;
      status.textContent = 'Rendering portrait…';
      try {
        await commitAvatar(profile, settings, tools);
        status.textContent = 'Avatar saved on this browser.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        save.disabled = false;
      }
    };
  }
  function wireAvatarShop(el, tools) {
    var balance = el.querySelector('#p-shop-coins');
    var items = el.querySelector('#p-shop-items');
    if (!balance || !items) return;
    var profile = state().profile;
    var settings = tools.createAvatarSettings(profile);
    balance.textContent = String(profile.coins || 0);
    items.innerHTML = tools.avatarCosmetics.map(function (item) {
      var owned = settings.owned.includes(item.id);
      var active = settings.template === item.id || settings.background === item.id || settings.frame === item.id || settings.accessory === item.id;
      return '<div class="p-shop-card">' +
        '<div class="p-shop-swatch p-shop-' + item.category + '" style="background:' + (item.colors ? item.colors[0] : (item.color || item.skin || '#333')) + '"></div>' +
        '<h4>' + esc(item.label) + '</h4><p class="muted">' + esc(item.description) + '</p>' +
        '<div class="p-shop-actions">' +
        (owned
          ? '<span class="p-pill">Owned</span>'
          : '<button class="p-btn primary p-shop-buy" data-buy="' + item.id + '" type="button">' + item.price + ' coins</button>') +
        '</div></div>';
    }).join('');
    items.querySelectorAll('[data-buy]').forEach(function (btn) {
      btn.onclick = function () {
        var id = btn.getAttribute('data-buy');
        var item = tools.avatarCosmetics.find(function (x) { return x.id === id; });
        if (!item) return;
        if ((profile.coins || 0) < item.price) {
          toast('Not enough coins! Launch games to earn more.');
          return;
        }
        profile.coins = (profile.coins || 0) - item.price;
        settings.owned.push(id);
        profile.avatarSettings = settings;
        store.save();
        toast('Unlocked ' + item.label + '!');
        wireAvatarShop(el, tools);
      };
    });
  }

  function wire(el) {
    var s = state(), q = function (id) { return el.querySelector('#' + id); };
    var on = function (id, fn) { var n = q(id); if (n) n.onclick = fn; };
    on('p-save', function () { s.profile.name = q('p-name').value.trim() || 'Player'; s.profile.bio = q('p-bio').value.trim();  store.save(); toast('Profile saved'); render(); });
    on('p-open-avatar', function () { tab = 'avatar'; render(); });
    if (tab === 'profile & account' && accountAuthAvailable) wireAccount(el);
    if (tab === 'social') {
      var select = q('p-social-people-select');
      var callBtn = q('p-social-call-btn');
      if (select && window.UBG_SUPABASE) {
        window.UBG_SUPABASE.rpc('get_registered_chat_users').then(function(res) {
          if (res.data) {
            select.innerHTML = '<option value="">Select a person…</option>';
            res.data.forEach(function(u) {
              if (u && u.display_name) {
                var opt = document.createElement('option');
                opt.value = u.user_id || u.id || u.display_name;
                opt.textContent = u.display_name + (u.online ? ' (Online)' : ' (Offline)');
                select.appendChild(opt);
              }
            });
          }
        }).catch(function() {
          select.innerHTML = '<option value="">No users found</option>';
        });
      }
      if (callBtn && select) {
        callBtn.onclick = function() {
          var val = select.value;
          if (!val) return toast('Select a person from the dropdown first');
          var name = select.options[select.selectedIndex].textContent.split(' (')[0];
          if (window.startDiscordCall) window.startDiscordCall(name, val);
          else toast('Calling ' + name + '…');
        };
      }
    }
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
  function wireAccount(el) {
    var form = el.querySelector('#p-account-form');
    var signout = el.querySelector('#p-account-signout');
    var password = el.querySelector('#p-account-password');
    var reveal = el.querySelector('#p-account-password-toggle');
    var forgot = el.querySelector('#p-account-forgot');

    if (reveal && password) reveal.onclick = function () {
      var visible = password.type === 'password';
      password.type = visible ? 'text' : 'password';
      reveal.textContent = visible ? 'Hide' : 'Show';
      reveal.setAttribute('aria-pressed', String(visible));
      password.focus();
    };

    if (forgot) forgot.onclick = async function (event) {
      event.preventDefault();
      var email = el.querySelector('#p-account-email-input');
      var status = el.querySelector('#p-account-status');
      if (!email || !email.value.trim()) {
        if (status) status.textContent = 'Enter your email address first, then choose Forgot password.';
        if (email) email.focus();
        return;
      }
      if (!accountClient || !accountClient.auth || !accountClient.auth.resetPasswordForEmail) {
        if (status) status.textContent = 'Password recovery is unavailable right now.';
        return;
      }
      forgot.setAttribute('aria-disabled', 'true');
      if (status) status.textContent = 'Sending password reset email…';
      try {
        var result = await accountClient.auth.resetPasswordForEmail(email.value.trim(), {
          redirectTo: window.location.origin + window.location.pathname + '#account/signin'
        });
        if (result.error) throw result.error;
        if (status) status.textContent = 'If an account exists for that email, a password reset link is on its way.';
      } catch (error) {
        if (status) status.textContent = error.message || 'Could not send a password reset email.';
      } finally {
        forgot.removeAttribute('aria-disabled');
      }
    };

    if (form) form.onsubmit = async function (event) {
      event.preventDefault();
      var email = el.querySelector('#p-account-email-input').value.trim();
      var passwordValue = password ? password.value : '';
      var button = el.querySelector('#p-account-signin');
      var creating = location.hash.indexOf('signup') !== -1;
      var status = el.querySelector('#p-account-status');
      if (!accountClient || !accountClient.auth) {
        if (status) status.textContent = 'Account sign-in is unavailable. Please try again later.';
        return;
      }
      if (button) {
        button.disabled = true;
        button.textContent = creating ? 'Creating account…' : 'Signing in…';
      }
      if (status) status.textContent = creating ? 'Creating your account…' : 'Checking your account…';
      try {
        var result = creating
          ? await accountClient.auth.signUp({ email: email, password: passwordValue })
          : await accountClient.auth.signInWithPassword({ email: email, password: passwordValue });
        if (result.error) throw result.error;
        if (status) status.textContent = creating && !result.data.session
          ? 'Account created. Check your email to confirm it, then come back to sign in.'
          : (creating ? 'Account created. Your profile is syncing…' : 'You’re signed in. Your profile is syncing…');
        if (result.data && result.data.session) updateAccountPage();
      } catch (error) {
        if (status) status.textContent = error.message || 'Could not complete your account request.';
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = creating ? 'Create account' : 'Sign in';
        }
      }
    };

    if (signout) signout.onclick = async function () {
      signout.disabled = true;
      signout.textContent = 'Signing out…';
      try {
        var result = await accountClient.auth.signOut();
        if (result.error) throw result.error;
        if (location.hash.indexOf('account') !== -1) renderAccountPage('signin');
      } catch (error) {
        var status = el.querySelector('#p-account-status');
        if (status) status.textContent = error.message || 'Could not sign out.';
      } finally {
        signout.disabled = false;
        signout.textContent = 'Sign out';
      }
    };
  }

  function renderAccountPage(mode) {
    var page = document.getElementById('v-account');
    if (!page) return;
    var creating = mode === 'signup';
    var unavailable = !accountAuthAvailable;
    page.innerHTML =
      '<div class="account-page">' +
        '<header class="account-page-header">' +
          '<a class="account-page-brand" href="#home" aria-label="Tardigrade home"><img src="img/tardigrade-logo.png" alt="" width="34" height="34"><span>Tardigrade</span></a>' +
          '<a class="account-page-back" href="#home"><span aria-hidden="true">←</span> Back to Tardigrade</a>' +
        '</header>' +
        '<main class="account-page-grid">' +
          '<section class="account-page-intro">' +
            '<span class="account-page-kicker"><i></i> YOUR TARDIGRADE ACCOUNT</span>' +
            '<h1>' + (creating ? 'A better place to pick up where you left off.' : 'Welcome back to your world.') + '</h1>' +
            '<p>' + (creating ? 'One free account brings your profile, favorites, progress, AI, and community chat together.' : 'Sign in once to get back to your AI workspace, community chat, and synced profile.') + '</p>' +
            '<div class="account-benefits">' +
              '<div><span class="account-benefit-icon">↗</span><span><b>Pick up anywhere</b><small>Your profile and progress stay in sync.</small></span></div>' +
              '<div><span class="account-benefit-icon">✦</span><span><b>Unlock your workspace</b><small>Use Tardigrade AI and community chat.</small></span></div>' +
              '<div><span class="account-benefit-icon">◈</span><span><b>Keep your collection</b><small>Favorites, history, and profile travel with you.</small></span></div>' +
            '</div>' +
            '<div class="account-page-orbit" aria-hidden="true"><span></span><span></span><span></span></div>' +
          '</section>' +
          '<section class="account-auth-panel" aria-labelledby="account-auth-title">' +
            '<div class="account-auth-panel-top"><span class="account-auth-mark">T</span><span>SECURE ACCOUNT ACCESS</span><span class="account-auth-lock" aria-hidden="true">▣</span></div>' +
            '<div class="account-auth-heading"><p>' + (creating ? 'GET STARTED' : 'GOOD TO SEE YOU') + '</p><h2 id="account-auth-title">' + (creating ? 'Create your account' : 'Sign in') + '</h2><span>' + (creating ? 'It only takes a minute.' : 'Enter your details to continue.') + '</span></div>' +
            (unavailable
              ? '<div class="account-auth-error" role="alert">Account sign-in could not load. Please refresh the page and try again.</div>'
              : '<form id="p-account-form" class="account-auth-form" novalidate>' +
                  '<label class="account-field" for="p-account-email-input"><span>Email address</span><input id="p-account-email-input" name="email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required></label>' +
                  '<label class="account-field" for="p-account-password"><span>Password</span><span class="account-password-wrap"><input id="p-account-password" name="password" type="password" autocomplete="' + (creating ? 'new-password' : 'current-password') + '" minlength="8" placeholder="' + (creating ? 'At least 8 characters' : 'Enter your password') + '" required><button id="p-account-password-toggle" type="button" aria-label="Show password" aria-pressed="false">Show</button></span></label>' +
                  (!creating ? '<div class="account-auth-utilities"><span>Forgot your password?</span><a href="#" id="p-account-forgot">Reset it</a></div>' : '<p class="account-password-hint">Use at least 8 characters for your password.</p>') +
                  '<button class="account-auth-submit" id="p-account-signin" type="submit">' + (creating ? 'Create account' : 'Sign in') + '<span aria-hidden="true">→</span></button>' +
                '</form>') +
            '<p id="p-account-status" class="account-auth-status" role="status" aria-live="polite">' + esc(accountSnapshot.status) + '</p>' +
            '<div id="p-account-session" class="account-auth-session" hidden><span class="account-session-check">✓</span><div><b>You’re signed in</b><span id="p-account-email"></span></div><button class="account-session-signout" id="p-account-signout" type="button">Sign out</button></div>' +
            '<div class="account-auth-switch">' + (creating ? 'Already have an account? <a href="#account/signin">Sign in</a>' : 'New to Tardigrade? <a href="#account/signup">Create a free account</a>') + '</div>' +
            '<p class="account-auth-legal">By continuing, you agree to use Tardigrade responsibly.</p>' +
          '</section>' +
        '</main>' +
        '<footer class="account-page-footer"><span>© Tardigrade</span><span>One account. Your whole workspace.</span></footer>' +
      '</div>';
    wireAccount(page);
    updateAccountPage();
  }
  function openAccount() {
    tab = 'profile & account';
    render();
  }
  window.UBGProfile = {
    render: render,
    renderSettings: renderSettingsProfile,
    openAccount: openAccount,
    renderAccount: renderAccountPage,
    signOutFromSettings: signOutFromSettings,
    applySettings: applySettings
  };
})();
