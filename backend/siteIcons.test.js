// Run with: node --test backend/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSiteIcons, getSiteDomain, imageType } = require('./siteIcons');

const DAY = 24 * 60 * 60 * 1000;
const png = (width, tag = 0) => {
    const image = Buffer.alloc(64, tag);
    image.writeUInt32BE(0x89504e47, 0);
    image.writeUInt32BE(width, 16);
    return image;
};
const reply = (body, { status = 200, headers = {} } = {}) => new Response(body, { status, headers });
const apps = (...results) => reply(JSON.stringify({ results }));

// `routes` maps a part of an address to its answer; anything else is a 404.
const setup = (routes = {}, saved = new Map()) => {
    const clock = { now: 1e12 };
    const asked = [];
    const icons = createSiteIcons({
        store: { load: async (domain) => saved.get(domain) || null, save: async (row) => { saved.set(row.domain, row); } },
        fetch: async (url) => {
            asked.push(String(url));
            const hit = Object.keys(routes).find((part) => String(url).includes(part));
            if (!hit) return reply('', { status: 404 });
            return routes[hit](String(url));
        },
        now: () => clock.now,
        spacing: 0,
        patience: 200,
    });
    return { icons, saved, asked, clock, routes };
};
const down = () => { throw new Error('network down'); };

test('uses the official app icon and keeps the image itself', async () => {
    const { icons, saved } = setup({
        'itunes.apple.com': () => apps({ bundleId: 'pt.segsocial.mobile.segsocial', artworkUrl512: 'https://art/x/512x512bb.jpg' }),
        'art/x/300x300bb.png': () => reply(png(300)),
    });
    const icon = await icons.get('www.seg-social.pt');
    assert.equal(icon.kind, 'app');
    assert.equal(icon.type, 'image/png');
    assert.deepEqual(saved.get('seg-social.pt').image, png(300));
});

test('an old address gets the icon of the service that replaced it', async () => {
    const { icons, asked, saved } = setup({ 'domain=meo.pt': () => reply(png(256)) });
    assert.deepEqual((await icons.get('logincorp.telecom.pt')).image, png(256));
    assert.ok(saved.has('meo.pt'));
    assert.ok(!asked.some((url) => url.includes('telecom.pt')));
});

test('Apple addresses show the apple, not the Apple Store bag', async () => {
    const saved = new Map([['apple.com', { domain: 'apple.com', kind: 'app', type: 'image/png', image: png(300), expiresAt: 2e12 }]]);
    const { icons, asked } = setup({ 'google.com/s2': () => reply(png(256)) }, saved);
    assert.deepEqual((await icons.get('idmsa.apple.com')).image, png(256));
    assert.ok(!asked.some((url) => url.includes('idmsa')));
    assert.ok(!asked.some((url) => url.includes('itunes')));
});

test('a saved icon is served after a restart with every source down', async () => {
    const first = setup({ 'google.com/s2': () => reply(png(256)) });
    await first.icons.get('example.com');
    const second = setup({ 'http': down }, first.saved);
    assert.deepEqual((await second.icons.get('example.com')).image, png(256));
    assert.equal(second.asked.length, 0);
});

test('an old icon is served at once and survives a failed refresh', async () => {
    const run = setup({ 'google.com/s2': () => reply(png(256)) });
    await run.icons.get('example.com');
    run.clock.now += 60 * DAY;
    delete run.routes['google.com/s2'];
    assert.deepEqual((await run.icons.get('example.com')).image, png(256));
    await run.icons.idle();
    assert.deepEqual((await run.icons.get('example.com')).image, png(256));
});

test('an app icon is never replaced by a plain site icon', async () => {
    const run = setup({
        'itunes.apple.com': () => apps({ bundleId: 'com.example.app', artworkUrl512: 'https://art/x/512x512bb.jpg' }),
        'art/x': () => reply(png(300)),
        'google.com/s2': () => reply(png(256)),
    });
    await run.icons.get('example.com');
    run.clock.now += 60 * DAY;
    run.routes['itunes.apple.com'] = () => apps();
    await run.icons.get('example.com');
    await run.icons.idle();
    assert.equal((await run.icons.get('example.com')).kind, 'app');
});

test('falls through the sources and refuses placeholders', async () => {
    const { icons } = setup({
        'google.com/s2': () => reply(Buffer.alloc(726, 1)),
        'icon.horse': () => reply(png(256), { headers: { 'x-icon-fallback': 'true' } }),
        'duckduckgo.com': () => reply(png(48, 7)),
    });
    assert.deepEqual((await icons.get('example.com')).image, png(48, 7));
});

test('a login subdomain falls back to the icon of its site', async () => {
    const { icons } = setup({ 'domain=nos.pt': () => reply(png(128)) });
    assert.deepEqual((await icons.get('conta.nos.pt')).image, png(128));
});

test('one broken source does not stop the others', async () => {
    const { icons } = setup({ 'itunes.apple.com': down, 'google.com/s2': down, 'icon.horse': () => reply(png(256)) });
    assert.deepEqual((await icons.get('example.com')).image, png(256));
});

test('a network failure is not remembered as "no icon"', async () => {
    const run = setup({ http: down });
    assert.equal(await run.icons.get('example.com'), null);
    delete run.routes.http;
    run.routes['google.com/s2'] = () => reply(png(256));
    assert.deepEqual((await run.icons.get('example.com')).image, png(256));
});

test('a site without an icon is asked again only a day later', async () => {
    const run = setup();
    assert.equal(await run.icons.get('example.com'), null);
    const { length } = run.asked;
    assert.equal(await run.icons.get('example.com'), null);
    assert.equal(run.asked.length, length);
    run.routes['google.com/s2'] = () => reply(png(256));
    run.clock.now += 2 * DAY;
    assert.deepEqual((await run.icons.get('example.com')).image, png(256));
});

test('many requests for one site cause one lookup', async () => {
    const { icons, asked } = setup({ 'google.com/s2': () => reply(png(256)) });
    await Promise.all(Array.from({ length: 20 }, () => icons.get('example.com')));
    assert.equal(asked.filter((url) => url.includes('google.com/s2')).length, 1);
});

test('a broken database still gives an icon', async () => {
    const icons = createSiteIcons({
        store: { load: down, save: down },
        fetch: async (url) => (String(url).includes('google.com/s2') ? reply(png(256)) : reply('', { status: 404 })),
        spacing: 0,
    });
    assert.deepEqual((await icons.get('example.com')).image, png(256));
});

test('home addresses are never sent outside', async () => {
    const { icons, asked } = setup({ http: () => reply(png(256)) });
    for (const host of ['192.168.1.152', 'localhost', 'tower.local', 'nas.lan', '']) assert.equal(await icons.get(host), null);
    assert.equal(asked.length, 0);
});

test('only real pictures are accepted, judged by their content', () => {
    assert.equal(imageType(png(10)), 'image/png');
    assert.equal(imageType(Buffer.from('<svg onload="x()"/>')), '');
    assert.equal(imageType(Buffer.from('<html>')), '');
});

test('finds the site of a host', () => {
    assert.equal(getSiteDomain('conta.nos.pt'), 'nos.pt');
    assert.equal(getSiteDomain('www.portaldasfinancas.gov.pt'), 'portaldasfinancas.gov.pt');
    assert.equal(getSiteDomain('login.amazon.co.uk'), 'amazon.co.uk');
});
