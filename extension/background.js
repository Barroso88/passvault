/* global tldts */
// Holds the unlocked session. Pages only ever receive the one login the user picked.
importScripts('vendor/tldts.js');

const DEFAULT_SERVER = 'https://passvault.barrosoportal.com';
const KDF_ITERATIONS = 250000;
const PENDING_TTL = 3 * 60 * 1000;
const REFRESH_AFTER = 60 * 1000;

const settings = async () => ({ server: DEFAULT_SERVER, autoLock: 15, email: '', never: [], ...(await chrome.storage.local.get(['server', 'autoLock', 'email', 'never'])) });
const getSession = async () => (await chrome.storage.session.get('session')).session || null;
const setSession = (session) => chrome.storage.session.set({ session });

// ---------- Crypto (same format as the app) ----------
const toBase64 = (bytes) => {
  let text = '';
  bytes.forEach((byte) => { text += String.fromCharCode(byte); });
  return btoa(text);
};
const fromBase64 = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const importKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

const derive = async (password, salt) => {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: fromBase64(salt) }, base, 256);
  const bytes = new Uint8Array(bits);
  // The server gets a one-way code, never the key that opens the vault.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`passvault-auth-v2:${toBase64(bytes)}`));
  return { verifier: `a2:${toBase64(new Uint8Array(digest))}`, key: await importKey(bytes) };
};
const encrypt = async (value, key) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return { v: 1, iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
};
const decrypt = async (payload, key) => {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(payload.iv) }, key, fromBase64(payload.data));
  return JSON.parse(new TextDecoder().decode(data));
};

