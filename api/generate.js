import { config } from './_lib/config.js';
import { generateText } from './_lib/ai.js';
import {
    setCors,
    sendJson,
    sendError,
    sendNoContent,
    readJsonBody,
    getClientIp,
    checkRateLimit,
} from './_lib/http.js';
import { resolveUser, isTrustedRequest } from './_lib/vk.js';
import { getSupabase } from './_lib/supabase.js';
import { consumeBonus, refundBonus } from './_lib/bonus.js';

const RATE_LIMIT = { requests: 30, windowMs: 5 * 60 * 1000 };

export default async function handler(req, res) {
    setCors(req, res);

    if (req.method === 'OPTIONS') return sendNoContent(res);
    if (req.method !== 'POST') return sendError(res, 405, 'Метод не поддерживается');

    const user = resolveUser(req);
    const ip = getClientIp(req);
    const limit = checkRateLimit(`generate:${user.userId || ip}`, RATE_LIMIT.requests, RATE_LIMIT.windowMs);
    if (!limit.ok) {
        return sendError(res, 429, 'Слишком много запросов. Попробуйте позже.', {
            'Retry-After': String(limit.retryAfter),
        });
    }

    // Если задан VK_APP_SECRET, генерация доступна только с валидной подписью VK.
    if (!isTrustedRequest(user, req)) {
        console.warn('[generate] отклонён запрос без валидной VK-подписи:', user.userId || ip);
        return sendError(res, 401, 'Не удалось проверить пользователя VK');
    }

    let body = null;
    try {
        body = await readJsonBody(req);
    } catch {
        body = null;
    }
    if (!body || typeof body !== 'object') return sendError(res, 400, 'Некорректное тело запроса');

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const system = typeof body.system === 'string' ? body.system.trim() : '';

    if (!prompt) return sendError(res, 400, 'Промпт пуст');
    if (prompt.length > config.maxPromptLength) {
        return sendError(res, 413, `Промпт слишком длинный (макс. ${config.maxPromptLength} символов)`);
    }
    if (system.length > config.maxPromptLength) {
        return sendError(res, 413, 'Системная инструкция слишком длинная');
    }

    if (!config.kodikApiKey) {
        console.error('[generate] KODIK_API_KEY не задан');
        return sendError(res, 500, 'AI не настроен на сервере');
    }

    // Серверный учёт бонусов включается только когда есть БД и подтверждённый VK-пользователь.
    const enforceBonus = Boolean(getSupabase() && user.verified && user.userId);
    let charged = false;
    let remainingBonus = null;

    if (enforceBonus) {
        try {
            remainingBonus = await consumeBonus(user.userId, 1);
        } catch (error) {
            console.error('[generate] consumeBonus failed:', error?.message || error);
            return sendError(res, 500, 'Не удалось проверить бонусы');
        }
        if (remainingBonus === null) {
            return sendJson(res, 402, { error: 'Нет генераций', bonus: 0 });
        }
        charged = true;
    }

    try {
        const text = await generateText(prompt, system);
        return sendJson(res, 200, enforceBonus ? { text, bonus: remainingBonus } : { text });
    } catch (error) {
        console.error('[generate]', error?.code || '', error?.message || error);
        if (charged) await refundBonus(user.userId, 1);
        return sendError(res, 502, 'AI временно недоступен. Попробуйте позже.');
    }
}
