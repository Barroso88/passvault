// Asks Gemini for an answer in a given shape. Google's service at times leaves a request open for
// minutes or is overloaded, so each model gets a short time and then the next one is asked.

const failWith = (message) => Object.assign(new Error(message), { status: 503 });

function createGemini({ apiKey, models, fetch = globalThis.fetch, timeout = 8000, log = console.warn }) {
    const order = [...new Set(models)];

    const askModel = async (model, prompt, schema) => {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            signal: AbortSignal.timeout(timeout),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const message = data?.error?.message || `HTTP ${res.status}`;
            const refused = res.status === 401 || res.status === 403 || (res.status === 400 && /api key/i.test(message));
            throw Object.assign(new Error(message), { refused });
        }
        const text = (data?.candidates?.[0]?.content?.parts || []).filter((part) => !part.thought).map((part) => part.text || '').join('');
        return JSON.parse(text);
    };

    return async (prompt, schema) => {
        if (!apiKey) throw failWith('A IA não está configurada no servidor (falta GEMINI_API_KEY).');
        for (const model of [...order]) {
            try {
                const result = await askModel(model, prompt, schema);
                // The one that answers goes first next time, so a stuck model costs the wait only once.
                order.splice(order.indexOf(model), 1);
                order.unshift(model);
                return result;
            } catch (error) {
                log(`Gemini (${model}): ${error.message}`);
                if (error.refused) throw failWith('A Google recusou a chave da IA. Confirma GEMINI_API_KEY no servidor.');
            }
        }
        throw failWith('A IA da Google não está a responder. Tenta mais tarde.');
    };
}

module.exports = { createGemini };
