/* Abyss Music Hub powered by MusicAPI integration */
(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null, rootNode = null;

  /* One audio element for the whole page, owned by this module rather than by
     the React tree. Closing the music window (or switching views) tears the
     tree down, so an <audio> rendered inside it would stop with the page; this
     one keeps playing until the track ends or the listener pauses it. */
  var audio = document.createElement("audio");
  audio.id = "abyss-music-audio";
  audio.hidden = true;
  audio.preload = "auto";
  // Parked on <body>, outside the music view, so closing the page cannot take
  // it down — and the desktop volume control can still find it.
  if (document.body) document.body.appendChild(audio);
  else document.addEventListener("DOMContentLoaded", function () { document.body.appendChild(audio); });
  var nowPlaying = null;
  var stateListeners = [];

  /* ---------- Synced lyrics ----------
     LRCLIB (lrclib.net) is a free, key-less lyrics catalogue whose `syncedLyrics`
     field is LRC text with a timestamp per line, which is exactly what the
     karaoke highlight needs. Results are cached per track id so reopening a
     track or the lyrics panel is instant. */
  var LYRICS_API = "https://lrclib.net/api";
  var lyricsCache = {};
  var lyricsOffsetKey = "abyss.music.lyricsOffsets";

  function parseLrc(text) {
    var lines = [];
    var stamp = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*/;
    String(text || "").split(/\r?\n/).forEach(function (row) {
      var rest = row, match, times = [];
      while ((match = stamp.exec(rest))) {
        var fraction = match[3] || "0";
        var millis = fraction.length === 1
          ? Number(fraction) * 100
          : fraction.length === 2 ? Number(fraction) * 10 : Number(fraction);
        times.push(Number(match[1]) * 60 + Number(match[2]) + millis / 1000);
        rest = rest.slice(match[0].length);
      }
      if (!times.length) return;
      var label = rest.replace(/\s+$/, "").trim();
      times.forEach(function (time) {
        lines.push({ time: time, text: label, instrumental: !label || label === "♪" });
      });
    });
    lines.sort(function (a, b) { return a.time - b.time; });
    return lines;
  }

  function normalizeLyrics(payload) {
    if (!payload) return { status: "none", synced: false, lines: [] };
    var synced = parseLrc(payload.syncedLyrics);
    if (synced.length) {
      return { status: "ready", synced: true, instrumental: false, lines: synced };
    }
    if (payload.instrumental) {
      return { status: "instrumental", synced: false, lines: [] };
    }
    var plain = String(payload.plainLyrics || "").split(/\r?\n/)
      .map(function (line) { return line.trim(); })
      .filter(function (line) { return line.length > 0; });
    if (plain.length) {
      return {
        status: "ready", synced: false, instrumental: false,
        lines: plain.map(function (text) { return { time: null, text: text }; })
      };
    }
    return { status: "none", synced: false, lines: [] };
  }

  /* Try the exact match first (LRCLIB keys on artist/title/album/duration) and
     fall back to a search that prefers timed lyrics closest to the track's
     length. Both endpoints send `Access-Control-Allow-Origin: *`. */
  function loadLyrics(track, done) {
    var cached = lyricsCache[track.id];
    if (cached) { done(cached); return; }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 9000);
    var duration = track.duration ? Math.round(track.duration) : 0;
    var options = { signal: controller.signal, headers: { Accept: "application/json" } };
    var exact = LYRICS_API + "/get?artist_name=" + encodeURIComponent(track.artist || "") +
      "&track_name=" + encodeURIComponent(track.title || "");
    if (track.album) exact += "&album_name=" + encodeURIComponent(track.album);
    if (duration) exact += "&duration=" + duration;

    function search() {
      var query = LYRICS_API + "/search?artist_name=" + encodeURIComponent(track.artist || "") +
        "&track_name=" + encodeURIComponent(track.title || "");
      return fetch(query, options)
        .then(function (res) { return res.ok ? res.json() : []; })
        .then(function (list) {
          if (!Array.isArray(list) || !list.length) return null;
          var best = null, bestScore = Infinity;
          list.forEach(function (item) {
            if (!item || (!item.syncedLyrics && !item.plainLyrics && !item.instrumental)) return;
            var score = Math.abs(Number(item.duration || 0) - duration);
            if (!item.syncedLyrics) score += 250;
            if (score < bestScore) { bestScore = score; best = item; }
          });
          return best;
        });
    }

    fetch(exact, options)
      .then(function (res) {
        if (res.status === 404) return search();
        if (!res.ok) throw new Error("lyrics request failed: " + res.status);
        return res.json();
      })
      .then(function (payload) {
        var value = payload ? normalizeLyrics(payload) : { status: "none", synced: false, lines: [] };
        lyricsCache[track.id] = value;
        done(value);
      })
      .catch(function () {
        var value = { status: "error", synced: false, lines: [] };
        lyricsCache[track.id] = value;
        done(value);
      })
      .finally(function () { clearTimeout(timer); });
  }

  function readLyricOffsets() {
    try {
      var parsed = JSON.parse(window.localStorage.getItem(lyricsOffsetKey) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) { return {}; }
  }

  function writeLyricOffsets(map) {
    try { window.localStorage.setItem(lyricsOffsetKey, JSON.stringify(map)); } catch (error) { /* private mode */ }
  }

  function emitState() {
    for (var i = 0; i < stateListeners.length; i += 1) {
      try { stateListeners[i](); } catch (error) { /* one bad listener cannot mute the rest */ }
    }
  }

  /* Playback failures used to be swallowed, so a blocked or dead preview looked
     like a selected track that never made a sound. The player now keeps the
     reason and shows it in the bar instead of claiming to play. */
  var playbackError = "";

  function describeAudioError(error) {
    var code = error ? error.code : 0;
    if (code === 2) return "The preview stopped downloading. Check your connection and try again.";
    if (code === 3) return "This preview could not be decoded. Try another track.";
    if (code === 4) return "This preview is no longer available. Try another track.";
    return "This track could not play. Try another one.";
  }

  audio.addEventListener("play", function () {
    playbackError = "";
    publishMediaSession(nowPlaying, true);
    emitState();
  });
  audio.addEventListener("pause", function () {
    publishMediaSession(nowPlaying, false);
    emitState();
  });
  audio.addEventListener("error", function () {
    playbackError = describeAudioError(audio.error);
    emitState();
  });
  audio.addEventListener("ended", function () {
    publishMediaSession(nowPlaying, false);
    emitState();
  });

  /* Publishing the current track through the Media Session API is what lets
     the desktop bar/dashboard (and the OS media keys) show "now playing". The
     artwork is re-declared at a few sizes so the picker has a real image. */
  function publishMediaSession(track, playing) {
    var session = navigator.mediaSession;
    if (!session || !track) return;
    try {
      if (typeof window.MediaMetadata === "function") {
        session.metadata = new window.MediaMetadata({
          title: track.title || "Unknown track",
          artist: track.artist || "",
          album: track.album || "",
          artwork: track.artwork ? [
            { src: track.artwork, sizes: "400x400", type: "image/jpeg" }
          ] : []
        });
      }
      session.playbackState = playing ? "playing" : "paused";
    } catch (error) {
      /* Older browsers expose a partial Media Session; ignore it. */
    }
  }

  function notePlayFailure(error) {
    playbackError = error && error.name === "NotAllowedError"
      ? "Your browser blocked playback. Press play to allow audio for this site."
      : (error && error.name === "NotSupportedError"
        ? "This preview format is not supported here. Try another track."
        : "This track could not start. Try another one.");
    publishMediaSession(nowPlaying, false);
    emitState();
  }

  function startTrack(track) {
    if (!track || !track.previewUrl) {
      playbackError = "This track has no playable preview.";
      emitState();
      return;
    }
    nowPlaying = track;
    playbackError = "";
    audio.src = track.previewUrl;
    var started = audio.play();
    if (started && started.catch) started.catch(notePlayFailure);
    emitState();
  }

  function togglePlayback() {
    if (!nowPlaying) return;
    if (audio.paused) {
      if (!audio.src) audio.src = nowPlaying.previewUrl;
      playbackError = "";
      var started = audio.play();
      if (started && started.catch) started.catch(notePlayFailure);
      emitState();
    } else {
      audio.pause();
    }
  }

  /* Control surface for the desktop dashboard, which lives outside this tree.
     It is created once, so it keeps working after the music view unmounts. */
  window.AbyssMusicPlayer = {
    toggle: togglePlayback,
    current: function () { return nowPlaying; },
    playing: function () { return !audio.paused; },
    play: function (track) { if (track) startTrack(track); else togglePlayback(); },
    stop: function () {
      audio.pause();
      audio.removeAttribute("src");
      nowPlaying = null;
      publishMediaSession(null, false);
      emitState();
    }
  };

  if (navigator.mediaSession && navigator.mediaSession.setActionHandler) {
    try {
      navigator.mediaSession.setActionHandler("play", function () {
        var started = audio.play();
        if (started && started.catch) started.catch(function () {});
      });
      navigator.mediaSession.setActionHandler("pause", function () { audio.pause(); });
    } catch (error) { /* Unsupported action names are fine. */ }
  }

  /* Spotify-style lyrics sheet. The active line is decided from
     `audio.currentTime` on every animation frame, so the highlight follows
     playback (and seeking) without the React tree re-rendering the whole
     library — only the line index hits state. The karaoke sweep for the
     current line is written straight to a CSS variable. */
  function LyricsPanel(props) {
    var track = props.track;
    var data = props.data || { status: "idle", synced: false, lines: [] };
    var lines = Array.isArray(data.lines) ? data.lines : [];
    var offset = props.offset || 0;
    var activeState = React.useState(-1), active = activeState[0], setActive = activeState[1];
    var scrollerRef = React.useRef(null);
    var lineRefs = React.useRef([]);
    var pauseScrollUntil = React.useRef(0);

    React.useEffect(function () {
      lineRefs.current = [];
      setActive(-1);
      if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    }, [track.id]);

    React.useEffect(function () {
      if (!lines.length || !data.synced) return undefined;
      var frame = 0;
      var last = -2;
      function step() {
        var t = audio.currentTime + offset;
        var index = -1;
        for (var i = 0; i < lines.length; i += 1) {
          if (lines[i].time == null || lines[i].time > t) break;
          index = i;
        }
        if (index !== last) { last = index; setActive(index); }
        var node = lineRefs.current[index];
        if (node && index >= 0) {
          var start = lines[index].time;
          var next = index + 1 < lines.length ? lines[index + 1].time : start + 6;
          var span = Math.max(0.5, next - start);
          var sung = Math.max(0, Math.min(1, (t - start) / span));
          node.style.setProperty("--sung", (sung * 100).toFixed(1) + "%");
        }
        frame = window.requestAnimationFrame(step);
      }
      frame = window.requestAnimationFrame(step);
      return function () { window.cancelAnimationFrame(frame); };
    }, [lines, data.synced, offset]);

    /* Keep the sung line vertically centred, unless the listener scrolled on
       their own — then auto-follow resumes a few seconds later. */
    React.useEffect(function () {
      if (active < 0) return;
      var scroller = scrollerRef.current, node = lineRefs.current[active];
      if (!scroller || !node || Date.now() < pauseScrollUntil.current) return;
      var top = node.offsetTop - scroller.clientHeight / 2 + node.offsetHeight / 2;
      scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }, [active]);

    function noteUserScroll() {
      pauseScrollUntil.current = Date.now() + 3500;
    }

    function seekTo(line) {
      if (!data.synced || line.time == null) return;
      var target = line.time - offset;
      if (isFinite(audio.duration) && audio.duration > 0 && target > audio.duration - 0.4) return;
      try { audio.currentTime = Math.max(0, target); } catch (error) { /* metadata not ready */ }
    }

    var body;
    if (data.status === "loading" || data.status === "idle") {
      body = h('div', { className: 'mly-state' },
        h('span', { className: 'mly-spinner', 'aria-hidden': 'true' }),
        h('p', null, 'Finding lyrics…')
      );
    } else if (data.status === "error") {
      body = h('div', { className: 'mly-state' },
        h('p', null, 'Lyrics couldn’t load.'),
        h('button', { type: 'button', className: 'mly-retry', onClick: props.onRetry }, 'Try again')
      );
    } else if (data.status === "instrumental") {
      body = h('div', { className: 'mly-state' },
        h('span', { className: 'mly-notes', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
        h('p', null, 'This track is instrumental.')
      );
    } else if (!lines.length) {
      body = h('div', { className: 'mly-state' }, h('p', null, 'No lyrics found for this track.'));
    } else {
      body = h('div', {
        className: 'mly-lines',
        ref: scrollerRef,
        onWheel: noteUserScroll,
        onTouchMove: noteUserScroll
      },
        data.synced ? null : h('p', { className: 'mly-plain-note' }, 'Timed lyrics aren’t available for this track — showing plain lyrics.'),
        lines.map(function (line, index) {
          var isEmpty = !line.text;
          var classes = "mly-line" +
            (data.synced && index === active ? " mly-line--active" : "") +
            (data.synced && active >= 0 && index < active ? " mly-line--past" : "") +
            (isEmpty ? " mly-line--empty" : "");
          return h('button', {
            key: index + "-" + (line.time == null ? "p" : line.time),
            ref: function (node) { lineRefs.current[index] = node; },
            type: 'button',
            className: classes,
            style: { animationDelay: Math.min(index, 18) * 0.035 + 's' },
            onClick: function () { seekTo(line); },
            'aria-current': data.synced && index === active ? 'true' : undefined,
            tabIndex: data.synced ? 0 : -1
          },
            h('span', { className: 'mly-line__text' },
              isEmpty
                ? h('span', { className: 'mly-notes', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'))
                : line.text
            )
          );
        })
      );
    }

    return h('div', {
      className: 'mly-overlay',
      role: 'dialog',
      'aria-modal': 'false',
      'aria-label': 'Lyrics for ' + (track.title || 'this track')
    },
      h('div', { className: 'mly-bg', style: track.artwork ? { backgroundImage: 'url("' + track.artwork + '")' } : null }),
      h('div', { className: 'mly-scrim' }),
      h('div', { className: 'mly-top' },
        h('div', { className: 'mly-kicker' },
          h('span', { className: 'mly-eq' + (props.playing ? '' : ' is-paused'), 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
          h('span', null, 'Lyrics')
        ),
        h('div', { className: 'mly-tools' },
          data.synced ? h('div', {
            className: 'mly-sync',
            role: 'group',
            'aria-label': 'Lyrics timing offset',
            title: 'Preview clips can start mid-song — nudge the timing to line the lyrics up.'
          },
            h('button', { type: 'button', onClick: function () { props.onNudge(-0.5); }, title: 'Show lyrics 0.5s earlier', 'aria-label': 'Lyrics earlier' }, '−'),
            h('strong', null, (offset > 0 ? '+' : '') + offset.toFixed(1) + 's'),
            h('button', { type: 'button', onClick: function () { props.onNudge(0.5); }, title: 'Show lyrics 0.5s later', 'aria-label': 'Lyrics later' }, '+')
          ) : null,
          h('button', { type: 'button', className: 'mly-close', onClick: props.onClose, 'aria-label': 'Close lyrics', title: 'Close lyrics (Esc)' }, '✕')
        )
      ),
      h('div', { className: 'mly-stage' },
        h('div', { className: 'mly-meta' },
          h('img', {
            className: 'mly-art',
            src: track.artwork || 'img/logo.png',
            alt: '',
            onError: function (event) { event.currentTarget.src = 'img/logo.png'; }
          }),
          h('div', { className: 'mly-copy' },
            h('h2', { className: 'mly-title' }, track.title || 'Unknown track'),
            h('p', { className: 'mly-artist' }, track.artist || ''),
            track.album ? h('p', { className: 'mly-album' }, track.album) : null
          )
        ),
        h('div', { className: 'mly-lyrics', 'aria-live': 'polite' }, body)
      )
    );
  }

  /* iTunes blocks null origins (downloaded editions), so retry over JSONP.
     The API supports a callback parameter, which loads as a plain script. */
  var itunesJsonpSeq = 0;
  function itunesJsonpUrl(url) {
    return new Promise(function (resolve, reject) {
      var name = '__abyssItunes' + (++itunesJsonpSeq);
      var script = document.createElement('script');
      var timer = setTimeout(function () { cleanup(); reject(new Error('iTunes timeout')); }, 10000);
      function cleanup() {
        clearTimeout(timer);
        try { delete window[name]; } catch (_) { window[name] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      }
      window[name] = function (data) { cleanup(); resolve(data); };
      script.onerror = function () { cleanup(); reject(new Error('iTunes JSONP failed')); };
      script.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'callback=' + name;
      document.head.appendChild(script);
    });
  }

  function fetchItunes(url, signal) {
    // iTunes rejects opaque origins (file:// / data:), so a downloaded
    // edition goes straight to JSONP instead of logging a CORS failure first.
    var opaqueOrigin = (function () {
      try { return location.protocol === 'file:' || window.origin === 'null'; }
      catch (_) { return true; }
    })();
    if (opaqueOrigin) return itunesJsonpUrl(url);
    return fetch(url, { signal: signal })
      .then(function (r) {
        if (!r.ok) throw new Error('iTunes request failed: ' + r.status);
        return r.json();
      })
      .catch(function () { return itunesJsonpUrl(url); });
  }

  function mapItunesTrack(item) {
    return {
      id: item.trackId,
      title: item.trackName,
      artist: item.artistName,
      album: item.collectionName,
      artwork: item.artworkUrl100 ? item.artworkUrl100.replace('100x100', '400x400') : '',
      duration: item.trackTimeMillis ? item.trackTimeMillis / 1000 : 0,
      previewUrl: item.previewUrl
    };
  }

  function MusicApp() {
    var _a = React.useState([]), tracks = _a[0], setTracks = _a[1];
    var _b = React.useState(''), query = _b[0], setQuery = _b[1];
    var _c = React.useState(nowPlaying), currentTrack = _c[0], setCurrentTrack = _c[1];
    var _d = React.useState(!audio.paused && !audio.ended), isPlaying = _d[0], setIsPlaying = _d[1];
    var _e = React.useState(false), loading = _e[0], setLoading = _e[1];
    var _f = React.useState(playbackError), playError = _f[0], setPlayError = _f[1];
    var _g = React.useState(false), lyricsOpen = _g[0], setLyricsOpen = _g[1];
    var _h = React.useState({ status: 'idle', synced: false, lines: [] });
    var lyrics = _h[0], setLyrics = _h[1];
    var _i = React.useState(0), lyricOffset = _i[0], setLyricOffset = _i[1];
    var lyricOffsetsRef = React.useRef(null);
    if (!lyricOffsetsRef.current) lyricOffsetsRef.current = readLyricOffsets();

    function loadPopular() {
      setLoading(true);
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 8000);
      function clear() { clearTimeout(timer); }
      var rssUrl = 'https://itunes.apple.com/us/rss/topsongs/limit=30/json';
      return fetchItunes(rssUrl, controller.signal)
        .then(function (data) {
          var raw = data && data.feed ? data.feed.entry : null;
          var entries = raw ? (Array.isArray(raw) ? raw : [raw]) : [];
          var ids = entries.map(function (entry) {
            return entry && entry.id && entry.id.attributes ? entry.id.attributes['im:id'] : '';
          }).filter(Boolean);
          if (!ids.length) throw new Error('empty top songs chart');
          clear();
          var lookupController = new AbortController();
          var lookupTimer = setTimeout(function () { lookupController.abort(); }, 8000);
          return fetchItunes('https://itunes.apple.com/lookup?id=' + ids.join(',') + '&entity=song&limit=' + ids.length, lookupController.signal)
            .then(function (result) {
              var byId = {};
              (result.results || []).forEach(function (item) { byId[String(item.trackId)] = item; });
              return ids.map(function (id) { return byId[String(id)]; }).filter(Boolean)
                .map(mapItunesTrack).filter(function (t) { return t.previewUrl; });
            })
            .finally(function () { clearTimeout(lookupTimer); });
        })
        .then(function (items) {
          if (!items.length) throw new Error('no chart previews');
          setTracks(items);
        })
        .catch(function () { return searchMusic('top hits'); })
        .finally(function () { clear(); setLoading(false); });
    }

    function searchMusic(q) {
      var searchTerm = (q || '').trim();
      if (!searchTerm) return loadPopular();
      setLoading(true);
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 5000);
      return fetchItunes('https://itunes.apple.com/search?term=' + encodeURIComponent(searchTerm) + '&media=music&limit=30', controller.signal)
        .then(function (data) {
          var items = (data.results || []).map(mapItunesTrack).filter(function (t) { return t.previewUrl; });
          setTracks(items);
        })
        .catch(function () { setTracks([]); })
        .finally(function () { clearTimeout(timer); setLoading(false); });
    }

    React.useEffect(function () { loadPopular(); }, []);

    /* Mirror the module-level audio element into React state, so a page that is
       reopened shows the track that kept playing while it was closed. */
    React.useEffect(function () {
      function sync() {
        setCurrentTrack(nowPlaying);
        setIsPlaying(!audio.paused && !audio.ended);
        setPlayError(playbackError);
      }
      stateListeners.push(sync);
      sync();
      return function () {
        stateListeners = stateListeners.filter(function (fn) { return fn !== sync; });
      };
    }, []);

    function handleSearch(e) {
      e.preventDefault();
      var term = query.trim();
      if (term) searchMusic(term);
      else loadPopular();
    }

    function playTrack(track) {
      // The bar appears on selection; the play/pause glyph follows the audio
      // element, so a blocked preview never shows as playing.
      setCurrentTrack(track);
      startTrack(track);
    }

    function togglePlay() {
      if (!currentTrack) return;
      togglePlayback();
    }

    /* Lyrics load as soon as a track becomes current, so opening the sheet is
       instant. A stale response is ignored when the listener moves on. */
    var currentId = currentTrack ? currentTrack.id : '';
    React.useEffect(function () {
      if (!currentId) {
        setLyrics({ status: 'idle', synced: false, lines: [] });
        return undefined;
      }
      // Lyrics open with the song: no button press needed. Closing the sheet
      // keeps it closed for this track until another one starts.
      setLyricsOpen(true);
      setLyricOffset(lyricOffsetsRef.current[currentId] || 0);
      var cached = lyricsCache[currentId];
      if (cached) { setLyrics(cached); return undefined; }
      var cancelled = false;
      setLyrics({ status: 'loading', synced: false, lines: [] });
      loadLyrics(currentTrack, function (value) { if (!cancelled) setLyrics(value); });
      return function () { cancelled = true; };
    }, [currentId]);

    React.useEffect(function () {
      if (!lyricsOpen) return undefined;
      function onKeyDown(event) {
        if (event.key === 'Escape') setLyricsOpen(false);
      }
      window.addEventListener('keydown', onKeyDown);
      return function () { window.removeEventListener('keydown', onKeyDown); };
    }, [lyricsOpen]);

    function retryLyrics() {
      if (!currentTrack) return;
      delete lyricsCache[currentTrack.id];
      setLyrics({ status: 'loading', synced: false, lines: [] });
      var track = currentTrack;
      loadLyrics(track, function (value) {
        if (currentTrack && currentTrack.id === track.id) setLyrics(value);
      });
    }

    /* Preview clips do not always begin at 0:00, so a stored per-track nudge
       lets the highlight sit exactly on the sung line. */
    function nudgeLyrics(delta) {
      if (!currentTrack) return;
      var next = Math.max(-30, Math.min(30, Math.round((lyricOffset + delta) * 10) / 10));
      setLyricOffset(next);
      lyricOffsetsRef.current[currentTrack.id] = next;
      writeLyricOffsets(lyricOffsetsRef.current);
    }

    return h('div', { className: 'music-shell', style: { padding: '24px', maxWidth: '1200px', margin: '0 auto', fontFamily: 'var(--font)' } },
      h('header', { className: 'music-header', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' } },
        h('div', null,
          h('span', { className: 'eyebrow', style: { color: 'var(--accent)', fontSize: '12px', fontWeight: '700', letterSpacing: '1px' } }, 'MUSIC API HUB'),
          h('h1', { style: { fontSize: '28px', fontWeight: '800', margin: '4px 0 0 0' } }, 'Abyss Music')
        ),
        h('form', { onSubmit: handleSearch, style: { display: 'flex', gap: '8px' } },
          h('input', {
            type: 'search',
            value: query,
            onChange: function (e) { setQuery(e.target.value); },
            placeholder: 'Search songs or artists...',
            style: { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '8px', padding: '10px 16px', color: 'var(--text)', outline: 'none', width: '260px' }
          }),
          h('button', { type: 'submit', className: 'btn accent', style: { padding: '10px 20px', borderRadius: '8px', background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: '600', cursor: 'pointer' } }, 'Search')
        )
      ),
      loading ? h('p', { style: { color: 'var(--muted)', textAlign: 'center', padding: '40px' } }, 'Loading music library…') :
      tracks.length ? h('div', { className: 'music-grid', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '20px', marginBottom: '100px' } },
        tracks.map(function (track) {
          var isCurrent = currentTrack && currentTrack.id === track.id;
          return h('div', {
            key: track.id,
            onClick: function () { playTrack(track); },
            style: { background: 'var(--panel)', border: '1px solid ' + (isCurrent ? 'var(--accent)' : 'var(--line)'), borderRadius: '12px', padding: '14px', cursor: 'pointer', transition: 'transform 0.2s, border-color 0.2s', display: 'flex', flexDirection: 'column', gap: '10px' }
          },
            h('div', { style: { position: 'relative', width: '100%', aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', background: 'var(--panel2)' } },
              h('img', { src: track.artwork || 'img/logo.png', alt: '', style: { width: '100%', height: '100%', objectFit: 'cover' }, onError: function (e) { e.currentTarget.src = 'img/logo.png'; } }),
              h('div', { style: { position: 'absolute', inset: '0', background: 'rgba(0,0,0,0.4)', display: 'grid', placeItems: 'center', opacity: isCurrent ? '1' : '0', transition: 'opacity 0.2s' } },
                h('span', { style: { fontSize: '24px', color: '#fff' } }, isCurrent && isPlaying ? '⏸' : '▶')
              )
            ),
            h('div', { style: { minWidth: '0' } },
              h('div', { style: { fontWeight: '700', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, track.title),
              h('div', { style: { color: 'var(--muted)', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' } }, track.artist)
            )
          );
        })
      ) : h('p', { style: { color: 'var(--muted)', textAlign: 'center', padding: '40px' } }, 'No tracks found. Try another search.'),
      currentTrack ? h('div', { className: 'music-player-bar', style: { position: 'fixed', bottom: '0', left: '0', width: '100vw', background: 'var(--panel)', borderTop: '1px solid var(--line)', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: '9999', boxShadow: '0 -4px 20px rgba(0,0,0,0.3)' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px', minWidth: '0' } },
          h('img', { src: currentTrack.artwork, style: { width: '48px', height: '48px', borderRadius: '6px', objectFit: 'cover' } }),
          h('div', { style: { minWidth: '0' } },
            h('div', { style: { fontWeight: '700', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, currentTrack.title),
            h('div', { style: { color: 'var(--muted)', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, currentTrack.artist),
            playError ? h('div', { role: 'status', style: { color: '#ff9a9a', fontSize: '11.5px', lineHeight: '1.35', marginTop: '2px' } }, playError) : null
          )
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '16px' } },
          h('button', {
            type: 'button',
            className: 'music-lyrics-toggle' + (lyricsOpen ? ' is-active' : ''),
            onClick: function () { setLyricsOpen(!lyricsOpen); },
            'aria-pressed': lyricsOpen ? 'true' : 'false',
            title: lyricsOpen ? 'Hide lyrics' : 'Show lyrics'
          },
            h('span', { 'aria-hidden': 'true' }, '♬'),
            h('span', null, 'Lyrics')
          ),
          h('button', { type: 'button', onClick: togglePlay, style: { background: 'var(--accent)', color: '#fff', border: 'none', width: '40px', height: '40px', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: '16px', cursor: 'pointer' } }, isPlaying ? '⏸' : '▶')
        )
      ) : null,
      lyricsOpen && currentTrack ? h(LyricsPanel, {
        track: currentTrack,
        data: lyrics,
        offset: lyricOffset,
        playing: isPlaying,
        onClose: function () { setLyricsOpen(false); },
        onRetry: retryLyrics,
        onNudge: nudgeLyrics
      }) : null
    );
  }

  window.AbyssMusic = {
    mount: function () {
      var node = document.getElementById('music-root');
      if (!node) {
        var view = document.getElementById('v-music');
        if (!view) return;
        node = document.createElement('div');
        node.id = 'music-root';
        view.appendChild(node);
      }
      // A closed desktop window takes the old container with it; a root bound
      // to a detached node would render into nothing, so start a fresh one.
      if (root && rootNode !== node) {
        try { root.unmount(); } catch (error) { /* already gone */ }
        root = null;
      }
      if (!root) {
        root = ReactDOM.createRoot(node);
        rootNode = node;
      }
      root.render(h(MusicApp));
    }
  };
})();
