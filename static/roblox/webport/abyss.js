/* Abyss chrome for the self-hosted Roblox client.

   host.js boots Roblox's own WebClientApp and never reads anything below, so
   this file only adds window controls: a Lock mouse toggle (pointer lock on the
   engine's canvas, so a first-person camera keeps turning instead of running
   out of window), fullscreen, and a way back out of the game window. */
(function () {
  'use strict';

  var bar = document.getElementById('abyss-bar');
  var hint = document.getElementById('abyss-hint');
  if (!bar) return;

  var canvas = document.getElementById('canvas');
  var lockButton = document.getElementById('abyss-lock');
  var fullButton = document.getElementById('abyss-full');
  var exitButton = document.getElementById('abyss-exit');
  var signOutButton = document.getElementById('abyss-signout');
  var hintTimer = 0;

  function say(text, sticky) {
    if (!hint) return;
    clearTimeout(hintTimer);
    hint.textContent = text;
    hint.hidden = !text;
    if (text && !sticky) hintTimer = setTimeout(function () { hint.hidden = true; }, 6000);
  }

  function locked() {
    return Boolean(canvas && document.pointerLockElement === canvas);
  }

  function paint() {
    if (!lockButton) return;
    var on = locked();
    lockButton.textContent = on ? 'Unlock mouse' : 'Lock mouse';
    lockButton.setAttribute('aria-pressed', on ? 'true' : 'false');
    lockButton.title = on
      ? 'Release the mouse pointer (Esc also releases it)'
      : 'Keep the mouse pointer inside the game';
    // A locked pointer hides the cursor, so the toolbar would only be in the
    // way; it comes back the moment the pointer is released.
    bar.classList.toggle('is-quiet', on);
  }

  async function lockMouse() {
    if (!canvas) {
      say('The game canvas has not started yet.');
      return;
    }
    canvas.focus();
    try {
      // Raw input, the same option the game itself asks for, so the camera does
      // not accelerate differently from the pointer lock the engine takes.
      await canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (error) {
      try {
        await canvas.requestPointerLock();
      } catch (fallbackError) {
        say('This browser refused to lock the mouse. Click the game once, then try again.');
      }
    }
  }

  function unlockMouse() {
    if (document.exitPointerLock) document.exitPointerLock();
  }

  if (lockButton) {
    lockButton.addEventListener('click', function () {
      if (locked()) unlockMouse();
      else lockMouse();
    });
  }

  if (fullButton) {
    fullButton.addEventListener('click', async function () {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch (error) {
        say('Fullscreen was blocked. Press F11 instead.');
      }
    });
  }

  /* Drops the saved .ROBLOSECURITY from the client's cookie jar. Game files and
     the Wisp choice stay; the site's Roblox section has the full wipe. */
  function signOut() {
    if (!window.confirm('Sign out of Roblox on this browser? The saved cookie is deleted.')) return;
    try {
      var jar = JSON.parse(localStorage.getItem('blox.cookies') || '[]');
      var kept = Array.isArray(jar)
        ? jar.filter(function (cookie) { return !cookie || cookie.name !== '.ROBLOSECURITY'; })
        : [];
      localStorage.setItem('blox.cookies', JSON.stringify(kept));
      localStorage.removeItem('blox.manual');
    } catch (error) {}
    // Reloading re-runs host.js, which finds no session and asks for one.
    location.reload();
  }

  if (signOutButton) signOutButton.addEventListener('click', signOut);

  if (exitButton) {
    exitButton.addEventListener('click', function () {
      // Opened with window.open by the Roblox section, so closing works; a
      // window the visitor opened by hand cannot close itself, so send it home.
      window.close();
      setTimeout(function () { location.assign('/'); }, 200);
    });
  }

  document.addEventListener('pointerlockchange', paint);
  document.addEventListener('pointerlockerror', function () {
    say('This browser refused to lock the mouse. Click the game once, then try again.');
    paint();
  });
  document.addEventListener('fullscreenchange', function () {
    if (!fullButton) return;
    var on = Boolean(document.fullscreenElement);
    fullButton.textContent = on ? 'Windowed' : 'Fullscreen';
    fullButton.setAttribute('aria-pressed', on ? 'true' : 'false');
  });

  // The engine requests pointer lock itself when the visitor clicks the game,
  // and it also leaves it when a menu opens; paint() follows both cases.
  paint();
})();
