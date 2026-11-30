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

  function MusicApp() {
    var _a = React.useState([]), tracks = _a[0], setTracks = _a[1];
    var _b = React.useState(''), query = _b[0], setQuery = _b[1];
    var _c = React.useState(nowPlaying), currentTrack = _c[0], setCurrentTrack = _c[1];
    var _d = React.useState(!audio.paused && !audio.ended), isPlaying = _d[0], setIsPlaying = _d[1];
    var _e = React.useState(false), loading = _e[0], setLoading = _e[1];
    var _f = React.useState(playbackError), playError = _f[0], setPlayError = _f[1];

    function searchMusic(q) {
      setLoading(true);
      var searchTerm = q || 'trending hits';
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 5000);
      // Fetch from public audio/music API endpoints or iTunes / Jamendo API as MusicAPI backend source
      fetch('https://itunes.apple.com/search?term=' + encodeURIComponent(searchTerm) + '&media=music&limit=30', { signal: controller.signal })
        .then(function (r) { clearTimeout(timer); return r.json(); })
        .then(function (data) {
          var items = (data.results || []).map(function (item) {
            return {
              id: item.trackId,
              title: item.trackName,
              artist: item.artistName,
              album: item.collectionName,
              artwork: item.artworkUrl100 ? item.artworkUrl100.replace('100x100', '400x400') : '',
              previewUrl: item.previewUrl
            };
          }).filter(function (t) { return t.previewUrl; });
          setTracks(items);
        })
        .catch(function () { setTracks([]); })
        .finally(function () { setLoading(false); });
    }

    React.useEffect(function () { searchMusic(''); }, []);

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
      searchMusic(query.trim());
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
          h('button', { type: 'button', onClick: togglePlay, style: { background: 'var(--accent)', color: '#fff', border: 'none', width: '40px', height: '40px', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: '16px', cursor: 'pointer' } }, isPlaying ? '⏸' : '▶')
        )
      ) : null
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
