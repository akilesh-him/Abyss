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
        if (!member.is_you) {
          const callBtn = document.createElement('button');
          callBtn.type = 'button';
          callBtn.className = 'chat-member-call-btn';
          callBtn.textContent = '📞 Call';
          callBtn.title = `Call ${member.display_name}`;
          callBtn.onclick = () => {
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

    callChannel = c.channel('tardigrade-webrtc-calls', {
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
      c.channel('tardigrade-webrtc-calls').send({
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
          c.channel('tardigrade-webrtc-calls').send({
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
        c.channel('tardigrade-webrtc-calls').send({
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
