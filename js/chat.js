(() => {
  const ROOM = 'GENERAL';
  const POLL_MS = 4000;
  const PRESENCE_MS = 20000;
  const STORAGE_NAME = 'ubg_chat_name';
  const STORAGE_ID = 'ubg_chat_user_id';
  const $ = id => document.getElementById(id);
  const seen = new Set();
  let started = false;
  let lifecycle = 0;
  let pollTimer = null;
  let presenceTimer = null;
  let sending = false;
  let presenceWarningShown = false;
  let messageErrorShown = false;
  let registeredUserId = null;
  let registeredDisplayName = null;

  const getUserId = () => {
    let id = localStorage.getItem(STORAGE_ID);
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : 'user-' + Math.random().toString(36).slice(2);
      localStorage.setItem(STORAGE_ID, id);
    }
    return id;
  };
  const cleanName = () => (registeredDisplayName || ($('community-chat-name')?.value || localStorage.getItem(STORAGE_NAME) || 'Guest').trim().slice(0, 24) || 'Guest');
  const saveIdentity = () => {
    const name = cleanName();
    localStorage.setItem(STORAGE_NAME, name);
    if (!registeredUserId) getUserId();
    return name;
  };
  const applyRegisteredName = name => {
    registeredDisplayName = String(name || '').trim().slice(0, 24) || 'Player';
    const input = $('community-chat-name');
    if (input) {
      input.value = registeredDisplayName;
      input.readOnly = true;
      input.title = 'This is your permanent account display name.';
    }
    localStorage.setItem(STORAGE_NAME, registeredDisplayName);
  };
  const client = () => window.UBG_SUPABASE || null;
  const resolveIdentity = async c => {
    const { data, error } = await c.auth.getSession();
    if (error) throw error;
    const user = data?.session?.user || null;
    const userId = user?.id || null;
    if (userId !== registeredUserId) registeredDisplayName = null;
    registeredUserId = userId;
    if (registeredUserId) {
      if ($('community-chat-name')) {
        $('community-chat-name').readOnly = true;
        $('community-chat-name').title = 'This is your permanent account display name.';
      }
    } else {
      registeredDisplayName = null;
      const input = $('community-chat-name');
      if (input) {
        input.readOnly = false;
        input.removeAttribute('title');
      }
    }
    return user;
  };
  const setStatus = text => {
    const el = $('community-chat-status');
    if (el) el.textContent = text;
  };
  const errorMessage = (action, error) => {
    const code = error && error.code;
    if (['PGRST202', '42883', '42P01'].includes(code)) {
      return 'Public chat is not set up in Supabase yet. Run supabase-chat.sql in the project SQL Editor, then reload.';
    }
    if (['42702', '42P13', 'PGRST203', 'PGRST204'].includes(code)) {
      return 'The Supabase chat setup is outdated or has a database error. Run the latest supabase-chat.sql, then reload.';
    }
    if (code === '42501' || code === 'PGRST301') {
      return 'Supabase denied public chat access. Check the chat RPC grants in supabase-chat.sql.';
    }
    if (code) return `Could not ${action} the public chat (Supabase error ${code}).`;
    return `Could not ${action} the public chat. Check your connection and retry.`;
  };
  const addMessage = message => {
    if (!message || typeof message.id !== 'string' || seen.has(message.id)) return;
    seen.add(message.id);
    if (seen.size > 600) seen.delete(seen.values().next().value);
    const box = $('community-chat-messages');
    if (!box) return;
    const row = document.createElement('div');
    row.className = 'community-chat-message' + (message.userId === (registeredUserId || getUserId()) ? ' mine' : '');
    const meta = document.createElement('div');
    meta.className = 'meta';
    const timestamp = Number(message.time);
    meta.textContent = `${String(message.name || 'Guest').slice(0, 24)} • ${new Date(timestamp || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = String(message.text || '').slice(0, 500);
    row.append(meta, body);
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  };
  const renderMembers = list => {
    const target = $('community-chat-members-list');
    if (!target) return;
    target.replaceChildren();
    if (!Array.isArray(list) || !list.length) {
      const empty = document.createElement('p');
      empty.className = 'chat-member-empty';
      empty.textContent = 'No registered users yet.';
      target.appendChild(empty);
      return;
    }
    const members = list.filter(member => member && typeof member.display_name === 'string');
    ['online', 'offline'].forEach(status => {
      const group = members.filter(member => Boolean(member.online) === (status === 'online'));
      if (!group.length) return;
      const heading = document.createElement('h3');
      heading.className = 'chat-member-group-title';
      heading.textContent = `${status === 'online' ? 'Online' : 'Offline'} — ${group.length}`;
      target.appendChild(heading);
      group.forEach(member => {
        const row = document.createElement('div');
        row.className = 'chat-member';
        const indicator = document.createElement('span');
        indicator.className = `chat-member-indicator${status === 'offline' ? ' offline' : ''}`;
        indicator.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'chat-member-name';
        label.textContent = String(member.display_name || 'Player').slice(0, 40) + (member.is_you ? ' (you)' : '');
        row.append(indicator, label);
        target.appendChild(row);
      });
    });
  };
  const showError = (action, error) => {
    console.error(`Public chat ${action} failed:`, error);
    setStatus(errorMessage(action, error));
  };

  async function refreshMessages() {
    const c = client();
    if (!c) {
      setStatus('Public chat is unavailable: the chat service is not configured.');
      return;
    }
    try {
      const { data, error } = await c.rpc('get_chat_messages', { p_room: ROOM, p_limit: 300 });
      if (error) throw error;
      (data || []).forEach(message => addMessage({
        id: message.id,
        userId: message.user_id,
        name: message.name,
        text: message.body,
        time: new Date(message.created_at).getTime(),
      }));
      messageErrorShown = false;
      if (started && !presenceWarningShown) setStatus('Public chat • messages are visible to everyone.');
    } catch (error) {
      messageErrorShown = true;
      showError('load', error);
    }
  }

  async function refreshPresence() {
    const c = client();
    if (!c) return;
    try {
      await resolveIdentity(c);
      const presenceUser = registeredUserId || getUserId();
      const { error: presenceError } = await c.rpc('refresh_chat_presence', {
        p_user: presenceUser,
        p_name: saveIdentity(),
      });
      if (presenceError) throw presenceError;
      const { data, error } = await c.rpc('get_registered_chat_users');
      if (error) throw error;
      const currentMember = (data || []).find(member => member?.is_you);
      if (registeredUserId && currentMember?.display_name) applyRegisteredName(currentMember.display_name);
      presenceWarningShown = false;
      renderMembers(data || []);
      if (started && !messageErrorShown) setStatus('Public chat • messages are visible to everyone.');
    } catch (error) {
      console.error('Public chat member roster refresh failed:', error);
      if (!presenceWarningShown) {
        presenceWarningShown = true;
        setStatus(errorMessage('load the online member list', error));
      }
    }
  }

  async function start() {
    if (started) return;
    started = true;
    const currentLifecycle = ++lifecycle;
    getUserId();
    const saved = localStorage.getItem(STORAGE_NAME);
    if (saved && $('community-chat-name')) $('community-chat-name').value = saved;
    if (!client()) {
      setStatus('Public chat is unavailable: the chat service is not configured.');
      return;
    }
    saveIdentity();
    setStatus('Connecting to #general…');
    await Promise.all([refreshMessages(), refreshPresence()]);
    if (!started || currentLifecycle !== lifecycle) return;
    pollTimer = setInterval(refreshMessages, POLL_MS);
    presenceTimer = setInterval(refreshPresence, PRESENCE_MS);
  }

  async function stop() {
    if (!started) return;
    started = false;
    lifecycle++;
    clearInterval(pollTimer);
    clearInterval(presenceTimer);
    pollTimer = null;
    presenceTimer = null;
    const c = client();
    if (!c) return;
    const presenceUser = registeredUserId || getUserId();
    try {
      const { error } = await c.rpc('leave_chat_presence', { p_user: presenceUser });
      if (error) throw error;
    } catch (error) {
      console.error('Public chat presence cleanup failed:', error);
    }
    registeredUserId = null;
    registeredDisplayName = null;
  }

  async function send(event) {
    event.preventDefault();
    const input = $('community-chat-input');
    const text = (input?.value || '').trim().slice(0, 500);
    const c = client();
    if (!text || !c || sending) return;
    sending = true;
    const button = input.form?.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      await resolveIdentity(c);
      if (registeredUserId && !registeredDisplayName) {
        const { data, error } = await c.rpc('get_registered_chat_users');
        if (error) throw error;
        const currentMember = (data || []).find(member => member?.is_you);
        if (!currentMember?.display_name) throw new Error('Your permanent chat name is missing from the registered-user directory.');
        applyRegisteredName(currentMember.display_name);
      }
      const message = {
        id: crypto.randomUUID(),
        userId: registeredUserId || getUserId(),
        name: saveIdentity(),
        text,
        time: Date.now(),
      };
      const { error } = await c.rpc('post_chat_message', {
        p_id: message.id,
        p_room: ROOM,
        p_user: message.userId,
        p_name: message.name,
        p_body: message.text,
      });
      if (error) throw error;
      addMessage(message);
      input.value = '';
      if (!messageErrorShown && !presenceWarningShown) setStatus('Public chat • messages are visible to everyone.');
    } catch (error) {
      showError('send', error);
    } finally {
      sending = false;
      if (button) button.disabled = false;
      input?.focus();
    }
  }

  window.openCommunityChat = () => {
    if (location.hash !== '#chat') {
      location.hash = 'chat';
      return;
    }
    return start();
  };
  window.closeCommunityChat = () => { location.hash = 'home'; };
  window.sendCommunityMessage = send;
  window.UBGChat = { start, stop, refreshMessages, refreshPresence };

  window.addEventListener('slipstreamnavigate', event => {
    if (event.detail?.view === 'v-chat') start();
    else stop();
  });
  document.addEventListener('DOMContentLoaded', () => {
    getUserId();
    const saved = localStorage.getItem(STORAGE_NAME);
    if (saved && $('community-chat-name')) $('community-chat-name').value = saved;
    $('community-chat-name')?.addEventListener('change', () => {
      saveIdentity();
      if (started) refreshPresence();
    });
  });
})();
