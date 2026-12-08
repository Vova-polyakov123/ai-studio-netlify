import { setCors, sendJson, sendError, sendNoContent, checkRateLimit } from '../_lib/http.js';
import { resolveUser } from '../_lib/vk.js';
import { getSupabase } from '../_lib/supabase.js';
import { getBonus } from '../_lib/bonus.js';

export default async function handler(req, res) {
    setCors(req, res);

    if (req.method === 'OPTIONS') return sendNoContent(res);
    if (req.method !== 'GET') return sendError(res, 405, 'Метод не поддерживается');

    const user = resolveUser(req);
    if (!user.userId) return sendError(res, 401, 'Не удалось определить пользователя');
    if (!user.verified) return sendError(res, 401, 'Не удалось проверить пользователя');
    if (!getSupabase()) return sendError(res, 503, 'Бонусный сервис не настроен');

    const limit = checkRateLimit(`bonus-get:${user.userId}`, 120, 5 * 60 * 1000);
    if (!limit.ok) {
        return sendError(res, 429, 'Слишком много запросов', { 'Retry-After': String(limit.retryAfter) });
    }

    try {
        const bonus = await getBonus(user.userId);
        if (bonus === null) return sendError(res, 503, 'Бонусный сервис не настроен');
        return sendJson(res, 200, { bonus });
    } catch (error) {
        console.error('[bonus:get]', error?.message || error);
        return sendError(res, 500, 'Ошибка базы данных');
    }
}
