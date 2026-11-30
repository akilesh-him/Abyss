(() => {
  const count = document.getElementById('home-online-count');
  const indicator = document.getElementById('home-online');
  const client = window.UBG_SUPABASE;
  if (!count || !indicator || !client) {
    if (count && indicator) {
      count.textContent = 'Live count unavailable';
      indicator.classList.add('unavailable');
    }
    return;
  }

  const presenceKey = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const channel = client.channel('abyss-home-online', {
    config: { presence: { key: presenceKey } },
  });

  // A socket that never subscribes would otherwise leave the placeholder on
  // screen forever, so give up after a few seconds and say so.
  let watchdog;

  const renderCount = () => {
    clearTimeout(watchdog);
    const presence = channel.presenceState();
    const total = Object.values(presence).reduce(
      (sum, entries) => sum + (Array.isArray(entries) ? entries.length : 0),
      0,
    );
    count.textContent = `${total.toLocaleString()} ${total === 1 ? 'person' : 'people'} on Abyss`;
    indicator.classList.remove('unavailable');
  };

  channel.on('presence', { event: 'sync' }, renderCount);
  watchdog = setTimeout(() => {
    if (count.textContent.indexOf('Connecting') === 0) {
      count.textContent = 'Live count unavailable';
      indicator.classList.add('unavailable');
    }
  }, 5000);
  channel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      try {
        const result = await channel.track({ online: true });
        if (result !== 'ok') throw new Error(`Presence tracking returned ${result}.`);
        renderCount();
      } catch (error) {
        console.error('Homepage online presence could not be tracked:', error);
        count.textContent = 'Live count unavailable';
        indicator.classList.add('unavailable');
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      console.error(`Homepage online presence channel status: ${status}`);
      count.textContent = 'Live count unavailable';
      indicator.classList.add('unavailable');
    }
  });
})();
