export default async function handler(req, res) {
    // CORS для VK
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const { prompt, system } = req.body;
    if (!prompt || typeof prompt !== 'string' || prompt.trim() === '') {
        return res.status(400).json({ error: 'Промпт пуст' });
    }

    const apiKey = process.env.KODIK_API_KEY;
    if (!apiKey) {
        console.error('KODIK_API_KEY not set');
        return res.status(500).json({ error: 'API ключ не настроен на сервере' });
    }

    // Пробуем разные модели, если одна не работает
    const models = [
        'openai/gpt-4o-mini',
        'openai/gpt-3.5-turbo',
        'mistralai/mistral-7b-instruct'
    ];

    for (const model of models) {
        try {
            const response = await fetch('https://kodikrouter.ru/api/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: model,
                    messages: [
                        { role: 'system', content: system || 'Ты профессиональный копирайтер. Пиши на русском, ярко, с эмодзи, без * и #.' },
                        { role: 'user', content: prompt }
                    ],
                    temperature: 0.8,
                    max_tokens: 1000
                })
            });

            if (!response.ok) {
                const errText = await response.text();
                console.warn(`Модель ${model} вернула ${response.status}: ${errText}`);
                continue; // пробуем следующую модель
            }

            const data = await response.json();
            const text = data.choices?.[0]?.message?.content;
            if (text && text.length > 10) {
                return res.status(200).json({ text: text.replace(/[*#]/g, '') });
            }
        } catch (err) {
            console.warn(`Ошибка при запросе к ${model}:`, err.message);
        }
    }

    // Если все модели не сработали — возвращаем осмысленный fallback (но не локальную генерацию на клиенте)
    return res.status(200).json({
        text: `✨ Сгенерировано локально (API временно недоступен, проверьте ключ и баланс).\n\nТема: ${prompt.substring(0, 80)}...\n\n🔥 ${prompt.substring(0, 40)} — это ваш инструмент для роста. Используйте качественный контент, чтобы привлекать подписчиков и продавать.`
    });
}