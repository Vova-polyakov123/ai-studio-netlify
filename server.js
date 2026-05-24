require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('.'));

const KODIK_API_KEY = process.env.KODIK_API_KEY;
if (!KODIK_API_KEY) {
    console.error('❌ Нет KODIK_API_KEY в .env');
    process.exit(1);
}

// ТОЛЬКО РАБОЧИЕ МОДЕЛИ KODIKROUTER
const MODELS = ['gemini-2.0-flash-exp', 'gpt-4o-mini', 'claude-3-haiku-20240307'];

app.post('/api/generate', async (req, res) => {
    const { prompt, system } = req.body;
    if (!prompt) {
        return res.status(400).json({ error: 'prompt required' });
    }

    let lastError = null;
    for (const model of MODELS) {
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 20000);
            const response = await fetch('https://api.kodikrouter.ru/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${KODIK_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: model,
                    messages: [
                        { role: 'system', content: system || 'Ты SMM-копирайтер. Пиши ярко, с эмодзи. Не используй * и #.' },
                        { role: 'user', content: prompt }
                    ],
                    max_tokens: 1000,
                    temperature: 0.7
                }),
                signal: controller.signal
            });
            clearTimeout(timeout);

            if (response.ok) {
                const text = await response.text();
                if (!text || text.trim() === '') {
                    throw new Error('Пустой ответ от API');
                }
                let data;
                try {
                    data = JSON.parse(text);
                } catch (e) {
                    throw new Error('Невалидный JSON от API');
                }
                const content = data.choices?.[0]?.message?.content;
                if (content) {
                    const clean = content.replace(/[*#]/g, '');
                    return res.json({ text: clean });
                } else {
                    throw new Error('Нет content в ответе');
                }
            } else {
                const errText = await response.text();
                console.error(`Модель ${model} ошибка ${response.status}: ${errText.slice(0, 200)}`);
                lastError = errText;
            }
        } catch (e) {
            console.error(`Модель ${model} исключение:`, e.message);
            lastError = e.message;
        }
    }

    // Если ни одна модель не дала ответ
    console.error('Все модели провалены:', lastError);
    res.status(500).json({ error: `AI не отвечает. Попробуйте позже. Последняя ошибка: ${lastError || 'неизвестно'}` });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Сервер запущен на порту ${PORT}, ключ установлен`));