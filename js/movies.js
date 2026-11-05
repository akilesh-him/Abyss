(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null;
  var CATALOG = 'https://v3-cinemeta.strem.io';
  var PLACEHOLDER = 'https://placehold.co/480x720/151923/ffffff?text=No+Poster';

  function MovieApp() {
    var _a = React.useState([]), movies = _a[0], setMovies = _a[1];
    var _b = React.useState([]), trending = _b[0], setTrending = _b[1];
    var _c = React.useState(''), query = _c[0], setQuery = _c[1];
    var _d = React.useState('Popular'), category = _d[0], setCategory = _d[1];
    var _e = React.useState(null), selected = _e[0], setSelected = _e[1];
    var _f = React.useState(false), loading = _f[0], setLoading = _f[1];
    var _g = React.useState(''), error = _g[0], setError = _g[1];
    var _i = React.useState(''), playerId = _i[0], setPlayerId = _i[1];
    var _j = React.useState(false), showIdHelp = _j[0], setShowIdHelp = _j[1];
    var categories = ['Popular', 'Action', 'Comedy', 'Drama', 'Sci-Fi', 'Animation', 'Horror', 'Documentary'];
    function getCatalog(cat, search) {
      var path = search
        ? '/catalog/movie/top/search=' + encodeURIComponent(search) + '.json'
        : '/catalog/movie/top.json';
      setLoading(true); setError('');
      fetch(CATALOG + path).then(function (r) { if (!r.ok) throw new Error('Catalog request failed'); return r.json(); })
        .then(function (data) {
          var items = data.metas || [];
          if (!search && cat !== 'Popular') items = items.filter(function (m) { return (m.genres || []).some(function (g) { return String(g).toLowerCase() === cat.toLowerCase(); }); });
          setMovies(items);
          if (!search && cat === 'Popular') setTrending(items.slice(0, 12));
          if (!items.length) setError('No titles found. Try another search.');
        }).catch(function () { setMovies([]); setError('Could not load movies right now. Please try again.'); })
        .finally(function () { setLoading(false); });
    }
    React.useEffect(function () { getCatalog('Popular', ''); }, []);
    function chooseCategory(cat) { setCategory(cat); setQuery(''); setSelected(null); getCatalog(cat, ''); }
    function search(e) { e.preventDefault(); setSelected(null); getCatalog(category, query.trim()); }
    function poster(m) { return m.poster || m.background || PLACEHOLDER; }
    function title(m) { return m.name || 'Untitled'; }
    function openMovie(m) {
      setSelected(m); setPlayerId('');
      fetch(CATALOG + '/meta/movie/' + encodeURIComponent(m.id) + '.json')
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.meta) setSelected(d.meta); })
        .catch(function () {});
    }
    function play(m) {
      var id = m && (m.tmdb_id || m.moviedb_id || m.tmdbId);
      if (!id && m && m.id && /^\d+$/.test(String(m.id))) id = m.id;
      if (id) { setPlayerId(String(id)); setShowIdHelp(false); }
      else { setShowIdHelp(true); }
    }
    function MovieCard(props) {
      var m = props.movie;
      return h('button', { className: 'tm-movie-card', type: 'button', onClick: function () { openMovie(m); }, 'aria-label': 'View ' + title(m) },
        h('span', { className: 'tm-poster-wrap' }, h('img', { src: poster(m), alt: '', loading: 'lazy', onError: function (e) { e.currentTarget.src = PLACEHOLDER; } }),
          h('span', { className: 'tm-card-play', 'aria-hidden': 'true' }, '▶')),
        h('span', { className: 'tm-card-title' }, title(m)),
        h('span', { className: 'tm-card-meta' }, [m.year, m.imdbRating ? '★ ' + m.imdbRating : ''].filter(Boolean).join(' · '))
      );
    }
    return h('div', { className: 'tm-shell' },
      h('section', { className: 'tm-hero' },
        h('div', { className: 'tm-hero-copy' },
          h('span', { className: 'tm-kicker' }, 'YOUR NEXT MOVIE NIGHT'),
          h('h1', null, 'Movies, made simple.'),
          h('p', null, 'Find something great to watch. Browse the collection, pick a title, and press play.'),
          h('form', { className: 'tm-search', onSubmit: search },
            h('span', { 'aria-hidden': 'true' }, '⌕'),
            h('input', { value: query, onChange: function (e) { setQuery(e.target.value); }, placeholder: 'Search movies…', 'aria-label': 'Search movies' }),
            h('button', { type: 'submit' }, 'Search')
          )
        ),
        h('div', { className: 'tm-hero-art', 'aria-hidden': 'true' }, h('span', null, '✦'), h('i', null), h('b', null, 'TARDIGRADE'))
      ),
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
              h('p', null, 'CineSRC requires a TMDB movie ID. This catalogue entry did not include one. Enter its TMDB ID below, or choose another title.'),
              h('label', null, 'TMDB movie ID', h('input', { value: playerId, onChange: function (e) { setPlayerId(e.target.value.replace(/[^0-9]/g, '')); }, inputMode: 'numeric', placeholder: 'e.g. 550' })),
              h('button', { type: 'button', className: 'tm-primary', disabled: !playerId, onClick: function () { setShowIdHelp(false); } }, 'Continue')
            ) : null
          )
        ),
        playerId ? h('div', { className: 'tm-player' },
          h('div', { className: 'tm-player-head' }, h('b', null, 'Now playing'), h('button', { type: 'button', onClick: function () { setPlayerId(''); } }, 'Close player')),
          h('iframe', { src: 'https://cinesrc.st/embed/movie/' + encodeURIComponent(playerId), title: 'CineSRC movie player', allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowFullScreen: true, referrerPolicy: 'origin', loading: 'lazy' })
        ) : null
      ) : h(React.Fragment, null,
        h('div', { className: 'tm-section-head' }, h('div', null, h('span', { className: 'tm-kicker' }, 'EXPLORE'), h('h2', null, query ? 'Search results' : category + ' movies')), h('span', { className: 'tm-count' }, loading ? 'Loading…' : movies.length + ' titles')),
        h('div', { className: 'tm-categories', role: 'group', 'aria-label': 'Movie categories' }, categories.map(function (cat) { return h('button', { key: cat, type: 'button', className: category === cat ? 'active' : '', onClick: function () { chooseCategory(cat); } }, cat); })),
        loading ? h('div', { className: 'tm-loading' }, h('span', null), 'Finding movies…') :
          error ? h('div', { className: 'tm-empty' }, h('b', null, 'Nothing to show yet'), h('p', null, error), h('button', { type: 'button', onClick: function () { getCatalog(category, query); } }, 'Try again')) :
          h('div', { className: 'tm-grid' }, movies.map(function (m) { return h(MovieCard, { key: m.id, movie: m }); }))
      ),
      h('p', { className: 'tm-footnote' }, 'Movie information is provided by Cinemeta. Playback is provided by CineSRC. Availability and viewing rights may vary by title and location.')
    );
  }
  window.TardigradeMovies = {
    mount: function () {
      var node = document.getElementById('movies-root');
      if (!node) return;
      if (!root) root = ReactDOM.createRoot(node);
      root.render(h(MovieApp));
    }
  };
})();