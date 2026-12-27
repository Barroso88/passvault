// Finds the icon of a site once and keeps the picture itself, so it no longer depends on
// other services being up, on the visitor's network or on this server staying running.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LIFETIME = { app: 30 * DAY, site: 7 * DAY, none: DAY, unsure: HOUR };
const MAX_IMAGE_BYTES = 512 * 1024;
const MAX_IN_MEMORY = 500;
const MAX_SAVED = 5000;
const MAX_SITE_LOOKUPS = 6; // At the same time.
const MAX_APP_QUEUE = 500;

const APP_ICON_STORES = ['pt', 'us'];
const APP_ICON_SIZE = 300; // The frontend recognises app icons by this width and crops their built-in rim.
const APP_ICON_SPACING_MS = 3200; // The App Store search allows about 20 requests a minute.
const GENERIC_SUBDOMAINS = new Set(['www', 'm', 'app', 'web', 'my', 'id', 'login', 'signin', 'auth', 'sso', 'account', 'accounts', 'secure', 'portal']);
const SHARED_SECOND_LEVELS = new Set(['com', 'co', 'gov', 'gob', 'gouv', 'gv', 'org', 'net', 'edu', 'ac', 'mil', 'nom', 'or', 'ne', 'go', 'ltd', 'plc', 'nhs']);
const GOOGLE_GLOBE_BYTES = 726;

// Addresses still saved in old passwords, for services that were renamed, bought or moved.
const MOVED_SITES = {
    'telecom.pt': 'meo.pt',
    'altice.pt': 'meo.pt',
    'nordaccount.com': 'nordvpn.com',
    'jumbo.pt': 'auchan.pt',
    'minipreco.pt': 'auchan.pt',
    'sef.pt': 'aima.gov.pt',
    'min-saude.pt': 'sns24.gov.pt',
    'lgaccount.com': 'lg.com',
    'tuyaus.com': 'tuya.com',
    'tplinkra.com': 'tp-link.com',
    'immedia-semi.com': 'blinkforhome.com',
    'coolkit.cc': 'ewelink.cc',
    'endesaclientes.pt': 'endesa.pt',
};

// Apple's own addresses match the Apple Store app, whose picture is a shopping bag and not the apple.
// TV and Music are apps of their own.
const wantsSiteIcon = (domain) => getSiteDomain(domain) === 'apple.com' && !/^(tv|music)\./.test(domain);

const normalizeDomain = (value = '') => {
    try {
        const raw = String(value || '').trim();
        const { hostname } = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
        return hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    } catch {
        return '';
    }
};

const isPublicDomain = (host) => host.includes('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[')
    && !/\.(local|localdomain|localhost|lan|home|internal|arpa|test)$/.test(host);

// Domain without subdomains: "conta.nos.pt" -> "nos.pt", "www.portaldasfinancas.gov.pt" -> "portaldasfinancas.gov.pt".
const getSiteDomain = (host = '') => {
    const parts = host.replace(/^www\./, '').split('.');
    const shared = parts.length > 2 && parts.at(-1).length === 2 && SHARED_SECOND_LEVELS.has(parts.at(-2));
    return parts.slice(shared ? -3 : -2).join('.');
};

const hostOf = (url = '') => {
    try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
};

