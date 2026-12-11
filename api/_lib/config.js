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

export const config = {
    kodikApiKey: process.env.KODIK_API_KEY || '',
    kodikBaseUrl: process.env.KODIK_BASE_URL || 'https://api.kodikrouter.ru/v1/chat/completions',
    models: list(process.env.KODIK_MODELS).length
        ? list(process.env.KODIK_MODELS)
        : ['openai/gpt-4o-mini', 'openai/gpt-4.1-mini', 'deepseek/deepseek-chat'],
    maxTokens: number(process.env.AI_MAX_TOKENS, 500),
    temperature: number(process.env.AI_TEMPERATURE, 0.8),
    timeoutMs: number(process.env.AI_TIMEOUT_MS, 6500),
    totalBudgetMs: number(process.env.AI_TOTAL_BUDGET_MS, 9000),

    vkAppSecret: process.env.VK_APP_SECRET || '',
    // Жёсткая проверка подписи VK. Можно отключить (false) для локального
    // теста через туннель, когда секрет приложения неизвестен/устарел.
    vkSignatureRequired: process.env.VK_SIGNATURE_REQUIRED !== 'false',

    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

    port: number(process.env.PORT, 3000),

    defaultSystemPrompt:
        'Ты профессиональный копирайтер. Пиши на русском, ярко, с эмодзи, без markdown-разметки (*). Ответ — только текст поста.',
    maxPromptLength: 2000,
};
