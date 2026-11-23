/* Abyss Music Hub powered by MusicAPI integration */
(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null;

  function MusicApp() {
    var _a = React.useState([]), tracks = _a[0], setTracks = _a[1];
    var _b = React.useState(''), query = _b[0], setQuery = _b[1];
    var _c = React.useState(null), currentTrack = _c[0], setCurrentTrack = _c[1];
    var _d = React.useState(false), isPlaying = _d[0], setIsPlaying = _d[1];
    var _e = React.useState(false), loading = _e[0], setLoading = _e[1];
    var audioRef = React.useRef(null);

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

    /* A tiny control surface for the desktop dashboard, which lives outside
       this React tree. It stays in sync because the effect re-runs whenever
       the track or the play state changes. */
    React.useEffect(function () {
      window.AbyssMusicPlayer = {
        toggle: togglePlay,
        current: function () { return currentTrack; },
        playing: function () { return isPlaying; },
        play: function (track) { if (track) playTrack(track); else togglePlay(); },
        stop: function () {
          if (audioRef.current) audioRef.current.pause();
          setIsPlaying(false);
        }
      };
    }, [currentTrack, isPlaying]);

    React.useEffect(function () {
      var session = navigator.mediaSession;
      if (!session || !session.setActionHandler) return;
      try {
        session.setActionHandler('play', function () { setIsPlaying(true); if (audioRef.current) audioRef.current.play().catch(function () {}); });
        session.setActionHandler('pause', function () { if (audioRef.current) audioRef.current.pause(); setIsPlaying(false); });
      } catch (error) { /* Unsupported action names are fine. */ }
    }, []);

    function handleSearch(e) {
      e.preventDefault();
      searchMusic(query.trim());
    }

    /* Publishing the current track through the Media Session API is what lets
       the desktop bar/dashboard show "now playing" and control playback. The
       artwork is re-declared at a few sizes so the OS picker has a sensible
       image instead of one tiny thumbnail. */
    function publishMediaSession(track, playing) {
      var session = navigator.mediaSession;
      if (!session) return;
      try {
        if (typeof window.MediaMetadata === 'function') {
          session.metadata = new window.MediaMetadata({
            title: track.title || 'Unknown track',
            artist: track.artist || '',
            album: track.album || '',
            artwork: track.artwork ? [
              { src: track.artwork, sizes: '400x400', type: 'image/jpeg' }
            ] : []
          });
        }
        session.playbackState = playing ? 'playing' : 'paused';
      } catch (error) {
        /* Older browsers expose a partial Media Session; ignore it. */
      }
    }

    function playTrack(track) {
      setCurrentTrack(track);
      setIsPlaying(true);
      if (audioRef.current) {
        audioRef.current.src = track.previewUrl;
        audioRef.current.play().catch(function () { setIsPlaying(false); });
      }
      publishMediaSession(track, true);
    }

    function togglePlay() {
      if (!audioRef.current || !currentTrack) return;
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.play().catch(function () {});
        setIsPlaying(true);
      }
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
            h('div', { style: { color: 'var(--muted)', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, currentTrack.artist)
          )
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '16px' } },
          h('button', { type: 'button', onClick: togglePlay, style: { background: 'var(--accent)', color: '#fff', border: 'none', width: '40px', height: '40px', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: '16px', cursor: 'pointer' } }, isPlaying ? '⏸' : '▶'),
          h('audio', {
            ref: audioRef,
            onEnded: function () { setIsPlaying(false); publishMediaSession(currentTrack, false); },
            onPlay: function () { setIsPlaying(true); publishMediaSession(currentTrack, true); },
            onPause: function () { setIsPlaying(false); publishMediaSession(currentTrack, false); }
          })
        )
      ) : null
    );
  }

  window.AbyssMusic = {
    mount: function () {
      var node = document.getElementById('music-root');
      if (!node) return;
      if (!root) root = ReactDOM.createRoot(node);
      root.render(h(MusicApp));
    }
  };
})();
