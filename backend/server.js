const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const {
    generateRegistrationOptions,
    verifyRegistrationResponse,
    generateAuthenticationOptions,
    verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const app = express();
app.disable('x-powered-by');

const DIST_DIR = path.join(__dirname, '../frontend/dist');
const PUBLIC_HOST = (() => {
    try { return new URL(process.env.WEBAUTHN_ORIGIN).host; } catch { return ''; }
})();

// The page has one inline script; the policy allows exactly that one, by its fingerprint.
const inlineScriptHashes = (() => {
    try {
        const html = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
        return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
            .map(([, code]) => `'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'`);
    } catch {
        return [];
    }
})();
const CONTENT_POLICY = [
    "default-src 'self'",
    `script-src ${["'self'", ...inlineScriptHashes].join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
].join('; ');

// How the visitor reached the public address, as reported by Cloudflare or another proxy.
function visitorScheme(req) {
    try {
        const { scheme } = JSON.parse(req.headers['cf-visitor']);
        if (scheme) return scheme;
    } catch { /* not behind Cloudflare */ }
    return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
}

app.use((req, res, next) => {
    res.set({
        'Content-Security-Policy': CONTENT_POLICY,
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (PUBLIC_HOST && req.headers.host === PUBLIC_HOST) {
        const scheme = visitorScheme(req);
        if (scheme === 'http') return res.redirect(308, `https://${PUBLIC_HOST}${req.originalUrl}`);
        if (scheme === 'https') res.set('Strict-Transport-Security', 'max-age=31536000');
    }
    return next();
});

// Only the Android app, the browser extension and local development call from another origin.
const ALLOWED_ORIGIN = /^(https?:\/\/localhost(:\d+)?|capacitor:\/\/localhost|chrome-extension:\/\/[a-p]{32})$/;
app.use(cors({ origin: (origin, done) => done(null, !!origin && ALLOWED_ORIGIN.test(origin)) }));

function clientIp(req) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    const ip = String(req.headers['cf-connecting-ip'] || forwarded || req.socket.remoteAddress || '').slice(0, 64);
    // One IPv6 home owns a whole /64, so that is what counts as one visitor.
    return ip.includes(':') && !ip.includes('.') ? ip.split(':').slice(0, 4).join(':') : ip;
}

const rateWindows = new Map();
setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of rateWindows) if (entry.resetAt <= now) rateWindows.delete(key);
}, 60000).unref();

// Counts one use of `key`; throws once it was used more than `max` times within the window.
function limitRate(key, max, windowMs) {
    const now = Date.now();
    let entry = rateWindows.get(key);
    if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        rateWindows.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
        const minutes = Math.ceil((entry.resetAt - now) / 60000);
        const err = new Error(`Demasiados pedidos. Tenta novamente dentro de ${minutes} min.`);
        err.status = 429;
        throw err;
    }
}

app.use('/api', (req, res, next) => {
    try {
        limitRate(`all:${clientIp(req)}`, 1000, 60000);
        next();
    } catch (err) {
        res.status(err.status).json({ error: err.message });
    }
});
// Only requests that carry a whole vault may be large.
app.use(['/api/sync', '/api/migrate'], express.json({ limit: '10mb' }));
app.use(express.json({ limit: '200kb' }));
app.use(express.static(DIST_DIR));

app.get('/api/favicon', async (req, res) => {
    try {
        const domain = normalizeFaviconDomain(req.query.domain || req.query.url || '');
        // Addresses on the home network have no public icon and are never sent to outside services.
        if (!domain || !isPublicDomain(domain)) {
            return res.sendStatus(204);
        }

        // The official app icon is a full, borderless square; use it whenever the site has an app.
        const appIcon = await findAppIcon(domain);
        if (appIcon) {
            res.set('Cache-Control', 'private, max-age=2592000');
            return res.redirect(302, appIcon);
        }

        const siteIcon = await findSiteIcon(domain);
        if (!siteIcon) return res.sendStatus(204);
        // Checked again soon while the app icon is still being looked up.
        res.set('Cache-Control', appIcon === null ? 'private, max-age=86400' : 'no-store');
        return res.redirect(302, siteIcon);
    } catch (error) {
        console.error('Favicon probe failed:', error);
        return res.sendStatus(204);
    }
});

const pool = new Pool({
    connectionString: process.env.DATABASE_URL
});

const USER_ID = 'admin_vault';
const USER_ID_BYTES = Buffer.from(USER_ID, 'utf8');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const WEBAUTHN_RP_ID = process.env.WEBAUTHN_RP_ID || 'localhost';
const WEBAUTHN_ORIGIN = process.env.WEBAUTHN_ORIGIN || 'http://localhost:5173';
const WEB_AUTHN_NAME = 'PassVault';
const EMAIL_FROM = process.env.EMAIL_FROM || process.env.SMTP_USER || '';
const EMAIL_PROVIDER = (process.env.EMAIL_PROVIDER || (process.env.SMTP_HOST ? 'smtp' : '')).toLowerCase();
const SMTP_HOST = process.env.SMTP_HOST || '';
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASSWORD = process.env.SMTP_PASSWORD || '';
const REGISTRATION_CODE_TTL_MINUTES = Number(process.env.REGISTRATION_CODE_TTL_MINUTES || 15);
const REGISTRATION_MAX_ATTEMPTS = Number(process.env.REGISTRATION_MAX_ATTEMPTS || 5);
const ALLOWED_EMAILS = new Set(
    String(process.env.ALLOWED_EMAILS || '')
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
);
const AUTH_MAX_FAILED_ATTEMPTS = Number(process.env.AUTH_MAX_FAILED_ATTEMPTS || 5);
const AUTH_LOCKOUT_MINUTES = Number(process.env.AUTH_LOCKOUT_MINUTES || 15);
const FAVICON_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const faviconCache = new Map();

const CHALLENGE_TTL = 5 * 60000;
const pendingWebAuthn = new Map(); // challenge -> { kind, userId, expiresAt, ... }

function rememberChallenge(challenge, details) {
    const now = Date.now();
    for (const [key, entry] of pendingWebAuthn) if (entry.expiresAt <= now) pendingWebAuthn.delete(key);
    if (pendingWebAuthn.size >= 5000) pendingWebAuthn.delete(pendingWebAuthn.keys().next().value);
    pendingWebAuthn.set(challenge, { ...details, challenge, expiresAt: now + CHALLENGE_TTL });
}

// Each challenge belongs to one user and one step, and works once.
function takeChallenge(response, kind, userId) {
    let challenge;
    try {
        challenge = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8')).challenge;
    } catch {
        return null;
    }
    const entry = pendingWebAuthn.get(challenge);
    if (!entry || entry.kind !== kind || entry.userId !== userId || entry.expiresAt <= Date.now()) return null;
    pendingWebAuthn.delete(challenge);
    return entry;
}

