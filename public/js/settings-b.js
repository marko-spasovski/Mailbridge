// Alternative settings page (Variant B): replaces the long-scroll stacked 5-card layout and sidebar anchors
// with breadcrumbs and a horizontal tab bar that reveals one focused settings section at a time.
(() => {
  const { icon, api, json, avatar, toast, whoAmI, paintProfile, displayName, providerName } = window.App;
  const track = name => window.Analytics?.track(name);
  window.App.mountAppbar();

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  /** @type {Array<[string, string, string]>} */
  const sections = [
    ['profile', 'user', 'Profile'],
    ['accounts', 'layers', 'Mail accounts'],
    ['security', 'lock', 'Password'],
    ['activity', 'eye', 'Recent activity'],
    ['appearance', 'palette', 'Appearance'],
  ];
  const root = /** @type {HTMLElement} */ (document.querySelector('#settings'));
  let user;

  async function busy(button, work) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      return await work();
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }

  function card(id, title, description) {
    const section = el('section', 'card');
    section.id = `panel-${id}`;
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', `tab-${id}`);
    const head = el('div', 'card__head');
    const h = el('h2', null, title);
    h.id = `${id}-title`;
    head.append(h);
    if (description) head.append(el('p', 'muted', description));
    section.append(head);
    const body = el('div', 'card__body stack');
    section.append(body);
    return { section, body };
  }
  function field(label, inputNode, help) {
    const wrap = el('div', 'field');
    const l = /** @type {HTMLLabelElement} */ (el('label', 'label', label));
    inputNode.id ||= `f-${Math.random().toString(36).slice(2)}`;
    l.htmlFor = inputNode.id;
    wrap.append(l, inputNode);
    if (help) wrap.append(el('p', 'help', help));
    return wrap;
  }
  const input = (type, name, attrs = {}) => {
    const i = /** @type {HTMLInputElement} */ (el('input', 'input'));
    i.type = type;
    i.name = name;
    Object.assign(i, attrs);
    return i;
  };

  // ---------- Profile ----------
  function resize(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('That file could not be read.'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const size = 256;
          const side = Math.min(img.width, img.height);
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.onerror = () => reject(new Error('That file is not a picture we can read.'));
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  function profileCard() {
    const { section, body } = card('profile', 'Profile', 'Your name and photo appear in the app bar.');
    const row = el('div', 'profile-photo');
    const preview = el('div');
    const actions = el('div', 'row');
    const file = input('file', 'photo', { accept: 'image/png,image/jpeg,image/webp' });
    file.hidden = true;
    const upload = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--primary', 'Upload photo'));
    upload.type = 'button';
    const remove = /** @type {HTMLButtonElement} */ (el('button', 'btn', 'Remove'));
    remove.type = 'button';
    const paint = () => {
      preview.replaceChildren(avatar({ name: displayName(user), key: user.email, url: user.avatarUrl, size: 'xl' }));
      remove.hidden = !user.avatarUrl;
      paintProfile(user);
    };
    upload.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const chosen = file.files[0];
      file.value = '';
      if (!chosen) return;
      busy(upload, async () => {
        const image = await resize(chosen);
        const result = await api('/users/me/avatar', json('PUT', { image }));
        user.avatarUrl = result.avatarUrl ?? `/users/me/avatar?v=${Date.now()}`;
        paint();
        track('avatar_upload');
        toast('Photo updated.', 'success');
      });
    });
    remove.addEventListener('click', () =>
      busy(remove, async () => {
        await api('/users/me/avatar', json('DELETE'));
        user.avatarUrl = null;
        paint();
        track('avatar_remove');
        toast('Photo removed.', 'success');
      }),
    );
    actions.append(upload, remove, file);
    const side = el('div', 'stack');
    side.append(actions, el('p', 'help', 'PNG, JPEG or WebP. It is cropped to a square.'));
    row.append(preview, side);

    const form = /** @type {HTMLFormElement} */ (el('form', 'stack'));
    form.noValidate = true;
    const name = input('text', 'displayName', { value: user.displayName ?? '', maxLength: 80, autocomplete: 'name' });
    const email = input('email', 'email', { value: user.email, disabled: true });
    const save = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--primary', 'Save'));
    save.type = 'submit';
    const foot = el('div', 'row');
    foot.append(save);
    form.append(field('Display name', name), field('Email', email), foot);
    form.addEventListener('submit', event => {
      event.preventDefault();
      busy(save, async () => {
        const result = await api('/users/me', json('PATCH', { displayName: name.value.trim() }));
        user = { ...user, ...(result.user ?? { displayName: name.value.trim() }) };
        paint();
        track('profile_save');
        toast('Profile saved.', 'success');
      });
    });
    body.append(row, form);
    paint();
    return section;
  }

  // ---------- Accounts ----------
  function accountsCard() {
    const { section, body } = card('accounts', 'Mail accounts', 'Every account you connect shows up in All mail and as its own mailbox.');
    const list = el('div');
    const connect = el('div', 'connect-buttons');
    body.append(list, connect);
    async function load() {
      const data = await api('/accounts');
      list.replaceChildren();
      if (!data.accounts.length) list.append(el('p', 'muted', 'No accounts yet. Connect one below.'));
      for (const item of data.accounts) {
        const row = el('div', 'account-row');
        row.dataset.color = item.color;
        const dot = el('span', 'dot');
        const info = el('div', 'account-row__info');
        info.append(
          el('strong', 'truncate', item.email),
          el(
            'small',
            null,
            `${providerName(item.provider)}${item.isDemo ? ' · demo' : ''}${item.needsReconnect ? ' · sign-in expired' : item.lastError ? ` · ${item.lastError}` : ''} · ${item.total ?? 0} messages`,
          ),
        );
        row.append(dot, info);
        if (item.needsReconnect) {
          const r = /** @type {HTMLAnchorElement} */ (el('a', 'btn', 'Reconnect'));
          r.href = `/accounts/connect/${item.provider}`;
          row.append(r);
        } else if (!item.isDemo) {
          const s = /** @type {HTMLButtonElement} */ (el('button', 'btn', 'Sync now'));
          s.type = 'button';
          s.addEventListener('click', () =>
            busy(s, async () => {
              await api(`/accounts/${item.id}/sync`, json('POST'));
              track('account_sync');
              toast('Synced.', 'success');
              await load();
            }),
          );
          row.append(s);
        }
        const del = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--danger', 'Remove'));
        del.type = 'button';
        del.addEventListener('click', () => {
          if (
            !confirm(
              `Remove ${item.email}? Its cached mail is deleted from here. Your mailbox at ${providerName(item.provider)} is not touched.`,
            )
          )
            return;
          busy(del, async () => {
            await api(`/accounts/${item.id}`, json('DELETE'));
            track('account_remove');
            toast('Account removed.', 'success');
            await load();
          });
        });
        row.append(del);
        list.append(row);
      }
      connect.replaceChildren();
      for (const provider of ['outlook', 'gmail'].filter(item => item in data.providers)) {
        const ok = data.providers[provider];
        const node = /** @type {HTMLAnchorElement & HTMLButtonElement} */ (
          el(ok ? 'a' : 'button', 'btn', ok ? `Add ${providerName(provider)}` : `${providerName(provider)} not set up`)
        );
        if (ok) {
          node.href = `/accounts/connect/${provider}`;
          node.addEventListener('click', () => track(`account_connect_${provider}`));
        } else {
          node.type = 'button';
          node.disabled = true;
        }
        connect.append(node);
      }
    }
    load().catch(error => toast(error.message, 'error'));
    return section;
  }

  // ---------- Password ----------
  function securityCard() {
    const { section, body } = card('security', 'Password', 'Changing it signs you out everywhere.');
    const form = /** @type {HTMLFormElement} */ (el('form', 'stack'));
    form.noValidate = true;
    const current = input('password', 'current', { autocomplete: 'current-password', maxLength: 1024 });
    const next = input('password', 'next', { autocomplete: 'new-password', maxLength: 1024 });
    const confirmInput = input('password', 'confirm', { autocomplete: 'new-password', maxLength: 1024 });
    const save = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--primary', 'Change password'));
    save.type = 'submit';
    form.append(
      field('Current password', current),
      field('New password', next, 'At least 12 characters.'),
      field('Confirm new password', confirmInput),
      save,
    );
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (next.value.length < 12) return toast('Use a password of at least 12 characters.', 'error');
      if (next.value !== confirmInput.value) return toast('The two passwords do not match.', 'error');
      busy(save, async () => {
        await api('/auth/password', json('POST', { currentPassword: current.value, newPassword: next.value }));
        track('password_change');
        location.assign('index.html?m=2');
      });
    });
    body.append(form);
    return section;
  }

  // ---------- Recent activity ----------
  function describe(item) {
    const d = item.detail ?? {};
    const ok = item.outcome === 'success';
    const mailbox = d.email || (d.provider ? providerName(d.provider) : 'a mailbox');
    switch (item.event) {
      case 'sign-in':
        return ok ? 'Signed in' : 'Failed sign-in attempt';
      case 'sign-out':
        return 'Signed out';
      case 'register':
        return 'Account created';
      case 'password-change':
        return ok ? 'Password changed' : 'Password change refused: wrong current password';
      case 'password-reset-request':
        return 'Password reset link requested';
      case 'password-reset':
        return 'Password reset with an emailed link';
      case 'account-connect':
        return ok ? `${d.renewed ? 'Reconnected' : 'Connected'} ${mailbox}` : `Could not connect ${mailbox}`;
      case 'account-remove':
        return `Removed ${mailbox}`;
      case 'mail-send':
        return ok
          ? ({ reply: 'Replied to a message', forward: 'Forwarded a message' }[d.action] ?? 'Sent a message')
          : 'A message could not be sent';
      case 'mail-export':
        return 'Downloaded a message';
      case 'attachment-download':
        return 'Downloaded an attachment';
      case 'request-refused':
        return d.status === 429 ? 'Too many attempts: temporarily blocked' : 'Blocked a request from another site';
      default:
        return item.event;
    }
  }
  function device(userAgent) {
    const browser = [
      ['Edg/', 'Edge'],
      ['Firefox/', 'Firefox'],
      ['Chrome/', 'Chrome'],
      ['Safari/', 'Safari'],
    ].find(([mark]) => userAgent.includes(mark))?.[1];
    const system = [
      ['Windows', 'Windows'],
      ['Android', 'Android'],
      ['iPhone', 'iOS'],
      ['iPad', 'iOS'],
      ['Mac OS X', 'macOS'],
      ['Linux', 'Linux'],
    ].find(([mark]) => userAgent.includes(mark))?.[1];
    return [browser, system].filter(Boolean).join(' on ') || 'Unknown device';
  }
  function activityCard() {
    const { section, body } = card(
      'activity',
      'Recent activity',
      'Sign-ins and changes on your account from the last 90 days. If something here was not you, change your password.',
    );
    const list = el('div');
    list.id = 'activity-list';
    body.append(list);
    api('/auth/activity')
      .then(data => {
        if (!data.events.length) {
          list.append(el('p', 'muted', 'Nothing yet.'));
          return;
        }
        for (const item of data.events) {
          const row = el('div', 'account-row');
          row.dataset.color = item.outcome === 'success' ? 'green' : 'red';
          const info = el('div', 'account-row__info');
          info.append(
            el('strong', 'truncate', describe(item)),
            el('small', null, `${new Date(item.occurredAt).toLocaleString()} · ${device(item.userAgent)}${item.ip ? ` · ${item.ip}` : ''}`),
          );
          row.append(el('span', 'dot'), info);
          list.append(row);
        }
      })
      .catch(error => toast(error.message, 'error'));
    return section;
  }

  // ---------- Appearance ----------
  function appearanceCard() {
    const { section, body } = card('appearance', 'Appearance', 'Choose how Mailbridge looks on this device.');
    const group = el('div', 'tabs');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Theme');
    const paint = () => {
      for (const t of /** @type {NodeListOf<HTMLElement>} */ (group.querySelectorAll('.tab')))
        t.setAttribute('aria-pressed', String(t.dataset.themeSet === window.Theme.get()));
    };
    for (const [value, label] of [
      ['light', 'Light'],
      ['dark', 'Dark'],
    ]) {
      const b = /** @type {HTMLButtonElement} */ (el('button', 'tab', label));
      b.type = 'button';
      b.dataset.themeSet = value;
      b.addEventListener('click', () => track(`theme_change_${value}`));
      group.append(b);
    }
    group.addEventListener('click', () => setTimeout(paint, 0));
    paint();
    body.append(group);
    return section;
  }

  // ---------- Page ----------
  async function start() {
    try {
      user = await whoAmI();
    } catch (error) {
      toast(error.message, 'error');
      return;
    }
    user = { ...user };
    const builders = {
      profile: profileCard,
      accounts: accountsCard,
      security: securityCard,
      activity: activityCard,
      appearance: appearanceCard,
    };

    const shell = el('div', 'settings-b__shell');

    const crumbs = el('nav', 'breadcrumbs');
    crumbs.setAttribute('aria-label', 'Breadcrumb');
    const backLink = /** @type {HTMLAnchorElement} */ (el('a', 'breadcrumbs__link', 'Mail'));
    backLink.href = 'app-b.html';
    backLink.addEventListener('click', () => track('settings_back_to_mail'));
    const currentCrumb = el('span', 'breadcrumbs__current', 'Profile');
    crumbs.append(
      backLink,
      el('span', 'breadcrumbs__sep', '/'),
      el('span', '', 'Settings'),
      el('span', 'breadcrumbs__sep', '/'),
      currentCrumb,
    );

    const head = el('div', 'settings-b__head');
    head.append(el('h1', 'settings__title', 'Settings'));
    const backBtn = /** @type {HTMLAnchorElement} */ (el('a', 'btn', 'Back to mail'));
    backBtn.href = 'app-b.html';
    backBtn.insertAdjacentHTML('afterbegin', icon('mail'));
    backBtn.addEventListener('click', () => track('settings_back_to_mail'));
    head.append(backBtn);

    const tablist = el('div', 'settings-b__tablist');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', 'Settings sections');

    const panelsHolder = el('div');
    /** @type {Map<string, { tab: HTMLButtonElement, panel: HTMLElement, label: string }>} */
    const registry = new Map();

    for (const [id, iconName, label] of sections) {
      const tab = /** @type {HTMLButtonElement} */ (el('button', 'settings-b__tab'));
      tab.type = 'button';
      tab.id = `tab-${id}`;
      tab.dataset.tab = id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', `panel-${id}`);
      tab.setAttribute('aria-selected', 'false');
      tab.tabIndex = -1;
      tab.innerHTML = icon(iconName, 'icon--sm');
      tab.append(el('span', '', label));
      tab.addEventListener('click', () => activate(id, true));
      tablist.append(tab);

      const panel = builders[id]();
      panel.hidden = true;
      panelsHolder.append(panel);
      registry.set(id, { tab, panel, label });
    }

    function activate(id, updateHash = false) {
      const chosenId = registry.has(id) ? id : 'profile';
      for (const [key, entry] of registry) {
        const active = key === chosenId;
        entry.tab.setAttribute('aria-selected', String(active));
        entry.tab.tabIndex = active ? 0 : -1;
        entry.panel.hidden = !active;
        if (active) currentCrumb.textContent = entry.label;
      }
      if (updateHash) {
        track(`settings_tab_${chosenId}`);
        history.replaceState(null, '', `#${chosenId}`);
      }
    }

    tablist.addEventListener('keydown', event => {
      const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      const ids = sections.map(([id]) => id);
      const current = ids.findIndex(id => registry.get(id)?.tab === document.activeElement);
      if (current < 0) return;
      event.preventDefault();
      const nextIndex =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? ids.length - 1
            : (current + (event.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
      const nextId = ids[nextIndex];
      activate(nextId, true);
      registry.get(nextId)?.tab.focus();
    });

    const feedback = el('div', 'settings-b__feedback');
    const feedbackCopy = el('div');
    feedbackCopy.append(
      el('strong', '', 'Finished testing?'),
      el('p', 'help', 'Share your rating in the 10-question System Usability Scale (SUS) survey.'),
    );
    const susLink = /** @type {HTMLAnchorElement} */ (el('a', 'btn btn--primary', 'Open SUS survey'));
    susLink.href = window.Analytics?.susUrl() ?? 'https://1ka.arnes.si/a/4bc742d0';
    susLink.target = '_blank';
    susLink.rel = 'noopener noreferrer';
    susLink.insertAdjacentHTML('afterbegin', icon('check-circle'));
    susLink.addEventListener('click', () => {
      track('sus_survey_click');
      track('sus_survey_click_b');
    });
    feedback.append(feedbackCopy, susLink);

    shell.append(crumbs, head, tablist, panelsHolder, feedback);
    root.replaceChildren(shell);

    window.addEventListener('hashchange', () => activate(location.hash.slice(1) || 'profile'));
    activate(location.hash.slice(1) || 'profile');
  }
  start();
})();
