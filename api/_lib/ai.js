import { config } from './config.js';

function clean(text) {
    // VK не рендерит markdown: убираем разметку и лишние пустые строки.
    return String(text)
        .replace(/\r\n/g, '\n')
        .replace(/\*\*/g, '')
        .replace(/__/g, '')
        .replace(/[*`]/g, '')
        .replace(/^\s{0,3}#{1,6}\s+/gm, '')
        .replace(/^\s{0,3}[-•–—]\s+/gm, '• ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

export class AiError extends Error {
    constructor(message, code, status = 502) {
        super(message);
        this.name = 'AiError';
        this.code = code;
        this.status = status;
    }
}

function buildHeaders() {
    return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.kodikApiKey}`,
    };
}

function buildBody(model, prompt, system) {
    return JSON.stringify({
        model,
        messages: [
            { role: 'system', content: system || config.defaultSystemPrompt },
            { role: 'user', content: prompt },
        ],
        temperature: config.temperature,
        max_tokens: config.maxTokens,
    });
}

async function readResponseText(response) {
    try {
        return await response.text();
    } catch {
        return '';
    }
}

/**
 * Генерирует текст через KodikRouter с жёстким бюджетом времени.
 * Перебирает резервные модели, если первая не отвечает или вернула ошибку.
 */
export async function generateText(prompt, system) {
    if (!config.kodikApiKey) {
        throw new AiError('AI не настроен на сервере: отсутствует KODIK_API_KEY.', 'AI_NOT_CONFIGURED', 500);
    }

    const totalBudgetMs = Math.max(3000, Number(config.totalBudgetMs) || 8500);
    const perRequestMs = Math.max(2000, Number(config.timeoutMs) || 6000);
    const deadline = Date.now() + totalBudgetMs;
    let lastError = null;

    for (let index = 0; index < config.models.length; index += 1) {
        const model = config.models[index];
        const remaining = deadline - Date.now();
        // Оставляем немного времени на ответ/парсинг.
        if (remaining < 1200) {
            lastError = lastError || new AiError('Превышен общий лимит времени генерации.', 'TIMEOUT', 504);
            break;
        }

        const timeoutMs = Math.min(perRequestMs, remaining - 200);
        if (timeoutMs < 1000) break;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
            const response = await fetch(config.kodikBaseUrl, {
                method: 'POST',
                headers: buildHeaders(),
                body: buildBody(model, prompt, system),
                signal: controller.signal,
            });

            const raw = await readResponseText(response);

            if (!response.ok) {
                console.warn(`[ai] ${model} -> HTTP ${response.status}: ${raw.slice(0, 200)}`);
                lastError = new AiError(`Модель ${model} недоступна (HTTP ${response.status}).`, 'MODEL_HTTP_ERROR', 502);
                continue;
            }

            let data = null;
            try {
                data = JSON.parse(raw);
            } catch {
                console.warn(`[ai] ${model} -> невалидный JSON`);
                lastError = new AiError('AI вернул некорректный ответ.', 'BAD_JSON', 502);
                continue;
            }

            const content = data?.choices?.[0]?.message?.content;
            if (typeof content === 'string' && content.trim()) {
                return clean(content);
            }

            console.warn(`[ai] ${model} -> пустой content`);
            lastError = new AiError('AI вернул пустой ответ.', 'EMPTY_RESPONSE', 502);
        } catch (error) {
            const isTimeout = error?.name === 'AbortError' || error?.name === 'TimeoutError';
            console.warn(`[ai] ${model} -> ${error?.message || error}`);
            lastError = isTimeout
                ? new AiError(`Модель ${model} не ответила вовремя.`, 'TIMEOUT', 504)
                : new AiError(`Ошибка запроса к модели ${model}.`, 'REQUEST_FAILED', 502);
        } finally {
            clearTimeout(timer);
        }
    }

    throw lastError || new AiError('Все модели AI недоступны. Попробуйте позже.', 'ALL_MODELS_FAILED', 502);
}
