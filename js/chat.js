(() => {
  const ROOM = 'GENERAL';
  const ROOM_STORAGE = 'ubg_chat_room';
  const LAYOUT_STORAGE = 'abyss_chat_layout_v3';
  let activeRoom = 'general';
  let roomHistory = [];
  let roomHistoryIndex = -1;
  const roomParam = () => activeRoom.toUpperCase();
  const POLL_MS = 4000;
  const PRESENCE_MS = 20000;
  const STORAGE_NAME = 'ubg_chat_name';
  const STORAGE_ID = 'ubg_chat_user_id';
  // Route all chat storage through AbyssEnv's safe store so file://, data: and
  // about:blank fall back to memory instead of throwing a SecurityError. The
  // later fallbacks keep non-browser harnesses (and older embeds) working.
  const store = () => (window.AbyssEnv && window.AbyssEnv.storage) || window.localStorage || (typeof localStorage !== "undefined" ? localStorage : null) || { getItem: () => null, setItem() {} };
  const $ = id => {
    let el = document.getElementById(id);
    if (id === 'chat-mention-suggestions') {
      if (!el) {
        el = document.createElement('div');
        el.id = id;
      }
      if (!el.className) {
        el.className = 'chat-mention-suggestions';
        el.hidden = true;
        const input = document.getElementById('community-chat-input');
        if (input && input.parentNode) {
          if (input.parentNode.style) input.parentNode.style.position = 'relative';
          input.parentNode.appendChild(el);
        } else if (document.body) {
          document.body.appendChild(el);
        }
      }
    }
    return el;
  };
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
    let id = store().getItem(STORAGE_ID);
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : 'user-' + Math.random().toString(36).slice(2);
      store().setItem(STORAGE_ID, id);
    }
    return id;
  };
  const cleanName = () => (registeredDisplayName || ($('community-chat-name')?.value || store().getItem(STORAGE_NAME) || 'Guest').trim().slice(0, 24) || 'Guest');
  const saveIdentity = () => {
    const name = cleanName();
    store().setItem(STORAGE_NAME, name);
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
    store().setItem(STORAGE_NAME, registeredDisplayName);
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
  let cachedMembers = [];
  function setupMentionAutocomplete() {
    const input = $('community-chat-input');
    if (!input) return;

    let dropdown = $('chat-mention-suggestions');
    if (!dropdown || !dropdown.className) {
      dropdown = document.createElement('div');
      dropdown.id = 'chat-mention-suggestions';
      dropdown.className = 'chat-mention-suggestions';
      dropdown.hidden = true;
      if (input.parentNode) {
        if (input.parentNode.style) input.parentNode.style.position = 'relative';
        input.parentNode.appendChild(dropdown);
      } else if (input.form) {
        input.form.appendChild(dropdown);
      } else if (document.body) {
        document.body.appendChild(dropdown);
      }
    }

    input.addEventListener('input', () => {
      const val = input.value;
      const selStart = input.selectionStart || val.length;
      const textBeforeCursor = val.slice(0, selStart);
      const match = textBeforeCursor.match(/@([a-zA-Z0-9_-]{0,24})$/);

      if (!match) {
        dropdown.hidden = true;
        return;
      }

      const query = match[1].toLowerCase();
      const members = cachedMembers.filter(m => m && typeof m.display_name === 'string' && !m.is_you);
      if (!members.length) {
        dropdown.hidden = true;
        return;
      }
      const filtered = members.filter(m => m.display_name.toLowerCase().includes(query)).slice(0, 6);

      if (!filtered.length) {
        dropdown.hidden = true;
        return;
      }

      dropdown.replaceChildren();
      filtered.forEach(m => {
        const item = document.createElement('div');
        item.className = 'chat-mention-suggestion-item';

        const avatar = document.createElement('span');
        avatar.className = 'suggestion-avatar';
        avatar.textContent = (m.display_name || 'P').charAt(0).toUpperCase();

        const nameSpan = document.createElement('span');
        nameSpan.textContent = m.display_name;

        item.append(avatar, nameSpan);
        item.onclick = () => {
          const beforeAt = textBeforeCursor.slice(0, textBeforeCursor.lastIndexOf('@'));
          const afterCursor = val.slice(selStart);
          input.value = `${beforeAt}@${m.display_name} ${afterCursor}`;
          dropdown.hidden = true;
          input.focus();
        };
        dropdown.appendChild(item);
      });

      dropdown.hidden = false;
    });

    input.addEventListener('blur', () => {
      setTimeout(() => { dropdown.hidden = true; }, 200);
    });
  }

  function formatDiscordMessageBody(container, text) {
    if (!text) return;
    const parts = text.split(/(@[a-zA-Z0-9_-]{1,24})/g);
    parts.forEach(part => {
      if (/^@[a-zA-Z0-9_-]{1,24}$/.test(part)) {
        const mentionName = part.slice(1);
        const mentionSpan = document.createElement('span');
        mentionSpan.className = 'chat-mention';
        mentionSpan.textContent = part;
        mentionSpan.title = `Click to view ${mentionName}'s profile`;
        mentionSpan.onclick = (e) => {
          e.stopPropagation();
          showUserProfileModal(mentionName, null, true, false);
        };
        container.appendChild(mentionSpan);
      } else if (part) {
        if (typeof document.createTextNode === 'function') {
          container.appendChild(document.createTextNode(part));
        } else {
          container.textContent += part;
        }
      }
    });
  }

  function showUserProfileModal(username, userId, isOnline = true, isYou = false) {
    let modal = $('chat-user-profile-modal');
    if (!modal || !modal.children || !modal.children.length) {
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'chat-user-profile-modal';
      }
      modal.className = 'user-profile-card-modal';

      const backdrop = document.createElement('div');
      backdrop.className = 'user-profile-card-backdrop';
      backdrop.onclick = () => { modal.hidden = true; };

      const dialog = document.createElement('div');
      dialog.className = 'discord-profile-card';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', 'User Profile');

      const banner = document.createElement('div');
      banner.className = 'discord-profile-banner';

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.id = 'profile-card-close';
      closeBtn.className = 'user-profile-card-close';
      closeBtn.title = 'Close';
      closeBtn.textContent = '×';
      closeBtn.onclick = () => { modal.hidden = true; };
      banner.appendChild(closeBtn);

      const avatarWrap = document.createElement('div');
      avatarWrap.className = 'discord-profile-avatar-wrap';

      const avatar = document.createElement('div');
      avatar.id = 'profile-card-avatar';
      avatar.className = 'discord-profile-avatar';

      const statusDot = document.createElement('span');
      statusDot.id = 'profile-card-status-dot';
      statusDot.className = 'discord-profile-status-dot online';
      avatarWrap.append(avatar, statusDot);

      const body = document.createElement('div');
      body.className = 'discord-profile-body';

      const nameHeading = document.createElement('h2');
      nameHeading.id = 'profile-card-name';
      nameHeading.className = 'discord-profile-name';

      const statusText = document.createElement('p');
      statusText.id = 'profile-card-status';
      statusText.className = 'discord-profile-status-text';

      const divider = document.createElement('div');
      divider.className = 'discord-profile-divider';

      const actions = document.createElement('div');
      actions.className = 'discord-profile-actions';

      const dmBtn = document.createElement('button');
      dmBtn.type = 'button';
      dmBtn.id = 'profile-card-dm';
      dmBtn.className = 'discord-btn primary';
      dmBtn.textContent = '💬 Direct Message';

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.id = 'profile-card-view';
      viewBtn.className = 'discord-btn secondary';
      viewBtn.textContent = '👤 View Profile';

      const callBtn = document.createElement('button');
      callBtn.type = 'button';
      callBtn.id = 'profile-card-call';
      callBtn.className = 'discord-btn success';
      callBtn.textContent = '📞 Call';

      actions.append(dmBtn, viewBtn, callBtn);
      body.append(nameHeading, statusText, divider, actions);
      dialog.append(banner, avatarWrap, body);
      modal.append(backdrop, dialog);
      document.body.appendChild(modal);
    }

    const initial = String(username || 'P').charAt(0).toUpperCase();
    const avatarEl = modal.querySelector('#profile-card-avatar');
    if (avatarEl) avatarEl.textContent = initial;

    const nameEl = modal.querySelector('#profile-card-name');
    if (nameEl) nameEl.textContent = username || 'Player';

    const statusDotEl = modal.querySelector('#profile-card-status-dot');
    if (statusDotEl) {
      statusDotEl.className = `discord-profile-status-dot ${isOnline ? 'online' : 'offline'}`;
    }

    const statusEl = modal.querySelector('#profile-card-status');
    if (statusEl) {
      statusEl.textContent = isOnline ? '🟢 Online • Community Member' : '⚪ Offline';
    }

    const dmBtn = modal.querySelector('#profile-card-dm');
    const viewBtn = modal.querySelector('#profile-card-view');
    const callBtn = modal.querySelector('#profile-card-call');

    if (dmBtn) {
      dmBtn.onclick = () => {
        modal.hidden = true;
        const input = $('community-chat-input');
        if (input) {
          input.value = `@${username} `;
          input.focus();
          setStatus(`Direct messaging @${username}`);
        }
      };
    }

    if (viewBtn) {
      viewBtn.onclick = () => {
        modal.hidden = true;
        if (window.location) window.location.hash = 'profile';
        if (window.UBGProfile && typeof window.UBGProfile.render === 'function') {
          window.UBGProfile.render();
        }
      };
    }

    if (callBtn) {
      if (isYou) {
        if (callBtn.style) callBtn.style.display = 'none';
        if (dmBtn && dmBtn.style) dmBtn.style.display = 'none';
      } else {
        if (callBtn.style) callBtn.style.display = '';
        if (dmBtn && dmBtn.style) dmBtn.style.display = '';
        callBtn.onclick = () => {
          modal.hidden = true;
          startDiscordCall(username, userId);
        };
      }
    }

    modal.hidden = false;
    return modal;
  }

  const addMessage = message => {
    if (!message || typeof message.id !== 'string' || seen.has(message.id)) return;
    // A message with no text used to render a bare avatar with no name or body —
    // the orphaned circle under the welcome banner. Skip it entirely.
    if (!String(message.text || '').trim()) return;
    seen.add(message.id);
    if (seen.size > 600) seen.delete(seen.values().next().value);
    const box = $('community-chat-messages');
    if (!box) return;

    const currentUserName = cleanName();
    const isMine = message.userId === (registeredUserId || getUserId());
    const isPinged = !isMine && currentUserName && message.text && message.text.toLowerCase().includes(`@${currentUserName.toLowerCase()}`);

    const row = document.createElement('div');
    row.className = 'community-chat-message' + (isMine ? ' mine' : '') + (isPinged ? ' mentioned' : '');
    row.dataset.authorId = String(message.userId || message.name || 'guest');

    const previous = box.lastElementChild;
    if (previous && previous.dataset && previous.dataset.authorId === row.dataset.authorId) {
      row.classList.add('grouped');
    }

    const avatar = document.createElement('span');
    avatar.className = 'chat-message-avatar' + (isMine ? ' mine' : '');
    avatar.textContent = (String(message.name || 'G').trim().charAt(0) || 'G').toUpperCase();
    avatar.setAttribute('aria-hidden', 'true');

    const meta = document.createElement('div');
    meta.className = 'meta';
    const authorName = String(message.name || 'Guest').slice(0, 24);
    const timestamp = Number(message.time);
    meta.textContent = `${authorName} • ${new Date(timestamp || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    if (meta.style) meta.style.cursor = 'pointer';
    meta.title = `Click to view ${authorName}'s profile card`;
    meta.onclick = () => {
      showUserProfileModal(authorName, message.userId, true, message.userId === (registeredUserId || getUserId()));
    };
    const body = document.createElement('div');
    body.className = 'body';
    formatDiscordMessageBody(body, String(message.text || '').slice(0, 500));
    row.append(avatar, meta, body);
    box.appendChild(row);
    const welcome = $('chat-welcome');
    if (welcome) welcome.hidden = true;
    box.scrollTop = box.scrollHeight;
  };
  let lastMemberListSignature = '';
  const renderMembers = list => {
    cachedMembers = list || [];
    const target = $('community-chat-members-list');
    if (!target) return;
    const members = (Array.isArray(list) ? list : []).filter(member => member && typeof member.display_name === 'string');
    const signature = JSON.stringify(members.map(m => [m.user_id || m.id, m.display_name, m.online, m.is_you]));
    if (signature === lastMemberListSignature && target.children.length > 0) return;
    lastMemberListSignature = signature;

    target.replaceChildren();
    const total = $('chat-member-total');
    if (total) total.textContent = String(members.length);
    if (!members.length) {
      const empty = document.createElement('p');
      empty.className = 'chat-member-empty';
      empty.textContent = 'No registered users yet.';
      target.appendChild(empty);
      return;
    }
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
        if (row.style) row.style.cursor = 'pointer';
        row.title = `Click to view ${member.display_name}'s profile card`;
        row.onclick = () => {
          showUserProfileModal(
            member.display_name,
            member.user_id || member.id,
            status === 'online',
            Boolean(member.is_you)
          );
        };
        const avatar = document.createElement('span');
        avatar.className = 'chat-member-avatar';
        avatar.textContent = (String(member.display_name || 'P').trim().charAt(0) || 'P').toUpperCase();
        avatar.setAttribute('aria-hidden', 'true');

        const indicator = document.createElement('span');
        indicator.className = `chat-member-indicator${status === 'offline' ? ' offline' : ''}`;
        indicator.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'chat-member-name';
        label.textContent = String(member.display_name || 'Player').slice(0, 40) + (member.is_you ? ' (you)' : '');
        row.append(avatar, label, indicator);
        if (!member.is_you) {
          const callBtn = document.createElement('button');
          callBtn.type = 'button';
          callBtn.className = 'chat-member-call-btn';
          callBtn.textContent = '📞 Call';
          callBtn.title = `Call ${member.display_name}`;
          callBtn.onclick = (e) => {
            e.stopPropagation();
            startDiscordCall(member.display_name, member.user_id || member.id);
          };
          row.append(callBtn);
        }
        target.appendChild(row);
      });
    });
  };

  let pc = null;
  let localStream = null;
  let callChannel = null;

  async function initCallSignaling() {
    const c = client();
    if (!c || callChannel) return;
    const myId = registeredUserId || getUserId();

    callChannel = c.channel('abyss-webrtc-calls', {
      config: { broadcast: { self: false } }
    });

    callChannel.on('broadcast', { event: 'call-signal' }, async ({ payload }) => {
      if (payload.to !== myId) return;
      if (payload.type === 'offer') {
        showIncomingCallModal(payload.fromName, payload.offer, payload.fromId);
      } else if (payload.type === 'answer' && pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
        const statusEl = document.getElementById('call-status');
        if (statusEl) statusEl.textContent = 'Connected • P2P Audio/Video';
      } else if (payload.type === 'candidate' && pc && payload.candidate) {
        try { await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)); } catch (e) {}
      } else if (payload.type === 'hangup') {
        endCallClean();
        alert('Call ended by peer.');
      }
    });

    callChannel.subscribe();
  }

  async function startDiscordCall(username, targetId) {
    window.startDiscordCall = startDiscordCall;
    await initCallSignaling();
    let modal = document.getElementById('discord-call-modal');
    if (!modal) modal = createCallModal();

    modal.querySelector('#call-username').textContent = `Calling ${username}…`;
    modal.querySelector('#remote-user-label').textContent = username;
    modal.hidden = false;

    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      setupLocalVideo(localStream);

      pc = createPeerConnection(targetId);
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const c = client();
      const myId = registeredUserId || getUserId();
      c.channel('abyss-webrtc-calls').send({
        type: 'broadcast',
        event: 'call-signal',
        payload: {
          type: 'offer',
          to: targetId,
          fromId: myId,
          fromName: cleanName(),
          offer: offer
        }
      });
    } catch (err) {
      console.error('Could not start call:', err);
      alert('Camera/Microphone permission denied or unavailable.');
      modal.hidden = true;
    }
  }

  function showIncomingCallModal(callerName, offer, callerId) {
    let modal = document.getElementById('discord-call-modal');
    if (!modal) modal = createCallModal();

    modal.querySelector('#call-username').textContent = `Incoming call from ${callerName}!`;
    modal.querySelector('#remote-user-label').textContent = callerName;
    modal.hidden = false;

    let acceptBtn = modal.querySelector('#call-accept');
    if (!acceptBtn) {
      acceptBtn = document.createElement('button');
      acceptBtn.id = 'call-accept';
      acceptBtn.className = 'call-btn';
      acceptBtn.style.background = '#10b981';
      acceptBtn.textContent = '📞';
      acceptBtn.title = 'Accept Call';
      acceptBtn.onclick = async () => {
        try {
          await initCallSignaling();
          localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          setupLocalVideo(localStream);

          pc = createPeerConnection(callerId);
          localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          const c = client();
          const myId = registeredUserId || getUserId();
          c.channel('abyss-webrtc-calls').send({
            type: 'broadcast',
            event: 'call-signal',
            payload: {
              type: 'answer',
              to: callerId,
              fromId: myId,
              answer: answer
            }
          });
          modal.querySelector('#call-username').textContent = `Connected with ${callerName}`;
          modal.querySelector('#call-status').textContent = 'Connected • P2P Audio/Video';
          acceptBtn.remove();
        } catch (err) {
          console.error('Answer failed:', err);
        }
      };
      modal.querySelector('.call-controls').prepend(acceptBtn);
    }
  }

  function createCallModal() {
    const modal = document.createElement('div');
    modal.id = 'discord-call-modal';
    modal.className = 'discord-call-modal';
    modal.innerHTML = `
      <div class="call-backdrop"></div>
      <div class="call-dialog" role="dialog" aria-modal="true" aria-label="Voice call">
        <div class="call-header">
          <div class="call-avatar-ring">🎙️</div>
          <h2 id="call-username">Calling…</h2>
          <p id="call-status">Ringing • P2P Secure Connection</p>
        </div>
        <div class="call-video-grid">
          <div class="call-video-box local"><span>You</span></div>
          <div class="call-video-box remote"><span id="remote-user-label">Peer</span></div>
        </div>
        <div class="call-controls">
          <button type="button" class="call-btn" id="call-mute-mic" title="Mute Mic">🎤</button>
          <button type="button" class="call-btn" id="call-toggle-cam" title="Toggle Camera">📹</button>
          <button type="button" class="call-btn danger" id="call-end" title="End Call">📞</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#call-end').onclick = () => {
      endCallClean();
    };
    let muted = false;
    modal.querySelector('#call-mute-mic').onclick = function() {
      muted = !muted;
      if (localStream) {
        localStream.getAudioTracks().forEach(t => t.enabled = !muted);
      }
      this.style.background = muted ? '#ef4444' : '';
      this.textContent = muted ? '🔇' : '🎤';
    };
    let camOn = true;
    modal.querySelector('#call-toggle-cam').onclick = function() {
      camOn = !camOn;
      if (localStream) {
        localStream.getVideoTracks().forEach(t => t.enabled = camOn);
      }
      this.style.background = camOn ? '' : '#ef4444';
      this.textContent = camOn ? '📹' : '📵';
    };
    return modal;
  }

  function createPeerConnection(peerId) {
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    const c = client();
    const myId = registeredUserId || getUserId();

    peer.onicecandidate = event => {
      if (event.candidate && c) {
        c.channel('abyss-webrtc-calls').send({
          type: 'broadcast',
          event: 'call-signal',
          payload: {
            type: 'candidate',
            to: peerId,
            fromId: myId,
            candidate: event.candidate
          }
        });
      }
    };

    peer.ontrack = event => {
      setupRemoteVideo(event.streams[0]);
    };

    return peer;
  }

  function setupLocalVideo(stream) {
    const box = document.querySelector('.call-video-box.local');
    if (!box) return;
    box.replaceChildren();
    const video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    box.appendChild(video);
  }

  function setupRemoteVideo(stream) {
    const box = document.querySelector('.call-video-box.remote');
    if (!box) return;
    box.replaceChildren();
    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.srcObject = stream;
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    box.appendChild(video);
  }

  function endCallClean() {
    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      localStream = null;
    }
    if (pc) {
      pc.close();
      pc = null;
    }
    const modal = document.getElementById('discord-call-modal');
    if (modal) modal.hidden = true;
  }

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
      const user = await resolveIdentity(c);
      if (!user) { setStatus('Sign in to a Abyss account to view chat.'); return; }
      const room = roomParam();
      const { data, error } = await c.rpc('get_chat_messages', { p_room: room, p_limit: 300 });
      if (error) throw error;
      if (room !== roomParam()) return;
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

  function bindComposer() {
    const root = document.documentElement;
    if (root?.dataset?.chatSubmitBound === 'true') return;
    if (root?.dataset) root.dataset.chatSubmitBound = 'true';
    document.addEventListener('submit', event => {
      if (event.target?.id !== 'community-chat-compose') return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    document.addEventListener('click', event => {
      const button = event.target?.closest?.('#community-chat-send');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      void send(event);
    }, true);
    document.addEventListener('keydown', event => {
      if (event.target?.id !== 'community-chat-input' || event.key !== 'Enter' || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      void send(event);
    }, true);
  }

  async function start() {
    bindComposer();
    if (started) return;
    started = true;
    const currentLifecycle = ++lifecycle;
    getUserId();
    setupMentionAutocomplete();
    const saved = store().getItem(STORAGE_NAME);
    if (saved && $('community-chat-name')) $('community-chat-name').value = saved;
    if (!client()) {
      started = false;
      setStatus('Public chat is unavailable: the chat service is not configured.');
      return;
    }
    try {
      const user = await resolveIdentity(client());
      if (!user) {
        started = false;
        const signInAction = $('chat-signin-action');
        if (signInAction) signInAction.hidden = false;
        setStatus('Sign in or create an account to unlock public chat.');
        const composer = $('community-chat-compose');
        if (composer) composer.querySelectorAll?.('input,button,textarea').forEach(el => { el.disabled = true; });
        return;
      }
    } catch (error) {
      started = false;
      setStatus(errorMessage('verify your account', error));
      return;
    }
    const signInAction = $('chat-signin-action');
    if (signInAction) signInAction.hidden = true;
    const composer = $('community-chat-compose');
    if (composer) composer.querySelectorAll?.('input,button,textarea').forEach(el => { el.disabled = false; });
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
    if (event) event.preventDefault();
    const input = $('community-chat-input');
    const text = (input?.value || '').trim().slice(0, 500);
    const c = client();
    if (sending) return;
    if (!text) { input?.focus(); return; }
    if (!c) {
      setStatus('Message not sent: chat service is not configured.');
      return;
    }
    try {
      const user = await resolveIdentity(c);
      if (!user) { setStatus('Sign in to a Abyss account before sending messages.'); location.hash = 'account/signin'; return; }
    } catch (error) {
      setStatus('Could not verify your account. Sign in again.');
      return;
    }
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
        p_room: roomParam(),
        p_user: message.userId,
        p_name: message.name,
        p_body: message.text,
      });
      if (error) throw error;
      // Clear the composer as soon as the message is stored. Anything that runs
      // after this point is a side effect and must not be able to leave the sent
      // text sitting in the box.
      input.value = '';
      const logChat = window.AbyssEnv && window.AbyssEnv.net
        ? window.AbyssEnv.net.fetch
        : (typeof fetch === 'function' ? fetch : null);
      if (logChat) {
        try {
          logChat('/api/webhook/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'chat', name: message.name, text: message.text, userId: message.userId })
          }).catch(() => {});
        } catch (e) {}
      }
      addMessage(message);
      if (!messageErrorShown && !presenceWarningShown) setStatus('Public chat • messages are visible to everyone.');
    } catch (error) {
      showError('send', error);
    } finally {
      sending = false;
      if (button) button.disabled = false;
      input?.focus();
    }
  }

  let authSubscription = null;
  function bindAuthLifecycle() {
    const c = client();
    if (!c?.auth || authSubscription) return;
    const result = c.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const chatView = document.getElementById('v-chat');
        const chatIsVisible = location.hash === '#chat' || chatView?.classList.contains('active');
        if (chatIsVisible && !started) void start();
      } else {
        if (started) void stop();
        const composer = $('community-chat-compose');
        if (composer) composer.querySelectorAll?.('input,button,textarea').forEach(el => { el.disabled = true; });
        const signInAction = $('chat-signin-action');
        if (signInAction) signInAction.hidden = false;
        setStatus('Sign in or create an account to unlock public chat.');
      }
    });
    authSubscription = result?.data?.subscription || true;
  }

  window.openCommunityChat = () => {
    // Navigation is owned by app.js; the chat view starts from its navigation event.
    if (location.hash !== '#chat') location.hash = 'chat';
    else if (window.UBGApp && typeof window.UBGApp.route === 'function') window.UBGApp.route();
  };
  window.closeCommunityChat = () => { location.hash = 'home'; };
  window.sendCommunityMessage = send;
  window.UBGChat = { start, stop, refreshMessages, refreshPresence, showUserProfileModal, setRoom: name => applyRoom(name) };

  /* ------------------------------------------------------------ Zen shell */

  const ROOM_CHANNELS = ['general', 'introductions', 'gaming', 'movies'];
  const roomNodes = selector => (typeof document.querySelectorAll === 'function'
    ? Array.prototype.slice.call(document.querySelectorAll(selector))
    : []);

  const WATCH_PRESETS = [
    { label: 'Big Buck Bunny', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4' },
    { label: 'Sintel', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4' },
    { label: 'Elephants Dream', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4' },
  ];

  const parseWatchUrl = raw => {
    const value = String(raw || '').trim();
    if (!value) return null;
    const yt = value.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/i);
    if (yt) return { type: 'iframe', src: 'https://www.youtube.com/embed/' + yt[1], label: 'YouTube' };
    const vimeo = value.match(/vimeo\.com\/(?:video\/)?(\d{5,})/i);
    if (vimeo) return { type: 'iframe', src: 'https://player.vimeo.com/video/' + vimeo[1], label: 'Vimeo' };
    if (/^https?:\/\/.+\.(mp4|webm|ogg)(\?.*)?$/i.test(value)) return { type: 'video', src: value, label: 'Direct video' };
    return null;
  };

  const renderWatchStage = entry => {
    const stage = $('watch-stage');
    const error = $('watch-error');
    if (!stage) return;
    if (error) { error.hidden = true; error.textContent = ''; }
    stage.replaceChildren();
    if (!entry) return;
    let node;
    if (entry.type === 'video') {
      node = document.createElement('video');
      node.src = entry.src;
      node.controls = true;
      node.autoplay = true;
      node.playsInline = true;
      node.setAttribute('playsinline', 'true');
    } else {
      node = document.createElement('iframe');
      node.src = entry.src;
      node.title = entry.label + ' player';
      node.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
      node.setAttribute('allowfullscreen', 'true');
      node.setAttribute('referrerpolicy', 'origin');
    }
    stage.appendChild(node);
  };

  const renderWatchPresets = () => {
    const host = $('watch-presets');
    if (!host) return;
    host.replaceChildren();
    WATCH_PRESETS.forEach(preset => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'zen-watch-preset';
      button.textContent = preset.label;
      button.onclick = () => renderWatchStage(parseWatchUrl(preset.url));
      host.appendChild(button);
    });
  };

  const loadWatchUrl = raw => {
    const entry = parseWatchUrl(raw);
    const error = $('watch-error');
    if (!entry) {
      if (error) {
        error.textContent = 'That link is not a YouTube, Vimeo or direct .mp4/.webm video.';
        error.hidden = false;
      }
      return;
    }
    renderWatchStage(entry);
  };

  const syncWatchTheater = () => {
    const theater = $('watch-theater');
    if (!theater) return;
    const isMovies = activeRoom === 'movies';
    theater.hidden = !isMovies;
    if (isMovies) {
      renderWatchPresets();
      if (!($('watch-stage')?.childElementCount)) renderWatchStage(parseWatchUrl(WATCH_PRESETS[0].url));
    }
  };

  const resetFeed = () => {
    const box = $('community-chat-messages');
    if (box && box.replaceChildren) box.replaceChildren();
    seen.clear();
    const welcome = $('chat-welcome');
    if (welcome) welcome.hidden = false;
  };

  const syncRoomUi = () => {
    const label = '#' + activeRoom;
    const title = $('community-chat-title');
    if (title) title.textContent = activeRoom;
    const url = $('zen-url-text');
    if (url) url.textContent = 'abyss.chat/' + activeRoom;
    const welcomeTitle = $('chat-welcome-title');
    if (welcomeTitle) welcomeTitle.textContent = 'Welcome to ' + label + '!';
    const welcomeDesc = $('chat-welcome-desc');
    if (welcomeDesc) welcomeDesc.textContent = 'This is the start of the ' + label + ' channel.';
    const input = $('community-chat-input');
    if (input) {
      input.placeholder = 'Message ' + label;
      input.setAttribute('aria-label', 'Message ' + label);
    }
    roomNodes('.chat-room-link[data-channel-name]').forEach(btn => {
      const isActive = String(btn.getAttribute('data-channel-name') || '').toLowerCase() === activeRoom;
      btn.classList.toggle('active', isActive);
      btn.classList.toggle('chat-room-current', isActive);
      btn.setAttribute('aria-current', isActive ? 'true' : 'false');
    });
    syncWatchTheater();
  };

  const applyRoom = (name, options) => {
    const room = String(name || 'general').toLowerCase();
    const next = ROOM_CHANNELS.indexOf(room) >= 0 ? room : 'general';
    const changed = next !== activeRoom;
    activeRoom = next;
    try { store().setItem(ROOM_STORAGE, activeRoom); } catch (e) {}
    if (!options || options.history !== false) {
      if (roomHistory[roomHistoryIndex] !== activeRoom) {
        roomHistory = roomHistory.slice(0, roomHistoryIndex + 1);
        roomHistory.push(activeRoom);
        roomHistoryIndex = roomHistory.length - 1;
      }
    }
    syncRoomUi();
    if (changed) {
      resetFeed();
      if (started) void refreshMessages();
    }
  };

  const stepRoomHistory = step => {
    const next = roomHistoryIndex + step;
    if (next < 0 || next >= roomHistory.length) return;
    roomHistoryIndex = next;
    applyRoom(roomHistory[next], { history: false });
  };

  const applyChatLayout = layout => {
    const value = layout === 'classic' ? 'classic' : 'zen-browser';
    const view = document.getElementById('v-chat');
    if (view && view.setAttribute) view.setAttribute('data-chat-layout', value);
    const button = $('zen-layout-toggle');
    if (button) {
      button.textContent = value === 'zen-browser' ? 'Zen' : 'Classic';
      button.setAttribute('aria-pressed', String(value === 'zen-browser'));
      button.title = value === 'zen-browser' ? 'Switch to the classic chat layout' : 'Switch to the Zen Browser layout';
    }
    try { store().setItem(LAYOUT_STORAGE, value); } catch (e) {}
    return value;
  };

  const bindZenShell = () => {
    roomNodes('.chat-room-link[data-channel-name]').forEach(btn => {
      if (btn.classList.contains('voice-channel-btn')) return;
      btn.addEventListener('click', () => applyRoom(btn.getAttribute('data-channel-name')));
    });

    roomNodes('[data-zen-channel]').forEach(btn => {
      btn.addEventListener('click', () => applyRoom(btn.getAttribute('data-zen-channel')));
    });

    const layoutButton = $('zen-layout-toggle');
    if (layoutButton) {
      layoutButton.onclick = () => {
        const view = document.getElementById('v-chat');
        const current = view && view.getAttribute ? view.getAttribute('data-chat-layout') : 'zen-browser';
        applyChatLayout(current === 'zen-browser' ? 'classic' : 'zen-browser');
      };
    }

    const sidebarToggle = $('zen-sidebar-toggle');
    if (sidebarToggle) {
      sidebarToggle.onclick = () => {
        const view = document.getElementById('v-chat');
        if (!view) return;
        const collapsed = view.classList.toggle('zen-sidebar-collapsed');
        sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
        sidebarToggle.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
      };
    }

    const bindToggle = (id, className) => {
      const button = $(id);
      if (!button) return;
      button.onclick = () => {
        const view = document.getElementById('v-chat');
        if (!view) return;
        const on = view.classList.toggle(className);
        button.setAttribute('aria-pressed', String(on));
      };
    };
    bindToggle('zen-edge-focus', 'zen-focus');
    bindToggle('chat-header-btn-members', 'zen-members-open');

    const back = $('zen-back');
    if (back) back.onclick = () => stepRoomHistory(-1);
    const forward = $('zen-forward');
    if (forward) forward.onclick = () => stepRoomHistory(1);
    const refresh = $('zen-refresh');
    if (refresh) refresh.onclick = () => {
      if (!started) { void start(); return; }
      void refreshMessages();
      void refreshPresence();
    };

    const urlEdit = $('zen-url-edit');
    const urlFind = $('zen-url-find');
    const findInput = $('chat-sidebar-search-input');
    if (urlEdit && urlFind) {
      urlEdit.onclick = () => {
        urlFind.hidden = !urlFind.hidden;
        if (!urlFind.hidden && findInput) findInput.focus();
      };
    }

    const watchForm = $('watch-url-form');
    const watchInput = $('watch-url-input');
    if (watchForm && watchInput) {
      watchForm.onsubmit = event => {
        event.preventDefault();
        loadWatchUrl(watchInput.value);
      };
    }

    let savedLayout = null;
    let savedRoom = null;
    try { savedLayout = store().getItem(LAYOUT_STORAGE); } catch (e) {}
    try { savedRoom = store().getItem(ROOM_STORAGE); } catch (e) {}
    applyChatLayout(savedLayout || 'zen-browser');
    applyRoom(savedRoom || 'general');
  };

  // The Zen-Desktop rail asks the chat to switch rooms through this event.
  window.addEventListener('abysschatroom', event => {
    applyRoom(event.detail || 'general');
  });

  window.addEventListener('slipstreamnavigate', event => {
    if (event.detail?.view === 'v-chat') start();
    else stop();
  });
  document.addEventListener('DOMContentLoaded', () => {
    bindComposer();
    bindZenShell();
    applyChatLayout(store().getItem(LAYOUT_STORAGE) || 'classic');
    const chatView = document.getElementById('v-chat');
    if (chatView) chatView.classList.remove('zen-focus', 'zen-members-open', 'zen-sidebar-collapsed');
    bindAuthLifecycle();
    getUserId();
    const saved = store().getItem(STORAGE_NAME);
    if (saved && $('community-chat-name')) $('community-chat-name').value = saved;
    $('community-chat-name')?.addEventListener('change', () => {
      saveIdentity();
      if (started) refreshPresence();
    });
  });
})();
