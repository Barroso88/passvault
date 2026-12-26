// Runs in web pages: finds login fields, shows the PassVault button and fills only after a real click.
(() => {
  const ask = async (type, data = {}) => {
    if (!chrome.runtime?.id) throw new Error('Recarrega a página para usar o PassVault.');
    const reply = await chrome.runtime.sendMessage({ type, ...data });
    if (!reply?.ok) throw new Error(reply?.error || 'Algo correu mal.');
    return reply.data;
  };
  const isTop = window === window.top;

  // ---------- Finding fields ----------
  const passwordsSeen = new WeakSet(); // still a password field while "show password" turns it into text
  const isShown = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 30 && box.height > 12 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const hint = (el) => `${el.name} ${el.id} ${el.autocomplete} ${el.placeholder} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
  const isPassword = (el) => {
    if (!(el instanceof HTMLInputElement) || (el.type !== 'password' && !passwordsSeen.has(el))) return false;
    if (/one-time-code|cc-csc|cvv|cvc|\botp\b/.test(hint(el))) return false;
    passwordsSeen.add(el);
    return true;
  };
  const isText = (el) => el instanceof HTMLInputElement && ['text', 'email', 'tel', 'number', ''].includes(el.type) && !passwordsSeen.has(el) && !/one-time-code|search|pesquis|captcha/.test(`${hint(el)} ${el.type}`);
  const namesUser = (el) => isText(el) && (/\busername\b/.test(el.autocomplete) || /user|login|identif|e-?mail|utilizador|\bnif\b|account/.test(hint(el)));
  const usable = (el) => !el.disabled && !el.readOnly && isShown(el);

  const scopeOf = (el) => el.form || el.closest('[role=dialog], dialog') || el.getRootNode();
  const inputsIn = (scope) => (scope.elements ? [...scope.elements].filter((el) => el instanceof HTMLInputElement) : [...scope.querySelectorAll('input')]);
  const readScope = (scope) => {
    const inputs = inputsIn(scope);
    const passwords = inputs.filter((el) => isPassword(el) && usable(el));
    const before = passwords[0] ? inputs.slice(0, inputs.indexOf(passwords[0])) : inputs;
    const texts = before.filter((el) => isText(el) && usable(el));
    const user = texts.findLast((el) => /\busername\b/.test(el.autocomplete)) || texts.findLast(namesUser) || (passwords.length ? texts.at(-1) : null)
      // Second step of a two-step login: the name is kept in a hidden field.
      || (passwords.length ? before.findLast((el) => /\busername\b/.test(el.autocomplete) && el.value) : null) || null;
    const isNew = passwords.length > 1 || /new-password/.test(passwords[0]?.autocomplete || '');
    return { user, passwords, isNew };
  };
  const isLoginField = (el) => {
    if (!(el instanceof HTMLInputElement) || !usable(el)) return false;
    if (isPassword(el)) return true;
    if (!isText(el)) return false;
    const { user, passwords } = readScope(scopeOf(el));
    return user === el && (passwords.length > 0 || namesUser(el));
  };
  const firstLoginField = () => {
    const password = [...document.querySelectorAll('input[type=password]')].find((el) => isPassword(el) && usable(el));
    if (password) {
      const { user } = readScope(scopeOf(password));
      return user && usable(user) ? user : password;
    }
    return [...document.querySelectorAll('input[autocomplete~=username]')].find((el) => isText(el) && usable(el)) || null;
  };

  // ---------- Filling ----------
  const setValue = (el, value) => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: value }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const fillLogin = (field, login) => {
    const { user, passwords, isNew } = readScope(scopeOf(field));
    if (user && usable(user) && login.username) setValue(user, login.username);
    // On a "change password" form only the current one is known.
    const target = isNew ? passwords.find((el) => /current-password/.test(el.autocomplete)) || passwords[0] : passwords[0];
    if (target && login.password) setValue(target, login.password);
  };
  const newPasswordsIn = (field) => {
    const { passwords } = readScope(scopeOf(field));
    const marked = passwords.filter((el) => /new-password/.test(el.autocomplete));
    if (marked.length) return marked;
    return passwords.length > 2 ? passwords.slice(1) : passwords;
  };

  // ---------- Generator ----------
  const SETS = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '!@#$%&*_-+=?'];
  const randomIndex = (size) => {
    const limit = Math.floor(0x100000000 / size) * size;
    const buffer = new Uint32Array(1);
    do crypto.getRandomValues(buffer); while (buffer[0] >= limit);
    return buffer[0] % size;
  };
  const generate = (length) => {
    const chars = SETS.join('');
    let value = '';
    do value = Array.from({ length }, () => chars[randomIndex(chars.length)]).join(''); while (!SETS.every((set) => [...value].some((ch) => set.includes(ch))));
    return value;
  };

  // ---------- Interface, in a closed shadow root the page cannot read ----------
  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; letter-spacing: 0; }
    button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; text-align: left; }
    button:focus-visible, select:focus-visible { outline: 2px solid #ff9d3b; outline-offset: 2px; }
    .key { position: fixed; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; background: linear-gradient(145deg, #ff9d3b, #ea5a17); box-shadow: inset 0 1px 0 #ffffff59, 0 2px 6px #0000004d; }
    .key svg { width: 15px; height: 15px; }
    .key:active { transform: scale(.94); }
    .panel { position: fixed; width: 300px; max-width: calc(100vw - 16px); background: #1f343e; color: #f4f8f9; border-radius: 16px; box-shadow: 0 18px 44px #0009, 0 2px 8px #0006; overflow: hidden; font-size: 14px; line-height: 1.35; }
    .menu { padding: 6px; max-height: 320px; overflow-y: auto; }
    .row { display: flex; align-items: center; gap: 11px; width: 100%; min-height: 50px; padding: 7px 10px; border-radius: 11px; }
    .row:hover, .row:focus-visible { background: #2c4551; }
    .mark { flex: none; width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: #36505c; font-weight: 700; }
    .mark.hot { background: linear-gradient(145deg, #ff9d3b, #ea5a17); }
    .mark svg { width: 18px; height: 18px; }
    .text { min-width: 0; flex: 1; }
    .text b, .text span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .text b { font-weight: 600; }
    .text span, .note { color: #afc1c9; font-size: 13px; }
    .note { padding: 10px 12px; }
    .save { top: 16px; right: 16px; width: 340px; padding: 16px; }
    .head { display: flex; gap: 12px; align-items: center; margin-bottom: 14px; }
    .head b { font-size: 15px; white-space: normal; }
    label { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: #afc1c9; font-size: 13px; margin-bottom: 14px; }
    select { font: inherit; color: #f4f8f9; background: #14242c; border: 0; border-radius: 9px; padding: 8px 10px; max-width: 200px; }
    .actions { display: flex; gap: 8px; align-items: center; }
    .main { background: linear-gradient(145deg, #ff9d3b, #ea5a17); color: #22130a; font-weight: 700; border-radius: 11px; padding: 10px 16px; }
    .main, .plain, .never { white-space: nowrap; }
    .plain { padding: 10px 12px; border-radius: 11px; color: #f4f8f9; font-weight: 600; }
    .plain:hover { background: #2c4551; }
    .never { margin-left: auto; color: #afc1c9; font-size: 13px; padding: 10px 4px; }
    .error { color: #ff9c94; font-size: 13px; margin-bottom: 10px; }
  `;
  const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="3"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.6v2"/></svg>';
  const SPARK = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9zM18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/></svg>';

  const build = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const icon = (svg, className) => {
    const el = build('span', className);
    el.innerHTML = svg; // constant strings above
    return el;
  };
  const makeLayer = () => {
    const host = document.createElement('div');
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:auto!important;width:0!important;height:0!important;border:0!important;padding:0!important;margin:0!important;overflow:visible!important;z-index:2147483647!important';
    host.popover = 'manual';
    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    // Refuse clicks the page may have tricked the user into: faked, or on a hidden or covered interface.
    const onClick = (el, action) => el.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted) return;
      for (let node = host; node instanceof Element; node = node.parentElement || node.getRootNode().host) {
        const style = getComputedStyle(node);
        if (Number(style.opacity) < 0.9 || style.filter !== 'none' && node === host || style.clipPath !== 'none') return;
      }
      let top = document.elementFromPoint(event.clientX, event.clientY);
      while (top && top !== host && top.shadowRoot) {
        const inner = top.shadowRoot.elementFromPoint(event.clientX, event.clientY);
        if (!inner || inner === top) break;
        top = inner;
      }
      if (event.detail && top !== host) return;
      action();
    });
    // Keep keystrokes and presses inside the panel away from the page.
    ['keydown', 'keyup', 'keypress', 'mousedown', 'pointerdown'].forEach((type) => root.addEventListener(type, (event) => event.stopPropagation()));
    const show = (parent) => {
      if (host.parentNode !== parent) parent.append(host);
      if (!host.matches(':popover-open')) try { host.showPopover(); } catch { /* the page is being replaced */ }
    };
    return { host, root, onClick, show, remove: () => host.remove() };
  };

  // ---------- Button and account menu ----------
  let layer = null;
  let field = null;
  let menu = null;
  const button = build('button', 'key');
  button.type = 'button';
  button.setAttribute('aria-label', 'Abrir PassVault');
  button.title = 'PassVault';
  button.append(icon(LOCK).firstChild);

  const place = () => {
    if (!layer) return;
    if (!field?.isConnected || !isShown(field)) { hide(); return; }
    const box = field.getBoundingClientRect();
    let left = box.right - 32;
    const y = box.top + box.height / 2;
    // Leave room for the site's own "show password" button.
    const under = field.getRootNode().elementsFromPoint?.(box.right - 18, y).find((el) => el !== layer.host);
    if (under && under !== field && !under.contains(field)) left -= 32;
    button.style.left = `${Math.max(2, left)}px`;
    button.style.top = `${y - 13}px`;
    if (menu) {
      const width = Math.min(300, innerWidth - 16);
      menu.style.left = `${Math.min(Math.max(8, box.right - width), innerWidth - width - 8)}px`;
      const below = innerHeight - box.bottom - 8;
      const flip = below < menu.offsetHeight && box.top > below;
      menu.style.top = flip ? 'auto' : `${box.bottom + 6}px`;
      menu.style.bottom = flip ? `${innerHeight - box.top + 6}px` : 'auto';
    }
  };
  const closeMenu = () => { menu?.remove(); menu = null; };
  const hide = () => { closeMenu(); layer?.remove(); layer = null; field = null; };
  const attach = (el) => {
    if (field === el && layer) { place(); return; }
    closeMenu();
    field = el;
    if (!layer) {
      layer = makeLayer();
      layer.root.append(button);
      layer.onClick(button, () => (menu ? closeMenu() : openMenu()));
      button.addEventListener('mousedown', (event) => event.preventDefault());
    }
    // Inside a modal window, anything outside it cannot be clicked.
    layer.show(el.closest('dialog[open]') || document.documentElement);
    place();
  };
  const row = (mark, title, detail, action) => {
    const el = build('button', 'row');
    el.type = 'button';
    const text = build('span', 'text');
    text.append(build('b', '', title));
    if (detail) text.append(build('span', '', detail));
    el.append(mark, text);
    layer.onClick(el, action);
    return el;
  };
  const openMenu = async () => {
    const target = field;
    const current = layer;
    let info;
    try { info = await ask('accounts'); } catch (err) { info = { error: err.message }; }
    if (layer !== current || field !== target) return;
    closeMenu();
    menu = build('div', 'panel menu');
    const fail = (err) => { menu?.prepend(build('div', 'note', err.message)); place(); };
    if (info.error) menu.append(build('div', 'note', info.error));
    else if (info.blocked) menu.append(build('div', 'note', 'Por segurança, o PassVault não preenche janelas de outro site dentro desta página.'));
    else if (info.locked) menu.append(row(icon(LOCK, 'mark hot'), 'Desbloquear o PassVault', 'Depois volta a este campo', () => { closeMenu(); ask('openPopup').catch(() => {}); }));
    else {
      info.accounts.forEach((account) => menu.append(row(build('span', 'mark', (account.title || '?').charAt(0).toUpperCase()), account.title || info.site, account.username || 'Sem utilizador', async () => {
        try {
          const login = await ask('fill', { id: account.id });
          closeMenu();
          fillLogin(target, login);
        } catch (err) { fail(err); }
      })));
      if (!info.accounts.length) menu.append(build('div', 'note', `Ainda não há contas guardadas para ${info.site}.`));
    }
    if (isPassword(target) && !info.blocked && !info.error) {
      menu.append(row(icon(SPARK, 'mark hot'), 'Usar uma password forte', 'Gerada agora, guardas a seguir', () => {
        const fields = newPasswordsIn(target);
        const limit = Math.min(...fields.map((el) => (el.maxLength > 0 ? el.maxLength : 20)), 20);
        const value = generate(Math.max(limit, 8));
        closeMenu();
        fields.forEach((el) => setValue(el, value));
      }));
    }
    layer.root.append(menu);
    place();
  };

  // ---------- Noticing logins ----------
  const capture = (scope) => {
    const { user, passwords, isNew } = readScope(scope);
    const filled = passwords.filter((el) => el.value);
    if (!filled.length) {
      if (user?.value && namesUser(user)) ask('username', { username: user.value }).catch(() => {});
      return;
    }
    const marked = filled.find((el) => /new-password/.test(el.autocomplete));
    const chosen = marked || (filled.length > 1 ? filled[1] : filled[0]);
    ask('captured', { username: user?.value || '', password: chosen.value, change: isNew }).catch(() => {});
  };
  const NOT_SUBMIT = /cancel|mostrar|show|hide|ocultar|esconder|voltar|back|forgot|esquec|recuper|limpar|clear|fechar|close/i;
  document.addEventListener('submit', (event) => { if (event.target instanceof HTMLFormElement) capture(event.target); }, true);
  document.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    const pressed = event.composedPath().find((el) => el instanceof Element && el.matches('button, [role=button], input[type=submit], input[type=button], input[type=image]'));
    if (!pressed || NOT_SUBMIT.test(`${pressed.textContent} ${pressed.value || ''} ${pressed.getAttribute('aria-label') || ''}`)) return;
    capture(scopeOf(pressed));
  }, true);
  document.addEventListener('keydown', (event) => {
    if (!event.isTrusted) return;
    const target = event.composedPath()[0];
    if (event.key === 'Enter' && target instanceof HTMLInputElement && isLoginField(target)) capture(scopeOf(target));
    if (event.key === 'Escape') closeMenu();
  }, true);

  // ---------- "Save?" card, only in the main page ----------
  let card = null;
  let watching = 0;
  const closeCard = () => { card?.remove(); card = null; };
  const showCard = (review) => {
    closeCard();
    card = makeLayer();
    const box = build('div', 'panel save');
    box.setAttribute('role', 'dialog');
    const head = build('div', 'head');
    const text = build('div', 'text');
    const title = { new: 'Guardar no PassVault?', update: 'Atualizar esta password?', locked: 'Guardar esta password?' }[review.mode];
    text.append(build('b', '', title), build('span', '', review.username ? `${review.username} em ${review.site}` : review.site));
    head.append(icon(LOCK, 'mark hot'), text);
    box.append(head);
    let select = null;
    if (review.mode === 'new' && review.categories.length) {
      const label = build('label', '', 'Categoria');
      select = build('select');
      review.categories.forEach((name) => { const option = build('option', '', name); option.value = name; select.append(option); });
      if (review.categories.includes('Other')) select.value = 'Other';
      label.append(select);
      box.append(label);
    }
    const actions = build('div', 'actions');
    const action = (className, label, run) => {
      const el = build('button', className, label);
      el.type = 'button';
      card.onClick(el, run);
      actions.append(el);
      return el;
    };
    const main = action('main', { new: 'Guardar', update: 'Atualizar', locked: 'Desbloquear' }[review.mode], async () => {
      if (review.mode === 'locked') { ask('openPopup').catch(() => {}); return; }
      main.disabled = true;
      main.textContent = 'A guardar…';
      try {
        await ask('save', { category: select?.value });
        box.replaceChildren(head);
        text.firstChild.textContent = review.mode === 'new' ? 'Password guardada' : 'Password atualizada';
        head.style.marginBottom = '0';
        const shown = card;
        setTimeout(() => { if (card === shown) closeCard(); }, 2500);
      } catch (err) {
        box.querySelector('.error')?.remove();
        box.insertBefore(build('div', 'error', err.message), actions);
        main.disabled = false;
        main.textContent = 'Tentar outra vez';
      }
    });
    action('plain', 'Agora não', () => { closeCard(); ask('dismiss').catch(() => {}); });
    if (review.mode === 'new') action('never', 'Nunca neste site', () => { closeCard(); ask('dismiss', { never: true }).catch(() => {}); });
    box.append(actions);
    card.root.append(box);
    card.show(document.documentElement);
  };
  // A login that worked leaves the password field behind; one that failed keeps it on screen.
  const watchPending = async () => {
    const turn = ++watching;
    for (let i = 0; i < 60 && turn === watching; i += 1) {
      await new Promise((done) => { setTimeout(done, i ? 1000 : 1200); });
      if (turn !== watching) return;
      let review;
      try { review = await ask('review'); } catch { return; }
      if (!review) { closeCard(); return; }
      const stillThere = [...document.querySelectorAll('input[type=password]')].some((el) => isPassword(el) && usable(el));
      if (review.change || !stillThere) { showCard(review); return; }
    }
  };

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (message.type === 'pending' && isTop) watchPending();
    if (message.type === 'popup-fill') {
      const target = field?.isConnected && isShown(field) ? field : firstLoginField();
      if (!target) return false;
      ask('fill', { id: message.id }).then((login) => { fillLogin(target, login); respond({ ok: true }); }, (err) => respond({ ok: false, error: err.message }));
      return true;
    }
    return false;
  });

  // ---------- Following the page ----------
  document.addEventListener('focusin', (event) => {
    const target = event.composedPath()[0];
    if (target === layer?.host || target === card?.host) return;
    if (isLoginField(target)) attach(target);
    else closeMenu();
  }, true);
  document.addEventListener('pointerdown', (event) => { if (menu && !event.composedPath().includes(layer?.host)) closeMenu(); }, true);
  let frame = 0;
  const follow = () => { if (layer && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); };
  addEventListener('scroll', follow, { capture: true, passive: true });
  addEventListener('resize', follow, { passive: true });
  let timer = 0;
  const scan = () => {
    timer = 0;
    if (field?.isConnected && isShown(field)) { place(); return; }
    const found = firstLoginField();
    if (found) attach(found); else if (layer) hide();
  };
  new MutationObserver(() => { if (!timer) timer = setTimeout(scan, 300); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'type', 'open'] });
  scan();
  if (isTop) watchPending();
})();
