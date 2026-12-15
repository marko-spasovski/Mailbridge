// Entry router for controlled (?m=1 or ?m=2) or randomized (/start.html) A/B assignment.
// Never displays any group or variant label in the user interface.
(() => {
  const MODE_KEY = 'mb_mode';
  const params = new URLSearchParams(location.search);
  let mode = params.get('m');

  if (mode !== '1' && mode !== '2') {
    try {
      const existing = sessionStorage.getItem(MODE_KEY);
      if (existing === '1' || existing === '2') {
        mode = existing;
      } else {
        const bytes = new Uint8Array(1);
        crypto.getRandomValues(bytes);
        mode = (bytes[0] ?? 0) % 2 === 0 ? '1' : '2';
      }
    } catch {
      mode = Math.random() < 0.5 ? '1' : '2';
    }
  }

  try {
    sessionStorage.setItem(MODE_KEY, mode);
  } catch {
    /* Session storage unavailable; query parameter still carries the mode. */
  }

  const variant = mode === '2' ? 'B' : 'A';
  window.Analytics?.setTag('ab_variant', variant);
  window.Analytics?.track(mode === '2' ? 'ab_assign_b' : 'ab_assign_a');

  fetch('/auth/me', { cache: 'no-store' })
    .then(response => {
      if (response.ok) location.replace(mode === '2' ? 'app-b.html' : 'app.html');
      else location.replace(`index.html?m=${mode}`);
    })
    .catch(() => {
      location.replace(`index.html?m=${mode}`);
    });
})();
