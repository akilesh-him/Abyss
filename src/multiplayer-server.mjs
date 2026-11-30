/**
 * Multiplayer Signaling Server for Shared VM Sessions
 * Handles: cursor positions, control arbitration, text chat, WebRTC signaling
 */
import { WebSocketServer } from "ws";
import { createHash } from "node:crypto";

const HEARTBEAT_INTERVAL_MS = 20000;
const CURSOR_THROTTLE_MS = 33; // ~30fps max broadcast
const MAX_CURSOR_HISTORY = 2;

const rooms = new Map(); // roomId -> RoomState

class RoomState {
  constructor(roomId) {
    this.roomId = roomId;
    this.participants = new Map(); // ws -> Participant
    this.activeControllerId = null; // participantId of current controller
    this.hostId = null; // participantId of room creator
    this.chatHistory = []; // last 100 messages
    this.cursorThrottles = new Map(); // participantId -> lastSent timestamp
    this.pendingControlRequests = new Map(); // requesterId -> { targetId, timestamp }
  }

  addParticipant(ws, participant) {
    this.participants.set(ws, participant);
    if (!this.hostId) {
      this.hostId = participant.id;
      participant.isHost = true;
      // First participant gets control by default
      if (!this.activeControllerId) {
        this.activeControllerId = participant.id;
        participant.hasControl = true;
      }
    }
    return participant;
  }

  removeParticipant(ws) {
    const participant = this.participants.get(ws);
    if (!participant) return null;

    this.participants.delete(ws);
    this.cursorThrottles.delete(participant.id);
    this.pendingControlRequests.delete(participant.id);

    // Handle controller disconnect
    if (participant.id === this.activeControllerId) {
      this.activeControllerId = null;
      // Transfer to host, or next available participant
      if (this.hostId && this.participantsHas(this.hostId)) {
        this.setController(this.hostId);
      } else {
        const next = this.participants.values().next().value;
        if (next) this.setController(next.id);
      }
    }

    // Handle host disconnect
    if (participant.id === this.hostId) {
      this.hostId = null;
      const next = this.participants.values().next().value;
      if (next) {
        next.isHost = true;
        this.hostId = next.id;
        this.broadcast({ type: "host_changed", hostId: next.id });
      }
    }

    return participant;
  }

  participantsHas(id) {
    for (const p of this.participants.values()) {
      if (p.id === id) return true;
    }
    return false;
  }

  getParticipant(id) {
    for (const p of this.participants.values()) {
      if (p.id === id) return p;
    }
    return null;
  }

  setController(participantId) {
    const oldControllerId = this.activeControllerId;
    if (oldControllerId === participantId) return false;

    const oldController = this.getParticipant(oldControllerId);
    if (oldController) oldController.hasControl = false;

    const newController = this.getParticipant(participantId);
    if (!newController) return false;

    this.activeControllerId = participantId;
    newController.hasControl = true;

    this.broadcast({
      type: "control_changed",
      controllerId: participantId,
      previousControllerId: oldControllerId,
    });
    return true;
  }

  requestControl(requesterId, targetId) {
    const requester = this.getParticipant(requesterId);
    const target = this.getParticipant(targetId);
    if (!requester || !target) return false;

    this.pendingControlRequests.set(requesterId, { targetId, timestamp: Date.now() });
    this.sendToParticipant(targetId, {
      type: "control_request",
      requesterId,
      requesterName: requester.name,
    });
    return true;
  }

  respondToControlRequest(requesterId, approved) {
    const request = this.pendingControlRequests.get(requesterId);
    if (!request) return false;

    this.pendingControlRequests.delete(requesterId);

    if (approved) {
      this.setController(requesterId);
    }

    this.sendToParticipant(requesterId, {
      type: "control_request_response",
      approved,
    });
    return true;
  }

  addChatMessage(participant, text) {
    const message = {
      id: createHash("sha256").update(`${participant.id}${Date.now()}${Math.random()}`).digest("hex").slice(0, 12),
      participantId: participant.id,
      participantName: participant.name,
      participantColor: participant.color,
      text,
      timestamp: Date.now(),
    };
    this.chatHistory.push(message);
    if (this.chatHistory.length > 100) this.chatHistory.shift();
    return message;
  }

  broadcast(message, excludeWs = null) {
    const data = JSON.stringify(message);
    for (const [ws, participant] of this.participants) {
      if (ws !== excludeWs && ws.readyState === 1) {
        ws.send(data);
      }
    }
  }

