const app = document.getElementById('app');
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="3"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="3"/><path d="M5.5 15A1.5 1.5 0 0 1 4 13.500V6a2 2 0 0 1 2-2h7.500A1.500 1.500 0 0 1 15 5.500"/>',
  eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  key: '<circle cx="8" cy="15.500" r="4.500"/><path d="m11.300 12.200 8.200-8.200M16 7.500l3 3"/>',
  spark: '<path d="M11 3l1.900 5.100L18 10l-5.100 1.900L11 17l-1.900-5.100L4 10l5.100-1.900zM18.500 15v5M16 17.500h5"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && key !== 'list') el[key] = value;
    else el.setAttribute(key, value);
  });
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
};
const icon = (name) => {
  const holder = document.createElement('span');
  holder.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`; // constant strings above
  return holder.firstChild;
};
const iconButton = (name, label, onclick) => h('button', { type: 'button', className: 'icon', title: label, 'aria-label': label, onclick }, icon(name));
const ask = async (type, data = {}) => {
  const reply = await chrome.runtime.sendMessage({ type, ...data });
  if (!reply?.ok) throw new Error(reply?.error || 'Algo correu mal.');
  return reply.data;
};
let toastTimer = 0;
const toast = (text) => {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2200);
};
const guard = (run) => async (...args) => { try { await run(...args); } catch (err) { toast(err.message); } };
const copy = async (text, label) => { await navigator.clipboard.writeText(text); toast(`${label} copiado`); };

let state = {};
let tab = null;
let vault = { entries: [], here: [], site: '' };
let view = 'list';
let query = '';
let openId = null;

// ---------- Unlock ----------
const renderUnlock = () => {
  const error = h('p', { className: 'error', role: 'alert', hidden: true });
  const email = h('input', { type: 'email', required: true, value: state.email, autocomplete: 'off', spellcheck: false });
  const password = h('input', { type: 'password', required: true, autocomplete: 'off' });
  const server = h('input', { type: 'url', required: true, value: state.server, spellcheck: false });
  const serverField = h('label', { className: 'field', hidden: true }, h('span', {}, 'Servidor'), server);
  const submit = h('button', { type: 'submit', className: 'main' }, 'Desbloquear');
  const form = h('form', {
    className: 'unlock',
    onsubmit: async (event) => {
      event.preventDefault();
      submit.disabled = true;
      submit.textContent = 'A desbloquear…';
      error.hidden = true;
      try {
        if (server.value !== state.server) await ask('settings', { server: server.value });
        await ask('unlock', { email: email.value, password: password.value });
        password.value = '';
        await start();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        submit.disabled = false;
        submit.textContent = 'Desbloquear';
        password.select();
      }
    },
  },
  h('img', { src: 'icons/128.png', alt: '' }),
  h('h1', {}, 'PassVault'),
  h('p', {}, 'Usa a mesma conta da app'),
  h('label', { className: 'field' }, h('span', {}, 'Email'), email),
  h('label', { className: 'field' }, h('span', {}, 'Palavra-passe mestra'), password),
  serverField, error, submit,
  h('button', { type: 'button', className: 'quiet', onclick: (event) => { serverField.hidden = false; event.target.remove(); server.focus(); } }, 'Alterar servidor'));
  app.replaceChildren(form);
  (state.email ? password : email).focus();
};

// ---------- Passwords ----------
const logo = (entry) => {
  const box = h('span', { className: 'logo' }, (entry.title || '?').charAt(0).toUpperCase());
  if (entry.icon || entry.host.includes('.')) {
    const img = h('img', { alt: '' });
    img.addEventListener('load', () => {
      if (img.naturalWidth < 2) return;
      box.classList.add('has-img');
      box.classList.toggle('app', img.naturalWidth === 300); // official app icon, rim cropped as in the app
      box.replaceChildren(img);
    });
    img.src = entry.icon || `${state.server}/api/favicon?domain=${encodeURIComponent(entry.host)}`;
  }
  return box;
};
const logos = new Map();
const logoFor = (entry) => {
  const key = `${entry.id}|${entry.host}|${entry.title}|${entry.icon}`;
  if (!logos.has(key)) logos.set(key, logo(entry));
  return logos.get(key);
};
const fill = guard(async (id) => {
  let reply = null;
  try { reply = await chrome.tabs.sendMessage(tab.id, { type: 'popup-fill', id }); } catch { /* no field, or page opened before the extension */ }
  if (!reply) throw new Error('Não encontrei campos de login. Recarrega a página e tenta outra vez.');
  if (!reply.ok) throw new Error(reply.error);
  window.close();
});
const openable = (url) => {
  try { const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`); return /^https?:$/.test(parsed.protocol) ? parsed.href : null; } catch { return null; }
};
const valueLine = (label, text, shown, ...buttons) => h('div', { className: 'value' }, h('div', {}, h('small', {}, label), h('p', {}, shown ?? text)), ...buttons);
const detailFor = (entry) => {
  const box = h('div', { className: 'detail' });
  ask('reveal', { id: entry.id }).then((secret) => {
    const lines = [];
    if (secret.username) lines.push(valueLine('Utilizador', secret.username, null, iconButton('copy', 'Copiar utilizador', guard(() => copy(secret.username, 'Utilizador')))));
    if (secret.password) {
      const line = valueLine('Password', secret.password, '••••••••••', null);
      const text = line.querySelector('p');
      let shown = false;
      line.append(
        iconButton('eye', 'Mostrar ou esconder a password', () => { shown = !shown; text.textContent = shown ? secret.password : '••••••••••'; }),
        iconButton('copy', 'Copiar password', guard(async () => { await navigator.clipboard.writeText(secret.password); toast('Password copiada'); })),
      );
      lines.push(line);
    }
    secret.customFields.forEach((field) => {
      const label = field.label || field.title || field.name || 'Campo';
      if (field.value) lines.push(valueLine(label, field.value, null, iconButton('copy', `Copiar ${label}`, guard(() => copy(field.value, label)))));
    });
    if (secret.notes) lines.push(valueLine('Notas', secret.notes));
    const link = openable(entry.url);
    if (entry.url && link) lines.push(valueLine('Site', entry.host, null, iconButton('open', 'Abrir site', () => chrome.tabs.create({ url: link }))));
    box.append(...lines);
  }, (err) => box.append(h('p', { className: 'error' }, err.message)));
  return box;
};
const rowFor = (entry, isHere) => {
  const isOpen = openId === `${isHere}${entry.id}`;
  return h('div', { className: `item${isOpen ? ' open' : ''}` },
    h('div', { className: 'line' },
      h('button', { type: 'button', className: 'entry', 'aria-expanded': String(isOpen), onclick: () => { openId = isOpen ? null : `${isHere}${entry.id}`; renderRows(); } },
        logoFor(entry),
        h('span', { className: 'names' }, h('b', {}, entry.title || entry.host || 'Sem título'), h('span', {}, entry.username || entry.host || 'Sem utilizador'))),
      isHere ? h('button', { type: 'button', className: 'use', onclick: () => fill(entry.id) }, 'Preencher') : null),
    isOpen ? detailFor(entry) : null);
};
const plain = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const renderRows = () => {
  const body = app.querySelector('.body');
  if (!body || view !== 'list') return;
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = vault.entries.filter((entry) => words.every((word) => plain(`${entry.title} ${entry.username} ${entry.host} ${entry.category}`).includes(word)));
  const here = words.length ? [] : vault.here.map((id) => vault.entries.find((entry) => entry.id === id)).filter(Boolean);
  const rest = found.filter((entry) => !here.includes(entry)).sort((a, b) => plain(a.title).localeCompare(plain(b.title)));
  const isHere = (entry) => vault.here.includes(entry.id);
  body.replaceChildren(...[
    here.length ? h('h2', {}, `Para ${vault.site}`) : null,
    ...here.map((entry) => rowFor(entry, true)),
    !here.length && !words.length && vault.site ? h('p', { className: 'empty' }, `Não tens passwords guardadas para ${vault.site}.`) : null,
    rest.length ? h('h2', {}, words.length ? 'Resultados' : 'Todas') : null,
    ...rest.map((entry) => rowFor(entry, isHere(entry))),
    words.length && !rest.length ? h('p', { className: 'empty' }, `Nada encontrado com “${query}”.`) : null,
    !vault.entries.length ? h('p', { className: 'empty' }, 'O teu cofre ainda não tem passwords.') : null,
  ].filter(Boolean));
};

