function list(value) {
    return String(value || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

function number(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return fallback;
}

function normalizeBaseUrl(value) {
    const raw = String(value || '').trim().replace(/\/+$/, '');
    if (!raw) return 'https://api.kodikrouter.ru/v1/chat/completions';
    // Поддерживаем как полный endpoint, так и базовый URL хоста.
    if (/\/chat\/completions$/i.test(raw)) return raw;
    if (/\/v1$/i.test(raw)) return `${raw}/chat/completions`;
    return `${raw}/v1/chat/completions`;
}

export const config = {
    kodikApiKey: process.env.KODIK_API_KEY || '',
    kodikBaseUrl: normalizeBaseUrl(process.env.KODIK_BASE_URL),
    // Приоритет моделей: быстрая/дешёвая первой, затем резервные.
    models: list(process.env.KODIK_MODELS).length
        ? list(process.env.KODIK_MODELS)
        : ['deepseek/deepseek-chat', 'qwen/qwen-2.5-72b-instruct'],
    maxTokens: number(process.env.AI_MAX_TOKENS, 500),
    temperature: number(process.env.AI_TEMPERATURE, 0.8),
    // Жёсткие таймауты под лимит Netlify Functions (10 сек на бесплатном тарифе).
    timeoutMs: number(process.env.AI_TIMEOUT_MS, 6000),
    totalBudgetMs: number(process.env.AI_TOTAL_BUDGET_MS, 8500),

    vkAppSecret: process.env.VK_APP_SECRET || '',
    // Строгая проверка подписи VK. По умолчанию выключена, чтобы не ломать запуск при редиректах.
    vkSignatureRequired: bool(process.env.VK_SIGNATURE_REQUIRED, false),
    // Fallback: если подпись не прошла, но есть валидный vk_user_id, разрешить базовую генерацию.
    vkAllowIdFallback: bool(process.env.VK_ALLOW_ID_FALLBACK, true),

    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

    port: number(process.env.PORT, 3000),

    defaultSystemPrompt:
        'Ты профессиональный SMM-копирайтер. Пиши по-русски, по делу, без воды, без markdown-разметки (*, #, ```). Ответ должен быть готов к публикации во ВКонтакте.',
    maxPromptLength: 2000,
};
