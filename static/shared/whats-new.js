(function () {
  "use strict";

  var updates = [
    {
      id: "rubiks-apis-integration",
      date: "2026-11-21",
      title: "MusicAPI, MoviesAPI & GamesAPI Integration",
      message: "Successfully integrated Rubiks-Head's MusicAPI, MoviesAPI, and GamesAPI into Abyss to expand our media and games catalog.",
    },
    {
      id: "proxy-packet-masquerade",
      date: "2026-11-21",
      title: "Proxy Packet Cloak & DPI Evasion",
      message: "All Wisp proxy packets, WebSocket handshakes, and transport streams are now cloaked and masqueraded as official Khan Academy learning traffic to defeat school network firewalls and GoGuardian.",
    },
    {
      id: "local-terminal-bridge",
      date: "2026-11-21",
      title: "Local Terminal Bridge",
      message: "Connect your web sandbox terminal directly to your local machine shell via localhost using `npm run terminal`.",
    },
    {
      id: "markdown-to-ai",
      date: "2026-11-08",
      title: "Markdown To AI",
      message: "Added markdown to AI! Now you can see bolded text, tables, etc.",
    },
    {
      id: "majorly-improved-ai",
      date: "2026-11-08",
      title: "Majorly Improved AI",
      message: "Our humanizer can now get past GPTZero's Advanced AI Scan. In the best case scenarios you can expect 30-0% AI detection.",
    },
    {
      id: "moderation-improvement",
      date: "2026-11-08",
      title: "Moderation Improvement",
      message: "We swapped our current moderation system with a smarter model and improved log webhooks.",
    },
    {
      id: "ai-skills",
      date: "2026-11-08",
      title: "Skills",
      message: "The AI can now pull from 15+ built-in skills (terminal commands, writing CER, etc.) dynamically.",
    },
    {
      id: "ad-free-plus",
      date: "2026-11-08",
      title: "AD Free",
      message: "Plus members now enjoy an ad-free experience.",
    },
    {
      id: "staff-badges-profiles",
      date: "2026-11-08",
      title: "Staff & Discord Profile Cards",
      message: "Added Staff, Partnered Server, Certified Moderator, Link Dropper, Giveaway Winner, and Social Media Manager badges along with Discord-style profile cards.",
    },
    {
      id: "ai-subagents",
      date: "2026-11-08",
      title: "Subagents",
      message: "Your AI can now make its own agents that it can talk to, and delegate work to.",
    },
    {
      id: "chat-user-profile-cards",
      date: "2026-11-08",
      title: "User profile cards",
      message: "Added user profile cards when clicking or inspecting users in chat.",
    },
    {
      id: "chat-replying-mentions",
      date: "2026-11-08",
      title: "Replying & @mentions",
      message: "Added replying, and @mention support in chat.",
    },
    {
      id: "chat-device-notifications",
      date: "2026-11-08",
      title: "Chat ping notifications",
      message: "Added device notifications for when pinged in chat.",
    },
    {
      id: "performance-fixes",
      date: "2026-11-08",
      title: "Performance Fixes",
      message: "We've also made some performance fixes as your chromebooks couldnt handle the website well in previous versions.",
    },
    {
      id: "voice-chat-experience",
      date: "2026-11-08",
      title: "Voice Chat",
      message: "We also took a bit to improve the voice chat experience. It was also improved if you leave the chat area.",
    },
    {
      id: "chat-ui-better",
      date: "2026-11-08",
      title: "Chat UI",
      message: "Make UI better.",
    },
    {
      id: "no-nsfw-ads-setting",
      date: "2026-11-08",
      title: "No NSFW content setting",
      message: "The No NSFW content setting keeps ad formats disabled across the site.",
    },
    {
      id: "browser-page-interaction",
      date: "2026-11-08",
      title: "More room in Browser",
      message: "The site navigation now hides while Browser is open, giving web pages more room and keeping controls like CAPTCHAs clickable. Use the Browser toolbar’s × button to return.",
    },
    {
      id: "swimming-abyss-background",
      date: "2026-11-08",
      title: "Abysss are swimming",
      message: "Meet animated abysss drifting across the site. The existing background now carries through to AI and Browser, and the animation respects reduced-motion settings.",
    },
    {
      id: "sherpa-proxy-engine",
      date: "2026-11-08",
      title: "Sherpa browser engine",
      message: "Sherpa is now available as a Browser proxy option alongside the v1 and v2 engines.",
    },
    {
      id: "live-count-glass-navigation",
      date: "2026-11-08",
      title: "Live player count and glass navigation",
      message: "See how many people are on Abyss from the homepage, and enjoy the refreshed glass navigation dock.",
    },
    {
      id: "whats-new-feed",
      date: "2026-11-08",
      title: "Meet What’s new",
      message: "Site updates now have a home. Open this button to catch up on what’s been added to Abyss.",
    },
  ];
  var toggle = document.getElementById("whats-new-toggle");
  var panel = document.getElementById("whats-new-panel");
  var close = document.getElementById("whats-new-close");
  var list = document.getElementById("whats-new-list");
  var unread = document.getElementById("whats-new-unread");
  var clearButton = document.getElementById("whats-new-clear");
  var storageKey = "abyss_whats_new_seen";
  // "Clear all" hides everything up to (and including) the newest update at
  // the moment it was pressed. Storing that id instead of a timestamp means an
  // update added afterwards still shows up as new.
  var clearKey = "abyss_whats_new_cleared";
  var ui = window.UBGUI;

  function visibleUpdates() {
    var cleared = ui.ls(clearKey, "");
    if (!cleared) return updates;
    var clearedIndex = updates.findIndex(function (update) {
      return update.id === cleared;
    });
    return clearedIndex < 0 ? updates : updates.slice(0, clearedIndex);
  }

  function unreadCount() {
    var visible = visibleUpdates();
    var seen = ui.ls(storageKey, "");
    if (!seen) return visible.length;
    var seenIndex = visible.findIndex(function (update) {
      return update.id === seen;
    });
    return seenIndex < 0 ? visible.length : seenIndex;
  }

  function renderUnread() {
    var count = unreadCount();
    unread.hidden = count === 0;
    unread.textContent = count > 9 ? "9+" : String(count);
    unread.setAttribute("aria-label", count + " unread updates");
  }

  function renderUpdates() {
    list.replaceChildren();
    var visible = visibleUpdates();
    if (!visible.length) {
      var empty = document.createElement("p");
      empty.className = "whats-new-empty";
      empty.textContent = "Nothing new. You’re all caught up.";
      list.append(empty);
      return;
    }
    visible.forEach(function (update) {
      var article = document.createElement("article");
      article.className = "whats-new-item";
      var time = document.createElement("time");
      time.dateTime = update.date;
      time.textContent = new Date(update.date + "T00:00:00Z").toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
      var title = document.createElement("h3");
      title.textContent = update.title;
      var message = document.createElement("p");
      message.textContent = update.message;
      article.append(time, title, message);
      list.appendChild(article);
    });
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open && updates.length) {
      ui.lsSet(storageKey, updates[0].id);
      renderUnread();
    }
  }

  renderUpdates();
  renderUnread();
  if (clearButton) {
    clearButton.addEventListener("click", function () {
      if (!visibleUpdates().length) return;
      ui.lsSet(clearKey, updates[0].id);
      renderUpdates();
      renderUnread();
      clearButton.blur();
    });
  }
  toggle.addEventListener("click", function () {
    setOpen(panel.hidden);
  });
  close.addEventListener("click", function () {
    setOpen(false);
    toggle.focus();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener("click", function (event) {
    if (!panel.hidden && !toggle.contains(event.target) && !panel.contains(event.target)) {
      setOpen(false);
    }
  });
})();