const toBase64Url = (value) => Buffer.from(value).toString('base64url');
const fromBase64Url = (value) => Buffer.from(value, 'base64url');
const normalizeIdentifier = (value = '') => String(value || '').trim().toLowerCase();
const toCredentialIdString = (value) => {
    if (typeof value === 'string') return value;
    if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
        return toBase64Url(value);
    }
    if (value && ArrayBuffer.isView(value)) {
        return toBase64Url(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
    if (value instanceof ArrayBuffer) {
        return toBase64Url(Buffer.from(value));
    }
    return '';
};

const normalizeJson = (value, fallback) => {
    if (value == null) return fallback;
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return fallback;
        }
    }
    return value;
};

const normalizeEmail = (value = '') => String(value || '').trim().toLowerCase();
const normalizeFaviconDomain = (value = '') => {
    try {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
        return parsed.hostname.toLowerCase();
    } catch {
        return '';
    }
};

const getCachedFaviconUrl = (domain) => {
    const cached = faviconCache.get(domain);
    if (!cached) return null;
    if (cached.expiresAt <= Date.now()) {
        faviconCache.delete(domain);
        return null;
    }
    return cached.url;
};

const setCachedFaviconUrl = (domain, url) => {
    faviconCache.set(domain, {
        url,
        expiresAt: Date.now() + FAVICON_CACHE_TTL_MS,
    });
};

// Domain without subdomains: "www.portaldasfinancas.gov.pt" -> "portaldasfinancas.gov.pt".
const getSiteDomain = (host = '') => {
    const parts = host.replace(/^www\./, '').split('.');
    const hasSecondLevel = parts.length > 2 && parts.at(-1).length === 2 && parts.at(-2).length <= 3;
    return parts.slice(hasSecondLevel ? -3 : -2).join('.');
};

const isPublicDomain = (host) => host.includes('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[')
    && !/\.(local|localdomain|localhost|lan|home|internal|arpa|test)$/.test(host);

const hostOf = (url = '') => {
    try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
};

const APP_ICON_STORES = ['pt', 'us'];
const APP_ICON_SIZE = 300; // The frontend recognises app icons by this width and crops their built-in rim.
const APP_ICON_SPACING_MS = 3200; // The App Store search allows about 20 requests a minute.
const APP_ICON_QUEUE_LIMIT = 500;
const GENERIC_SUBDOMAINS = new Set(['www', 'm', 'app', 'web', 'my', 'id', 'login', 'signin', 'auth', 'sso', 'account', 'accounts', 'secure', 'portal']);
const appIconCache = new Map(); // domain -> { url: string | null, expiresAt }
const appIconJobs = new Map(); // domain -> Promise
let appIconQueue = Promise.resolve();
let nextAppIconRequestAt = 0;

const searchAppStore = async (term, country) => {
    const wait = nextAppIconRequestAt - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    nextAppIconRequestAt = Date.now() + APP_ICON_SPACING_MS;
    const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&limit=10&country=${country}`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
        nextAppIconRequestAt = Date.now() + 60 * 1000;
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
        if (best) return best.url;
    }
    return null;
};

// Resolves to the icon, to null when the site has no app, or to undefined while that is not known yet.
const findAppIcon = async (domain) => {
    const cached = appIconCache.get(domain);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    if (!appIconJobs.has(domain)) {
        if (appIconJobs.size >= APP_ICON_QUEUE_LIMIT) return undefined;
        const job = appIconQueue.then(() => lookUpAppIcon(domain)).then((url) => {
            appIconCache.set(domain, { url, expiresAt: Date.now() + (url ? 30 : 7) * FAVICON_CACHE_TTL_MS });
            return url;
        }).catch((error) => {
            console.warn('App icon lookup failed:', error.message);
            return undefined;
        }).finally(() => appIconJobs.delete(domain));
        appIconJobs.set(domain, job);
        appIconQueue = job;
    }
    // Wait briefly for a single new site; a whole vault shows site icons first and catches up on later visits.
    if (appIconJobs.size > 2) return undefined;
    return Promise.race([appIconJobs.get(domain), new Promise((resolve) => setTimeout(resolve, 2500))]);
};

const findSiteIcon = async (domain) => {
    const cached = getCachedFaviconUrl(domain);
    if (cached) return cached;

    // Some sites (e.g. www.portaldasfinancas.gov.pt) only have an icon under the exact
    // host they serve, so try the host as typed, then the bare domain, then the www variant.
    const bareHost = domain.replace(/^www\./, '');
    const hosts = [...new Set([domain, bareHost, `www.${bareHost}`])];
    const probeFirst = async (urls) => {
        for (const url of urls) {
            const probe = await probeImageUrl(url).catch(() => null);
            if (probe && probe.size !== 726) return probe; // 726 bytes is Google's generic globe.
        }
        return null;
    };
    const google = await probeFirst(hosts.map((host) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=256`));
    let best = google;
    if (!google || google.width < 128) {
        const horse = await probeFirst(hosts.map((host) => `https://icon.horse/icon/${encodeURIComponent(host)}`));
        if (horse && (!google || horse.width > google.width)) best = horse;
    }
    if (!best) return null;
    setCachedFaviconUrl(domain, best.url);
    return best.url;
};

const probeImageUrl = async (url) => {
    const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(6000),
        headers: {
            'User-Agent': 'Mozilla/5.0 (PassVault favicon probe)',
            'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
    });

    // icon.horse answers with a plain letter when it has no icon; that is not the site's icon.
    if (!response.ok || response.headers.get('x-icon-fallback') === 'true') return null;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) return null;

    const buffer = Buffer.from(await response.arrayBuffer());
    const isPng = buffer.length > 24 && buffer.readUInt32BE(0) === 0x89504e47;
    return buffer.length ? { url, size: buffer.length, width: isPng ? buffer.readUInt32BE(16) : 0 } : null;
};

const isValidEmail = (value = '') => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

const generateVerificationCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

const hashVerificationCode = (code = '') => crypto.createHash('sha256').update(String(code)).digest('hex');

const createEmailTransport = () => {
    if (EMAIL_PROVIDER === 'smtp') {
        if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD) {
            throw new Error('Configuração SMTP incompleta.');
        }

        return nodemailer.createTransport({
            host: SMTP_HOST,
            port: SMTP_PORT,
            secure: SMTP_SECURE,
            auth: {
                user: SMTP_USER,
                pass: SMTP_PASSWORD,
            },
        });
    }

    return null;
};

async function sendVerificationCodeEmail({ to, code }) {
    const transport = createEmailTransport();
    if (!transport) {
        throw new Error('Envio de email não configurado. Define SMTP_HOST/SMTP_USER/SMTP_PASSWORD.');
    }

    const subject = 'PassVault - Código de confirmação';
    const text = `O teu código de confirmação PassVault é: ${code}\n\nEste código expira em ${REGISTRATION_CODE_TTL_MINUTES} minutos.`;
    const html = `
      <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
        <h2 style="margin: 0 0 12px;">PassVault</h2>
        <p style="margin: 0 0 12px;">O teu código de confirmação é:</p>
        <div style="font-size: 28px; font-weight: 700; letter-spacing: 8px; padding: 16px 20px; background: #f3f4f6; border-radius: 12px; display: inline-block;">${code}</div>
        <p style="margin: 16px 0 0;">Este código expira em ${REGISTRATION_CODE_TTL_MINUTES} minutos.</p>
      </div>
    `;

    await transport.sendMail({
        from: EMAIL_FROM,
        to,
        subject,
        text,
        html,
    });
}

