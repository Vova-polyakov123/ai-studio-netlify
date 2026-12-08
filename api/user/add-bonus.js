import {
    setCors,
    sendJson,
    sendError,
    sendNoContent,
    readJsonBody,
    checkRateLimit,
} from '../_lib/http.js';
import { resolveUser } from '../_lib/vk.js';
import { getSupabase } from '../_lib/supabase.js';
import { addBonus, MAX_BONUS_AMOUNT } from '../_lib/bonus.js';

const DEFAULT_AMOUNT = 5;

export default async function handler(req, res) {
    setCors(req, res);

    if (req.method === 'OPTIONS') return sendNoContent(res);
    if (req.method !== 'POST') return sendError(res, 405, 'Метод не поддерживается');

    const user = resolveUser(req);
    if (!user.userId) return sendError(res, 401, 'Не удалось определить пользователя');
    if (!user.verified) return sendError(res, 401, 'Не удалось проверить пользователя');
    if (!getSupabase()) return sendError(res, 503, 'Бонусный сервис не настроен');

    // Ограничение, чтобы начисление нельзя было превратить в бесконечный генератор.
    const limit = checkRateLimit(`bonus-add:${user.userId}`, 20, 60 * 60 * 1000);
    if (!limit.ok) {
        return sendError(res, 429, 'Слишком часто. Попробуйте позже.', { 'Retry-After': String(limit.retryAfter) });
    }

    let body = null;
    try {
        body = await readJsonBody(req);
    } catch {
        body = null;
    }

    const requested = Number(body?.amount);
    const amount = Number.isFinite(requested)
        ? Math.min(MAX_BONUS_AMOUNT, Math.max(1, Math.trunc(requested)))
        : DEFAULT_AMOUNT;

    try {
        const bonus = await addBonus(user.userId, amount);
        if (bonus === null) return sendError(res, 503, 'Бонусный сервис не настроен');
        return sendJson(res, 200, { success: true, bonus, added: amount });
    } catch (error) {
        console.error('[bonus:add]', error?.message || error);
        return sendError(res, 500, 'Не удалось начислить бонусы');
    }
}
