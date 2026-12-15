// Microsoft Clarity (usage analytics and A/B testing for the UX course).
// Kept in its own file because the CSP blocks inline scripts; *.clarity.ms is allowlisted in CSP.
(() => {
  // Separate 1ka SUS questionnaires for Variant A (original) and Variant B (alternative).
  // Replace with your two live 1ka short URLs after creating the surveys in 1ka.
  const SUS_URLS = {
    A: 'https://1ka.arnes.si/a/10ff8b72',
    B: 'https://1ka.arnes.si/a/4bc742d0',
  };

  const MODE_KEY = 'mb_mode';
  const path = location.pathname;
  const params = new URLSearchParams(location.search);
  const queryMode = params.get('m');

  /** @type {'A' | 'B'} */
  let variant = 'A';
  try {
    if (path.endsWith('-b.html')) {
      variant = 'B';
      sessionStorage.setItem(MODE_KEY, '2');
    } else if (path.endsWith('/app.html') || path.endsWith('/settings.html')) {
      variant = 'A';
      sessionStorage.setItem(MODE_KEY, '1');
    } else if (queryMode === '2') {
      variant = 'B';
      sessionStorage.setItem(MODE_KEY, '2');
    } else if (queryMode === '1') {
      variant = 'A';
      sessionStorage.setItem(MODE_KEY, '1');
    } else if (sessionStorage.getItem(MODE_KEY) === '2') {
      variant = 'B';
    }
  } catch {
    variant = path.endsWith('-b.html') || queryMode === '2' ? 'B' : 'A';
  }

  const pageId = path.endsWith('app-b.html')
    ? 'mail_b'
    : path.endsWith('app.html')
      ? 'mail_a'
      : path.endsWith('settings-b.html')
        ? 'settings_b'
        : path.endsWith('settings.html')
          ? 'settings_a'
          : path.endsWith('start.html')
            ? 'ab_router'
            : 'auth';

  /** @type {Array<{ type: 'tag' | 'event', name: string, value?: string, at: number }>} */
  const events = [];
  /** @type {any} */
  const win = window;
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  // Not on local addresses: development and browser tests must not send sessions to Clarity
  // (and Firefox rejects Clarity's cookies on 127.0.0.1, which the tests count as errors).
  if (!isLocal) {
    const projectId = 'zb5jhevix7';
    if (!win.clarity) {
      // Calls made before the Clarity script arrives are queued and replayed once it loads.
      win.clarity = (...args) => {
        win.clarity.q = win.clarity.q || [];
        win.clarity.q.push(args);
      };
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${projectId}`;
    const first = document.getElementsByTagName('script')[0];
    if (first?.parentNode) first.parentNode.insertBefore(script, first);
    else document.head.append(script);
  }

  /**
   * @param {string} key
   * @param {string} value
   */
  function setTag(key, value) {
    events.push({ type: 'tag', name: key, value, at: Date.now() });
    if (typeof win.clarity === 'function') win.clarity('set', key, value);
  }

  /**
   * @param {string} eventName
   */
  function track(eventName) {
    events.push({ type: 'event', name: eventName, at: Date.now() });
    if (typeof win.clarity === 'function') win.clarity('event', eventName);
  }

  // Segment every Clarity session and heatmap by A/B variant and page.
  setTag('ab_variant', variant);
  setTag('ab_page', pageId);
  track(`page_view_${pageId}`);

  window.Analytics = {
    variant,
    pageId,
    events,
    isVariantB: () => variant === 'B',
    appHref: () => (variant === 'B' ? 'app-b.html' : 'app.html'),
    settingsHref: () => (variant === 'B' ? 'settings-b.html' : 'settings.html'),
    susUrl: () => SUS_URLS[variant],
    track,
    setTag,
  };
})();
