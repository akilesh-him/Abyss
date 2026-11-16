/**
 * Multiplayer Client - Frontend signaling connection for shared VM sessions
 * Handles WebSocket connection, event dispatching, reconnection
 */
(function () {
  'use strict';

  const DEFAULT_RECONNECT_DELAY = 2000;
  const MAX_RECONNECT_DELAY = 30000;

  class MultiplayerClient {
    constructor(roomId) {
      this.roomId = roomId;
      this.ws = null;
      this.connected = false;
      this.reconnectAttempts = 0;
      this.reconnectTimer = null;
      this.pendingRequests = new Map(); // requestId -> { resolve, reject, timeout }
      this.requestIdCounter = 0;
      this.listeners = new Map(); // eventType -> Set(callback)
      this.participantId = null;
      this.participantName = null;
      this.participantColor = null;
      this.isHost = false;
      this.hasControl = false;
      this.activeControllerId = null;
      this.hostId = null;
      this.roster = [];
      this.chatHistory = [];
    }

    // Event emitter methods
    on(event, callback) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event).add(callback);
      return () => this.off(event, callback);
    }

    off(event, callback) {
      const set = this.listeners.get(event);
      if (set) set.delete(callback);
    }

    emit(event, data) {
      const set = this.listeners.get(event);
      if (set) set.forEach(cb => { try { cb(data); } catch (e) { console.error(`Multiplayer event error (${event}):`, e); } });
      // Also emit on wildcard
      const allSet = this.listeners.get('*');
      if (allSet) allSet.forEach(cb => { try { cb(event, data); } catch (e) { console.error(`Multiplayer wildcard error:`, e); } });
    }

    // Connection management
    connect() {
      if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
        return Promise.resolve();
      }

      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${location.host}/multiplayer/${encodeURIComponent(this.roomId)}`;

      return new Promise((resolve, reject) => {
        try {
          this.ws = new WebSocket(wsUrl);
        } catch (e) {
          reject(e);
          return;
        }

        const timeout = setTimeout(() => {
          if (this.ws.readyState !== WebSocket.OPEN) {
            this.ws.close();
            reject(new Error('Connection timeout'));
          }
        }, 10000);

        this.ws.onopen = () => {
          clearTimeout(timeout);
          this.connected = true;
          this.reconnectAttempts = 0;
          this.emit('connected');
          resolve();
        };

        this.ws.onclose = (event) => {
          clearTimeout(timeout);
          const wasConnected = this.connected;
          this.connected = false;
          this.emit('disconnected', { code: event.code, reason: event.reason, wasConnected });
          if (wasConnected || this.reconnectAttempts > 0) {
            this.scheduleReconnect();
          }
        };

        this.ws.onerror = (error) => {
          this.emit('error', error);
          if (!this.connected) {
            clearTimeout(timeout);
            reject(error);
          }
        };

        this.ws.onmessage = (event) => this.handleMessage(event);
      });
    }

    scheduleReconnect() {
      if (this.reconnectTimer) return;
      const delay = Math.min(DEFAULT_RECONNECT_DELAY * Math.pow(1.5, this.reconnectAttempts), MAX_RECONNECT_DELAY);
      this.reconnectAttempts++;
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect().catch(() => {}); // Errors handled in onclose
      }, delay);
    }

    disconnect() {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      if (this.ws) {
        this.ws.close(1000, 'Client disconnect');
        this.ws = null;
      }
      this.connected = false;
      this.reconnectAttempts = 0;
    }

    // Message handling
    handleMessage(event) {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      switch (data.type) {
        case 'welcome':
          this.participantId = data.participantId;
          this.participantName = data.participantName;
          this.participantColor = data.participantColor;
          this.isHost = data.isHost;
          this.hasControl = data.hasControl;
          this.activeControllerId = data.activeControllerId;
          this.hostId = data.hostId;
          this.roster = data.roster || [];
          this.chatHistory = data.chatHistory || [];
          this.emit('welcome', data);
          break;

        case 'participant_joined':
          this.roster = this.roster.filter(p => p.id !== data.participant.id);
          this.roster.push(data.participant);
          this.emit('participant_joined', data.participant);
          break;

        case 'participant_left':
          this.roster = this.roster.filter(p => p.id !== data.participantId);
          this.activeControllerId = data.newControllerId;
          this.hostId = data.newHostId;
          this.emit('participant_left', data);
          break;

        case 'participant_renamed':
          const p = this.roster.find(x => x.id === data.participantId);
          if (p) p.name = data.newName;
          this.emit('participant_renamed', data);
          break;

        case 'cursor':
          this.emit('cursor', data);
          break;

        case 'control_changed':
          this.activeControllerId = data.controllerId;
          this.hasControl = (this.participantId === data.controllerId);
          // Update roster
          this.roster.forEach(r => { r.hasControl = (r.id === data.controllerId); });
          this.emit('control_changed', data);
          break;

        case 'control_request':
          this.emit('control_request', data);
          break;

        case 'control_request_response':
          this.emit('control_request_response', data);
          break;

        case 'chat':
          this.chatHistory.push(data);
          if (this.chatHistory.length > 100) this.chatHistory.shift();
          this.emit('chat', data);
          break;

        case 'webrtc_signal':
          this.emit('webrtc_signal', data);
          break;

        case 'voice_state':
          const vp = this.roster.find(x => x.id === data.participantId);
          if (vp) { vp.muted = data.muted; vp.deafened = data.deafened; }
          this.emit('voice_state', data);
          break;

        case 'speaking':
          this.emit('speaking', data);
          break;

        case 'pong':
          // Heartbeat response
          break;

        default:
          console.warn('Unknown multiplayer message type:', data.type);
      }
    }

    // Send helpers
    send(data) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(data));
        return true;
      }
      return false;
    }

    // Public API methods
    sendCursor(x, y, containerWidth, containerHeight) {
      return this.send({
        type: 'cursor',
        x, y, containerWidth, containerHeight,
      });
    }

    sendChat(text) {
      return this.send({ type: 'chat', text });
    }

    requestControl(targetId) {
      return this.send({ type: 'control_request', targetId });
    }

    respondToControlRequest(requesterId, approved) {
      return this.send({ type: 'control_request_response', requesterId, approved });
    }

    passControl(targetId) {
      return this.send({ type: 'pass_control', targetId });
    }

    reclaimControl() {
      return this.send({ type: 'reclaim_control' });
    }

    sendWebRTCSignal(targetId, signal) {
      return this.send({ type: 'webrtc_signal', targetId, signal });
    }

    setVoiceState(muted, deafened) {
      return this.send({ type: 'voice_state', muted, deafened });
    }

    setSpeaking(isSpeaking) {
      return this.send({ type: 'speaking', isSpeaking });
    }

    rename(name) {
      return this.send({ type: 'rename', name });
    }

    ping() {
      return this.send({ type: 'ping' });
    }

    // Getters
    getParticipantId() { return this.participantId; }
    getParticipantName() { return this.participantName; }
    getParticipantColor() { return this.participantColor; }
    getIsHost() { return this.isHost; }
    getHasControl() { return this.hasControl; }
    getActiveControllerId() { return this.activeControllerId; }
    getHostId() { return this.hostId; }
    getRoster() { return [...this.roster]; }
    getChatHistory() { return [...this.chatHistory]; }
    getIsConnected() { return this.connected; }
  }

  // Expose globally
  window.MultiplayerClient = MultiplayerClient;
})();