// The key that opens a vault never needs to reach the server. Apps send an auth code derived
// one-way from it ("a2:..."), and only a hash of that code is stored ("s2:...").
const AUTH_CODE_PREFIX = 'a2:';
const STORED_AUTH_PREFIX = 's2:';
const AUTH_VERSION = 2;
const sha256Base64 = (text) => crypto.createHash('sha256').update(text).digest('base64');

function toStoredAuth(received) {
    const value = String(received || '');
    if (!value) return null;
    // Apps from before this change still send the key itself: derive the code here and never store it.
    const code = value.startsWith(AUTH_CODE_PREFIX) ? value : AUTH_CODE_PREFIX + sha256Base64(`passvault-auth-v2:${value}`);
    return STORED_AUTH_PREFIX + sha256Base64(code);
}

// Replaces the keys kept by earlier versions, all tables together or none.
async function removeStoredKeys() {
    const tables = [['vaults', 'user_id'], ['vault', 'user_id'], ['registration_requests', 'identifier']];
    const changes = [];
    for (const [table, id] of tables) {
        const { rows } = await pool.query(`SELECT ${id} AS id, master_hash FROM ${table} WHERE master_hash IS NOT NULL AND master_hash NOT LIKE '${STORED_AUTH_PREFIX}%'`);
        rows.forEach((row) => changes.push({ table, id, key: row.id, before: row.master_hash, after: toStoredAuth(row.master_hash) }));
    }
    if (!changes.length) return;

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        for (const change of changes) {
            await client.query(`UPDATE ${change.table} SET master_hash = $1 WHERE ${change.id} = $2 AND master_hash = $3`, [change.after, change.key, change.before]);
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
    // Rewrite the tables so the old values do not linger in their files.
    for (const [table] of tables) {
        await pool.query(`VACUUM FULL ${table}`).catch((err) => console.warn(`Não foi possível compactar ${table}:`, err.message));
    }
    console.log(`🔐 Chaves antigas removidas da base de dados: ${changes.length}`);
}

async function ensureSchema() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(50) PRIMARY KEY,
            email TEXT UNIQUE,
            username TEXT UNIQUE,
            password_hash VARCHAR(255),
            email_verified BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS registration_requests (
            id SERIAL PRIMARY KEY,
            identifier TEXT UNIQUE,
            email TEXT UNIQUE,
            username TEXT UNIQUE,
            master_hash VARCHAR(255),
            vault_salt TEXT,
            vault_version INTEGER DEFAULT 2,
            vault_key_wrap_master JSONB,
            code_hash VARCHAR(255),
            attempts INTEGER DEFAULT 0,
            expires_at TIMESTAMP,
            used_at TIMESTAMP,
            user_id VARCHAR(50),
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS vaults (
            id SERIAL PRIMARY KEY,
            user_id VARCHAR(50) UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            master_hash VARCHAR(255),
            vault_salt TEXT,
            vault_version INTEGER DEFAULT 1,
            vault_key_wrap_master JSONB,
            webauthn_credentials JSONB,
            categories JSONB,
            passwords JSONB,
            cards JSONB,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS vault (
            id SERIAL PRIMARY KEY,
            user_id VARCHAR(50) UNIQUE,
            master_hash VARCHAR(255),
            vault_salt TEXT,
            vault_version INTEGER DEFAULT 1,
            vault_key_wrap_master JSONB,
            webauthn_credentials JSONB,
            categories JSONB,
            passwords JSONB,
            cards JSONB
        )
    `);

    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255)');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW()');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()');

    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS identifier TEXT');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS email TEXT');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS username TEXT');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS master_hash VARCHAR(255)');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS vault_salt TEXT');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS vault_version INTEGER DEFAULT 2');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS vault_key_wrap_master JSONB');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS code_hash VARCHAR(255)');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS attempts INTEGER DEFAULT 0');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS used_at TIMESTAMP');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS user_id VARCHAR(50)');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW()');
    await pool.query('ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()');

    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS vault_salt TEXT');
    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS vault_version INTEGER DEFAULT 1');
    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS vault_key_wrap_master JSONB');
    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS webauthn_credentials JSONB');
    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0');
    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW()');
    await pool.query('ALTER TABLE vaults ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()');

    await pool.query('ALTER TABLE vault ADD COLUMN IF NOT EXISTS vault_salt TEXT');
    await pool.query('ALTER TABLE vault ADD COLUMN IF NOT EXISTS vault_version INTEGER DEFAULT 1');
    await pool.query('ALTER TABLE vault ADD COLUMN IF NOT EXISTS vault_key_wrap_master JSONB');
    await pool.query('ALTER TABLE vault ADD COLUMN IF NOT EXISTS webauthn_credentials JSONB');

    await pool.query('UPDATE users SET email_verified = TRUE WHERE id = $1', [USER_ID]);
    await pool.query('UPDATE users SET email_verified = TRUE WHERE id IN (SELECT user_id FROM vaults WHERE user_id IS NOT NULL)');

    const legacyVault = await pool.query('SELECT * FROM vault WHERE user_id = $1', [USER_ID]);
    const primaryVault = await pool.query('SELECT * FROM vaults WHERE user_id = $1', [USER_ID]);
    if (legacyVault.rows[0] && !primaryVault.rows[0]) {
        const vault = legacyVault.rows[0];
        await pool.query(
            'INSERT INTO users (id, username) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, updated_at = NOW()',
            [USER_ID, 'admin']
        );
        await pool.query(
            `INSERT INTO vaults (
                user_id, master_hash, vault_salt, vault_version, vault_key_wrap_master,
                webauthn_credentials, categories, passwords, cards
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (user_id) DO UPDATE SET
                master_hash = EXCLUDED.master_hash,
                vault_salt = EXCLUDED.vault_salt,
                vault_version = EXCLUDED.vault_version,
                vault_key_wrap_master = EXCLUDED.vault_key_wrap_master,
                webauthn_credentials = EXCLUDED.webauthn_credentials,
                categories = EXCLUDED.categories,
                passwords = EXCLUDED.passwords,
                cards = EXCLUDED.cards,
                updated_at = NOW()`,
            [
                USER_ID,
                vault.master_hash,
                vault.vault_salt || null,
                vault.vault_version || 1,
                vault.vault_key_wrap_master ? JSON.stringify(vault.vault_key_wrap_master) : null,
                vault.webauthn_credentials ? JSON.stringify(vault.webauthn_credentials) : '[]',
                JSON.stringify(normalizeJson(vault.categories, [])),
                JSON.stringify(normalizeJson(vault.passwords, [])),
                JSON.stringify(normalizeJson(vault.cards, [])),
            ]
        );
    } else if (primaryVault.rows[0] && !legacyVault.rows[0]) {
        const vault = primaryVault.rows[0];
        await pool.query(
            'INSERT INTO users (id, username) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, updated_at = NOW()',
            [USER_ID, 'admin']
        );
        await pool.query(
            `INSERT INTO vault (
                user_id, master_hash, vault_salt, vault_version, vault_key_wrap_master,
                webauthn_credentials, categories, passwords, cards
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (user_id) DO UPDATE SET
                master_hash = EXCLUDED.master_hash,
                vault_salt = EXCLUDED.vault_salt,
                vault_version = EXCLUDED.vault_version,
                vault_key_wrap_master = EXCLUDED.vault_key_wrap_master,
                webauthn_credentials = EXCLUDED.webauthn_credentials,
                categories = EXCLUDED.categories,
                passwords = EXCLUDED.passwords,
                cards = EXCLUDED.cards`,
            [
                USER_ID,
                vault.master_hash,
                vault.vault_salt || null,
                vault.vault_version || 1,
                vault.vault_key_wrap_master ? JSON.stringify(vault.vault_key_wrap_master) : null,
                vault.webauthn_credentials ? JSON.stringify(vault.webauthn_credentials) : '[]',
                JSON.stringify(normalizeJson(vault.categories, [])),
                JSON.stringify(normalizeJson(vault.passwords, [])),
                JSON.stringify(normalizeJson(vault.cards, [])),
            ]
        );
    }
}

async function callGemini(prompt, schema) {
    if (!GEMINI_API_KEY) {
        const err = new Error('GEMINI_API_KEY não configurada.');
        err.status = 503;
        throw err;
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
    const payload = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: schema
        }
    };

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data?.error?.message || 'Falha ao contactar Gemini.');
        err.status = res.status;
        throw err;
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
        const err = new Error('Gemini devolveu uma resposta vazia.');
        err.status = 502;
        throw err;
    }

    return JSON.parse(text);
}

async function loadVault() {
  const primary = await pool.query('SELECT * FROM vaults WHERE user_id = $1', [USER_ID]);
  if (primary.rows[0]) return primary.rows[0];
  const legacy = await pool.query('SELECT * FROM vault WHERE user_id = $1', [USER_ID]);
  return legacy.rows[0] || null;
}

async function loadVaultByUserId(userId = USER_ID) {
    const primary = await pool.query('SELECT * FROM vaults WHERE user_id = $1', [userId]);
    if (primary.rows[0]) return primary.rows[0];
    const legacy = await pool.query('SELECT * FROM vault WHERE user_id = $1', [userId]);
    return legacy.rows[0] || null;
}

async function loadUserByIdentifier(identifier = '') {
    const normalized = normalizeIdentifier(identifier);
    if (!normalized) return null;

    const result = await pool.query(
        `SELECT id, email, username, email_verified
         FROM users
         WHERE LOWER(COALESCE(email, '')) = $1
            OR LOWER(COALESCE(username, '')) = $1
            OR LOWER(id) = $1
         LIMIT 1`,
        [normalized]
    );
    return result.rows[0] || null;
}

async function ensureUserVaultById(userId = USER_ID) {
    const vault = await loadVaultByUserId(userId);
    if (vault) return vault;

    const legacy = userId === USER_ID ? await loadVault() : null;
    if (!legacy) {
        return null;
    }

    await persistVaultRecord({
        userId,
        masterHash: legacy.master_hash,
        vaultSalt: legacy.vault_salt || null,
        vaultVersion: legacy.vault_version || 1,
        vaultKeyWrapMaster: legacy.vault_key_wrap_master || null,
        webauthnCredentials: getCredentials(legacy),
        categories: normalizeJson(legacy.categories, []),
        passwords: normalizeJson(legacy.passwords, []),
        cards: normalizeJson(legacy.cards, []),
    });

    return loadVaultByUserId(userId);
}

function getCredentials(vault) {
    return normalizeJson(vault?.webauthn_credentials, []);
}

function getCategoryName(category) {
    if (typeof category === 'string') return category;
    return category?.name || category?.title || '';
}

function isSystemCategory(name) {
    return name === 'Other';
}

function sortCategories(categories = []) {
    return (Array.isArray(categories) ? categories : [])
        .filter((category) => getCategoryName(category))
        .slice()
        .sort((a, b) => {
            const aName = getCategoryName(a);
            const bName = getCategoryName(b);
            const aSystem = isSystemCategory(aName);
            const bSystem = isSystemCategory(bName);
            if (aSystem && bSystem) return 0;
            if (aSystem) return 1;
            if (bSystem) return -1;
            return aName.localeCompare(bName, undefined, { sensitivity: 'base' });
        });
}

function getMasterWrap(vault) {
    return vault?.vault_key_wrap_master || null;
}

function generatePrfSalt() {
    return Buffer.from(crypto.randomBytes(32)).toString('base64url');
}

function buildCredentialDescriptor(cred) {
    if (!cred?.id) {
        throw new Error('Credencial biométrica inválida.');
    }
    return {
        id: toCredentialIdString(cred.id),
        type: 'public-key',
        transports: cred.transports || undefined,
    };
}

function getCredentialCounter(credential) {
    const counter = Number(credential?.counter);
    return Number.isFinite(counter) && counter >= 0 ? counter : 0;
}

const MINUTE = 60000;
const ACCOUNT_MAX_FAILURES = 60; // Wrong tries per hour on one account, from everywhere together.
const TRUSTED_FOR = 30 * 24 * 60 * MINUTE;
const failedAuthAttempts = new Map(); // `${userId}|${ip}` and `${userId}` -> { count, lockedUntil, startedAt }
const trustedVisitors = new Map(); // `${userId}|${ip}` -> last successful sign-in
setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of failedAuthAttempts) {
        if (entry.lockedUntil <= now && now - entry.startedAt > 60 * MINUTE) failedAuthAttempts.delete(key);
    }
    for (const [key, at] of trustedVisitors) if (now - at > TRUSTED_FOR) trustedVisitors.delete(key);
}, MINUTE).unref();

function failAuthLocked(lockedUntil) {
    const minutes = Math.ceil((lockedUntil - Date.now()) / MINUTE);
    const err = new Error(`Demasiadas tentativas falhadas. Tenta novamente dentro de ${minutes} min.`);
    err.status = 429;
    throw err;
}

// Wrong tries lock out whoever made them. The account as a whole only closes to places it was
// never opened from, so a stranger cannot keep its owner out.
function checkAuthLockout(userId, ip) {
    const now = Date.now();
    const visitor = failedAuthAttempts.get(`${userId}|${ip}`);
    if (visitor?.lockedUntil > now) failAuthLocked(visitor.lockedUntil);
    const account = failedAuthAttempts.get(userId);
    if (account?.lockedUntil > now && !trustedVisitors.has(`${userId}|${ip}`)) failAuthLocked(account.lockedUntil);
}

function countAuthFailure(key, max, windowMs, lockMs) {
    const now = Date.now();
    let entry = failedAuthAttempts.get(key);
    if (!entry || now - entry.startedAt > windowMs) entry = { count: 0, lockedUntil: 0, startedAt: now };
    entry.count += 1;
    if (entry.count >= max) {
        entry.count = 0;
        entry.lockedUntil = now + lockMs;
    }
    failedAuthAttempts.set(key, entry);
}

function recordAuthFailure(userId, ip) {
    countAuthFailure(`${userId}|${ip}`, AUTH_MAX_FAILED_ATTEMPTS, 60 * MINUTE, AUTH_LOCKOUT_MINUTES * MINUTE);
    countAuthFailure(userId, ACCOUNT_MAX_FAILURES, 60 * MINUTE, 60 * MINUTE);
}

function masterHashMatches(vault, hash) {
    const expected = Buffer.from(String(vault?.master_hash || ''));
    const received = Buffer.from(toStoredAuth(hash) || '');
    return expected.length > 0 && expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

function verifyMasterHash(req, vault, hash) {
    const ip = clientIp(req);
    if (vault?.user_id) checkAuthLockout(vault.user_id, ip);
    if (!masterHashMatches(vault, hash)) {
        if (vault?.user_id) recordAuthFailure(vault.user_id, ip);
        const err = new Error('Não autorizado.');
        err.status = 401;
        throw err;
    }
    failedAuthAttempts.delete(`${vault.user_id}|${ip}`);
    trustedVisitors.set(`${vault.user_id}|${ip}`, Date.now());
}

// Unknown emails get a made-up but constant answer, so nobody can find out who has an account.
const DECOY_KEY = crypto.createHash('sha256').update(`passvault-decoy:${process.env.DATABASE_URL || ''}`).digest();
const decoyBytes = (label, identifier) => crypto.createHmac('sha256', DECOY_KEY).update(`${label}:${identifier}`).digest();
function decoyUserId(identifier) {
    const hex = decoyBytes('id', identifier).toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// An unknown identifier must never fall back to the owner's vault.
async function loadRequestedVault({ userId = USER_ID, identifier = '' }) {
    const user = identifier ? await loadUserByIdentifier(identifier) : null;
    if (identifier && !user) return { user: null, id: null, vault: null };
    const id = user?.id || userId;
    return { user, id, vault: await ensureUserVaultById(id) };
}

function isRegistrationExpired(row) {
    if (!row?.expires_at) return false;
    return new Date(row.expires_at).getTime() < Date.now();
}

function currentOrigin(req) {
    return req.headers.origin || WEBAUTHN_ORIGIN;
}

async function persistVaultRecord({
    userId = USER_ID,
    masterHash,
    vaultSalt = null,
    vaultVersion = 1,
    vaultKeyWrapMaster = null,
    webauthnCredentials = [],
    categories = [],
    passwords = [],
    cards = [],
    mirrorLegacy = true,
    expectedRevision = null, // When given, nothing is written unless the vault is still at this revision.
}) {
    const nextCategories = sortCategories(normalizeJson(categories, []));
    const nextPasswords = normalizeJson(passwords, []);
    const nextCards = normalizeJson(cards, []);
    const nextCredentials = normalizeJson(webauthnCredentials, []);

    await pool.query(
        'INSERT INTO users (id) VALUES ($1) ON CONFLICT (id) DO UPDATE SET updated_at = NOW()',
        [userId]
    );

    const saved = await pool.query(
        `INSERT INTO vaults (
            user_id, master_hash, vault_salt, vault_version, vault_key_wrap_master,
            webauthn_credentials, categories, passwords, cards
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (user_id) DO UPDATE SET
            master_hash = EXCLUDED.master_hash,
            vault_salt = EXCLUDED.vault_salt,
            vault_version = EXCLUDED.vault_version,
            vault_key_wrap_master = EXCLUDED.vault_key_wrap_master,
            webauthn_credentials = EXCLUDED.webauthn_credentials,
            categories = EXCLUDED.categories,
            passwords = EXCLUDED.passwords,
            cards = EXCLUDED.cards,
            revision = vaults.revision + 1,
            updated_at = NOW()
        WHERE $10::int IS NULL OR vaults.revision = $10::int
        RETURNING revision`,
        [
            userId,
            masterHash,
            vaultSalt,
            vaultVersion,
            vaultKeyWrapMaster ? JSON.stringify(vaultKeyWrapMaster) : null,
            JSON.stringify(nextCredentials),
            JSON.stringify(nextCategories),
            JSON.stringify(nextPasswords),
            JSON.stringify(nextCards),
            expectedRevision,
        ]
    );
    if (!saved.rows[0]) {
        const err = new Error('O cofre foi alterado noutro dispositivo.');
        err.status = 409;
        throw err;
    }

    if (mirrorLegacy) {
        await pool.query(
            `INSERT INTO vault (
                user_id, master_hash, vault_salt, vault_version, vault_key_wrap_master,
                webauthn_credentials, categories, passwords, cards
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (user_id) DO UPDATE SET
                master_hash = EXCLUDED.master_hash,
                vault_salt = EXCLUDED.vault_salt,
                vault_version = EXCLUDED.vault_version,
                vault_key_wrap_master = EXCLUDED.vault_key_wrap_master,
                webauthn_credentials = EXCLUDED.webauthn_credentials,
                categories = EXCLUDED.categories,
                passwords = EXCLUDED.passwords,
                cards = EXCLUDED.cards`,
            [
                userId,
                masterHash,
                vaultSalt,
                vaultVersion,
                vaultKeyWrapMaster ? JSON.stringify(vaultKeyWrapMaster) : null,
                JSON.stringify(nextCredentials),
                JSON.stringify(nextCategories),
                JSON.stringify(nextPasswords),
                JSON.stringify(nextCards),
            ]
        );
    }

    return {
        revision: saved.rows[0].revision,
        userId,
        masterHash,
        vaultSalt,
        vaultVersion,
        vaultKeyWrapMaster,
        webauthnCredentials: nextCredentials,
        categories: nextCategories,
        passwords: nextPasswords,
        cards: nextCards,
    };
}

// Changes only the passkeys, so it can never overwrite entries saved at the same moment.
async function saveCredentials(userId, credentials) {
    const value = JSON.stringify(credentials);
    await pool.query('UPDATE vaults SET webauthn_credentials = $2, revision = revision + 1, updated_at = NOW() WHERE user_id = $1', [userId, value]);
    await pool.query('UPDATE vault SET webauthn_credentials = $2 WHERE user_id = $1', [userId, value]);
}

// Vault contents as sent to a signed-in device; entries stay encrypted.
const vaultPayload = (vault) => ({
    revision: vault.revision ?? 0,
    categories: sortCategories(normalizeJson(vault.categories, [])),
    passwords: normalizeJson(vault.passwords, []),
    cards: normalizeJson(vault.cards, []),
    vaultSalt: vault.vault_salt || null,
    vaultVersion: vault.vault_version || 1,
    vaultKeyWrapMaster: vault.vault_key_wrap_master || null,
    webauthnCredentials: getCredentials(vault),
});

const parseRevision = (value) => (Number.isInteger(value) ? value : null);

// Status
app.get('/api/status', async (req, res) => {
    try {
        const identifier = normalizeIdentifier(req.query?.identifier);
        const user = identifier ? await loadUserByIdentifier(identifier) : null;
        const vault = identifier ? (user && await loadVaultByUserId(user.id)) : await loadVault();
        const answer = {
            authVersion: AUTH_VERSION,
            isSetup: !!vault,
            user: user && vault ? { id: user.id, email: user.email || null, username: user.username || null } : null,
            vaultSalt: vault?.vault_salt || null,
            vaultVersion: vault?.vault_version || 1,
            hasPasskeys: getCredentials(vault).some((cred) => cred.wrappedVaultKey && cred.wrappedMasterHash),
        };
        const isFirstRun = !vault && !(await pool.query('SELECT 1 FROM vaults LIMIT 1')).rows[0];
        if (identifier && !vault && !isFirstRun) {
            Object.assign(answer, {
                isSetup: true,
                user: { id: decoyUserId(identifier), email: identifier, username: null },
                vaultSalt: decoyBytes('salt', identifier).subarray(0, 16).toString('base64'),
                vaultVersion: 2,
            });
        }
        res.json(answer);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Each code allows a few guesses, so limiting codes also limits guessing.
const limitCodeEmails = (email) => {
    limitRate(`code:${email}`, 6, 60 * MINUTE);
    limitRate('code', 30, 60 * MINUTE);
};

async function startRegistrationRequest({ identifier, hash, salt, vaultKeyWrapMaster }) {
    const normalized = normalizeEmail(identifier);
    if (!normalized || !isValidEmail(normalized)) {
        const err = new Error('É necessário um email válido para criar a conta.');
        err.status = 400;
        throw err;
    }
    // Same answer for both cases, so it does not tell who already has an account.
    const existingUser = await loadUserByIdentifier(normalized);
    if ((ALLOWED_EMAILS.size && !ALLOWED_EMAILS.has(normalized)) || existingUser?.email_verified) {
        const err = new Error('Não é possível criar uma conta com este email. Se já tens conta, entra com ela.');
        err.status = 403;
        throw err;
    }
    limitCodeEmails(normalized);

    const code = generateVerificationCode();
    const codeHash = hashVerificationCode(code);
    const expiresAt = new Date(Date.now() + REGISTRATION_CODE_TTL_MINUTES * 60000);
    const requestResult = await pool.query(
        `INSERT INTO registration_requests (
            identifier, email, master_hash, vault_salt, vault_version, vault_key_wrap_master,
            code_hash, attempts, expires_at, used_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, NULL, NOW())
        ON CONFLICT (identifier) DO UPDATE SET
            email = EXCLUDED.email,
            master_hash = EXCLUDED.master_hash,
            vault_salt = EXCLUDED.vault_salt,
            vault_version = EXCLUDED.vault_version,
            vault_key_wrap_master = EXCLUDED.vault_key_wrap_master,
            code_hash = EXCLUDED.code_hash,
            attempts = 0,
            expires_at = EXCLUDED.expires_at,
            used_at = NULL,
            updated_at = NOW()
        RETURNING *`,
        [
            normalized,
            normalized,
            toStoredAuth(hash),
            salt || null,
            2,
            vaultKeyWrapMaster ? JSON.stringify(vaultKeyWrapMaster) : null,
            codeHash,
            expiresAt,
        ]
    );

    await sendVerificationCodeEmail({ to: normalized, code });
    return {
        success: true,
        verificationRequired: true,
        identifier: normalized,
        expiresAt: requestResult.rows[0]?.expires_at || expiresAt,
    };
}

app.post('/api/setup', async (req, res) => {
    try {
        const result = await startRegistrationRequest(req.body || {});
        res.json(result);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/register/start', async (req, res) => {
    try {
        const result = await startRegistrationRequest(req.body || {});
        res.json(result);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/register/resend', async (req, res) => {
    const { identifier } = req.body || {};
    try {
        const normalized = normalizeEmail(identifier);
        if (!normalized) {
            return res.status(400).json({ error: 'Email inválido.' });
        }

        const request = await pool.query('SELECT * FROM registration_requests WHERE identifier = $1', [normalized]);
        const pending = request.rows[0];
        if (!pending) {
            return res.status(404).json({ error: 'Não existe um pedido de registo pendente.' });
        }
        if (pending.used_at) {
            return res.status(409).json({ error: 'Esse email já foi confirmado.' });
        }
        if (isRegistrationExpired(pending)) {
            return res.status(410).json({ error: 'O código de confirmação expirou. Cria um novo registo.' });
        }

        limitCodeEmails(normalized);
        const code = generateVerificationCode();
        const codeHash = hashVerificationCode(code);
        const expiresAt = new Date(Date.now() + REGISTRATION_CODE_TTL_MINUTES * 60000);

        await pool.query(
            `UPDATE registration_requests
             SET code_hash = $2, attempts = 0, expires_at = $3, updated_at = NOW()
             WHERE identifier = $1`,
            [normalized, codeHash, expiresAt]
        );

        await sendVerificationCodeEmail({ to: normalized, code });
        res.json({ success: true, verificationRequired: true, identifier: normalized, expiresAt });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/register/verify', async (req, res) => {
    const { identifier, code, hash } = req.body || {};
    try {
        const normalized = normalizeEmail(identifier);
        if (!normalized || !code) {
            return res.status(400).json({ error: 'Email e código são obrigatórios.' });
        }

        const request = await pool.query('SELECT * FROM registration_requests WHERE identifier = $1', [normalized]);
        const pending = request.rows[0];
        if (!pending) {
            return res.status(404).json({ error: 'Não existe um pedido pendente para este email.' });
        }
        if (pending.used_at) {
            return res.status(409).json({ error: 'Esse email já foi confirmado.' });
        }
        if (isRegistrationExpired(pending)) {
            return res.status(410).json({ error: 'O código de confirmação expirou. Pede um novo código.' });
        }
        if (Number(pending.attempts || 0) >= REGISTRATION_MAX_ATTEMPTS) {
            return res.status(429).json({ error: 'Demasiadas tentativas. Pede um novo código.' });
        }
        if (hashVerificationCode(code) !== pending.code_hash) {
            await pool.query(
                'UPDATE registration_requests SET attempts = attempts + 1, updated_at = NOW() WHERE identifier = $1',
                [normalized]
            );
            return res.status(401).json({ error: 'Código de confirmação inválido.' });
        }

        // Someone else may have restarted this registration with a password of their own.
        if (hash && toStoredAuth(hash) !== pending.master_hash) {
            return res.status(409).json({ error: 'O registo foi reiniciado noutro lado. Cria a conta outra vez.' });
        }

        const userId = crypto.randomUUID();
        await pool.query(
            'INSERT INTO users (id, email, username, email_verified) VALUES ($1, $2, $3, TRUE) ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, username = EXCLUDED.username, email_verified = TRUE, updated_at = NOW()',
            [userId, normalized, null]
        );

        await persistVaultRecord({
            userId,
            masterHash: pending.master_hash,
            vaultSalt: pending.vault_salt || null,
            vaultVersion: pending.vault_version || 2,
            vaultKeyWrapMaster: pending.vault_key_wrap_master || null,
            webauthnCredentials: [],
            categories: [],
            passwords: [],
            cards: [],
        });

        await pool.query(
            `UPDATE registration_requests
             SET used_at = NOW(), user_id = $2, updated_at = NOW()
             WHERE identifier = $1`,
            [normalized, userId]
        );

        const user = await loadUserByIdentifier(normalized);
        const vault = await loadVaultByUserId(userId);
        res.json({
            success: true,
            user: user ? { id: user.id, email: user.email || null, username: user.username || null } : null,
            userId,
            revision: vault?.revision ?? 0,
            categories: sortCategories(normalizeJson(vault?.categories, [])),
            passwords: normalizeJson(vault?.passwords, []),
            cards: normalizeJson(vault?.cards, []),
            vaultSalt: vault?.vault_salt || null,
            vaultVersion: vault?.vault_version || 2,
            vaultKeyWrapMaster: vault?.vault_key_wrap_master || null,
            webauthnCredentials: getCredentials(vault),
            verificationRequired: false,
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Login via master password
app.post('/api/login', async (req, res) => {
    const { identifier, userId, hash, knownRevision } = req.body;
    try {
        const normalized = normalizeIdentifier(identifier);
        const user = normalized
            ? await loadUserByIdentifier(normalized)
            : (userId ? await pool.query('SELECT id, email, username FROM users WHERE id = $1', [userId]).then((r) => r.rows[0] || null) : null);
        if (!normalized && !userId) {
            return res.status(400).json({ error: 'Identificador do utilizador é obrigatório.' });
        }
        if (!user) {
            const decoyId = decoyUserId(normalized || String(userId));
            const ip = clientIp(req);
            try {
                checkAuthLockout(decoyId, ip);
            } catch (lockErr) {
                return res.status(429).json({ error: lockErr.message });
            }
            recordAuthFailure(decoyId, ip);
            return res.status(401).json({ error: 'Password inválida.' });
        }
        if (user.email_verified === false) {
            return res.status(403).json({ error: 'Conta ainda não verificada. Confirma o email primeiro.' });
        }

        const vault = await loadVaultByUserId(user.id);
        if (!vault) return res.status(404).json({ error: 'Cofre não configurado.' });
        try {
            verifyMasterHash(req, vault, hash);
        } catch (authErr) {
            return res.status(authErr.status || 401).json({ error: authErr.status === 429 ? authErr.message : 'Password inválida.' });
        }

        if (parseRevision(knownRevision) !== null && knownRevision === vault.revision) {
            return res.json({ unchanged: true, revision: vault.revision });
        }

        res.json({
            user: { id: user.id, email: user.email || null, username: user.username || null },
            ...vaultPayload(vault),
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Sync vault changes
app.put('/api/sync', async (req, res) => {
    const { userId = USER_ID, hash, categories, passwords, cards, vaultSalt, vaultVersion, vaultKeyWrapMaster, webauthnCredentials, baseRevision } = req.body;
    try {
        const vault = await ensureUserVaultById(userId);
        if (!vault) return res.status(404).json({ error: 'Utilizador não encontrado.' });
        verifyMasterHash(req, vault, hash);

        const nextVersion = Number.isFinite(Number(vaultVersion)) ? Number(vaultVersion) : (vault.vault_version || 1);
        const nextWrap = typeof vaultKeyWrapMaster === 'undefined' ? vault.vault_key_wrap_master : vaultKeyWrapMaster;
        const nextCredentials = typeof webauthnCredentials === 'undefined'
            ? getCredentials(vault)
            : normalizeJson(webauthnCredentials, []);
        const saved = await persistVaultRecord({
            userId,
            masterHash: vault.master_hash,
            vaultSalt: vaultSalt || vault.vault_salt || null,
            vaultVersion: nextVersion,
            vaultKeyWrapMaster: nextWrap || null,
            webauthnCredentials: nextCredentials,
            categories,
            passwords,
            cards,
            expectedRevision: parseRevision(baseRevision),
        });
        res.json({ success: true, revision: saved.revision });
    } catch (err) {
        if (err.status === 409) {
            // Hand over the current vault so the device can merge its changes and try again.
            const current = await loadVaultByUserId(userId).catch(() => null);
            if (current) return res.status(409).json({ error: err.message, ...vaultPayload(current) });
        }
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Legacy migration to vault v2
app.post('/api/migrate', async (req, res) => {
    const {
        userId = USER_ID,
        oldHash,
        newHash,
        salt,
        categories,
        passwords,
        cards,
        vaultKeyWrapMaster,
        webauthnCredentials,
        baseRevision,
    } = req.body;
    try {
        const vault = await ensureUserVaultById(userId);
        verifyMasterHash(req, vault, oldHash);

        const nextCategories = sortCategories(normalizeJson(categories, []));
        const nextCredentials = typeof webauthnCredentials === 'undefined'
            ? getCredentials(vault)
            : normalizeJson(webauthnCredentials, []);
        const saved = await persistVaultRecord({
            userId,
            masterHash: toStoredAuth(newHash),
            vaultSalt: salt,
            vaultVersion: 2,
            vaultKeyWrapMaster: vaultKeyWrapMaster || null,
            webauthnCredentials: nextCredentials,
            categories: nextCategories,
            passwords,
            cards,
            expectedRevision: parseRevision(baseRevision),
        });

        res.json({ success: true, revision: saved.revision });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Passkeys status
app.get('/api/passkeys/status', async (req, res) => {
    try {
        const { userId, identifier } = req.query || {};
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        res.json({
            hasPasskeys: getCredentials(vault).some((cred) => cred.wrappedVaultKey),
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Register passkey options
app.post('/api/passkeys/register/options', async (req, res) => {
    const { userId, identifier, hash, label } = req.body || {};
    try {
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        verifyMasterHash(req, vault, hash);

        const credentials = getCredentials(vault);
        const prfSalt = generatePrfSalt();
        const options = await generateRegistrationOptions({
            rpName: WEB_AUTHN_NAME,
            rpID: WEBAUTHN_RP_ID,
            userID: Buffer.from((ownerId), 'utf8'),
            userName: resolvedUser?.email || resolvedUser?.username || ownerId,
            userDisplayName: 'PassVault',
            attestationType: 'none',
            authenticatorSelection: {
                residentKey: 'required',
                userVerification: 'required',
            },
            excludeCredentials: credentials.map(buildCredentialDescriptor),
        });

        rememberChallenge(options.challenge, {
            kind: 'registration',
            userId: ownerId,
            prfSalt,
            label: label || 'Passkey',
        });

        res.json({ options, prfSalt });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/passkeys/register/verify', async (req, res) => {
    const { userId, identifier, hash, response } = req.body || {};
    try {
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        verifyMasterHash(req, vault, hash);
        const pending = takeChallenge(response, 'registration', ownerId);
        if (!pending) {
            return res.status(400).json({ error: 'Nenhuma inscrição biométrica pendente.' });
        }

        const verification = await verifyRegistrationResponse({
            response,
            expectedChallenge: pending.challenge,
            expectedOrigin: currentOrigin(req),
            expectedRPID: WEBAUTHN_RP_ID,
        });

        if (!verification.verified || !verification.registrationInfo) {
            return res.status(400).json({ error: 'Falha ao verificar a biometria.' });
        }

        const { credential, counter, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
        if (!credential?.id || !credential?.publicKey) {
            return res.status(500).json({ error: 'A credencial biométrica não devolveu chave pública.' });
        }
        const credentials = getCredentials(vault).filter((cred) => cred.id !== credential.id);
        credentials.push({
            id: credential.id,
            publicKey: toBase64Url(credential.publicKey),
            counter: getCredentialCounter({ counter }),
            label: pending.label,
            prfSalt: pending.prfSalt,
            wrappedVaultKey: null,
            wrappedMasterHash: null,
            transports: response?.response?.transports || [],
            credentialDeviceType,
            credentialBackedUp,
        });

        await saveCredentials(ownerId, credentials);

        const created = credentials.find((cred) => cred.id === credential.id);
        res.json({ success: true, credential: created });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Finalize wrapping the vault key for the new credential
app.post('/api/passkeys/finish/options', async (req, res) => {
    const { userId, identifier, hash, credentialId } = req.body || {};
    try {
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        verifyMasterHash(req, vault, hash);
        const credential = getCredentials(vault).find((cred) => cred.id === credentialId);
        if (!credential) {
            return res.status(404).json({ error: 'Credencial biométrica não encontrada.' });
        }
        if (!credential.publicKey) {
            return res.status(500).json({ error: 'A credencial biométrica está incompleta.' });
        }

        const options = await generateAuthenticationOptions({
            rpID: WEBAUTHN_RP_ID,
            allowCredentials: [buildCredentialDescriptor(credential)],
            userVerification: 'required',
        });

        rememberChallenge(options.challenge, { kind: 'finalize', userId: ownerId, credentialId });

        res.json({ options, credential });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/passkeys/finish/verify', async (req, res) => {
    const { userId, identifier, hash, response, wrappedVaultKey, wrappedMasterHash } = req.body || {};
    try {
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        verifyMasterHash(req, vault, hash);
        const pending = takeChallenge(response, 'finalize', ownerId);
        if (!pending) {
            return res.status(400).json({ error: 'Nenhuma finalização biométrica pendente.' });
        }

        const storedCredential = getCredentials(vault).find((cred) => cred.id === pending.credentialId);
        if (!storedCredential) {
            return res.status(404).json({ error: 'Credencial biométrica não encontrada.' });
        }

        if (response?.id && response.id !== pending.credentialId) {
            return res.status(400).json({ error: 'A credencial biométrica seleccionada não corresponde ao registo pendente.' });
        }
        if (!wrappedVaultKey || !wrappedMasterHash) {
            return res.status(400).json({ error: 'Dados biométricos incompletos.' });
        }

        const credentialId = pending.credentialId;
        const credentials = getCredentials(vault).map((cred) => {
            if (cred.id !== credentialId) return cred;
            return {
                ...cred,
                counter: getCredentialCounter(cred),
                wrappedVaultKey,
                wrappedMasterHash,
            };
        });
        const updatedCredential = credentials.find((cred) => cred.id === credentialId);

        await saveCredentials(ownerId, credentials);

        res.json({ success: true, credential: updatedCredential });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Login via passkey
app.post('/api/passkeys/login/options', async (req, res) => {
    try {
        const { userId, identifier } = req.body || {};
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        const credentials = getCredentials(vault).filter((cred) => cred.wrappedVaultKey && cred.wrappedMasterHash);
        if (!credentials.length) {
            return res.status(404).json({ error: 'Biometria não configurada.' });
        }

        const options = await generateAuthenticationOptions({
            rpID: WEBAUTHN_RP_ID,
            allowCredentials: credentials.map(buildCredentialDescriptor),
            userVerification: 'required',
        });

        rememberChallenge(options.challenge, { kind: 'login', userId: ownerId });

        res.json({
            options,
            credentials: credentials.map((cred) => ({
                id: cred.id,
                label: cred.label || 'Passkey',
                prfSalt: cred.prfSalt,
                transports: cred.transports || [],
            })),
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/passkeys/login/verify', async (req, res) => {
    const { userId, identifier, response } = req.body || {};
    try {
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        const credentials = getCredentials(vault);
        const pending = takeChallenge(response, 'login', ownerId);
        if (!pending) {
            return res.status(400).json({ error: 'Nenhum login biométrico pendente.' });
        }

        const selectedId = response?.id;
        const credential = credentials.find((cred) => cred.id === selectedId);
        if (!credential) {
            return res.status(404).json({ error: 'Credencial biométrica não encontrada.' });
        }
        const publicKey = credential.publicKey;
        if (!publicKey) {
            return res.status(500).json({ error: 'A credencial biométrica está incompleta.' });
        }

        const verification = await verifyAuthenticationResponse({
            response,
            expectedChallenge: pending.challenge,
            expectedOrigin: currentOrigin(req),
            expectedRPID: WEBAUTHN_RP_ID,
            credential: {
                id: credential.id,
                publicKey: fromBase64Url(publicKey),
                counter: getCredentialCounter(credential),
            },
        });

        if (!verification.verified || !verification.authenticationInfo) {
            return res.status(400).json({ error: 'Falha ao validar a biometria.' });
        }

        const nextCredentials = credentials.map((cred) => {
            if (cred.id !== credential.id) return cred;
            return { ...cred, counter: verification.authenticationInfo.newCounter };
        });

        await saveCredentials(ownerId, nextCredentials);

        // The wrapped keys are only handed over once the passkey has proved itself.
        res.json({
            success: true,
            credential: { id: credential.id, wrappedVaultKey: credential.wrappedVaultKey, wrappedMasterHash: credential.wrappedMasterHash },
        });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.post('/api/passkeys/disable', async (req, res) => {
    const { userId, identifier, hash } = req.body || {};
    try {
        const { user: resolvedUser, id: ownerId, vault } = await loadRequestedVault({ userId, identifier });
        verifyMasterHash(req, vault, hash);

        await saveCredentials(ownerId, []);

        res.json({ success: true });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Gemini helper
app.post('/api/ai/generate', async (req, res) => {
    const { prompt, schema, userId, hash } = req.body || {};
    try {
        const { id, vault } = await loadRequestedVault({ userId });
        verifyMasterHash(req, vault, hash);
        limitRate(`ai:${id}`, 60, 60 * MINUTE);
    } catch (err) {
        return res.status(err.status || 500).json({ error: err.status === 401 ? 'Entra no cofre para usar a IA.' : err.message });
    }
    if (!prompt || !schema) {
        return res.status(400).json({ error: 'Prompt e schema são obrigatórios.' });
    }

    try {
        const result = await callGemini(prompt, schema);
        res.json({ result });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Never show internal paths or stack traces.
// eslint-disable-next-line no-unused-vars -- Express recognises error handlers by their four arguments
app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 413 ? 'Pedido demasiado grande.' : 'Pedido inválido.' });
});

const PORT = process.env.PORT || 3001;
ensureSchema()
    .then(removeStoredKeys)
    .then(() => {
        app.listen(PORT, () => console.log(`🚀 PassVault API a correr na porta ${PORT}`));
    })
    .catch((err) => {
        console.error('Falha ao inicializar o esquema da base de dados:', err);
        process.exit(1);
    });
