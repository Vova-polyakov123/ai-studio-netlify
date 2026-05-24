export default async function handler(req, res) {
    // Разрешаем CORS для запросов с фронта
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Метод не поддерживается' });
    }

    const { prompt, system } = req.body;
    if (!prompt) {
        return res.status(400).json({ error: 'Отсутствует prompt' });
    }

    const KODIK_API_KEY = process.env.KODIK_API_KEY;
    if (!KODIK_API_KEY) {
        console.error('KODIK_API_KEY не задан');
        return res.status(500).json({ error: 'API ключ не настроен на сервере. Добавьте переменную окружения KODIK_API_KEY в Vercel.' });
    }

    try {
        const response = await fetch('https://kodikrouter.ru/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${KODIK_API_KEY}`
            },
            body: JSON.stringify({
                model: 'openai/gpt-4o-mini',
                messages: [
                    {
                        role: 'system',
                        content: system || 'Ты профессиональный копирайтер. Пиши на русском, ярко, с эмодзи, но без символов * и #. Ответ должен быть только текстом.'
                    },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.8,
                max_tokens: 1000
            })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(`KodikRouter ошибка ${response.status}: ${errorData.error?.message || 'Неизвестная ошибка'}`);
        }

        const data = await response.json();
        const text = data.choices?.[0]?.message?.content;
        if (!text) throw new Error('Пустой ответ от AI');

        return res.status(200).json({ text: text.replace(/[*#]/g, '') });
    } catch (err) {
        console.error('API error:', err);
        return res.status(500).json({ error: `Ошибка генерации: ${err.message}` });
    }
}