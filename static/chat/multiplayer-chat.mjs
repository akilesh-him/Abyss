/**
 * Multiplayer Chat - Text & Voice chat sidebar for shared VM sessions
 * Uses WebRTC mesh for voice, signaling server for text
 */
(function () {
  'use strict';

  class MultiplayerChat {
    constructor(options = {}) {
      this.multiplayerClient = options.multiplayerClient;
      this.container = options.container; // Parent element to append chat sidebar
      this.sidebar = null;
      this.messagesContainer = null;
      this.input = null;
      this.voiceEnabled = false;
      this.localStream = null;
      this.peerConnections = new Map(); // participantId -> RTCPeerConnection
      this.audioContext = null;
      this.analyser = null;
      this.speakingInterval = null;
      this.isMuted = false;
      this.isDeafened = false;

      // WebRTC config
      this.rtcConfig = {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      };
    }

    init() {
      if (!this.multiplayerClient || !this.container) {
        console.error('MultiplayerChat: missing required options');
        return;
      }

      this.createSidebar();
      this.bindEvents();
      this.loadChatHistory();
    }

    createSidebar() {
      this.sidebar = document.createElement('aside');
      this.sidebar.id = 'vm-multiplayer-chat';
      this.sidebar.className = 'vm-chat-sidebar';
      this.sidebar.innerHTML = `
        <style>
          .vm-chat-sidebar {
            position: fixed;
            top: 0;
            right: -380px;
            width: 380px;
            height: 100vh;
            background: rgba(10, 14, 28, 0.98);
            backdrop-filter: blur(20px);
            border-left: 1px solid rgba(255,255,255,0.1);
            z-index: 2000;
            display: flex;
            flex-direction: column;
            transition: right 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            font-family: Inter, system-ui, sans-serif;
          }
          .vm-chat-sidebar.open { right: 0; }
          .vm-chat-sidebar::before {
            content: '';
            position: absolute;
            left: 0;
            top: 0;
            bottom: 0;
            width: 1px;
            background: linear-gradient(180deg, transparent, rgba(255,255,255,0.2), transparent);
          }

          .vm-chat-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 14px 16px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
            flex-shrink: 0;
          }
          .vm-chat-title {
            display: flex;
            align-items: center;
            gap: 10px;
            font-weight: 600;
            font-size: 14px;
            color: #e8eaf2;
          }
          .vm-chat-title .participant-count {
            background: rgba(255,255,255,0.1);
            padding: 2px 8px;
            border-radius: 10px;
            font-size: 11px;
            font-weight: 500;
          }
          .vm-chat-close {
            background: none;
            border: none;
            color: #9aa3bf;
            cursor: pointer;
            padding: 6px;
            border-radius: 8px;
            transition: background 0.15s, color 0.15s;
          }
          .vm-chat-close:hover { background: rgba(255,255,255,0.08); color: #e8eaf2; }

          .vm-chat-voice-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 10px 16px;
            border-bottom: 1px solid rgba(255,255,255,0.08);
            background: rgba(0,0,0,0.15);
            flex-shrink: 0;
          }
          .vm-voice-btn {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            border: 1px solid rgba(255,255,255,0.15);
            background: rgba(255,255,255,0.05);
            color: #e8eaf2;
            cursor: pointer;
            transition: all 0.15s;
          }
          .vm-voice-btn:hover { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.3); }
          .vm-voice-btn.active { background: #3b6fe0; border-color: #3b6fe0; }
          .vm-voice-btn.muted { background: #d94a4a; border-color: #d94a4a; }
          .vm-voice-btn.deafened { opacity: 0.6; }
          .vm-voice-status {
            flex: 1;
            font-size: 12px;
            color: #9aa3bf;
          }

          .vm-chat-messages {
            flex: 1;
            overflow-y: auto;
            padding: 12px 16px;
            display: flex;
            flex-direction: column;
            gap: 10px;
          }
          .vm-chat-message {
            display: flex;
            gap: 8px;
            max-width: 85%;
            animation: fadeIn 0.2s ease;
          }
          @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
          .vm-chat-message.own { align-self: flex-end; flex-direction: row-reverse; }
          .vm-chat-message.system { align-self: center; max-width: 100%; color: #9aa3bf; font-size: 12px; text-align: center; }
          .vm-chat-avatar {
            width: 28px;
            height: 28px;
            border-radius: 50%;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 11px;
            color: #000;
          }
          .vm-chat-avatar.speaking {
            box-shadow: 0 0 0 2px #3b6fe0, 0 0 12px #3b6fe0;
            animation: pulse 1s infinite;
          }
          @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 2px #3b6fe0; } 50% { box-shadow: 0 0 0 4px #3b6fe0, 0 0 16px #3b6fe0; } }
          .vm-chat-bubble {
            background: rgba(255,255,255,0.06);
            border: 1px solid rgba(255,255,255,0.08);
            border-radius: 14px;
            padding: 8px 12px;
            min-width: 40px;
          }
          .vm-chat-message.own .vm-chat-bubble {
            background: rgba(59, 111, 224, 0.3);
            border-color: rgba(59, 111, 224, 0.5);
          }
          .vm-chat-bubble-header {
            display: flex;
            align-items: baseline;
            gap: 8px;
            margin-bottom: 4px;
            font-size: 11px;
          }
          .vm-chat-sender { font-weight: 600; color: #e8eaf2; }
          .vm-chat-message.own .vm-chat-sender { color: #a5c0ff; }
          .vm-chat-time { color: #6a7496; }
          .vm-chat-text { color: #e8eaf2; font-size: 13px; line-height: 1.4; word-break: break-word; }
          .vm-chat-message.system .vm-chat-text { color: #9aa3bf; font-style: italic; }

          .vm-chat-input-area {
            padding: 12px 16px;
            border-top: 1px solid rgba(255,255,255,0.1);
            flex-shrink: 0;
          }
          .vm-chat-input-wrapper {
            display: flex;
            gap: 8px;
          }
          .vm-chat-input {
            flex: 1;
            background: rgba(255,255,255,0.05);
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 20px;
            padding: 10px 16px;
            color: #e8eaf2;
            font: 13px Inter, system-ui;
            outline: none;
            transition: border-color 0.15s, box-shadow 0.15s;
          }
          .vm-chat-input:focus { border-color: #3b6fe0; box-shadow: 0 0 0 3px rgba(59,111,224,0.2); }
          .vm-chat-input::placeholder { color: #6a7496; }
          .vm-chat-send {
            width: 36px;
            height: 36px;
            border-radius: 50%;
            border: none;
            background: #3b6fe0;
            color: #fff;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.15s, transform 0.1s;
          }
          .vm-chat-send:hover { background: #4a7cec; }
          .vm-chat-send:active { transform: scale(0.95); }

          .vm-chat-toggle {
            position: fixed;
            bottom: 24px;
            right: 24px;
            z-index: 1999;
            width: 52px;
            height: 52px;
            border-radius: 50%;
            border: none;
            background: linear-gradient(135deg, #3b6fe0, #6366f1);
            color: #fff;
            cursor: pointer;
            box-shadow: 0 8px 24px rgba(59,111,224,0.4);
            display: flex;
            align-items: center;
            justify-content: center;
            transition: transform 0.2s, box-shadow 0.2s;
          }
          .vm-chat-toggle:hover { transform: scale(1.05); box-shadow: 0 12px 32px rgba(59,111,224,0.5); }
          .vm-chat-toggle .notification-dot {
            position: absolute;
            top: 6px;
            right: 6px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: #d94a4a;
            border: 2px solid #0b0e18;
            display: none;
          }
          .vm-chat-toggle.has-unread .notification-dot { display: block; }

          /* Participant list dropdown */
          .vm-participants-dropdown {
            position: absolute;
            top: 100%;
            right: 0;
            margin-top: 8px;
            background: rgba(10, 14, 28, 0.95);
            backdrop-filter: blur(12px);
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 10px;
            padding: 8px;
            min-width: 200px;
            z-index: 2001;
            box-shadow: 0 12px 40px rgba(0,0,0,0.4);
          }
          .vm-participant-item {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 8px 10px;
            border-radius: 6px;
            color: #e8eaf2;
            font-size: 13px;
          }
          .vm-participant-item .avatar { width: 24px; height: 24px; border-radius: 50%; font-size: 10px; }
          .vm-participant-item .status { display: flex; align-items: center; gap: 6px; flex: 1; }
          .vm-participant-item .badges { display: flex; gap: 4px; }
          .vm-badge { font-size: 9px; padding: 1px 5px; border-radius: 4px; font-weight: 600; }
          .vm-badge.host { background: #3b6fe0; color: #fff; }
          .vm-badge.controller { background: #7ee2a8; color: #000; }
          .vm-badge.muted { background: #d94a4a; color: #fff; }
          .vm-badge.deafened { background: #9aa3bf; color: #000; }
        </style>
        <div class="vm-chat-header">
          <div class="vm-chat-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg>
            Multiplayer
            <span class="participant-count" id="vm-chat-participant-count">1</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <button class="vm-chat-title" id="vm-chat-participants-btn" style="padding:6px 10px;font-size:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:8px;cursor:pointer;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </button>
            <button class="vm-chat-close" id="vm-chat-close" aria-label="Close chat"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </div>
        </div>

        <div class="vm-chat-voice-bar">
          <button class="vm-voice-btn" id="vm-voice-mute" aria-label="Toggle microphone" title="Microphone">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/></svg>
          </button>
          <button class="vm-voice-btn" id="vm-voice-deafen" aria-label="Toggle deafen" title="Deafen (mute incoming)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 5a3 3 0 0 1 6.3-1.8M15.54 15.46a9 9 0 0 0-5.07-1.95 4.5 4.5 0 0 0-4.94 0 9 9 0 0 0 0 13.97"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M9.82 9.82a5 5 0 0 0-7.07 7.07M15 9a5 5 0 0 1 5 5v2"/><line x1="2" y1="2" x2="22" y2="22"/></svg>
          </button>
          <div class="vm-voice-status" id="vm-voice-status">Voice chat disconnected</div>
        </div>

        <div class="vm-chat-messages" id="vm-chat-messages" role="log" aria-live="polite"></div>

        <div class="vm-chat-input-area">
          <div class="vm-chat-input-wrapper">
            <input type="text" class="vm-chat-input" id="vm-chat-input" placeholder="Type a message…" aria-label="Chat message" autocomplete="off" spellcheck="false"/>
            <button class="vm-chat-send" id="vm-chat-send" aria-label="Send message">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
            </button>
          </div>
        </div>
      `;

      // Toggle button
      this.toggleBtn = document.createElement('button');
      this.toggleBtn.className = 'vm-chat-toggle';
      this.toggleBtn.setAttribute('aria-label', 'Open multiplayer chat');
      this.toggleBtn.innerHTML = `
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg>
        <span class="notification-dot"></span>
      `;
      document.body.appendChild(this.toggleBtn);

      this.container.appendChild(this.sidebar);

      // Cache elements
      this.messagesContainer = this.sidebar.querySelector('#vm-chat-messages');
      this.input = this.sidebar.querySelector('#vm-chat-input');
      this.participantCountEl = this.sidebar.querySelector('#vm-chat-participant-count');
      this.voiceStatusEl = this.sidebar.querySelector('#vm-voice-status');
      this.muteBtn = this.sidebar.querySelector('#vm-voice-mute');
      this.deafenBtn = this.sidebar.querySelector('#vm-voice-deafen');
    }

    bindEvents() {
      // Multiplayer events
      this.boundHandlers = {
        onChat: this.handleChat.bind(this),
        onParticipantJoined: this.updateParticipantCount.bind(this),
        onParticipantLeft: this.updateParticipantCount.bind(this),
        onParticipantRenamed: this.updateParticipantCount.bind(this),
        onVoiceState: this.handleVoiceState.bind(this),
        onSpeaking: this.handleSpeaking.bind(this),
        onWebRTCSignal: this.handleWebRTCSignal.bind(this),
        onControlChanged: this.handleControlChanged.bind(this),
        onConnected: this.handleConnected.bind(this),
        onDisconnected: this.handleDisconnected.bind(this),
      };

      this.multiplayerClient.on('chat', this.boundHandlers.onChat);
      this.multiplayerClient.on('participant_joined', this.boundHandlers.onParticipantJoined);
      this.multiplayerClient.on('participant_left', this.boundHandlers.onParticipantLeft);
      this.multiplayerClient.on('participant_renamed', this.boundHandlers.onParticipantRenamed);
      this.multiplayerClient.on('voice_state', this.boundHandlers.onVoiceState);
      this.multiplayerClient.on('speaking', this.boundHandlers.onSpeaking);
      this.multiplayerClient.on('webrtc_signal', this.boundHandlers.onWebRTCSignal);
      this.multiplayerClient.on('control_changed', this.boundHandlers.onControlChanged);
      this.multiplayerClient.on('connected', this.boundHandlers.onConnected);
      this.multiplayerClient.on('disconnected', this.boundHandlers.onDisconnected);

      // UI events
      this.toggleBtn.onclick = () => this.toggleSidebar();
      this.sidebar.querySelector('#vm-chat-close').onclick = () => this.closeSidebar();
      this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.sendMessage(); } });
      this.sidebar.querySelector('#vm-chat-send').onclick = () => this.sendMessage();
      this.muteBtn.onclick = () => this.toggleMute();
      this.deafenBtn.onclick = () => this.toggleDeafen();

      // Participants dropdown
      const participantsBtn = this.sidebar.querySelector('#vm-chat-participants-btn');
      participantsBtn.onclick = (e) => {
        e.stopPropagation();
        this.showParticipantsDropdown(participantsBtn);
      };
      document.addEventListener('click', () => this.hideParticipantsDropdown());
    }

    loadChatHistory() {
      const history = this.multiplayerClient.getChatHistory();
      history.forEach(msg => this.renderMessage(msg, false));
      this.scrollToBottom();
      this.updateParticipantCount();
    }

    // Message handling
    handleChat(data) {
      const isOwn = data.participantId === this.multiplayerClient.getParticipantId();
      this.renderMessage(data, isOwn);

      // Notification if sidebar closed
      if (!this.sidebar.classList.contains('open') && !isOwn) {
        this.toggleBtn.classList.add('has-unread');
      }
    }

    renderMessage(data, isOwn) {
      const isSystem = data.type === 'system' || !data.participantName;
      const div = document.createElement('div');
      div.className = `vm-chat-message ${isOwn ? 'own' : ''} ${isSystem ? 'system' : ''}`;

      if (isSystem) {
        div.innerHTML = `<div class="vm-chat-bubble"><div class="vm-chat-text">${this.escapeHtml(data.text || data.message || '')}</div></div>`;
      } else {
        const time = new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const initials = data.participantName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
        div.innerHTML = `
          <div class="vm-chat-avatar" style="background:${data.participantColor};" data-participant="${data.participantId}">${initials}</div>
          <div class="vm-chat-bubble">
            <div class="vm-chat-bubble-header">
              <span class="vm-chat-sender">${this.escapeHtml(data.participantName)}</span>
              <span class="vm-chat-time">${time}</span>
            </div>
            <div class="vm-chat-text">${this.escapeHtml(data.text)}</div>
          </div>
        `;
      }

      this.messagesContainer.appendChild(div);
      this.scrollToBottom();

      // Limit messages
      while (this.messagesContainer.children.length > 200) {
        this.messagesContainer.removeChild(this.messagesContainer.firstChild);
      }
    }

    sendMessage() {
      const text = this.input.value.trim();
      if (!text) return;
      this.multiplayerClient.sendChat(text);
      this.input.value = '';
    }

    // Voice chat
    async toggleMute() {
      if (!this.voiceEnabled) {
        await this.enableVoice();
      } else {
        this.isMuted = !this.isMuted;
        this.muteBtn.classList.toggle('muted', this.isMuted);
        if (this.localStream) {
          this.localStream.getAudioTracks().forEach(t => t.enabled = !this.isMuted);
        }
        this.multiplayerClient.setVoiceState(this.isMuted, this.isDeafened);
        this.updateVoiceStatus();
      }
    }

    toggleDeafen() {
      this.isDeafened = !this.isDeafened;
      this.deafenBtn.classList.toggle('deafened', this.isDeafened);
      this.muteBtn.classList.toggle('deafened', this.isDeafened);
      this.multiplayerClient.setVoiceState(this.isMuted, this.isDeafened);
      this.updateVoiceStatus();

      // Mute/unmute all remote audio
      for (const pc of this.peerConnections.values()) {
        pc.getReceivers().forEach(r => { if (r.track) r.track.enabled = !this.isDeafened; });
      }
    }

    async enableVoice() {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        this.audioContext = new AudioContext();
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 256;
        const source = this.audioContext.createMediaStreamSource(this.localStream);
        source.connect(this.analyser);

        this.voiceEnabled = true;
        this.muteBtn.classList.add('active');
        this.updateVoiceStatus();

        // Start voice activity detection
        this.startVoiceDetection();

        // Create peer connections for existing participants
        const roster = this.multiplayerClient.getRoster();
        for (const p of roster) {
          if (p.id !== this.multiplayerClient.getParticipantId()) {
            await this.createPeerConnection(p.id, true);
          }
        }

        // Listen for new participants
        this.multiplayerClient.on('participant_joined', (p) => {
          if (p.id !== this.multiplayerClient.getParticipantId()) {
            this.createPeerConnection(p.id, true);
          }
        });

      } catch (error) {
        console.error('Failed to enable voice:', error);
        if (window.UBGUI && window.UBGUI.toast) {
          window.UBGUI.toast('Could not access microphone');
        }
      }
    }

    startVoiceDetection() {
      const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      let wasSpeaking = false;

      this.speakingInterval = setInterval(() => {
        if (!this.analyser || this.isMuted) return;
        this.analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        const isSpeaking = avg > 15; // Threshold

        if (isSpeaking !== wasSpeaking) {
          wasSpeaking = isSpeaking;
          this.multiplayerClient.setSpeaking(isSpeaking);
        }
      }, 100);
    }

    async createPeerConnection(participantId, isInitiator) {
      const pc = new RTCPeerConnection(this.rtcConfig);
      this.peerConnections.set(participantId, pc);

      // Add local tracks
      this.localStream.getTracks().forEach(track => pc.addTrack(track, this.localStream));

      // Handle incoming tracks
      pc.ontrack = (event) => {
        const audio = new Audio();
        audio.srcObject = event.streams[0];
        audio.autoplay = true;
        audio.dataset.participantId = participantId;
        if (this.isDeafened) audio.muted = true;
        document.body.appendChild(audio);
      };

      // ICE candidates
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          this.multiplayerClient.sendWebRTCSignal(participantId, {
            type: 'ice-candidate',
            candidate: event.candidate.toJSON(),
          });
        }
      };

      // Connection state
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          this.peerConnections.delete(participantId);
        }
      };

      if (isInitiator) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.multiplayerClient.sendWebRTCSignal(participantId, {
          type: 'offer',
          sdp: pc.localDescription.sdp,
        });
      }
    }

    async handleWebRTCSignal(data) {
      const { fromId, signal } = data;
      let pc = this.peerConnections.get(fromId);

      if (!pc) {
        pc = new RTCPeerConnection(this.rtcConfig);
        this.peerConnections.set(fromId, pc);
        this.localStream.getTracks().forEach(track => pc.addTrack(track, this.localStream));
        pc.ontrack = (event) => {
          const audio = new Audio();
          audio.srcObject = event.streams[0];
          audio.autoplay = true;
          audio.dataset.participantId = fromId;
          if (this.isDeafened) audio.muted = true;
          document.body.appendChild(audio);
        };
        pc.onicecandidate = (event) => {
          if (event.candidate) {
            this.multiplayerClient.sendWebRTCSignal(fromId, {
              type: 'ice-candidate',
              candidate: event.candidate.toJSON(),
            });
          }
        };
      }

      try {
        if (signal.type === 'offer') {
          await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.multiplayerClient.sendWebRTCSignal(fromId, {
            type: 'answer',
            sdp: pc.localDescription.sdp,
          });
        } else if (signal.type === 'answer') {
          await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
        } else if (signal.type === 'ice-candidate') {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch (error) {
        console.error('WebRTC signal error:', error);
      }
    }

    handleVoiceState(data) {
      // Update participant mute/deafen state in UI
      const avatar = this.messagesContainer.querySelector(`[data-participant="${data.participantId}"]`);
      if (avatar) {
        avatar.style.opacity = data.muted ? '0.5' : '1';
      }
    }

    handleSpeaking(data) {
      const avatar = this.messagesContainer.querySelector(`[data-participant="${data.participantId}"]`);
      if (avatar) {
        avatar.classList.toggle('speaking', data.isSpeaking);
      }
    }

    // Sidebar UI
    toggleSidebar() {
      if (this.sidebar.classList.contains('open')) {
        this.closeSidebar();
      } else {
        this.openSidebar();
      }
    }

    openSidebar() {
      this.sidebar.classList.add('open');
      this.toggleBtn.classList.remove('has-unread');
      this.input.focus();
    }

    closeSidebar() {
      this.sidebar.classList.remove('open');
    }

    scrollToBottom() {
      this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    updateParticipantCount() {
      const count = this.multiplayerClient.getRoster().length;
      this.participantCountEl.textContent = count;
    }

    updateVoiceStatus() {
      if (!this.voiceEnabled) {
        this.voiceStatusEl.textContent = 'Voice chat disconnected';
        return;
      }
      const parts = [];
      if (this.isMuted) parts.push('Muted');
      if (this.isDeafened) parts.push('Deafened');
      this.voiceStatusEl.textContent = parts.length ? parts.join(' • ') : 'Voice chat connected';
    }

    handleControlChanged() {
      // Add system message
      const controllerId = this.multiplayerClient.getActiveControllerId();
      const controller = this.multiplayerClient.getRoster().find(r => r.id === controllerId);
      if (controller) {
        this.renderMessage({
          type: 'system',
          text: `${controller.name} now has keyboard/mouse control`,
          timestamp: Date.now(),
        }, false);
      }
    }

    handleConnected() {
      this.voiceStatusEl.textContent = 'Connected — click mic to join voice';
    }

    handleDisconnected() {
      this.cleanupVoice();
      this.voiceStatusEl.textContent = 'Disconnected';
    }

    // Participants dropdown
    showParticipantsDropdown(anchor) {
      this.hideParticipantsDropdown();
      const roster = this.multiplayerClient.getRoster();
      const dropdown = document.createElement('div');
      dropdown.className = 'vm-participants-dropdown';
      dropdown.id = 'vm-participants-dropdown';
      dropdown.innerHTML = roster.map(p => {
        const initials = p.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
        const badges = [];
        if (p.isHost) badges.push('<span class="vm-badge host">Host</span>');
        if (p.hasControl) badges.push('<span class="vm-badge controller">Control</span>');
        if (p.muted) badges.push('<span class="vm-badge muted">Muted</span>');
        if (p.deafened) badges.push('<span class="vm-badge deafened">Deafened</span>');
        return `
          <div class="vm-participant-item" data-id="${p.id}">
            <div class="avatar" style="background:${p.color};">${initials}</div>
            <div class="status">
              <span>${this.escapeHtml(p.name)}</span>
              ${p.id === this.multiplayerClient.getParticipantId() ? '<span style="color:#9aa3bf;font-size:11px;">(You)</span>' : ''}
            </div>
            <div class="badges">${badges.join('')}</div>
          </div>
        `;
      }).join('');
      anchor.parentElement.appendChild(dropdown);

      // Position
      const rect = anchor.getBoundingClientRect();
      dropdown.style.top = (rect.bottom + 8) + 'px';
      dropdown.style.right = '0';

      // Close on outside click
      setTimeout(() => {
        const closeHandler = (e) => {
          if (!dropdown.contains(e.target) && e.target !== anchor) {
            this.hideParticipantsDropdown();
            document.removeEventListener('click', closeHandler);
          }
        };
        document.addEventListener('click', closeHandler);
      }, 0);
    }

    hideParticipantsDropdown() {
      const dropdown = document.getElementById('vm-participants-dropdown');
      if (dropdown) dropdown.remove();
    }

    // Cleanup
    cleanupVoice() {
      if (this.speakingInterval) {
        clearInterval(this.speakingInterval);
        this.speakingInterval = null;
      }
      if (this.localStream) {
        this.localStream.getTracks().forEach(t => t.stop());
        this.localStream = null;
      }
      if (this.audioContext) {
        this.audioContext.close();
        this.audioContext = null;
      }
      for (const pc of this.peerConnections.values()) {
        pc.close();
      }
      this.peerConnections.clear();
      this.voiceEnabled = false;
      this.muteBtn.classList.remove('active', 'muted', 'deafened');
      this.deafenBtn.classList.remove('deafened');
    }

    destroy() {
      this.cleanupVoice();

      // Remove event listeners
      if (this.multiplayerClient) {
        Object.entries(this.boundHandlers).forEach(([event, handler]) => {
          this.multiplayerClient.off(event.replace('on', '').toLowerCase().replace(/([A-Z])/g, '_$1').toLowerCase(), handler);
        });
      }

      // Remove DOM
      if (this.sidebar) this.sidebar.remove();
      if (this.toggleBtn) this.toggleBtn.remove();
      this.hideParticipantsDropdown();
    }

    escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }
  }

  window.MultiplayerChat = MultiplayerChat;
})();