  sendToParticipant(participantId, message) {
    const data = JSON.stringify(message);
    for (const [ws, participant] of this.participants) {
      if (participant.id === participantId && ws.readyState === 1) {
        ws.send(data);
        break;
      }
    }
  }

  getRoster() {
    const roster = [];
    for (const p of this.participants.values()) {
      roster.push({
        id: p.id,
        name: p.name,
        color: p.color,
        isHost: p.isHost,
        hasControl: p.hasControl,
        muted: p.muted || false,
        deafened: p.deafened || false,
      });
    }
    return roster;
  }

  canSendCursor(participantId) {
    const now = Date.now();
    const lastSent = this.cursorThrottles.get(participantId) || 0;
    if (now - lastSent >= CURSOR_THROTTLE_MS) {
      this.cursorThrottles.set(participantId, now);
      return true;
    }
    return false;
  }
}

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = new RoomState(roomId);
    rooms.set(roomId, room);
  }
  return room;
}

function generateParticipantId() {
  return createHash("sha256").update(`${Date.now()}${Math.random()}${process.hrtime.bigint()}`).digest("hex").slice(0, 12);
}

function generateParticipantColor() {
  // High-contrast colors for cursors
  const colors = [
    "#ff4444", "#44ff44", "#4488ff", "#ff8844", "#aa44ff", "#44ffcc",
    "#ffcc44", "#ff44aa", "#ccff44", "#44aaff", "#ff6666", "#66ff66",
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

function generateDisplayName() {
  const adjectives = ["Swift", "Clever", "Bright", "Calm", "Keen", "Bold", "Wise", "Cool"];
  const nouns = ["Fox", "Owl", "Hawk", "Lynx", "Bear", "Wolf", "Deer", "Shark"];
  return `${adjectives[Math.floor(Math.random() * adjectives.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`;
}

export function createMultiplayerServer() {
  const wss = new WebSocketServer({ noServer: true });

  wss.on("connection", async (ws, request) => {
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });

    try {
      const url = new URL(request.url, "http://localhost");
      const pathname = url.pathname;
      // Expected: /multiplayer/:roomId
      const match = pathname.match(/^\/multiplayer\/([^/]+)$/);
      if (!match) {
        ws.close(4000, "Invalid room path");
        return;
      }
      const roomId = decodeURIComponent(match[1]);
      const room = getOrCreateRoom(roomId);

      // Generate participant identity
      const participantId = generateParticipantId();
      const participant = {
        id: participantId,
        name: generateDisplayName(),
        color: generateParticipantColor(),
        isHost: false,
        hasControl: false,
        muted: false,
        deafened: false,
      };

      room.addParticipant(ws, participant);

      // Send welcome with initial state
      ws.send(JSON.stringify({
        type: "welcome",
        participantId: participant.id,
        participantName: participant.name,
        participantColor: participant.color,
        isHost: participant.isHost,
        hasControl: participant.hasControl,
        activeControllerId: room.activeControllerId,
        hostId: room.hostId,
        roster: room.getRoster(),
        chatHistory: room.chatHistory,
      }));

      // Notify others
      room.broadcast({
        type: "participant_joined",
        participant: {
          id: participant.id,
          name: participant.name,
          color: participant.color,
          isHost: participant.isHost,
          hasControl: participant.hasControl,
          muted: false,
          deafened: false,
        },
      }, ws);

      ws.on("message", (message) => {
        let data;
        try {
          data = JSON.parse(message.toString());
        } catch {
          return;
        }

        const participant = room.participants.get(ws);
        if (!participant) return;

        switch (data.type) {
          case "cursor": {
            // Throttle cursor updates
            if (!room.canSendCursor(participant.id)) return;
            // Normalize coordinates to 0-1 percentages
            const { x, y, containerWidth, containerHeight } = data;
            if (typeof x === "number" && typeof y === "number" &&
                typeof containerWidth === "number" && typeof containerHeight === "number" &&
                containerWidth > 0 && containerHeight > 0) {
              const normX = Math.max(0, Math.min(1, x / containerWidth));
              const normY = Math.max(0, Math.min(1, y / containerHeight));
              room.broadcast({
                type: "cursor",
                participantId: participant.id,
                participantName: participant.name,
                participantColor: participant.color,
                x: normX,
                y: normY,
              }, ws);
            }
            break;
          }

          case "chat": {
            if (typeof data.text === "string" && data.text.trim()) {
              const msg = room.addChatMessage(participant, data.text.trim());
              room.broadcast({ type: "chat", ...msg });
            }
            break;
          }

          case "control_request": {
            if (data.targetId && participant.id !== room.activeControllerId) {
              room.requestControl(participant.id, data.targetId);
            }
            break;
          }

          case "control_request_response": {
            if (typeof data.approved === "boolean" && data.requesterId) {
              room.respondToControlRequest(data.requesterId, data.approved);
            }
            break;
          }

          case "pass_control": {
            if (data.targetId && participant.id === room.activeControllerId) {
              room.setController(data.targetId);
            }
            break;
          }

          case "reclaim_control": {
            if (participant.isHost) {
              room.setController(participant.id);
            }
            break;
          }

          case "webrtc_signal": {
            // Relay WebRTC signaling (offer/answer/ice-candidate)
            if (data.targetId && data.signal) {
              room.sendToParticipant(data.targetId, {
                type: "webrtc_signal",
                fromId: participant.id,
                fromName: participant.name,
                signal: data.signal,
              });
            }
            break;
          }

          case "voice_state": {
            // Mute/deafen state changes
            if (typeof data.muted === "boolean") participant.muted = data.muted;
            if (typeof data.deafened === "boolean") participant.deafened = data.deafened;
            room.broadcast({
              type: "voice_state",
              participantId: participant.id,
              muted: participant.muted,
              deafened: participant.deafened,
            }, ws);
            break;
          }

          case "speaking": {
            // Voice activity indicator
            room.broadcast({
              type: "speaking",
              participantId: participant.id,
              isSpeaking: !!data.isSpeaking,
            }, ws);
            break;
          }

          case "rename": {
            if (typeof data.name === "string" && data.name.trim()) {
              const oldName = participant.name;
              participant.name = data.name.trim().slice(0, 32);
              room.broadcast({
                type: "participant_renamed",
                participantId: participant.id,
                oldName,
                newName: participant.name,
              });
            }
            break;
          }

          case "ping": {
            ws.send(JSON.stringify({ type: "pong" }));
            break;
          }
        }
      });

      ws.on("close", () => {
        const leftParticipant = room.removeParticipant(ws);
        if (leftParticipant) {
          room.broadcast({
            type: "participant_left",
            participantId: leftParticipant.id,
            participantName: leftParticipant.name,
            newControllerId: room.activeControllerId,
            newHostId: room.hostId,
          });
        }
        // Clean up empty rooms after a delay
        if (room.participants.size === 0) {
          setTimeout(() => {
            const r = rooms.get(roomId);
            if (r && r.participants.size === 0) {
              rooms.delete(roomId);
            }
          }, 60000);
        }
      });

    } catch (error) {
      console.error("Multiplayer connection error:", error);
      ws.close(4000, "Server error");
    }
  });

  // Heartbeat
  const heartbeat = setInterval(() => {
    wss.clients.forEach((client) => {
      if (client.isAlive === false) {
        try { client.terminate(); } catch {}
        return;
      }
      client.isAlive = false;
      try { client.ping(); } catch {}
    });
  }, HEARTBEAT_INTERVAL_MS);
  if (typeof heartbeat.unref === "function") heartbeat.unref();
  wss.on("close", () => clearInterval(heartbeat));

  return wss;
}

export function isMultiplayerWebSocketPath(pathname) {
  return pathname.startsWith("/multiplayer/");
}

export function handleMultiplayerWebSocketUpgrade(request, socket, head) {
  let pathname;
  try {
    pathname = new URL(request.url, "http://localhost").pathname;
  } catch {
    return false;
  }
  if (!isMultiplayerWebSocketPath(pathname)) return false;
  const wss = getMultiplayerServer();
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
  return true;
}

let multiplayerServerInstance = null;
export function getMultiplayerServer() {
  if (!multiplayerServerInstance) {
    multiplayerServerInstance = createMultiplayerServer();
  }
  return multiplayerServerInstance;
}

export function setupMultiplayerWebSocketProxy(server) {
  server.on("upgrade", (request, socket, head) => {
    if (handleMultiplayerWebSocketUpgrade(request, socket, head)) return;
  });
}