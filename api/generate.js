import { config } from './_lib/config.js';
import { generateText, AiError } from './_lib/ai.js';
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
    if (req.method !== 'POST') return sendError(res, 405, 'Метод не поддерживается.');

    const user = resolveUser(req);
    const ip = getClientIp(req);
    const rateKey = `generate:${user.userId || ip}`;
    const limit = checkRateLimit(rateKey, RATE_LIMIT.requests, RATE_LIMIT.windowMs);
    if (!limit.ok) {
        return sendError(res, 429, 'Слишком много запросов. Подождите немного и попробуйте снова.', {
            'Retry-After': String(limit.retryAfter),
        });
    }

    // Проверка доверия запроса. В fallback-режиме допускаем валидный vk_user_id без подписи,
    // чтобы пользователь не упирался в вечную ошибку авторизации.
    if (!isTrustedRequest(user, req)) {
        console.warn('[generate] Запрос отклонён: нет подтверждённого VK-контекста.', {
            userId: user.userId || null,
            ip,
            reason: user.reason,
        });
        return sendError(res, 401, 'Не удалось подтвердить пользователя ВК. Откройте приложение из ВКонтакте и попробуйте ещё раз.');
    }

    let body = null;
    try {
        body = await readJsonBody(req);
    } catch {
        body = null;
    }
    if (!body || typeof body !== 'object') {
        return sendError(res, 400, 'Некорректный формат запроса.');
    }

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const system = typeof body.system === 'string' ? body.system.trim() : '';

    if (!prompt) return sendError(res, 400, 'Введите тему или задачу для генерации.');
    if (prompt.length > config.maxPromptLength) {
        return sendError(res, 413, `Слишком длинный запрос (максимум ${config.maxPromptLength} символов).`);
    }
    if (system.length > config.maxPromptLength) {
        return sendError(res, 413, 'Системная инструкция слишком длинная.');
    }

    if (!config.kodikApiKey) {
        console.error('[generate] KODIK_API_KEY не настроен.');
        return sendError(res, 500, 'AI временно не настроен. Добавьте KODIK_API_KEY в настройках сервера.');
    }

    // Серверный учёт бонусов работает только для подтверждённого VK-пользователя.
    const enforceBonus = Boolean(getSupabase() && user.verified && user.userId);
    let charged = false;
    let remainingBonus = null;

    if (enforceBonus) {
        try {
            remainingBonus = await consumeBonus(user.userId, 1);
        } catch (error) {
            console.error('[generate] consumeBonus failed:', error?.message || error);
            return sendError(res, 500, 'Не удалось проверить баланс бонусов. Попробуйте позже.');
        }
        if (remainingBonus === null) {
            return sendJson(res, 402, { error: 'Недостаточно бонусов.', bonus: 0 });
        }
        charged = true;
    }

    try {
        const text = await generateText(prompt, system);
        return sendJson(res, 200, enforceBonus ? { text, bonus: remainingBonus } : { text });
    } catch (error) {
        console.error('[generate]', error?.code || '', error?.message || error);
        if (charged) await refundBonus(user.userId, 1);

        const status = error instanceof AiError ? error.status : 502;
        const message =
            error instanceof AiError && error.code === 'AI_NOT_CONFIGURED'
                ? 'AI временно не настроен. Добавьте KODIK_API_KEY в настройках сервера.'
                : 'AI временно не ответил. Попробуйте ещё раз через несколько секунд.';

        return sendError(res, status, message);
    }
}