// ---------- Server ----------
const request = async (path, { method = 'GET', body } = {}) => {
  const { server } = await settings();
  let res;
  try {
    res = await fetch(`${server}/api${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body && JSON.stringify(body), cache: 'no-store', credentials: 'omit' });
  } catch {
    throw new Error('Não consegui ligar ao servidor do PassVault.');
  }
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data: data || {} };
};

const pickVault = (data) => ({
  revision: data.revision,
  categories: data.categories || [],
  passwords: data.passwords || [],
  cards: data.cards || [],
  vaultSalt: data.vaultSalt,
  vaultVersion: data.vaultVersion,
  vaultKeyWrapMaster: data.vaultKeyWrapMaster,
  webauthnCredentials: data.webauthnCredentials || [],
});

const unlock = async ({ email, password }) => {
  const identifier = email.trim().toLowerCase();
  const status = await request(`/status?identifier=${encodeURIComponent(identifier)}`);
  if (!status.ok) throw new Error(status.data.error || 'O servidor não respondeu como esperado.');
  if (!(status.data.authVersion >= 2)) throw new Error('Atualiza primeiro o PassVault no servidor.');
  if (!status.data.vaultSalt) throw new Error('Email ou palavra-passe incorretos.');
  const { verifier, key } = await derive(password, status.data.vaultSalt);
  const login = await request('/login', { method: 'POST', body: { identifier, hash: verifier } });
  if (!login.ok) throw new Error(login.status === 401 ? 'Email ou palavra-passe incorretos.' : login.data.error || 'Não foi possível entrar.');
  if (!login.data.vaultKeyWrapMaster) throw new Error('Abre primeiro o cofre na app para o atualizar.');
  const vaultKeyRaw = await decrypt(login.data.vaultKeyWrapMaster, key);
  await setSession({ userId: login.data.user.id, hash: verifier, vaultKeyRaw, vault: pickVault(login.data), syncedAt: Date.now() });
  await chrome.storage.local.set({ email: identifier });
  await touch();
};

const lock = async () => {
  cache = null;
  await chrome.storage.session.remove(['session', 'lastUsed']);
};
const touch = () => chrome.storage.session.set({ lastUsed: Date.now() });

const pull = async (session) => {
  const res = await request('/login', { method: 'POST', body: { userId: session.userId, hash: session.hash, knownRevision: session.vault.revision } });
  if (res.status === 401) {
    await lock();
    throw new Error('A palavra-passe mestra mudou. Desbloqueia outra vez.');
  }
  if (!res.ok) throw new Error(res.data.error || 'Não foi possível atualizar o cofre.');
  const next = { ...session, syncedAt: Date.now(), vault: res.data.unchanged ? session.vault : pickVault(res.data) };
  // The vault may have been locked while waiting for the server.
  if (await getSession()) await setSession(next);
  return next;
};

// Vault operations run one at a time.
let queue = Promise.resolve();
const inOrder = (task) => {
  const run = queue.catch(() => {}).then(task);
  queue = run;
  return run;
};

// ---------- Entries ----------
let cache = null; // { vault, entries } decrypted, only in memory
const readEntries = async (session) => {
  const stamp = `${session.userId}:${session.vault.revision}:${session.syncedAt}`;
  if (cache?.stamp === stamp) return cache.entries;
  const key = await importKey(fromBase64(session.vaultKeyRaw));
  const all = await Promise.all(session.vault.passwords.map((item) => (item?.iv && item?.data ? decrypt(item, key) : item)));
  cache = { stamp, entries: all };
  return all;
};
const activeEntries = async ({ fresh = false } = {}) => {
  let session = await getSession();
  if (!session) return null;
  if (fresh || Date.now() - session.syncedAt > REFRESH_AFTER) {
    session = await inOrder(async () => {
      const current = await getSession();
      return current && pull(current);
    }).catch(async (err) => {
      console.warn(err.message);
      return getSession(); // Offline: keep working with what we have.
    });
    if (!session) return null;
  }
  return (await readEntries(session)).filter((item) => !item.deletedAt);
};

const writeEntries = (change) => inOrder(async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = await getSession();
    if (!current) throw new Error('O cofre está bloqueado.');
    const session = await pull(current);
    // Without revisions the server cannot tell stale saves apart, so writing could erase someone else's changes.
    if (!Number.isInteger(session.vault.revision)) throw new Error('Atualiza primeiro o PassVault no servidor.');
    const key = await importKey(fromBase64(session.vaultKeyRaw));
    const { index, entry } = change(await readEntries(session));
    const passwords = [...session.vault.passwords];
    if (index === -1) passwords.unshift(await encrypt(entry, key));
    else passwords[index] = await encrypt(entry, key);
    const { revision, ...vault } = { ...session.vault, passwords };
    const res = await request('/sync', { method: 'PUT', body: { userId: session.userId, hash: session.hash, ...vault, baseRevision: revision } });
    if (res.ok) {
      if (await getSession()) await setSession({ ...session, vault: { ...vault, revision: res.data.revision }, syncedAt: Date.now() });
      return;
    }
    if (res.status !== 409) throw new Error(res.data.error || 'Não foi possível gravar.');
  }
  throw new Error('Não foi possível gravar. Tenta outra vez.');
});

// ---------- Which site an entry belongs to ----------
const parseUrl = (value) => {
  const text = String(value || '').trim();
  if (!text) return null;
  const explicit = /^https?:\/\//i.test(text);
  if (!explicit && /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return null;
  try {
    const url = new URL(explicit ? text : `https://${text}`);
    return { url, explicit, host: url.hostname.replace(/^www\./, ''), site: tldts.getDomain(url.hostname, { allowPrivateDomains: true }) };
  } catch {
    return null;
  }
};
const belongsTo = (entryUrl, pageUrl) => {
  const entry = parseUrl(entryUrl);
  const page = parseUrl(pageUrl);
  if (!entry || !page?.explicit) return false;
  if (page.site) {
    // Never hand a password saved for a secure site to an unprotected copy of it.
    if (page.url.protocol === 'http:' && !(entry.explicit && entry.url.protocol === 'http:')) return false;
    return entry.site === page.site;
  }
  // Home network: many services share one address, so the port counts whenever the entry names one.
  if (entry.host !== page.host) return false;
  return !entry.explicit && !entry.url.port ? true : entry.url.port === page.url.port && (!entry.explicit || entry.url.protocol === page.url.protocol);
};
const siteName = (url) => parseUrl(url)?.site || parseUrl(url)?.url.host || '';
const forPage = (entries, pageUrl) => {
  const host = parseUrl(pageUrl)?.host;
  const exact = (item) => (parseUrl(item.url)?.host === host ? 1 : 0);
  return entries.filter((item) => belongsTo(item.url, pageUrl)).sort((a, b) => exact(b) - exact(a) || Number(!!b.favorite) - Number(!!a.favorite));
};
const publicEntry = ({ id, title, url, username, category, favorite, icon }) => ({ id, title, url, username, category, favorite: !!favorite, icon: /^data:image\/(png|webp|jpeg);base64,/.test(icon || '') ? icon : '', host: parseUrl(url)?.url.hostname || '' });

// The address comes from Chrome, not from the page. Frames from another site get nothing.
const senderUrl = (sender) => {
  if (!sender.tab || !sender.url) return null;
  if (sender.frameId !== 0 && siteName(sender.url) !== siteName(sender.tab.url)) return null;
  return parseUrl(sender.url)?.explicit ? sender.url : null;
};

// ---------- Logins waiting for "save?" ----------
const pendingKey = (tabId) => `pending:${tabId}`;
const userKey = (tabId) => `user:${tabId}`;
const readTemp = async (key) => {
  const value = (await chrome.storage.session.get(key))[key];
  if (!value) return null;
  if (Date.now() - value.at > PENDING_TTL) {
    await chrome.storage.session.remove(key);
    return null;
  }
  return value;
};

const reviewPending = async (tabId) => {
  const pending = await readTemp(pendingKey(tabId));
  if (!pending) return null;
  const { never } = await settings();
  const site = siteName(pending.url);
  const drop = async () => { await chrome.storage.session.remove(pendingKey(tabId)); return null; };
  if (never.includes(site)) return drop();
  const session = await getSession();
  if (!session) return { mode: 'locked', site, username: pending.username, change: pending.change };
  const matches = forPage(await activeEntries(), pending.url);
  const same = (item) => String(item.username || '').trim().toLowerCase() === pending.username.toLowerCase();
  if (matches.some((item) => item.password === pending.password && (!pending.username || !item.username || same(item)))) return drop();
  const target = pending.username ? matches.find(same) : (matches.length === 1 && pending.change ? matches[0] : null);
  return {
    mode: target ? 'update' : 'new',
    id: target?.id,
    title: target?.title,
    site,
    username: pending.username || target?.username || '',
    change: pending.change,
    categories: session.vault.categories.map((category) => category.name),
  };
};

const savePending = async (tabId, { category }) => {
  const pending = await readTemp(pendingKey(tabId));
  const review = await reviewPending(tabId);
  if (!pending || !review) throw new Error('Já não há nada para guardar.');
  if (review.mode === 'locked') throw new Error('O cofre está bloqueado.');
  const now = Date.now();
  await writeEntries((entries) => {
    const index = review.id ? entries.findIndex((item) => item.id === review.id) : -1;
    if (index !== -1) return { index, entry: { ...entries[index], password: pending.password, date: now } };
    const { url, host } = parseUrl(pending.url);
    const label = (tldts.getDomainWithoutSuffix(url.hostname, { allowPrivateDomains: true }) || host);
    return {
      index: -1,
      entry: { title: label.charAt(0).toUpperCase() + label.slice(1), url: url.origin, username: pending.username, password: pending.password, notes: '', category: review.categories.includes(category) ? category : 'Other', favorite: false, customFields: [], id: String(now), date: now },
    };
  });
  await chrome.storage.session.remove(pendingKey(tabId));
};

// ---------- Messages ----------
// From web pages (our own content script). Never trust a site named by the message itself.
const fromPage = {
  async accounts(_, sender) {
    const url = senderUrl(sender);
    if (!url) return { site: '', accounts: [], blocked: true };
    const entries = await activeEntries();
    if (!entries) return { site: siteName(url), locked: true, accounts: [] };
    return { site: siteName(url), accounts: forPage(entries, url).map(({ id, title, username }) => ({ id, title, username })) };
  },
  async fill({ id }, sender) {
    const url = senderUrl(sender);
    const entries = url && await activeEntries();
    const entry = entries && forPage(entries, url).find((item) => item.id === id);
    if (!entry) throw new Error('Esta conta não pertence a este site.');
    await touch();
    return { username: entry.username || '', password: entry.password || '' };
  },
  async username({ username }, sender) {
    const url = senderUrl(sender);
    if (url && username) await chrome.storage.session.set({ [userKey(sender.tab.id)]: { username: String(username).slice(0, 320), site: siteName(url), at: Date.now() } });
  },
  async captured({ username, password, change }, sender) {
    const url = senderUrl(sender);
    if (!url || !password) return;
    const { server } = await settings();
    if (new URL(url).origin === new URL(server).origin) return; // Never offer to save the master password.
    let name = String(username || '').trim();
    if (!name) {
      const earlier = await readTemp(userKey(sender.tab.id));
      if (earlier?.site === siteName(url)) name = earlier.username;
    }
    await chrome.storage.session.set({ [pendingKey(sender.tab.id)]: { url, username: name, password: String(password), change: !!change, at: Date.now() } });
    chrome.tabs.sendMessage(sender.tab.id, { type: 'pending' }, { frameId: 0 }).catch(() => {});
  },
  review: (_, sender) => (sender.frameId === 0 ? reviewPending(sender.tab.id) : null),
  save: (message, sender) => (sender.frameId === 0 ? savePending(sender.tab.id, message) : null),
  dismiss: async ({ never }, sender) => {
    const pending = await readTemp(pendingKey(sender.tab.id));
    if (never && pending) {
      const current = (await settings()).never;
      await chrome.storage.local.set({ never: [...new Set([...current, siteName(pending.url)])] });
    }
    await chrome.storage.session.remove(pendingKey(sender.tab.id));
  },
  openPopup: async () => { await chrome.action.openPopup(); },
};

// From the extension's own popup.
const fromPopup = {
  async state() {
    const { server, autoLock, email, never } = await settings();
    return { unlocked: !!(await getSession()), server, autoLock, email, never };
  },
  async unlock(message) {
    await unlock(message);
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) chrome.tabs.sendMessage(tab.id, { type: 'pending' }, { frameId: 0 }).catch(() => {});
  },
  lock,
  async list({ fresh, tabId }) {
    const entries = await activeEntries({ fresh });
    if (!entries) return { locked: true };
    await touch();
    const tab = tabId ? await chrome.tabs.get(tabId).catch(() => null) : null;
    return { entries: entries.map(publicEntry), site: siteName(tab?.url), here: tab?.url ? forPage(entries, tab.url).map((item) => item.id) : [] };
  },
  async reveal({ id }) {
    const entry = (await activeEntries())?.find((item) => item.id === id);
    if (!entry) throw new Error('Essa password já não existe.');
    await touch();
    return { username: entry.username || '', password: entry.password || '', notes: entry.notes || '', customFields: entry.customFields || [] };
  },
  async settings({ server, autoLock, never }) {
    const next = {};
    if (server !== undefined) {
      let url;
      try { url = new URL(server.trim()); } catch { throw new Error('Endereço do servidor inválido.'); }
      // Over plain http the login could be read on the way, so it is only accepted at home.
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && !tldts.getDomain(url.hostname) && (tldts.parse(url.hostname).isIp ? /^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(url.hostname) : true))) throw new Error('O endereço tem de começar por https://');
      next.server = url.origin;
      if (next.server !== (await settings()).server) await lock();
    }
    if (autoLock !== undefined) next.autoLock = Number(autoLock);
    if (never !== undefined) next.never = never;
    await chrome.storage.local.set(next);
  },
};

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return false;
  const isPopup = sender.url === chrome.runtime.getURL('popup.html');
  const handlers = isPopup ? fromPopup : (sender.tab ? fromPage : {});
  if (!Object.hasOwn(handlers, message?.type)) return false;
  Promise.resolve(handlers[message.type](message, sender)).then(
    (data) => respond({ ok: true, data: data ?? null }),
    (err) => respond({ ok: false, error: err?.message || 'Algo correu mal.' }),
  );
  return true;
});

// ---------- Automatic lock ----------
chrome.alarms.create('auto-lock', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(async () => {
  const { autoLock } = await settings();
  const { lastUsed } = await chrome.storage.session.get('lastUsed');
  if (autoLock && lastUsed && Date.now() - lastUsed > autoLock * 60000) await lock();
});
chrome.idle.onStateChanged.addListener((state) => { if (state === 'locked') lock(); });
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove([pendingKey(tabId), userKey(tabId)]));
