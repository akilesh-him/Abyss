
(function () {
  'use strict';

  const CURSOR_SEND_INTERVAL = 50;
  const CURSOR_LERP_FACTOR = 0.3;
  const CURSOR_NAME_TIMEOUT = 2000;

  class VMMultiplayerOverlay {
    constructor(options = {}) {
      this.multiplayerClient = options.multiplayerClient;
      this.viewport = options.viewport;
      this.container = options.container;

      this.canvas = null;
      this.ctx = null;
      this.remoteCursors = new Map();
      this.localCursor = { x: 0, y: 0 };
      this.animationFrame = null;
      this.cursorSendTimer = null;
      this.resizeObserver = null;
      this.boundHandlers = {};

      this.hasControl = false;
      this.isSpectator = false;
      this.controlRequestPopup = null;

      this.inputInterceptActive = false;
      this.originalPointerEvents = null;
    }

    init() {
      if (!this.multiplayerClient || !this.viewport || !this.container) {
        console.error('VMMultiplayerOverlay: missing required options');
        return;
      }

      this.createOverlay();
      this.bindEvents();
      this.startRenderLoop();
      this.startCursorSender();
    }

    createOverlay() {

      this.canvas = document.createElement('canvas');
      this.canvas.id = 'vm-multiplayer-cursor-overlay';
      this.canvas.style.cssText = `
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 1000;
        touch-action: none;
      `;
      this.ctx = this.canvas.getContext('2d');
      this.container.appendChild(this.canvas);

      this.controlBadge = document.createElement('div');
      this.controlBadge.id = 'vm-control-badge';
      this.controlBadge.style.cssText = `
        position: absolute;
        top: 12px;
        left: 12px;
        z-index: 1001;
        padding: 6px 12px;
        border-radius: 20px;
        font-size: 12px;
        font-weight: 600;
        font-family: Inter, system-ui, sans-serif;
        background: rgba(10, 14, 28, 0.9);
        backdrop-filter: blur(8px);
        border: 1px solid rgba(255,255,255,0.15);
        color: #e8eaf2;
        display: flex;
        align-items: center;
        gap: 8px;
        opacity: 0;
        transition: opacity 0.2s;
        pointer-events: none;
      `;
      this.container.appendChild(this.controlBadge);

      this.updateCanvasSize();
    }

    updateCanvasSize() {
      if (!this.canvas || !this.container) return;
      const rect = this.container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = rect.width * dpr;
      this.canvas.height = rect.height * dpr;
      this.canvas.style.width = rect.width + 'px';
      this.canvas.style.height = rect.height + 'px';
      this.ctx.scale(dpr, dpr);
      this.containerRect = rect;
    }

    bindEvents() {

      this.boundHandlers.onCursor = this.handleRemoteCursor.bind(this);
      this.boundHandlers.onControlChanged = this.handleControlChanged.bind(this);
      this.boundHandlers.onControlRequest = this.handleControlRequest.bind(this);
      this.boundHandlers.onControlRequestResponse = this.handleControlRequestResponse.bind(this);
      this.boundHandlers.onParticipantLeft = this.handleParticipantLeft.bind(this);
      this.boundHandlers.onConnected = this.handleConnected.bind(this);
      this.boundHandlers.onDisconnected = this.handleDisconnected.bind(this);

      this.multiplayerClient.on('cursor', this.boundHandlers.onCursor);
      this.multiplayerClient.on('control_changed', this.boundHandlers.onControlChanged);
      this.multiplayerClient.on('control_request', this.boundHandlers.onControlRequest);
      this.multiplayerClient.on('control_request_response', this.boundHandlers.onControlRequestResponse);
      this.multiplayerClient.on('participant_left', this.boundHandlers.onParticipantLeft);
      this.multiplayerClient.on('connected', this.boundHandlers.onConnected);
      this.multiplayerClient.on('disconnected', this.boundHandlers.onDisconnected);

      this.boundHandlers.onMouseMove = this.handleLocalMouseMove.bind(this);
      this.boundHandlers.onMouseLeave = this.handleLocalMouseLeave.bind(this);
      this.viewport.addEventListener('mousemove', this.boundHandlers.onMouseMove, { passive: true });
      this.viewport.addEventListener('mouseleave', this.boundHandlers.onMouseLeave, { passive: true });

      this.resizeObserver = new ResizeObserver(() => this.updateCanvasSize());
      this.resizeObserver.observe(this.container);

      this.updateControlState(this.multiplayerClient.getHasControl());
    }

    handleConnected() {
      this.updateControlState(this.multiplayerClient.getHasControl());
    }

    handleDisconnected() {
      this.clearRemoteCursors();
      this.updateControlState(false);
    }

    handleRemoteCursor(data) {

      if (data.participantId === this.multiplayerClient.getParticipantId()) return;

      const existing = this.remoteCursors.get(data.participantId);
      const now = Date.now();

      if (existing) {

        existing.targetX = data.x;
        existing.targetY = data.y;
        existing.name = data.participantName;
        existing.color = data.participantColor;
        existing.lastUpdate = now;
      } else {
        this.remoteCursors.set(data.participantId, {
          x: data.x,
          y: data.y,
          targetX: data.x,
          targetY: data.y,
          name: data.participantName,
          color: data.participantColor,
          lastUpdate: now,
          nameTimer: null,
        });
      }

      this.showCursorName(data.participantId);
    }

    handleControlChanged(data) {
      const isMe = data.controllerId === this.multiplayerClient.getParticipantId();
      this.updateControlState(isMe);
    }

    handleControlRequest(data) {

      this.showControlRequestPopup(data.requesterId, data.requesterName);
    }

    handleControlRequestResponse(data) {
      this.hideControlRequestPopup();
      if (!data.approved) {

        if (window.UBGUI && window.UBGUI.toast) {
          window.UBGUI.toast('Control request denied');
        }
      }
    }

    handleParticipantLeft(data) {
      this.remoteCursors.delete(data.participantId);
      if (data.participantId === this.multiplayerClient.getActiveControllerId()) {

        this.updateControlState(this.multiplayerClient.getHasControl());
      }
    }

    handleLocalMouseMove(event) {
      if (!this.containerRect) return;

      const rect = this.container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;

      this.localCursor.x = x;
      this.localCursor.y = y;

      const normX = Math.max(0, Math.min(1, x / rect.width));
      const normY = Math.max(0, Math.min(1, y / rect.height));

      this.multiplayerClient.sendCursor(x, y, rect.width, rect.height);
    }

    handleLocalMouseLeave() {

    }

    updateControlState(hasControl) {
      this.hasControl = hasControl;
      this.isSpectator = !hasControl && this.multiplayerClient.getIsConnected();

      if (this.controlBadge) {
        if (hasControl) {
          this.controlBadge.innerHTML = `
            <span style="width:8px;height:8px;border-radius:50%;background:#7ee2a8;"></span>
            You have control
            <button id="vm-relinquish-btn" style="margin-left:8px;padding:2px 8px;border:1px solid rgba(255,255,255,0.2);border-radius:10px;background:transparent;color:#e8eaf2;font-size:11px;cursor:pointer;">Pass Control</button>
          `;
          this.controlBadge.style.opacity = '1';

          const btn = this.controlBadge.querySelector('#vm-relinquish-btn');
          if (btn) {
            btn.onclick = (e) => {
              e.stopPropagation();
              this.showPassControlMenu();
            };
          }
        } else if (this.isSpectator) {
          const controller = this.multiplayerClient.getRoster().find(r => r.id === this.multiplayerClient.getActiveControllerId());
          const controllerName = controller ? controller.name : 'Someone';
          this.controlBadge.innerHTML = `
            <span style="width:8px;height:8px;border-radius:50();background:#ff8a8a;"></span>
            Spectating — ${controllerName} has control
            <button id="vm-request-btn" style="margin-left:8px;padding:2px 8px;border:1px solid rgba(255,255,255,0.2);border-radius:10px;background:transparent;color:#e8eaf2;font-size:11px;cursor:pointer;">Request Control</button>
          `;
          this.controlBadge.style.opacity = '1';

          const btn = this.controlBadge.querySelector('#vm-request-btn');
          if (btn) {
            btn.onclick = (e) => {
              e.stopPropagation();
              this.multiplayerClient.requestControl(this.multiplayerClient.getActiveControllerId());
            };
          }
        } else {
          this.controlBadge.style.opacity = '0';
        }
      }

      this.setInputInterception(!hasControl && this.isSpectator);
    }

    showPassControlMenu() {
      const roster = this.multiplayerClient.getRoster().filter(r => r.id !== this.multiplayerClient.getParticipantId());
      if (!roster.length) return;

      const menu = document.createElement('div');
      menu.id = 'vm-pass-control-menu';
      menu.style.cssText = `
        position: absolute;
        top: 100%;
        left: 0;
        margin-top: 4px;
        z-index: 1002;
        background: rgba(10, 14, 28, 0.95);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(255,255,255,0.15);
        border-radius: 10px;
        padding: 4px;
        min-width: 180px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.4);
      `;
      menu.innerHTML = roster.map(p => `
        <button data-id="${p.id}" style="
          width: 100%;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          border: none;
          border-radius: 6px;
          background: transparent;
          color: #e8eaf2;
          font: 13px Inter, system-ui;
          text-align: left;
          cursor: pointer;
        ">
          <span style="width:10px;height:10px;border-radius:50%;background:${p.color};"></span>
          ${p.name} ${p.isHost ? '<span style="margin-left:auto;font-size:10px;color:#9aa3bf;">Host</span>' : ''}
        </button>
      `).join('');

      this.controlBadge.appendChild(menu);

      menu.querySelectorAll('button').forEach(btn => {
        btn.onclick = () => {
          this.multiplayerClient.passControl(btn.dataset.id);
          this.hidePassControlMenu();
        };
        btn.onmouseenter = () => btn.style.background = 'rgba(255,255,255,0.08)';
        btn.onmouseleave = () => btn.style.background = 'transparent';
      });

      setTimeout(() => {
        const closeHandler = (e) => {
          if (!menu.contains(e.target) && e.target !== this.controlBadge.querySelector('#vm-relinquish-btn')) {
            this.hidePassControlMenu();
            document.removeEventListener('click', closeHandler);
          }
        };
        document.addEventListener('click', closeHandler);
      }, 0);
    }

    hidePassControlMenu() {
      const menu = document.getElementById('vm-pass-control-menu');
      if (menu) menu.remove();
    }

    showControlRequestPopup(requesterId, requesterName) {
      this.hideControlRequestPopup();

      this.controlRequestPopup = document.createElement('div');
      this.controlRequestPopup.id = 'vm-control-request-popup';
      this.controlRequestPopup.style.cssText = `
        position: fixed;
        bottom: 100px;
        right: 20px;
        z-index: 10000;
        background: rgba(10, 14, 28, 0.95);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(255,255,255,0.15);
        border-radius: 12px;
        padding: 16px;
        min-width: 280px;
        box-shadow: 0 12px 40px rgba(0,0,0,0.5);
        animation: slideIn 0.2s ease;
      `;
      this.controlRequestPopup.innerHTML = `
        <style>
          @keyframes slideIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: none; } }
        </style>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
          <span style="width:10px;height:10px;border-radius:50%;background:${this.getParticipantColor(requesterId)};"></span>
          <strong style="color:#e8eaf2;">${requesterName}</strong> wants control
        </div>
        <p style="color:#9aa3bf;font-size:13px;margin:0 0 16px;">They'll be able to use keyboard and mouse on the VM.</p>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button id="vm-deny-btn" style="padding:8px 16px;border:1px solid rgba(255,255,255,0.2);border-radius:8px;background:transparent;color:#e8eaf2;cursor:pointer;">Deny</button>
          <button id="vm-approve-btn" style="padding:8px 16px;border:none;border-radius:8px;background:#3b6fe0;color:#fff;font-weight:600;cursor:pointer;">Approve</button>
        </div>
      `;

      document.body.appendChild(this.controlRequestPopup);

      this.controlRequestPopup.querySelector('#vm-approve-btn').onclick = () => {
        this.multiplayerClient.respondToControlRequest(requesterId, true);
        this.hideControlRequestPopup();
      };
      this.controlRequestPopup.querySelector('#vm-deny-btn').onclick = () => {
        this.multiplayerClient.respondToControlRequest(requesterId, false);
        this.hideControlRequestPopup();
      };

      setTimeout(() => {
        if (this.controlRequestPopup) {
          this.multiplayerClient.respondToControlRequest(requesterId, false);
          this.hideControlRequestPopup();
        }
      }, 30000);
    }

    hideControlRequestPopup() {
      if (this.controlRequestPopup) {
        this.controlRequestPopup.remove();
        this.controlRequestPopup = null;
      }
    }

    getParticipantColor(participantId) {
      const p = this.multiplayerClient.getRoster().find(r => r.id === participantId);
      return p ? p.color : '#888';
    }

    setInputInterception(enable) {
      if (enable === this.inputInterceptActive) return;
      this.inputInterceptActive = enable;

      if (enable) {

        this.viewport.style.pointerEvents = 'none';

        if (!this.spectatorOverlay) {
          this.spectatorOverlay = document.createElement('div');
          this.spectatorOverlay.style.cssText = `
            position: absolute;
            inset: 0;
            background: transparent;
            pointer-events: none;
            z-index: 999;
          `;
          this.container.appendChild(this.spectatorOverlay);
        }
      } else {
        this.viewport.style.pointerEvents = '';
        if (this.spectatorOverlay) {
          this.spectatorOverlay.remove();
          this.spectatorOverlay = null;
        }
      }
    }

    startRenderLoop() {
      const render = () => {
        this.renderCursors();
        this.animationFrame = requestAnimationFrame(render);
      };
      this.animationFrame = requestAnimationFrame(render);
    }

    renderCursors() {
      if (!this.ctx || !this.containerRect) return;

      const { width, height } = this.containerRect;
      this.ctx.clearRect(0, 0, width, height);
      const now = Date.now();

      for (const [id, cursor] of this.remoteCursors) {

        if (now - cursor.lastUpdate > 5000) {
          this.remoteCursors.delete(id);
          continue;
        }

        cursor.x += (cursor.targetX - cursor.x) * CURSOR_LERP_FACTOR;
        cursor.y += (cursor.targetY - cursor.y) * CURSOR_LERP_FACTOR;

        const px = cursor.x * width;
        const py = cursor.y * height;

        this.drawCursor(px, py, cursor.color, cursor.name, cursor.showName);
      }
    }

    drawCursor(x, y, color, name, showName) {
      const ctx = this.ctx;
      const size = 24;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 4);

      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
      gradient.addColorStop(0, color + 'CC');
      gradient.addColorStop(1, color + '00');
      ctx.fillStyle = gradient;
      ctx.fillRect(-size, -size, size * 2, size * 2);

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size * 0.7, size * 0.3);
      ctx.lineTo(size * 0.5, size * 0.5);
      ctx.lineTo(size * 0.3, size * 0.7);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.3, size * 0.7);
      ctx.lineTo(-size * 0.5, size * 0.5);
      ctx.lineTo(-size * 0.7, size * 0.3);
      ctx.closePath();

      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size * 0.4, size * 0.15);
      ctx.lineTo(size * 0.25, size * 0.25);
      ctx.lineTo(size * 0.15, size * 0.4);
      ctx.lineTo(0, size * 0.5);
      ctx.closePath();
      ctx.fillStyle = '#fff6';
      ctx.fill();

      ctx.restore();

      if (showName && name) {
        ctx.font = '500 11px Inter, system-ui';
        const metrics = ctx.measureText(name);
        const badgeWidth = metrics.width + 16;
        const badgeHeight = 20;
        const badgeX = x + size * 0.5;
        const badgeY = y - badgeHeight - 4;

        ctx.fillStyle = 'rgba(10, 14, 28, 0.95)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        this.roundRect(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 10, true, true);

        ctx.fillStyle = '#e8eaf2';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, badgeX + badgeWidth / 2, badgeY + badgeHeight / 2);
      }
    }

    roundRect(ctx, x, y, w, h, r, fill, stroke) {
      if (w < 2 * r) r = w / 2;
      if (h < 2 * r) r = h / 2;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      if (fill) ctx.fill();
      if (stroke) ctx.stroke();
    }

    showCursorName(participantId) {
      const cursor = this.remoteCursors.get(participantId);
      if (!cursor) return;

      cursor.showName = true;
      if (cursor.nameTimer) clearTimeout(cursor.nameTimer);
      cursor.nameTimer = setTimeout(() => {
        cursor.showName = false;
      }, CURSOR_NAME_TIMEOUT);
    }

    clearRemoteCursors() {
      this.remoteCursors.clear();
    }

    startCursorSender() {

    }

    destroy() {
      if (this.animationFrame) {
        cancelAnimationFrame(this.animationFrame);
        this.animationFrame = null;
      }
      if (this.cursorSendTimer) {
        clearInterval(this.cursorSendTimer);
        this.cursorSendTimer = null;
      }
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }

      if (this.multiplayerClient) {
        this.multiplayerClient.off('cursor', this.boundHandlers.onCursor);
        this.multiplayerClient.off('control_changed', this.boundHandlers.onControlChanged);
        this.multiplayerClient.off('control_request', this.boundHandlers.onControlRequest);
        this.multiplayerClient.off('control_request_response', this.boundHandlers.onControlRequestResponse);
        this.multiplayerClient.off('participant_left', this.boundHandlers.onParticipantLeft);
        this.multiplayerClient.off('connected', this.boundHandlers.onConnected);
        this.multiplayerClient.off('disconnected', this.boundHandlers.onDisconnected);
      }

      if (this.viewport) {
        this.viewport.removeEventListener('mousemove', this.boundHandlers.onMouseMove);
        this.viewport.removeEventListener('mouseleave', this.boundHandlers.onMouseLeave);
      }

      if (this.canvas) this.canvas.remove();
      if (this.controlBadge) this.controlBadge.remove();
      if (this.spectatorOverlay) this.spectatorOverlay.remove();
      this.hidePassControlMenu();
      this.hideControlRequestPopup();

      this.setInputInterception(false);
    }
  }

  window.VMMultiplayerOverlay = VMMultiplayerOverlay;
})();