// ---------- Generator (same rules as the app) ----------
const TYPES = [
  ['upper', 'Maiúsculas', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  ['lower', 'Minúsculas', 'abcdefghijklmnopqrstuvwxyz'],
  ['numbers', 'Números', '0123456789'],
  ['symbols', 'Símbolos', '!@#$%^&*()_+~`|}{[]:;?><,./-='],
];
const generator = { length: 16, upper: true, lower: true, numbers: true, symbols: true };
const randomIndex = (size) => {
  const limit = Math.floor(0x100000000 / size) * size;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer); while (buffer[0] >= limit);
  return buffer[0] % size;
};
const generate = () => {
  const sets = TYPES.filter(([id]) => generator[id]).map(([, , chars]) => chars);
  const chars = sets.join('');
  let value = '';
  do value = Array.from({ length: generator.length }, () => chars[randomIndex(chars.length)]).join(''); while (!sets.every((set) => [...value].some((ch) => set.includes(ch))));
  return value;
};
const generatorBody = () => {
  let value = '';
  const result = h('div', { className: 'result' });
  const text = h('div');
  result.append(text);
  const roll = () => {
    value = generate();
    text.replaceChildren(...[...value].map((ch) => h('span', { className: /\d/.test(ch) ? 'd' : /[a-z]/i.test(ch) ? '' : 's' }, ch)));
  };
  const count = h('b', {}, String(generator.length));
  roll();
  return [
    result,
    h('div', { className: 'pair' },
      h('button', { type: 'button', className: 'main', onclick: guard(async () => { await navigator.clipboard.writeText(value); toast('Password copiada'); }) }, 'Copiar'),
      h('button', { type: 'button', className: 'second', onclick: roll }, 'Gerar outra')),
    h('label', { className: 'option' }, h('span', {}, 'Tamanho'), count),
    h('input', { type: 'range', min: 8, max: 64, value: generator.length, 'aria-label': 'Tamanho', oninput: (event) => { generator.length = Number(event.target.value); count.textContent = event.target.value; roll(); } }),
    ...TYPES.map(([id, label]) => h('label', { className: 'option' }, h('span', {}, label), h('input', {
      type: 'checkbox', checked: generator[id],
      onchange: (event) => {
        generator[id] = event.target.checked;
        if (!TYPES.some(([type]) => generator[type])) { generator[id] = true; event.target.checked = true; toast('Escolhe pelo menos um tipo'); }
        roll();
      },
    }))),
  ];
};

