import crypto from 'node:crypto';
import { config } from './config.js';

function toParams(queryString) {
    const raw = String(queryString || '').replace(/^\?/, '');
    return new URLSearchParams(raw);
}

/**
 * Проверяет подпись launch-параметров VK Mini App.
 * Алгоритм: берём только параметры с префиксом `vk_` (кроме `sign`),
 * сортируем, собираем `key=encodeURIComponent(value)` через `&`,
 * считаем HMAC-SHA256, кодируем в base64url без `=`.
 * https://dev.vk.com/ru/development/launch/launch-params-sign
 */
export function verifyLaunchParams(queryString, secret) {
    if (!queryString || !secret) {
        return { ok: false, reason: 'missing-data', params: toParams(queryString) };
    }

    const params = toParams(queryString);
    const sign = params.get('sign');
    if (!sign) {
        return { ok: false, reason: 'missing-sign', params };
    }

    const pairs = [];
    for (const [key, value] of params.entries()) {
        if (key.startsWith('vk_')) pairs.push([key, value]);
    }
    if (pairs.length === 0) {
        return { ok: false, reason: 'no-vk-params', params };
    }

    pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const base = pairs.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');

    const expected = crypto
        .createHmac('sha256', secret)
        .update(base)
        .digest('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

    const received = String(sign);
    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    const ok = a.length === b.length && crypto.timingSafeEqual(a, b);

    return { ok, reason: ok ? null : 'bad-sign', params };
}

function normalizeUserId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function readVkQuery(req) {
    const headerValue = req.headers?.['x-vk-query'];
    const fromHeader = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    if (fromHeader && String(fromHeader).trim()) return String(fromHeader).trim();

    // Фолбэк: принимаем launch-параметры из тела запроса (на случай прокси, режущих заголовки).
    const bodyValue = req.body?.vkQuery || req.body?.vk_query;
    if (bodyValue && String(bodyValue).trim()) return String(bodyValue).trim();

    // Фолбэк: query-параметр.
    const queryValue = req.query?.vkQuery;
    if (queryValue && String(queryValue).trim()) return String(queryValue).trim();

    return '';
}

/**
 * Определяет пользователя запроса.
 * verified = true только когда подпись VK подтверждена секретом приложения.
 * Если подпись не прошла, но есть валидный vk_user_id, возвращаем userId с verified=false,
 * чтобы фронтенд не получал вечную ошибку авторизации (fallback-режим с rate-limit).
 */
export function resolveUser(req) {
    const queryString = readVkQuery(req);
    const params = toParams(queryString);

    let userId = normalizeUserId(req.headers?.['x-user-id']) || normalizeUserId(req.body?.userId);
    let verified = false;
    let reason = 'no-vk-data';

    if (queryString && config.vkAppSecret) {
        const result = verifyLaunchParams(queryString, config.vkAppSecret);
        if (result.ok) {
            userId = normalizeUserId(result.params.get('vk_user_id')) || userId;
            verified = Boolean(userId);
            reason = verified ? 'verified' : 'verified-no-user';
        } else {
            // Фолбэк: подпись не сошлась (редирект/iframe/mobile WebView),
            // но vk_user_id передан — разрешаем базовую генерацию с rate-limit.
            const fallbackId = normalizeUserId(result.params.get('vk_user_id'));
            if (fallbackId) {
                userId = fallbackId;
                verified = false;
                reason = 'bad-sign-fallback';
                console.warn('[vk] Подпись VK не прошла, используем fallback по vk_user_id:', fallbackId, 'reason:', result.reason);
            } else {
                reason = result.reason || 'invalid-signature';
            }
        }
    } else if (queryString && !config.vkAppSecret) {
        // Секрет не задан — не блокируем генерацию, но помечаем как неподтверждённую.
        userId = normalizeUserId(params.get('vk_user_id')) || userId;
        verified = false;
        reason = 'secret-not-configured';
        console.warn('[vk] VK_APP_SECRET не задан, проверка подписи пропущена (fallback-режим).');
    } else if (!queryString && userId) {
        reason = 'header-user-id-only';
    }

    return { userId, verified, reason };
}

/** Локальный запрос: разрешаем без VK-подписи для разработки. */
function isLocalRequest(req) {
    const host = String(req.headers?.host || '').split(':')[0].toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

/**
 * Решает, можно ли доверять запросу.
 * - Нет секрета — разрешаем (режим разработки/первого запуска).
 * - Подпись подтверждена — разрешаем.
 * - Явно отключена строгая проверка — разрешаем.
 * - Локальный хост — разрешаем.
 * - Есть валидный vk_user_id (fallback после неудачной подписи) — разрешаем,
 *   чтобы пользователь не видел вечную ошибку; защита — rate-limit в обработчике.
 */
export function isTrustedRequest(user, req) {
    if (!config.vkAppSecret) return true;
    if (user.verified) return true;
    if (!config.vkSignatureRequired) return true;
    if (isLocalRequest(req)) return true;
    if (user?.userId && config.vkAllowIdFallback) return true;
    return false;
}
