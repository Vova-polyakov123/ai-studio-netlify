import crypto from 'node:crypto';
import { config } from './config.js';

function toParams(queryString) {
    const raw = String(queryString || '').replace(/^\?/, '');
    return new URLSearchParams(raw);
}

/**
 * Проверка подписи launch-параметров VK Mini App.
 * Официальный алгоритм: только параметры с префиксом `vk_`, сортировка по имени,
 * `key=encodeURIComponent(value)` через `&`, HMAC-SHA256, base64url без `=`.
 * https://dev.vk.com/ru/development/launch/launch-params-sign
 */
export function verifyLaunchParams(queryString, secret) {
    if (!queryString || !secret) return { ok: false, reason: 'missing-data', params: toParams(queryString) };

    const params = toParams(queryString);
    const sign = params.get('sign');
    if (!sign) return { ok: false, reason: 'missing-sign', params };

    const pairs = [];
    for (const [key, value] of params.entries()) {
        if (key.startsWith('vk_')) pairs.push([key, value]);
    }
    if (pairs.length === 0) return { ok: false, reason: 'no-vk-params', params };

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

/** Локальная разработка: запросы с localhost не требуют VK-подписи. */
function isLocalRequest(req) {
    const host = String(req.headers?.host || '').split(':')[0].toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

/** true, если запрос пришёл из VK с валидной подписью либо проверка подписи отключена. */
export function isTrustedRequest(user, req) {
    if (!config.vkAppSecret) return true;
    if (user.verified) return true;
    if (!config.vkSignatureRequired) return true;
    return isLocalRequest(req);
}