// ---------- Settings ----------
const settingsBody = () => {
  const server = h('input', { type: 'url', value: state.server, spellcheck: false });
  const autoLock = h('select', { onchange: guard(async (event) => { await ask('settings', { autoLock: event.target.value }); state.autoLock = Number(event.target.value); toast('Guardado'); }) },
    ...[[5, '5 minutos'], [15, '15 minutos'], [60, '1 hora'], [240, '4 horas'], [0, 'Só ao fechar o Chrome']].map(([value, label]) => h('option', { value: String(value), selected: value === state.autoLock }, label)));
  return [h('div', { className: 'stack' },
    h('p', { className: 'names' }, h('span', {}, 'Sessão iniciada'), h('b', {}, state.email)),
    h('label', { className: 'option' }, h('span', {}, 'Bloquear sem uso'), autoLock),
    h('form', { className: 'stack', onsubmit: guard(async (event) => { event.preventDefault(); await ask('settings', { server: server.value }); await start(); toast('Servidor guardado'); }) },
      h('label', { className: 'field' }, h('span', {}, 'Servidor'), server),
      h('button', { type: 'submit', className: 'second', style: 'height:44px' }, 'Guardar servidor')),
    state.never.length ? h('h2', {}, 'Nunca perguntar nestes sites') : null,
    ...state.never.map((site) => h('div', { className: 'option' }, h('span', {}, site), h('button', { type: 'button', className: 'quiet', onclick: guard(async () => { state.never = state.never.filter((item) => item !== site); await ask('settings', { never: state.never }); render(); }) }, 'Voltar a perguntar'))))];
};

// ---------- Frame ----------
const render = () => {
  const lockButton = iconButton('lock', 'Bloquear agora', guard(async () => { await ask('lock'); await start(); }));
  const header = view === 'list'
    ? h('header', {}, h('label', { className: 'search' }, icon('search'), h('input', { type: 'search', placeholder: 'Pesquisar no cofre', 'aria-label': 'Pesquisar no cofre', value: query, oninput: (event) => { query = event.target.value; openId = null; renderRows(); } })), lockButton)
    : h('header', {}, h('h1', {}, view === 'generator' ? 'Gerador' : 'Definições'), lockButton);
  const body = h('div', { className: 'body' }, ...(view === 'generator' ? generatorBody() : view === 'settings' ? settingsBody() : []));
  const nav = h('nav', {}, ...[['list', 'key', 'Passwords'], ['generator', 'spark', 'Gerador'], ['settings', 'gear', 'Definições']].map(([id, name, label]) => {
    const button = h('button', { type: 'button', onclick: () => { view = id; render(); } }, icon(name), label);
    if (view === id) button.setAttribute('aria-current', 'page');
    return button;
  }));
  app.replaceChildren(header, body, nav);
  renderRows();
  if (view === 'list') app.querySelector('input').focus();
};
const start = async () => {
  state = await ask('state');
  if (!state.unlocked) { vault = { entries: [], here: [], site: '' }; logos.clear(); view = 'list'; query = ''; renderUnlock(); return; }
  const load = async (fresh) => {
    const next = await ask('list', { tabId: tab?.id, fresh });
    if (next.locked) { state.unlocked = false; renderUnlock(); return false; }
    vault = next;
    return true;
  };
  if (!await load(false)) return;
  render();
  if (await load(true)) renderRows(); // then whatever changed on other devices
};

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try { await start(); } catch (err) { toast(err.message); }
})();
