(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null;
  var CATALOG = 'https://v3-cinemeta.strem.io';
  var PLACEHOLDER = 'https://placehold.co/480x720/151923/ffffff?text=No+Poster';
  var PAGE_SIZE = 100, PAGE_COUNT = 5;
  var SOURCE_KEY = 'abyss.movies.source', API_KEY = 'abyss.movies.api';
  var DEFAULT_API = 'https://khan-academy-media.onrender.com';
  /* CineSRC plays through its own embed. Movies API is a self-hosted Bun service
     (x8rr/movies) that scrapes stream URLs and rewrites m3u8 segments. */
  var SOURCES = [{ id: 'cinesrc', label: 'CineSRC' }, { id: 'movies-api', label: 'Movies API' }];
  function readPref(key, fallback) {
    try { return window.localStorage.getItem(key) || fallback; } catch (e) { return fallback; }
  }
  function writePref(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* private mode */ }
  }

  function fetchWithTimeout(url, ms) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, ms || 5000);
    return fetch(url, { signal: controller.signal }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) { var e = new Error('Request failed with status ' + res.status); e.status = res.status; throw e; }
      return res.json();
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function loadHlsScript() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (window.__abyssHlsPromise) return window.__abyssHlsPromise;
    window.__abyssHlsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1';
      s.onload = function () { window.Hls ? resolve(window.Hls) : reject(new Error('hls.js failed to load')); };
      s.onerror = function () { window.__abyssHlsPromise = null; reject(new Error('hls.js failed to load')); };
      document.head.appendChild(s);
    });
    return window.__abyssHlsPromise;
  }

  function MovieApp() {
    var _a = React.useState([]), movies = _a[0], setMovies = _a[1];
    var _b = React.useState('All'), category = _b[0], setCategory = _b[1];
    var _c = React.useState(''), query = _c[0], setQuery = _c[1];
    var _d = React.useState(null), selected = _d[0], setSelected = _d[1];
    var _e = React.useState(false), loading = _e[0], setLoading = _e[1];
    var _f = React.useState(''), error = _f[0], setError = _f[1];
    var _g = React.useState(''), playerId = _g[0], setPlayerId = _g[1];
    var _i = React.useState(false), showIdHelp = _i[0], setShowIdHelp = _i[1];
    var _j = React.useState('Movies'), mediaType = _j[0], setMediaType = _j[1];
    var _k = React.useState({ Movies: [], TV: [], Anime: [] }), catalogues = _k[0], setCatalogues = _k[1];
    var _l = React.useState(0), featuredIndex = _l[0], setFeaturedIndex = _l[1];
    var _m = React.useState(readPref(SOURCE_KEY, 'cinesrc')), source = _m[0], setSource = _m[1];
    var _n = React.useState(readPref(API_KEY, DEFAULT_API)), apiBase = _n[0], setApiBase = _n[1];
    var _o = React.useState(null), stream = _o[0], setStream = _o[1];
    var _p = React.useState(''), streamError = _p[0], setStreamError = _p[1];
    var _q = React.useState(false), streamLoading = _q[0], setStreamLoading = _q[1];
    var playerRef = React.useRef(null);

    function fetchPages(type, searchText) {
      var requests = searchText
        ? [CATALOG + '/catalog/' + type + '/top/search=' + encodeURIComponent(searchText) + '.json']
        : Array.from({ length: PAGE_COUNT }, function (_, i) {
            return CATALOG + '/catalog/' + type + '/top.json?skip=' + (i * PAGE_SIZE);
          });
      return Promise.all(requests.map(function (url) {
        return fetchWithTimeout(url);
      })).then(function (pages) {
        var seen = {};
        var items = [];
        pages.forEach(function (data) { (data.metas || []).forEach(function (m) {
          if (m && m.id && !seen[m.id]) { seen[m.id] = true; items.push(m); }
        }); });
        return items;
      });
    }
    function loadCatalog(searchText) {
      setLoading(true); setError('');
      var types = searchText ? [mediaType === 'Movies' ? 'movie' : 'series'] : ['movie', 'series'];
      Promise.all(types.map(function (type) { return fetchPages(type, searchText); }))
        .then(function (sets) {
          var movieItems = types.indexOf('movie') >= 0 ? sets[types.indexOf('movie')] : catalogues.Movies;
          var tvItems = types.indexOf('series') >= 0 ? sets[types.indexOf('series')] : catalogues.TV;
          var animeItems = tvItems.filter(function (m) {
            var genres = (m.genres || []).join(' ').toLowerCase();
            var country = (m.country || '').toLowerCase();
            return genres.indexOf('animation') >= 0 && (country.indexOf('japan') >= 0 || /anime|japanese animation/i.test((m.name || '') + ' ' + (m.description || '')));
          });
          setCatalogues({ Movies: movieItems, TV: tvItems, Anime: animeItems });
          setMovies(mediaType === 'Movies' ? movieItems : mediaType === 'TV' ? tvItems : animeItems);
          if (!movieItems.length && !tvItems.length) setError('No titles found. Try again later.');
        }).catch(function () { setError('Could not load the catalogue. Please try again.'); })
        .finally(function () { setLoading(false); });
    }
    React.useEffect(function () { loadCatalog(''); }, []);
    React.useEffect(function () {
      var timer = window.setInterval(function () { setFeaturedIndex(function (i) { return i + 1; }); }, 7000);
      return function () { window.clearInterval(timer); };
    }, []);
    var genres = ['All', 'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'War', 'Western'];
    var filtered = movies.filter(function (m) {
      var matchesGenre = category === 'All' || (m.genres || []).some(function (g) { return String(g).toLowerCase() === category.toLowerCase(); });
      var matchesSearch = !query.trim() || title(m).toLowerCase().includes(query.trim().toLowerCase());
      return matchesGenre && matchesSearch;
    });
    var featuredPool = (catalogues[mediaType] && catalogues[mediaType].length ? catalogues[mediaType] : movies).filter(function (m) { return m.background || m.poster; });
    var featured = featuredPool.length ? featuredPool[featuredIndex % featuredPool.length] : movies[0];

    function title(m) { return m.name || 'Untitled'; }
    function poster(m) { return m.poster || m.background || PLACEHOLDER; }
    function chooseCategory(cat) { setCategory(cat); setSelected(null); }
    function submitSearch(e) { e.preventDefault(); setSelected(null); loadCatalog(query.trim()); }
    function openMovie(m) {
      setSelected(m); setPlayerId(''); setShowIdHelp(false);
      fetchWithTimeout(CATALOG + '/meta/' + (mediaType === 'Movies' ? 'movie' : 'series') + '/' + encodeURIComponent(m.id) + '.json')
        .then(function (d) { if (d && d.meta) setSelected(d.meta); }).catch(function () {});
    }
    function play(m) {
      var id = m && (m.tmdb_id || m.moviedb_id || m.tmdbId);
      if (!id && m && m.id && /^\d+$/.test(String(m.id))) id = m.id;
      if (id) { setPlayerId(String(id)); setShowIdHelp(false); return; }
      var lookup = m && m.id ? String(m.id) : '';
      if (!lookup) { setShowIdHelp(true); return; }
      /* Cards only carry an IMDb id. Cinemeta's detail response also has the TMDB id
         the stream sources expect, so resolve that instead of asking the viewer. */
      setShowIdHelp(false); setStreamLoading(true);
      fetchWithTimeout(CATALOG + '/meta/' + (mediaType === 'Movies' ? 'movie' : 'series') + '/' + encodeURIComponent(lookup) + '.json')
        .then(function (d) {
          var meta = d && d.meta;
          var resolved = meta && (meta.moviedb_id || meta.tmdb_id || meta.moviedbId);
          if (!resolved) throw new Error('No playback id');
          setSelected(meta);
          setPlayerId(String(resolved));
        })
        .catch(function () { setShowIdHelp(true); })
        .finally(function () { setStreamLoading(false); });
    }
    function pickSource(next) { setSource(next); writePref(SOURCE_KEY, next); }
    function saveApiBase(value) { setApiBase(value); writePref(API_KEY, value); }
    function loadStream(id) {
      var base = String(apiBase || DEFAULT_API).trim().replace(/\/+$/, '');
      setStream(null); setStreamError(''); setStreamLoading(true);
      /* Render free instances can take 30-60s to wake up, so allow a long wait. */
      fetchWithTimeout(base + '/api/stream/movie/' + encodeURIComponent(id), 60000)
        .then(function (data) {
          var list = Array.isArray(data) ? data : (data && (data.streams || data.sources || data.results)) || [];
          var chosen = null;
          for (var i = 0; i < list.length && !chosen; i += 1) {
            var item = list[i] || {};
            var url = item.url || item.file || item.playlist || item.src || '';
            if (url) chosen = { url: url, type: item.type || '', headers: item.headers || null, providerName: item.providerName || '' };
          }
          if (!chosen) { var empty = new Error('No stream returned'); empty.code = 'empty'; throw empty; }
          setStream(chosen);
        })
        .catch(function (err) {
          if (err && err.name === 'AbortError') {
            setStreamError('The Movies API at ' + base + ' took too long to respond. It may be waking up. Try again.');
          } else if (err && err.code === 'empty') {
            setStreamError('The Movies API at ' + base + ' is running, but it returned no stream for this title.');
          } else {
            setStreamError('Could not start a stream from ' + base + '. Check that the Movies API is running at that address.');
          }
        })
        .finally(function () { setStreamLoading(false); });
    }
    function proxyUrl(base, item) {
      var u = base + '/api/proxy?url=' + encodeURIComponent(item.url);
      if (item.headers) u += '&headers=' + encodeURIComponent(JSON.stringify(item.headers));
      return u;
    }
    React.useEffect(function () {
      var video = playerRef.current;
      if (!stream || !video) return undefined;
      var base = String(apiBase || DEFAULT_API).trim().replace(/\/+$/, '');
      var src = proxyUrl(base, stream);
      var isHls = stream.type === 'hls' || /\.m3u8(\?|$)/i.test(stream.url);
      var hls = null, cancelled = false;
      function attach(Hls) {
        if (cancelled) return;
        hls = new Hls();
        hls.loadSource(src);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, function () { video.play().catch(function () {}); });
      }
      if (!isHls) {
        video.src = src;
        video.play().catch(function () {});
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src;
        video.play().catch(function () {});
      } else {
        loadHlsScript().then(attach).catch(function () {
          if (!cancelled) setStreamError('Could not load the video player for this stream.');
        });
      }
      return function () {
        cancelled = true;
        if (hls) hls.destroy();
        video.removeAttribute('src');
        try { video.load(); } catch (e) { /* not attached */ }
      };
    }, [stream, apiBase]);
    React.useEffect(function () {
      if (playerId && source === 'movies-api') loadStream(playerId);
      if (!playerId) setStream(null);
    }, [playerId, source]);
    function MovieCard(props) {
      var m = props.movie;
      return h('button', { className: 'tm-movie-card', type: 'button', onClick: function () { openMovie(m); }, 'aria-label': 'View ' + title(m) },
        h('span', { className: 'tm-poster-wrap' },
          h('img', { src: poster(m), alt: '', loading: 'lazy', onError: function (e) { e.currentTarget.src = PLACEHOLDER; } }),
          h('span', { className: 'tm-card-play', 'aria-hidden': 'true' }, '▶')),
        h('span', { className: 'tm-card-title' }, title(m)),
        h('span', { className: 'tm-card-meta' }, [m.year, m.imdbRating ? '★ ' + m.imdbRating : ''].filter(Boolean).join(' · '))
      );
    }

    return h('div', { className: 'tm-shell' },
      selected ? h('section', { className: 'tm-detail' },
        h('button', { type: 'button', className: 'tm-back', onClick: function () { setSelected(null); setPlayerId(''); setShowIdHelp(false); } }, '← Back to movies'),
        h('div', { className: 'tm-detail-layout' },
          h('img', { className: 'tm-detail-poster', src: poster(selected), alt: '' }),
          h('div', { className: 'tm-detail-copy' },
            h('span', { className: 'tm-kicker' }, 'MOVIE DETAILS'),
            h('h2', null, title(selected)),
            h('p', { className: 'tm-detail-meta' }, [selected.year, selected.runtime, selected.imdbRating ? '★ ' + selected.imdbRating : ''].filter(Boolean).join(' · ')),
            h('p', null, selected.description || 'Choose this title to start watching.'),
            h('button', { className: 'tm-primary', type: 'button', onClick: function () { play(selected); } }, '▶  Watch now'),
            showIdHelp ? h('div', { className: 'tm-id-help' },
              h('b', null, 'Playback ID unavailable'),
              h('p', null, 'We could not match this title to a playback id automatically. Paste its TMDB movie id (the number in themoviedb.org/movie/<number>) to play it anyway.'),
              h('label', null, 'TMDB movie id (optional)', h('input', { value: playerId, onChange: function (e) { setPlayerId(e.target.value.replace(/[^0-9]/g, '')); }, inputMode: 'numeric', placeholder: 'e.g. 550' })),
              h('button', { type: 'button', className: 'tm-primary', disabled: !playerId, onClick: function () { setShowIdHelp(false); } }, 'Continue')
            ) : null
          )
        ),
        playerId ? h('div', { className: 'tm-player' },
          h('div', { className: 'tm-player-head' },
            h('b', null, 'Now playing'),
            h('div', { className: 'tm-source-tabs', role: 'group', 'aria-label': 'Playback source' },
              SOURCES.map(function (s) {
                return h('button', { key: s.id, type: 'button', className: source === s.id ? 'active' : '', onClick: function () { pickSource(s.id); } }, s.label);
              })),
            h('button', { type: 'button', onClick: function () { setPlayerId(''); setStream(null); } }, 'Close player')),
          source === 'cinesrc'
            ? h('iframe', { sandbox: 'allow-scripts allow-same-origin allow-popups allow-presentation', src: 'https://cinesrc.st/embed/movie/' + encodeURIComponent(playerId), title: 'CineSRC movie player', allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowFullScreen: true, referrerPolicy: 'origin', loading: 'lazy' })
            : h('div', { className: 'tm-api-player' },
                streamLoading
                  ? h('p', { className: 'tm-api-status' }, 'Starting the stream…')
                  : stream
                    ? h('video', { ref: playerRef, controls: true, autoPlay: true, playsInline: true, className: 'tm-api-video' })
                    : h('div', { className: 'tm-api-status' },
                        h('p', null, streamError || 'The Movies API has not returned a stream yet.'),
                        h('label', null, 'Movies API base URL',
                          h('input', { value: apiBase, onChange: function (e) { saveApiBase(e.target.value); }, placeholder: DEFAULT_API, spellCheck: false })),
                        h('button', { type: 'button', className: 'tm-primary', onClick: function () { loadStream(playerId); } }, 'Try again'))
              )
        ) : null
      ) : h(React.Fragment, null,
        h('header', { className: 'tm-toolbar' },
          h('div', null, h('span', { className: 'tm-kicker' }, 'YOUR ENTERTAINMENT HUB'), h('h1', null, 'Movies')),
          h('div', { className: 'tm-toolbar-actions' },
            h('div', { className: 'tm-type-tabs' }, ['Movies', 'TV', 'Anime'].map(function (t) {
              return h('button', { key: t, type: 'button', className: mediaType === t ? 'active' : '', onClick: function () { setMediaType(t); setCategory('All'); setFeaturedIndex(0); setQuery(''); var next = catalogues[t] || []; if (!next.length) { setLoading(true); fetchPages(t === 'Movies' ? 'movie' : 'series', '').then(function (items) { if (t === 'Anime') items = items.filter(function (m) { var g = (m.genres || []).join(' ').toLowerCase(); var c = (m.country || '').toLowerCase(); return g.indexOf('animation') >= 0 && (c.indexOf('japan') >= 0 || /anime|japanese animation/i.test((m.name || '') + ' ' + (m.description || ''))); }); setCatalogues(function (old) { var updated = Object.assign({}, old); updated[t] = items; return updated; }); setMovies(items); }).catch(function () { setError('Could not load this catalogue.'); }).finally(function () { setLoading(false); }); } else setMovies(next); } }, t);
            })),
            h('form', { className: 'tm-search', onSubmit: submitSearch },
              h('span', { 'aria-hidden': 'true' }, '⌕'),
              h('input', { value: query, onChange: function (e) { setQuery(e.target.value); }, placeholder: 'Search movies', 'aria-label': 'Search movies' }),
              h('button', { type: 'submit' }, 'Search')
            )
          )
        ),
        featured ? h('section', { key: featured.id, className: 'tm-featured tm-featured-rotate', style: { backgroundImage: 'linear-gradient(90deg,rgba(5,7,13,.96) 0%,rgba(5,7,13,.76) 44%,rgba(5,7,13,.12) 100%),linear-gradient(0deg,rgba(5,7,13,.45),transparent 55%),url("' + (featured.background || featured.poster || '') + '")' } },
          h('div', { className: 'tm-featured-copy' },
            h('span', { className: 'tm-featured-label' }, 'FEATURED ' + (mediaType === 'TV' ? 'SHOW' : mediaType === 'Anime' ? 'ANIME' : 'MOVIE')),
            h('h2', null, title(featured)),
            h('p', { className: 'tm-featured-meta' }, [featured.imdbRating ? '★ ' + featured.imdbRating : '', featured.year, featured.runtime].filter(Boolean).join('   ·   ')),
            h('p', { className: 'tm-featured-description' }, featured.description || 'Find your next favourite movie in the Abyss collection.'),
            h('div', { className: 'tm-featured-actions' },
              h('button', { className: 'tm-primary', type: 'button', onClick: function () { openMovie(featured); } }, '▶  Play'),
              h('button', { className: 'tm-secondary', type: 'button', onClick: function () { openMovie(featured); } }, 'More info')
            )
          )
        ) : null,
        h('section', { className: 'tm-catalogue' },
          h('div', { className: 'tm-section-head' }, h('div', null, h('span', { className: 'tm-kicker' }, 'BROWSE THE COLLECTION'), h('h2', null, query ? 'Search results' : 'Popular ' + (mediaType === 'TV' ? 'shows' : mediaType === 'Anime' ? 'anime' : 'movies') + ' right now')), h('span', { className: 'tm-count' }, loading ? 'Loading catalogue…' : filtered.length + ' titles')),
          h('div', { className: 'tm-categories', role: 'group', 'aria-label': 'Filter by genre' }, genres.map(function (cat) { return h('button', { key: cat, type: 'button', className: category === cat ? 'active' : '', onClick: function () { chooseCategory(cat); } }, cat); })),
          loading ? h('div', { className: 'tm-loading' }, h('span', null), 'Loading a bigger collection…') :
            error && !movies.length ? h('div', { className: 'tm-empty' }, h('b', null, 'Catalogue unavailable'), h('p', null, error), h('button', { type: 'button', onClick: function () { loadCatalog(''); } }, 'Try again')) :
            filtered.length ? h('div', { className: 'tm-grid' }, filtered.map(function (m) { return h(MovieCard, { key: m.id, movie: m }); })) :
            h('div', { className: 'tm-empty' }, h('b', null, 'No titles in this filter'), h('p', null, 'Try another genre or clear your search.'))
        )
      ),
      h('p', { className: 'tm-footnote' }, 'Movie information is provided by Cinemeta. Playback comes from CineSRC or your own Movies API, if one is configured. Catalogue size depends on the titles available from the metadata provider.')
    );
  }
  window.AbyssMovies = {
    mount: function () {
      var node = document.getElementById('movies-root');
      if (!node) return;
      if (!root) root = ReactDOM.createRoot(node);
      root.render(h(MovieApp));
    }
  };
})();