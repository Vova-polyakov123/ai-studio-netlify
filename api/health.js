import { config } from './_lib/config.js';
import { setCors, sendJson, sendNoContent, sendError } from './_lib/http.js';

export default function handler(req, res) {
    setCors(req, res);

    if (req.method === 'OPTIONS') return sendNoContent(res);
    if (req.method !== 'GET') return sendError(res, 405, 'Метод не поддерживается.');

    const vkMode = !config.vkAppSecret
        ? 'disabled-no-secret'
        : config.vkSignatureRequired
            ? 'strict-signature'
            : 'soft-signature-with-fallback';

    return sendJson(res, 200, {
        ok: true,
        service: 'ai-content-studio-pro',
        serverAvailable: true,
        ai: {
            configured: Boolean(config.kodikApiKey),
            keyLength: config.kodikApiKey ? config.kodikApiKey.length : 0,
            baseUrlConfigured: Boolean(config.kodikBaseUrl),
            models: config.models,
            timeoutMs: config.timeoutMs,
            totalBudgetMs: config.totalBudgetMs,
        },
        vk: {
            signatureCheckEnabled: Boolean(config.vkAppSecret),
            signatureRequired: Boolean(config.vkSignatureRequired),
            idFallbackAllowed: Boolean(config.vkAllowIdFallback),
            mode: vkMode,
        },
        bonusService: Boolean(config.supabaseUrl && config.supabaseServiceRoleKey),
        timestamp: new Date().toISOString(),
    });
}
