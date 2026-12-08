import { config } from './_lib/config.js';
import { setCors, sendJson, sendNoContent, sendError } from './_lib/http.js';

export default function handler(req, res) {
    setCors(req, res);

    if (req.method === 'OPTIONS') return sendNoContent(res);
    if (req.method !== 'GET') return sendError(res, 405, 'Метод не поддерживается');

    return sendJson(res, 200, {
        ok: true,
        aiConfigured: Boolean(config.kodikApiKey),
        models: config.models,
        vkSignatureCheck: Boolean(config.vkAppSecret),
        bonusService: Boolean(config.supabaseUrl && config.supabaseServiceRoleKey),
    });
}
