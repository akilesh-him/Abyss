(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const client = () => window.UBG_SUPABASE || null;
  const status = message => { const el = $('community-chat-status'); if (el) el.textContent = message; };
  const toast = message => {
    const el = $('toast');
    if (el) { el.textContent = message; el.classList.add('show'); clearTimeout(el._chatToastTimer); el._chatToastTimer = setTimeout(() => el.classList.remove('show'), 2600); }
    else status(message);
  };
  const currentUser = async () => {
    const c = client();
    if (!c) throw new Error('Chat is not connected to Supabase.');
    const { data, error } = await c.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error('Sign in to use this feature.');
    return data.user;
  };
  const showModal = id => { const el = $(id); if (el) { el.style.display = 'grid'; el.hidden = false; const input = el.querySelector('input'); input?.focus(); } };
  const hideModal = id => { const el = $(id); if (el) { el.style.display = 'none'; el.hidden = true; } };
  const setActive = (selector, selected) => document.querySelectorAll(selector).forEach(el => el.classList.toggle('active', el === selected));
  const setView = view => {
    const friends = view === 'friends';
    const stage = $('chat-friends-stage');
    const room = $('community-chat-room-ui');
    if (stage) stage.style.display = friends ? '' : 'none';
    if (room) room.style.display = friends ? 'none' : '';
    setActive('.chat-primary-item', view === 'friends' ? $('chat-nav-friends') : $('chat-nav-messages'));
    const title = $('community-chat-title');
    const icon = $('chat-header-icon');
    if (friends) { if (title) title.textContent = 'Friends'; if (icon) icon.textContent = '♙'; }
    else { if (title) title.textContent = 'general'; if (icon) icon.textContent = '#'; }
  };
  const ensurePanel = (id, title, body) => {
    let panel = $(id);
    if (!panel) {
      panel = document.createElement('section');
      panel.id = id;
      panel.className = 'chat-utility-panel glass-card';
      panel.innerHTML = '<header><strong></strong><button type="button" aria-label="Close">×</button></header><div class="chat-utility-panel-body"></div>';
      document.querySelector('.community-chat-main')?.append(panel);
      panel.querySelector('strong').textContent = title;
      panel.querySelector('button').onclick = () => { panel.hidden = true; };
    }
    panel.querySelector('.chat-utility-panel-body').replaceChildren(body);
    panel.hidden = false;
    return panel;
  };
  const messageNode = text => { const p = document.createElement('p'); p.textContent = text; return p; };

  document.addEventListener('click', async event => {
    const target = event.target.closest('button, #chat-emoji-picker span');
    if (!target) return;
    try {
      if (target.matches('#chat-nav-friends')) { setView('friends'); return; }
      if (target.matches('#chat-nav-messages')) { setView('messages'); return; }
      if (target.matches('[data-friends-tab]')) {
        const tab = target.dataset.friendsTab;
        setActive('.friends-tab', target);
        const add = $('friends-add-panel');
        const roster = $('friends-roster-list');
        if (add) add.style.display = tab === 'add' ? '' : 'none';
        if (roster) roster.style.display = tab === 'add' ? 'none' : '';
        if (tab !== 'add') {
          if (roster) roster.replaceChildren(messageNode(tab === 'pending' ? 'No pending friend requests to show yet.' : 'Your friend list will appear here after you connect with people.'));
          if (tab === 'pending') toast('No pending requests found.');
        } else $('input-add-friend-target')?.focus();
        return;
      }
      if (target.matches('#chat-rail-add-server')) { showModal('modal-create-server'); return; }
      if (target.matches('#btn-create-channel-trigger')) { showModal('modal-create-channel'); return; }
      if (target.matches('#btn-cancel-create-server')) { hideModal('modal-create-server'); return; }
      if (target.matches('#btn-cancel-create-channel')) { hideModal('modal-create-channel'); return; }
      if (target.matches('#chat-header-btn-members')) {
        const panel = $('community-chat-members');
        if (panel) panel.classList.toggle('is-collapsed');
        target.setAttribute('aria-pressed', String(panel?.classList.contains('is-collapsed') === false));
        return;
      }
      if (target.matches('#chat-header-btn-pins')) {
        const list = document.createElement('div');
        const pinned = document.querySelectorAll('.community-chat-message[data-pinned="true"]');
        if (!pinned.length) list.append(messageNode('No pinned messages yet. Message pinning is not enabled for this chat database yet.'));
        else pinned.forEach(item => list.append(item.cloneNode(true)));
        ensurePanel('chat-pins-panel', 'Pinned messages', list);
        return;
      }
      if (target.matches('#chat-btn-settings')) { location.hash = 'settings'; return; }
      if (target.matches('#chat-btn-mute')) {
        const active = target.getAttribute('aria-pressed') !== 'true';
        target.setAttribute('aria-pressed', String(active));
        target.classList.toggle('is-active', active);
        target.title = active ? 'Microphone muted' : 'Mute Microphone';
        target.textContent = active ? '🔇' : '🎤';
        window.dispatchEvent(new CustomEvent('tardigrade:chat-mute-toggle', { detail: { muted: active } }));
        toast(active ? 'Microphone preference: muted' : 'Microphone preference: unmuted');
        return;
      }
      if (target.matches('#chat-btn-deafen')) {
        const active = target.getAttribute('aria-pressed') !== 'true';
        target.setAttribute('aria-pressed', String(active));
        target.classList.toggle('is-active', active);
        target.title = active ? 'Audio deafened' : 'Deafen Audio';
        target.textContent = active ? '🔕' : '🎧';
        window.dispatchEvent(new CustomEvent('tardigrade:chat-deafen-toggle', { detail: { deafened: active } }));
        toast(active ? 'Audio preference: deafened' : 'Audio preference: enabled');
        return;
      }
      if (target.matches('#chat-compose-attach-btn')) { $('chat-file-input')?.click(); return; }
      if (target.matches('#chat-emoji-btn')) {
        const picker = $('chat-emoji-picker');
        if (picker) { const open = picker.style.display !== 'block'; picker.style.display = open ? 'block' : 'none'; picker.hidden = !open; }
        return;
      }
      if (target.matches('#chat-emoji-picker span')) {
        const input = $('community-chat-input');
        if (input) {
          const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
          const emoji = target.textContent;
          input.setRangeText(emoji, start, end, 'end');
          input.focus();
        }
        const picker = $('chat-emoji-picker'); if (picker) picker.style.display = 'none';
        return;
      }
      if (target.matches('#chat-reply-cancel')) {
        const banner = $('chat-reply-banner'); if (banner) banner.style.display = 'none';
        return;
      }
    } catch (error) { console.error('Chat control failed:', error); toast(error.message || 'That action could not be completed.'); }
  });

  document.addEventListener('change', event => {
    if (event.target?.id !== 'chat-file-input') return;
    const files = [...(event.target.files || [])];
    if (!files.length) return;
    const names = files.map(file => file.name).slice(0, 3).join(', ');
    status('Selected: ' + names + (files.length > 3 ? ' +' + (files.length - 3) + ' more' : '') + '. File uploads are not configured yet, so these files will not be sent.');
    toast('Files selected. Upload storage is not configured yet.');
  });

  document.addEventListener('input', event => {
    if (event.target?.id !== 'chat-message-search-input') return;
    const query = event.target.value.trim().toLowerCase();
    document.querySelectorAll('#community-chat-messages .community-chat-message').forEach(row => {
      row.hidden = !!query && !row.textContent.toLowerCase().includes(query);
    });
  });

  document.addEventListener('submit', async event => {
    if (event.target?.id === 'form-create-server') {
      event.preventDefault();
      const form = event.target, name = $('input-server-name')?.value.trim();
      if (!name) return;
      const submit = form.querySelector('[type="submit"]'); if (submit) submit.disabled = true;
      try {
        const user = await currentUser(), c = client();
        const { data, error } = await c.from('servers').insert({ name, owner_id: user.id }).select('id,name').single();
        if (error) throw error;
        const { error: memberError } = await c.from('server_members').insert({ server_id: data.id, user_id: user.id, role: 'owner' });
        if (memberError && memberError.code !== '23505') console.warn('Server created; membership insert was rejected by current RLS:', memberError);
        const rail = document.querySelector('.chat-server-rail');
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'chat-rail-icon'; button.dataset.serverId = data.id; button.title = data.name;
        const abbr = document.createElement('span'); abbr.className = 'chat-rail-abbr'; abbr.textContent = data.name.slice(0, 2).toUpperCase(); button.append(abbr);
        rail?.insertBefore(button, $('chat-rail-add-server'));
        $('input-server-name').value = '';
        hideModal('modal-create-server');
        toast('Server created. You can add channels if your database permissions allow it.');
      } catch (error) { toast(error.message || 'Could not create server.'); }
      finally { if (submit) submit.disabled = false; }
      return;
    }
    if (event.target?.id === 'form-create-channel') {
      event.preventDefault();
      const form = event.target, name = $('input-channel-name')?.value.trim().toLowerCase().replace(/\s+/g, '-');
      const type = $('select-channel-type')?.value || 'text';
      if (!name) return;
      const activeServer = document.querySelector('.chat-rail-icon.active[data-server-id]')?.dataset.serverId || '00000000-0000-0000-0000-000000000001';
      const submit = form.querySelector('[type="submit"]'); if (submit) submit.disabled = true;
      try {
        await currentUser();
        const { data, error } = await client().from('channels').insert({ server_id: activeServer, name, type, category: type === 'voice' ? 'VOICE CHANNELS' : 'TEXT CHANNELS' }).select('id,name,type').single();
        if (error) throw error;
        const list = $(type === 'voice' ? 'chat-voice-channels-list' : 'chat-text-channels-list');
        if (list) {
          const button = document.createElement('button'); button.type = 'button'; button.className = 'chat-room-link'; button.dataset.channelId = data.id; button.dataset.channelName = data.name; button.textContent = (type === 'voice' ? '🔊 ' : '# ') + data.name; list.append(button);
        }
        $('input-channel-name').value = '';
        hideModal('modal-create-channel');
        toast('Channel created.');
      } catch (error) { toast(error.message || 'Could not create channel. Check that you own this server and have run the latest SQL.'); }
      finally { if (submit) submit.disabled = false; }
      return;
    }
    if (event.target?.id === 'form-add-friend') {
      event.preventDefault();
      const targetName = $('input-add-friend-target')?.value.trim();
      if (!targetName) return;
      const submit = event.target.querySelector('[type="submit"]'); if (submit) submit.disabled = true;
      try {
        const user = await currentUser(), c = client();
        let query = c.from('profiles').select('id,username').ilike('username', targetName).limit(1);
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetName)) query = c.from('profiles').select('id,username').eq('id', targetName).limit(1);
        const { data: people, error: lookupError } = await query;
        if (lookupError) throw lookupError;
        const person = people?.[0];
        if (!person) throw new Error('No Tardigrade account found with that username or user ID.');
        if (person.id === user.id) throw new Error('You cannot add yourself.');
        const { error } = await c.from('friendships').insert({ requester_id: user.id, addressee_id: person.id, status: 'pending' });
        if (error) throw error;
        $('input-add-friend-target').value = '';
        const result = $('add-friend-result'); if (result) result.textContent = 'Friend request sent to ' + person.username + '.';
        toast('Friend request sent.');
      } catch (error) { const result = $('add-friend-result'); if (result) result.textContent = error.message || 'Could not send friend request.'; }
      finally { if (submit) submit.disabled = false; }
    }
  });

  document.addEventListener('click', event => {
    const channel = event.target.closest('[data-channel-id]');
    if (channel) {
      setActive('.chat-room-link', channel);
      const name = channel.dataset.channelName || 'general';
      const title = $('community-chat-title'); if (title) title.textContent = name;
      const input = $('community-chat-input'); if (input) input.placeholder = 'Message #' + name;
      status('Selected #' + name + '. Channel-specific message history is not connected in this build yet.');
      return;
    }
    const server = event.target.closest('.chat-rail-icon[data-server-id]');
    if (server && server.id !== 'chat-rail-add-server') {
      setActive('.chat-rail-icon', server);
      const name = server.title || 'Tardigrade Community';
      const heading = $('chat-server-name'); if (heading) heading.textContent = name;
      if (server.dataset.serverId !== '00000000-0000-0000-0000-000000000001' && server.dataset.serverId !== 'dm') {
        status('Selected ' + name + '. Server channel loading is not connected yet.');
      }
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('#modal-create-server,#modal-create-channel').forEach(modal => {
      modal.addEventListener('click', event => { if (event.target === modal) { modal.style.display = 'none'; modal.hidden = true; } });
    });
    const members = $('community-chat-members');
    if (members) members.classList.remove('is-collapsed');
    const emoji = $('chat-emoji-picker');
    if (emoji) emoji.querySelectorAll('span').forEach(item => { item.setAttribute('role', 'button'); item.tabIndex = 0; item.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); item.click(); } }); });
  });
})();