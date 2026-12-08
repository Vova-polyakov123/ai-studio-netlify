import crypto from 'node:crypto';
import { config } from './config.js';

function toParams(queryString) {
    const params = new URLSearchParams(queryString || '');
    return params;
}

/**
 * Проверка подписи launch-параметров VK Mini App.
 * sign = HMAC-SHA256(secret, "key1=value1&key2=value2...") по ключам, отсортированным по алфавиту.
 */
export function verifyLaunchParams(queryString, secret) {
    if (!queryString || !secret) return { ok: false, reason: 'missing-data', params: toParams(queryString) };

    const params = toParams(queryString);
    const sign = params.get('sign');
    if (!sign) return { ok: false, reason: 'missing-sign', params };

    params.delete('sign');
    const base = [...params.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => `${key}=${value}`)
        .join('&');

    const expected = crypto.createHmac('sha256', secret).update(base).digest('hex');
    const received = String(sign).toLowerCase();
    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    const ok = a.length === b.length && crypto.timingSafeEqual(a, b);

    return { ok, reason: ok ? null : 'bad-sign', params };
}

function normalizeUserId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Возвращает пользователя запроса.
 * verified = true только если подпись VK проверена секретом приложения.
 */
export function resolveUser(req) {
    const headerValue = req.headers?.['x-vk-query'];
    const queryString = Array.isArray(headerValue) ? headerValue[0] : headerValue || '';

    let userId = normalizeUserId(req.headers?.['x-user-id']);
    let verified = false;

    if (queryString && config.vkAppSecret) {
        const result = verifyLaunchParams(queryString, config.vkAppSecret);
        if (result.ok) {
            userId = normalizeUserId(result.params.get('vk_user_id')) || userId;
            verified = Boolean(userId);
        }
    }

    return { userId, verified };
}
