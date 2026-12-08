const BODY_LIMIT_BYTES = 128 * 1024;

const DEFAULT_ALLOWED_ORIGINS = [
    'https://vk.com',
    'https://m.vk.com',
    'https://vk.ru',
    'https://m.vk.ru',
];

function allowedOrigins() {
    const extra = String(process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    return [...DEFAULT_ALLOWED_ORIGINS, ...extra];
}

function isAllowedOrigin(origin) {
    if (!origin) return false;
    if (allowedOrigins().includes(origin)) return true;
    try {
        const { hostname, protocol } = new URL(origin);
        if (protocol !== 'https:' && protocol !== 'http:') return false;
        // VK mini apps живут на поддоменах vk.com / vk.ru
        if (/(^|\.)vk\.com$/.test(hostname) || /(^|\.)vk\.ru$/.test(hostname)) return true;
        // Локальная разработка
        return hostname === 'localhost' || hostname === '127.0.0.1';
    } catch {
        return false;
    }
}

export function setCors(req, res) {
    const origin = req.headers?.origin;
    if (isAllowedOrigin(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-VK-Query, X-User-Id');
    res.setHeader('Access-Control-Max-Age', '600');
}

function writeJson(res, status, payload, extraHeaders) {
    const body = JSON.stringify(payload);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (extraHeaders) {
        for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
    }
    res.end(body);
}

export function sendJson(res, status, payload, extraHeaders) {
    writeJson(res, status, payload, extraHeaders);
}

export function sendError(res, status, message, extraHeaders) {
    writeJson(res, status, { error: message }, extraHeaders);
}

export function sendNoContent(res, status = 204) {
    res.statusCode = status;
    res.end();
}

export async function readJsonBody(req) {
    if (req.body !== undefined && req.body !== null) {
        // Express / Vercel уже распарсили тело.
        if (typeof req.body === 'string') {
            try {
                return JSON.parse(req.body);
            } catch {
                return null;
            }
        }
        return req.body;
    }

    if (!req.on) return null;

    return new Promise((resolve) => {
        let size = 0;
        const chunks = [];
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > BODY_LIMIT_BYTES) {
                resolve(null);
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (!chunks.length) return resolve(null);
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            } catch {
                resolve(null);
            }
        });
        req.on('error', () => resolve(null));
    });
}

export function getClientIp(req) {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
    const real = req.headers?.['x-real-ip'];
    if (typeof real === 'string' && real.trim()) return real.trim();
    return req.socket?.remoteAddress || 'unknown';
}

// Простой in-memory rate limit. На serverless он действует в пределах инстанса —
// это базовая защита от случайного/простого спама, не замена WAF.
const buckets = new Map();

export function checkRateLimit(key, limit, windowMs) {
    const now = Date.now();
    const bucket = buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return { ok: true, remaining: limit - 1, retryAfter: 0 };
    }

    if (bucket.count >= limit) {
        return { ok: false, remaining: 0, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
    }

    bucket.count += 1;
    return { ok: true, remaining: limit - bucket.count, retryAfter: 0 };
}

// Периодическая уборка, чтобы Map не рос бесконечно.
if (typeof setInterval === 'function') {
    const timer = setInterval(() => {
        const now = Date.now();
        for (const [key, bucket] of buckets) {
            if (now >= bucket.resetAt) buckets.delete(key);
        }
    }, 10 * 60 * 1000);
    if (typeof timer.unref === 'function') timer.unref();
}
