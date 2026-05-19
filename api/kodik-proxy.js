// api/kodik-proxy.js
export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { messages, temperature, max_tokens, model = 'gpt-4o-mini' } = req.body;

    try {
        const response = await fetch('https://api.kodikrouter.ru/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.KODIK_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ model, temperature, max_tokens, messages }),
        });

        const data = await response.json();
        return res.status(response.status).json(data);
    } catch (error) {
        console.error('Proxy error:', error);
        return res.status(500).json({ error: error.message });
    }
}