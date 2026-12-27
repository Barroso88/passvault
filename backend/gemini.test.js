// Run with: node --test backend/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGemini } = require('./gemini');

const answer = (value) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify(value) }] } }] }));
const failure = (status, message) => new Response(JSON.stringify({ error: { message } }), { status });
const hang = (options) => new Promise((_, reject) => { options.signal.addEventListener('abort', () => reject(options.signal.reason)); });

const setup = (replies, apiKey = 'secret-key') => {
    const asked = [];
    const ask = createGemini({
        apiKey,
        models: ['first', 'second', 'third'],
        timeout: 60,
        log: () => {},
        fetch: (url, options) => {
            const model = url.match(/models\/([^:]+)/)[1];
            asked.push(model);
            return Promise.resolve(replies[model] ? replies[model](options) : failure(503, 'overloaded'));
        },
    });
    return { ask, asked };
};

test('a model that hangs is left for the next one', async () => {
    const { ask } = setup({ first: hang, second: () => answer({ passphrase: 'ok' }) });
    assert.deepEqual(await ask('p', {}), { passphrase: 'ok' });
});

test('the model that answered is asked first the next time', async () => {
    const { ask, asked } = setup({ first: hang, second: () => answer({ a: 1 }) });
    await ask('p', {});
    await ask('p', {});
    assert.deepEqual(asked, ['first', 'second', 'second']);
});

test('overload, quota, a retired model and a broken answer move on', async () => {
    for (const reply of [() => failure(503, 'x'), () => failure(429, 'x'), () => failure(404, 'x'), () => new Response('{}'), () => { throw new Error('offline'); }]) {
        const { ask } = setup({ first: reply, second: () => answer({ a: 1 }) });
        assert.deepEqual(await ask('p', {}), { a: 1 });
    }
});

test('a refused key stops at once and is named', async () => {
    const { ask, asked } = setup({ first: () => failure(400, 'API key not valid. Please pass a valid API key.') });
    await assert.rejects(ask('p', {}), (error) => error.status === 503 && /chave/i.test(error.message));
    assert.equal(asked.length, 1);
});

test('gives up in a bounded time when every model hangs', async () => {
    const { ask } = setup({ first: hang, second: hang, third: hang });
    const started = Date.now();
    await assert.rejects(ask('p', {}), (error) => error.status === 503);
    assert.ok(Date.now() - started < 1000);
});

test('says when no key is set', async () => {
    await assert.rejects(setup({}, '').ask('p', {}), (error) => error.status === 503);
});