// The kind of picture, judged by its content. SVG is left out because it can carry scripts.
const imageType = (data) => {
    if (data.length < 12) return '';
    if (data.readUInt32BE(0) === 0x89504e47) return 'image/png';
    if (data.readUIntBE(0, 3) === 0xffd8ff) return 'image/jpeg';
    if (data.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
    if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    if (data.readUInt32BE(0) === 0x00000100) return 'image/x-icon';
    return '';
};

// In every lookup below: an icon when found, null when there is none, undefined when it could not be checked.
function createSiteIcons({ store, fetch = globalThis.fetch, now = Date.now, spacing = APP_ICON_SPACING_MS, patience = 2500 }) {
    const memory = new Map(); // domain -> row
    const jobs = new Map(); // domain -> Promise of its row
    const background = new Set();
    let appQueue = Promise.resolve();
    let appsWaiting = 0;
    let nextAppRequestAt = 0;
    let siteLookups = 0;
    const siteWaiters = [];

    const remember = (row) => {
        memory.delete(row.domain);
        memory.set(row.domain, row);
        if (memory.size > MAX_IN_MEMORY) memory.delete(memory.keys().next().value);
        return row;
    };

    const inBackground = (promise) => {
        const task = promise.catch((error) => console.warn('Icon lookup failed:', error.message)).finally(() => background.delete(task));
        background.add(task);
    };

    const download = async (url) => {
        try {
            const response = await fetch(url, {
                redirect: 'follow',
                signal: AbortSignal.timeout(6000),
                headers: { 'User-Agent': 'Mozilla/5.0 (PassVault icons)', Accept: 'image/png,image/webp,image/*;q=0.8' },
            });
            if (response.status === 429 || response.status >= 500) return undefined;
            // icon.horse answers with a plain letter when it has no icon; that is not the site's icon.
            if (!response.ok || response.headers.get('x-icon-fallback') === 'true') return null;
            if (Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) return null;
            const image = Buffer.from(await response.arrayBuffer());
            const type = imageType(image);
            if (!type || image.length > MAX_IMAGE_BYTES) return null;
            return { type, image, width: type === 'image/png' && image.length > 24 ? image.readUInt32BE(16) : 32 };
        } catch {
            return undefined;
        }
    };

    const searchAppStore = async (term, country) => {
        const wait = nextAppRequestAt - Date.now();
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        nextAppRequestAt = Date.now() + spacing;
        const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&limit=10&country=${country}`, { signal: AbortSignal.timeout(8000) });
        if (response.status === 404) return [];
        if (!response.ok) {
            nextAppRequestAt = Date.now() + spacing * 20;
            throw new Error(`App Store search returned ${response.status}`);
        }
        return (await response.json()).results || [];
    };

    // Accepts an app that its maker links to the same site or names after its reversed domain
    // ("seg-social.pt" -> "pt.segsocial..."), or the top result when its id carries the site's name.
    const lookUpAppIcon = async (domain) => {
        const site = getSiteDomain(domain);
        const label = site.split('.')[0];
        const reversedSite = `${site.replace(/-/g, '').split('.').reverse().join('.')}.`;
        const subdomain = domain.slice(0, -site.length - 1).split('.').at(-1) || '';
        const terms = subdomain && !GENERIC_SUBDOMAINS.has(subdomain) ? [`${label} ${subdomain}`, label] : [label];
        for (const term of terms) {
            let best = null;
            for (const country of APP_ICON_STORES) {
                const apps = await searchAppStore(term, country);
                const rank = apps.findIndex((app, index) => (
                    getSiteDomain(hostOf(app.sellerUrl)) === site
                    || String(app.bundleId || '').toLowerCase().startsWith(reversedSite)
                    || (index === 0 && String(app.bundleId || '').toLowerCase().split('.').includes(label))
                ));
                if (rank >= 0 && apps[rank].artworkUrl512 && (!best || rank < best.rank)) {
                    best = { rank, url: apps[rank].artworkUrl512.replace(/\/[^/]+$/, `/${APP_ICON_SIZE}x${APP_ICON_SIZE}bb.png`) };
                }
                if (best?.rank === 0) break;
            }
            if (best) {
                const icon = await download(best.url);
                return icon && { ...icon, kind: 'app' };
            }
        }
        return null;
    };

    // One at a time, because the App Store limits how often it can be asked.
    const findAppIcon = (domain) => {
        if (appsWaiting >= MAX_APP_QUEUE) return Promise.resolve(undefined);
        appsWaiting += 1;
        const job = appQueue.then(() => lookUpAppIcon(domain)).catch((error) => {
            console.warn('App icon lookup failed:', error.message);
            return undefined;
        }).finally(() => { appsWaiting -= 1; });
        appQueue = job;
        return job;
    };

    const findSiteIcon = async (domain) => {
        if (siteLookups >= MAX_SITE_LOOKUPS) await new Promise((resolve) => siteWaiters.push(resolve));
        else siteLookups += 1;
        try {
            // Some sites (e.g. www.portaldasfinancas.gov.pt) only have an icon under the exact host they
            // serve, and login subdomains often have none of their own, so every variant is tried.
            const site = getSiteDomain(domain);
            const hosts = [...new Set([domain, `www.${domain}`, site, `www.${site}`])].map(encodeURIComponent);
            const sources = [
                (host) => `https://www.google.com/s2/favicons?domain=${host}&sz=256`,
                (host) => `https://icon.horse/icon/${host}`,
                (host) => `https://icons.duckduckgo.com/ip3/${host}.ico`,
            ];
            let best = null;
            let unsure = false;
            for (const source of sources) {
                for (const host of hosts) {
                    const icon = await download(source(host));
                    if (icon === undefined) {
                        unsure = true;
                        break; // This service is not answering; go on to the next one.
                    }
                    if (icon && icon.image.length !== GOOGLE_GLOBE_BYTES) {
                        if (!best || icon.width > best.width) best = icon;
                        break;
                    }
                }
                if (best?.width >= 128) break;
            }
            if (best) return { ...best, kind: 'site' };
            return unsure ? undefined : null;
        } finally {
            const next = siteWaiters.shift();
            if (next) next();
            else siteLookups -= 1;
        }
    };

    // Saves a result without ever trading a good icon for a lesser one or for nothing.
    const keep = async (domain, old, icon, lifetime) => {
        const lesser = old?.image && (!icon || (old.kind === 'app' && icon.kind !== 'app'));
        const { kind = 'none', type = null, image = null } = lesser ? old : icon || {};
        const row = remember({ domain, kind, type, image, expiresAt: now() + (lifetime || LIFETIME[kind]) });
        await Promise.resolve().then(() => store.save(row)).catch((error) => console.warn('Icon not saved:', error.message));
        return row;
    };

    const lookUp = async (domain, old) => {
        if (wantsSiteIcon(domain)) {
            const icon = await findSiteIcon(domain);
            if (icon) return keep(domain, old, icon);
            if (old) return keep(domain, old, icon, LIFETIME.unsure);
            return { domain, kind: 'none', type: null, image: null, expiresAt: 0 };
        }
        const patient = appsWaiting <= 2; // A whole vault shows site icons first and catches up afterwards.
        const appJob = findAppIcon(domain);
        let timer;
        const pending = Symbol('pending');
        const app = await Promise.race([appJob, new Promise((resolve) => { timer = setTimeout(resolve, patient ? patience : 0, pending); })]);
        clearTimeout(timer);
        if (app && app !== pending) return keep(domain, old, app);

        const site = await findSiteIcon(domain);
        if (app === pending) {
            inBackground(appJob.then((late) => (late || (late === null && site !== undefined) ? keep(domain, memory.get(domain) || old, late || site) : null)));
        }
        if (app === null && site !== undefined) return keep(domain, old, site);
        if (site || old) return keep(domain, old, site, LIFETIME.unsure);
        return { domain, kind: 'none', type: null, image: null, expiresAt: 0 };
    };

    const refresh = (domain, old) => {
        if (!jobs.has(domain)) jobs.set(domain, lookUp(domain, old).finally(() => jobs.delete(domain)));
        return jobs.get(domain);
    };

    // The icon of a site, or null. `beforeLookup` runs only when other services have to be asked, and may throw.
    const get = async (address, beforeLookup = () => {}) => {
        let domain = normalizeDomain(address);
        domain = MOVED_SITES[getSiteDomain(domain)] || domain;
        if (wantsSiteIcon(domain)) domain = 'apple.com'; // Login addresses have variants of the logo.
        // Addresses on the home network have no public icon and are never sent to outside services.
        if (!domain || domain.length > 253 || !isPublicDomain(domain)) return null;
        let row = memory.get(domain);
        if (!row) {
            row = await Promise.resolve().then(() => store.load(domain)).catch((error) => {
                console.warn('Saved icon not read:', error.message);
                return null;
            });
            if (row) remember(row);
        }
        if (row?.kind === 'app' && wantsSiteIcon(domain)) row = null; // The bag saved earlier.
        const fresh = row && row.expiresAt > now();
        if (!fresh && !jobs.has(domain) && !row?.image) beforeLookup();
        if (!fresh && row?.image) inBackground(refresh(domain, row));
        else if (!fresh) row = await refresh(domain, row);
        return row.image ? { ...row, final: row.expiresAt - now() > LIFETIME.unsure } : null;
    };

    const idle = async () => { while (background.size) await Promise.all(background); };

    return { get, idle };
}

const createIconStore = (pool) => ({
    ensure: () => pool.query(`
        CREATE TABLE IF NOT EXISTS site_icons (
            domain TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            type TEXT,
            image BYTEA,
            expires_at BIGINT NOT NULL
        )
    `),
    load: async (domain) => {
        const { rows: [row] } = await pool.query('SELECT * FROM site_icons WHERE domain = $1', [domain]);
        return row ? { domain, kind: row.kind, type: row.type, image: row.image && Buffer.from(row.image), expiresAt: Number(row.expires_at) } : null;
    },
    save: async ({ domain, kind, type, image, expiresAt }) => {
        await pool.query(`
            INSERT INTO site_icons (domain, kind, type, image, expires_at) VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (domain) DO UPDATE SET kind = $2, type = $3, image = $4, expires_at = $5
        `, [domain, kind, type, image, expiresAt]);
        await pool.query('DELETE FROM site_icons WHERE domain IN (SELECT domain FROM site_icons ORDER BY expires_at DESC OFFSET $1)', [MAX_SAVED]);
    },
});

module.exports = { createSiteIcons, createIconStore, getSiteDomain, imageType };
