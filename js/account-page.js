/* Standalone Tardigrade account page. Does not depend on the profile-page renderer. */
(function () {
  'use strict';
  var client = window.UBG_SUPABASE || null;
  var currentUser = null;
  var generation = 0;

  function root() { return document.getElementById('v-account'); }
  function status(message) {
    var node = root() && root().querySelector('#p-account-status');
    if (node) node.textContent = message || '';
  }
  function syncUser(user) {
    currentUser = user || null;
    var host = root();
    if (!host || host.hidden || !host.querySelector('.account-page')) return;
    var form = host.querySelector('#p-account-form');
    var session = host.querySelector('#p-account-session');
    var email = host.querySelector('#p-account-email');
    if (form) form.hidden = !!currentUser;
    if (session) session.hidden = !currentUser;
    if (email) email.textContent = currentUser && currentUser.email || '';
  }

  function render(mode) {
    var host = root();
    if (!host) return;
    var token = ++generation;
    var creating = mode === 'signup';
    var ready = !!(client && client.auth &&
      typeof client.auth.signInWithPassword === 'function' &&
      typeof client.auth.signUp === 'function');

    host.innerHTML =
      '<div class="account-page">' +
        '<header class="account-page-header">' +
          '<a class="account-page-brand" href="#home" aria-label="Tardigrade home"><span class="account-brand-mark">T</span><span>Tardigrade</span></a>' +
          '<a class="account-page-back" href="#home">← <span>Back to Tardigrade</span></a>' +
        '</header>' +
        '<main class="account-page-grid">' +
          '<section class="account-page-intro">' +
            '<span class="account-page-kicker"><i></i> YOUR TARDIGRADE ACCOUNT</span>' +
            '<h1>' + (creating ? 'Your world, ready when you are.' : 'Welcome back.') + '</h1>' +
            '<p>' + (creating ? 'Create one free account to keep your profile, favorites, and progress together.' : 'Sign in to continue to your AI workspace, community chat, and synced profile.') + '</p>' +
            '<div class="account-benefits">' +
              '<div><span class="account-benefit-icon">↗</span><span><b>Pick up anywhere</b><small>Your profile and progress stay in sync.</small></span></div>' +
              '<div><span class="account-benefit-icon">✦</span><span><b>Your workspace</b><small>Get back to AI and community chat.</small></span></div>' +
              '<div><span class="account-benefit-icon">◈</span><span><b>Keep your collection</b><small>Favorites, history, and profile travel with you.</small></span></div>' +
            '</div>' +
          '</section>' +
          '<section class="account-auth-panel" aria-labelledby="account-auth-title">' +
            '<div class="account-auth-panel-top"><span class="account-auth-mark">T</span><span>SECURE ACCOUNT ACCESS</span><span class="account-auth-lock" aria-hidden="true">⌑</span></div>' +
            '<div class="account-auth-heading"><p>' + (creating ? 'GET STARTED' : 'GOOD TO SEE YOU') + '</p><h2 id="account-auth-title">' + (creating ? 'Create account' : 'Sign in') + '</h2><span>' + (creating ? 'It only takes a minute.' : 'Enter your details to continue.') + '</span></div>' +
            '<form id="p-account-form" class="account-auth-form">' +
              '<label class="account-field" for="p-account-email-input"><span>Email address</span><input id="p-account-email-input" name="email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required></label>' +
              '<label class="account-field" for="p-account-password"><span>Password</span><span class="account-password-wrap"><input id="p-account-password" name="password" type="password" autocomplete="' + (creating ? 'new-password' : 'current-password') + '" minlength="8" placeholder="' + (creating ? 'At least 8 characters' : 'Enter your password') + '" required><button id="p-account-password-toggle" type="button" aria-label="Show password" aria-pressed="false">Show</button></span></label>' +
              (creating ? '<p class="account-password-hint">Use at least 8 characters for your password.</p>' : '') +
              '<button class="account-auth-submit" id="p-account-signin" type="submit"' + (ready ? '' : ' disabled') + '>' + (creating ? 'Create account' : 'Sign in') + '<span aria-hidden="true">→</span></button>' +
            '</form>' +
            '<p id="p-account-status" class="account-auth-status" role="status" aria-live="polite">' + (ready ? 'Checking your account…' : 'Account sign-in is unavailable. Please refresh and try again.') + '</p>' +
            '<div id="p-account-session" class="account-auth-session" hidden><span class="account-session-check">✓</span><div><b>You’re signed in</b><span id="p-account-email"></span></div><button class="account-session-signout" id="p-account-signout" type="button">Sign out</button></div>' +
            '<div class="account-auth-switch">' + (creating ? 'Already have an account? <a href="#account/signin">Sign in</a>' : 'New to Tardigrade? <a href="#account/signup">Create a free account</a>') + '</div>' +
            '<p class="account-auth-legal">Your account is secured by Supabase authentication.</p>' +
          '</section>' +
        '</main>' +
        '<footer class="account-page-footer"><span>© Tardigrade</span><span>One account. Your whole workspace.</span></footer>' +
      '</div>';

    var form = host.querySelector('#p-account-form');
    var password = host.querySelector('#p-account-password');
    var reveal = host.querySelector('#p-account-password-toggle');
    var submit = host.querySelector('#p-account-signin');
    var signout = host.querySelector('#p-account-signout');

    reveal.addEventListener('click', function () {
      var showing = password.type === 'password';
      password.type = showing ? 'text' : 'password';
      reveal.textContent = showing ? 'Hide' : 'Show';
      reveal.setAttribute('aria-label', showing ? 'Hide password' : 'Show password');
      reveal.setAttribute('aria-pressed', String(showing));
    });

    if (ready) form.addEventListener('submit', async function (event) {
      event.preventDefault();
      submit.disabled = true;
      submit.textContent = creating ? 'Creating account…' : 'Signing in…';
      status(creating ? 'Creating your account…' : 'Checking your account…');
      try {
        var credentials = {
          email: host.querySelector('#p-account-email-input').value.trim(),
          password: password.value
        };
        var result = creating
          ? await client.auth.signUp(credentials)
          : await client.auth.signInWithPassword(credentials);
        if (result.error) throw result.error;
        if (token !== generation) return;
        if (creating && !result.data.session) {
          status('Account created. Check your email to confirm it, then return here to sign in.');
        } else {
          syncUser(result.data && result.data.user || currentUser);
          status(creating ? 'Account created. Your profile is syncing…' : 'You’re signed in. Your profile is syncing…');
        }
      } catch (error) {
        if (token === generation) status(error.message || 'Could not complete your account request.');
      } finally {
        if (token === generation && submit.isConnected) {
          submit.disabled = false;
          submit.innerHTML = (creating ? 'Create account' : 'Sign in') + '<span aria-hidden="true">→</span>';
        }
      }
    });

    if (signout && client && client.auth) signout.addEventListener('click', async function () {
      signout.disabled = true;
      signout.textContent = 'Signing out…';
      try {
        var result = await client.auth.signOut();
        if (result.error) throw result.error;
        syncUser(null);
        status('You have been signed out.');
      } catch (error) {
        status(error.message || 'Could not sign out.');
      } finally {
        signout.disabled = false;
        signout.textContent = 'Sign out';
      }
    });

    syncUser(currentUser);
    if (ready && typeof client.auth.getSession === 'function') {
      client.auth.getSession().then(function (result) {
        if (token !== generation || result.error) return;
        currentUser = result.data && result.data.session ? result.data.session.user : null;
        syncUser(currentUser);
        if (!currentUser) status('Not signed in.');
      }).catch(function () {
        if (token === generation) status('Could not check your account session. You can still try signing in.');
      });
    }
  }

  if (client && client.auth && typeof client.auth.onAuthStateChange === 'function') {
    client.auth.onAuthStateChange(function (_event, session) {
      syncUser(session && session.user);
    });
  }
  window.TardigradeAccountPage = { render: render };
})();