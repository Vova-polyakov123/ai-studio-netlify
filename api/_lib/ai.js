import { config } from './config.js';

function clean(text) {
    // Убираем markdown-звёздочки, но сохраняем хештеги (#).
    return String(text).replace(/\*/g, '').trim();
}

export class AiError extends Error {
    constructor(message, code) {
        super(message);
        this.name = 'AiError';
        this.code = code;
    }
}

/**
 * Пробует модели по очереди. Бросает AiError, если ни одна не ответила.
 */
export async function generateText(prompt, system) {
    if (!config.kodikApiKey) throw new AiError('AI не настроен на сервере', 'AI_NOT_CONFIGURED');

    let lastError = null;
    const deadline = Date.now() + config.totalBudgetMs;

    for (const model of config.models) {
        const remaining = deadline - Date.now();
        if (remaining < 1000) {
            lastError = lastError || new AiError('Истёк общий лимит времени', 'TIMEOUT');
            break;
        }

        try {
            const response = await fetch(config.kodikBaseUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${config.kodikApiKey}`,
                },
                body: JSON.stringify({
                    model,
                    messages: [
                        { role: 'system', content: system || config.defaultSystemPrompt },
                        { role: 'user', content: prompt },
                    ],
                    temperature: config.temperature,
                    max_tokens: config.maxTokens,
                }),
                signal: AbortSignal.timeout(Math.min(config.timeoutMs, remaining)),
            });

            const raw = await response.text();

            if (!response.ok) {
                console.warn(`[ai] ${model} -> HTTP ${response.status}: ${raw.slice(0, 200)}`);
                lastError = new AiError(`Модель ${model} вернула HTTP ${response.status}`, 'MODEL_HTTP_ERROR');
                continue;
            }

            let data = null;
            try {
                data = JSON.parse(raw);
            } catch {
                console.warn(`[ai] ${model} -> невалидный JSON`);
                lastError = new AiError('Невалидный ответ AI', 'BAD_JSON');
                continue;
            }

            const content = data?.choices?.[0]?.message?.content;
            if (typeof content === 'string' && content.trim()) {
                return clean(content);
            }

            console.warn(`[ai] ${model} -> пустой content`);
            lastError = new AiError('Пустой ответ AI', 'EMPTY_RESPONSE');
        } catch (error) {
            console.warn(`[ai] ${model} -> ${error?.message || error}`);
            lastError = error;
        }
    }

    throw new AiError(
        `Все модели недоступны${lastError ? `: ${lastError.message}` : ''}`,
        'ALL_MODELS_FAILED',
    );
}
