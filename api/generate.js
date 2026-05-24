export default async function handler(req, res) {
    // Разрешаем CORS для VK Mini Apps
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const { prompt, system } = req.body;
    if (!prompt) return res.status(400).json({ error: 'No prompt' });

    const apiKey = process.env.KODIK_API_KEY;
    if (!apiKey) return res.status(500).json({ error: 'KODIK_API_KEY not set' });

    try {
        const response = await fetch('https://kodikrouter.ru/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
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

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`KodikRouter error ${response.status}: ${errorText}`);
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        const text = data.choices?.[0]?.message?.content;
        if (!text) throw new Error('Empty response');
        return res.status(200).json({ text: text.replace(/[*#]/g, '') });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: err.message });
    }
}