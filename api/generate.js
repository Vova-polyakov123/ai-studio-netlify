export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const { prompt, system } = req.body;
    if (!prompt) return res.status(400).json({ error: 'No prompt' });

    const KODIK_API_KEY = process.env.KODIK_API_KEY;
    if (!KODIK_API_KEY) return res.status(500).json({ error: 'API key missing' });

    try {
        const resp = await fetch('https://kodikrouter.ru/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${KODIK_API_KEY}`
            },
            body: JSON.stringify({
                model: 'openai/gpt-4o-mini',
                messages: [
                    { role: 'system', content: system || 'Ты профессиональный копирайтер. Пиши на русском, ярко, с эмодзи, без * и #.' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.8,
                max_tokens: 1000
            })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const text = data.choices?.[0]?.message?.content;
        if (!text) throw new Error('Empty response');
        res.status(200).json({ text: text.replace(/[*#]/g, '') });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
}