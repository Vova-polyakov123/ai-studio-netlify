/* AI Контент Студия PRO — клиентская логика */
(function () {
    'use strict';

    // ==================== КОНСТАНТЫ ====================
    const DEFAULT_BONUS = 10;
    const AD_BONUS = 5;
    const MAX_HISTORY = 40;
    const GENERATE_TIMEOUT_MS = 12000;
    const INIT_TIMEOUT_MS = 2000;

    const TONE_LABELS = {
        viral: 'дерзкий, вирусный, цепляющий',
        expert: 'экспертный, спокойный, убедительный',
        friendly: 'дружелюбный, тёплый, разговорный',
        selling: 'продающий, с выгодами и триггерами доверия',
    };

    const FORMAT_LABELS = {
        post: 'пост для ВКонтакте',
        story: 'короткая история/сторис-текст',
        reels: 'сценарий для Reels/Shorts/Клипов',
        plan: 'контент-план на несколько дней',
    };

    const LENGTH_LABELS = {
        short: 'короткий (до 700 символов)',
        medium: 'средний (700–1500 символов)',
        long: 'лонгрид (1500–2500 символов, структурированный)',
    };

    const TEMPLATES = [
        { icon: '🔥', title: 'Акция / скидка', desc: 'Продающий пост с выгодой, ограничением и призывом к действию.', tone: 'selling', format: 'post', length: 'medium', prompt: 'Пост для ВКонтакте о скидке 30% на [товар/услуга] до конца недели. Укажи выгоду, срочность и понятный призыв к действию.' },
        { icon: '🎬', title: 'Сценарий клипа', desc: 'Короткий сценарий для Reels/Shorts с хуком в первые секунды.', tone: 'viral', format: 'reels', length: 'short', prompt: 'Сценарий короткого видео на 30 секунд о [тема]. Нужен сильный хук в первые 2 секунды, развитие и финальный призыв.' },
        { icon: '💡', title: 'Экспертный разбор', desc: 'Полезный пост, который повышает доверие к бренду.', tone: 'expert', format: 'post', length: 'long', prompt: 'Экспертный пост-разбор на тему: [тема]. Дай понятную структуру, практические советы и вывод.' },
        { icon: '🤝', title: 'История бренда', desc: 'Тёплый пост, который сближает с аудиторией.', tone: 'friendly', format: 'story', length: 'medium', prompt: 'Расскажи короткую историю от лица бренда о том, как мы помогли клиенту решить проблему: [ситуация].' },
        { icon: '📅', title: 'Контент-план', desc: 'План публикаций на неделю с идеями и форматами.', tone: 'expert', format: 'plan', length: 'long', prompt: 'Составь контент-план на 7 дней для сообщества ВКонтакте на тему: [ниша]. Для каждого дня укажи идею, формат и цель поста.' },
        { icon: '🚀', title: 'Анонс запуска', desc: 'Сильный анонс продукта или события.', tone: 'viral', format: 'post', length: 'medium', prompt: 'Анонс запуска [продукт/событие]. Сделай интригу, покажи пользу и добавь призыв подписаться/зарегистрироваться.' },
    ];

    // ==================== СОСТОЯНИЕ ====================
    let currentUserId = null;
    let currentUserName = 'Пользователь';
    let bonusGenerations = DEFAULT_BONUS;
    let bonusMode = 'local'; // local | server
    let history = [];
    let activeTab = 'studio';
    let historyFilter = 'all';
    let isGenerating = false;
    let adInProgress = false;
    let vkQuery = extractLaunchQuery();
    let launchParamsRequested = false;
    let lastGeneratedText = '';

    // ==================== УТИЛИТЫ ====================
    function $(id) { return document.getElementById(id); }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function showToast(message, isError = false) {
        const toast = $('toast');
        if (!toast) return;
        toast.textContent = message;
        toast.classList.toggle('error', Boolean(isError));
        toast.classList.add('show');
        clearTimeout(showToast._timer);
        showToast._timer = setTimeout(() => toast.classList.remove('show'), 3200);
    }

    function delay(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function safeJsonParse(raw, fallback) {
        if (!raw) return fallback;
        try {
            return JSON.parse(raw);
        } catch {
            return fallback;
        }
    }

    function normalizeText(text) {
        return String(text || '').replace(/\r\n/g, '\n').trim();
    }

    function countWords(text) {
        const clean = normalizeText(text);
        if (!clean) return 0;
        return clean.split(/\s+/).filter(Boolean).length;
    }

    function readingTimeLabel(text) {
        const words = countWords(text);
        if (!words) return '0 с';
        const seconds = Math.max(5, Math.round((words / 180) * 60));
        if (seconds < 60) return `${seconds} с`;
        const minutes = Math.floor(seconds / 60);
        const rest = seconds % 60;
        return rest ? `${minutes} мин ${rest} с` : `${minutes} мин`;
    }

    function extractLaunchQuery() {
        const search = location.search.startsWith('?') ? location.search.slice(1) : location.search;
        if (search) return search;
        const hash = (location.hash || '').replace(/^#/, '');
        if (!hash) return '';
        const candidate = hash.startsWith('?') ? hash.slice(1) : hash;
        return /(?:^|&)vk_/.test(candidate) ? candidate : '';
    }

    function hasBridge() {
        return typeof window.vkBridge !== 'undefined' && window.vkBridge && typeof window.vkBridge.send === 'function';
    }

    function isInsideVk() {
        if (/(^|&)vk_user_id=/.test(vkQuery)) return true;
        if (/(^|\.)vk\.(com|ru)$/.test(location.hostname)) return true;
        try {
            if (document.referrer && /(^|\.)vk\.(com|ru)(\/|$)/.test(new URL(document.referrer).hostname)) return true;
            if (location.ancestorOrigins && Array.from(location.ancestorOrigins).some((o) => /(^|\.)vk\.(com|ru)$/.test(new URL(o).hostname))) {
                return true;
            }
        } catch {
            // Игнорируем ограничения доступа к referrer/ancestorOrigins.
        }
        return false;
    }

    function bridgeSend(method, params, timeoutMs = 5000) {
        return new Promise((resolve, reject) => {
            if (!hasBridge()) {
                reject(new Error('VK Bridge недоступен'));
                return;
            }

            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error(`${method}: timeout`));
            }, timeoutMs);

            const finish = (fn, value) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                fn(value);
            };

            try {
                window.vkBridge
                    .send(method, params || {})
                    .then((result) => finish(resolve, result))
                    .catch((error) => finish(reject, error));
            } catch (error) {
                finish(reject, error);
            }
        });
    }

    function withTimeout(promise, timeoutMs, fallbackValue) {
        let timer = null;
        return Promise.race([
            promise,
            new Promise((resolve) => {
                timer = setTimeout(() => resolve(fallbackValue), timeoutMs);
            }),
        ]).finally(() => {
            if (timer) clearTimeout(timer);
        });
    }
    // ==================== ХРАНИЛИЩЕ ====================
    function scopedKey(key) {
        return currentUserId ? `aistudio_${key}_${currentUserId}` : `aistudio_${key}_anon`;
    }

    function useVkStorage() {
        return hasBridge() && isInsideVk();
    }

    async function storageGet(key) {
        const fullKey = scopedKey(key);
        if (useVkStorage()) {
            try {
                const result = await bridgeSend('VKWebAppStorageGet', { keys: [fullKey] }, 2500);
                const value = result?.keys?.[0]?.value;
                if (value !== undefined && value !== null) return value;
            } catch (error) {
                console.warn('VK Storage read fallback:', error?.message || error);
            }
        }
        try {
            return localStorage.getItem(fullKey);
        } catch {
            return null;
        }
    }

    async function storageSet(key, value) {
        const fullKey = scopedKey(key);
        if (useVkStorage()) {
            try {
                await bridgeSend('VKWebAppStorageSet', { key: fullKey, value: String(value) }, 2500);
                return;
            } catch (error) {
                console.warn('VK Storage write fallback:', error?.message || error);
            }
        }
        try {
            localStorage.setItem(fullKey, String(value));
        } catch {
            // Игнорируем ошибки хранилища (приватный режим/ограничения WebView).
        }
    }

    // ==================== VK LAUNCH PARAMS / INIT ====================
    async function ensureLaunchParams() {
        if (/(?:^|&)vk_user_id=/.test(vkQuery) && /(?:^|&)sign=/.test(vkQuery)) {
            return vkQuery;
        }
        if (!hasBridge() || !isInsideVk() || launchParamsRequested) return vkQuery;
        launchParamsRequested = true;

        try {
            const params = await withTimeout(
                bridgeSend('VKWebAppGetLaunchParams', {}, 2500),
                2600,
                null
            );
            if (!params || !params.vk_user_id) return vkQuery;

            const search = new URLSearchParams();
            Object.keys(params).forEach((key) => {
                if (key === 'sign' || key.startsWith('vk_')) {
                    search.set(key, String(params[key]));
                }
            });
            const built = search.toString();
            if (built) {
                vkQuery = built;
                if (!currentUserId) currentUserId = Number(params.vk_user_id) || null;
            }
        } catch (error) {
            console.warn('Не удалось получить launch params:', error?.message || error);
        }

        return vkQuery;
    }

    async function initVkSafe() {
        // Инициализация не должна блокировать рендер: ждём максимум 2 секунды.
        if (!hasBridge()) return { inVk: false, user: null };

        const inVk = isInsideVk();
        if (!inVk) return { inVk: false, user: null };

        try {
            await withTimeout(bridgeSend('VKWebAppInit', {}, INIT_TIMEOUT_MS), INIT_TIMEOUT_MS + 100, null);
        } catch (error) {
            console.warn('VKWebAppInit ошибка (не блокируем приложение):', error?.message || error);
        }

        await ensureLaunchParams();

        let user = null;
        try {
            user = await withTimeout(bridgeSend('VKWebAppGetUserInfo', {}, 2500), 2600, null);
        } catch (error) {
            console.warn('VKWebAppGetUserInfo ошибка:', error?.message || error);
        }

        return { inVk: true, user };
    }

    // ==================== API ====================
    function apiHeaders() {
        const headers = { 'Content-Type': 'application/json' };
        if (vkQuery) headers['X-VK-Query'] = vkQuery;
        if (currentUserId && !String(currentUserId).startsWith('demo_')) {
            headers['X-User-Id'] = String(currentUserId);
        }
        return headers;
    }

    async function parseResponse(response) {
        const raw = await response.text().catch(() => '');
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch {
            return { error: raw.slice(0, 200) };
        }
    }

    async function callGenerate(prompt, system) {
        await ensureLaunchParams();

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), GENERATE_TIMEOUT_MS);

        try {
            const response = await fetch('/api/generate', {
                method: 'POST',
                headers: apiHeaders(),
                body: JSON.stringify({
                    prompt,
                    system,
                    // Дублируем launch params в теле на случай, если прокси срезает заголовок.
                    vkQuery: vkQuery || undefined,
                }),
                signal: controller.signal,
            });

            const data = await parseResponse(response);

            if (response.status === 402) {
                if (data && Number.isFinite(Number(data.bonus))) {
                    bonusGenerations = Number(data.bonus);
                    updateBonusUI();
                }
                const err = new Error('Недостаточно бонусов для генерации.');
                err.code = 'NO_BONUS';
                throw err;
            }

            if (!response.ok) {
                const message = (data && data.error) || `Ошибка сервера (HTTP ${response.status}).`;
                const err = new Error(message);
                err.status = response.status;
                throw err;
            }

            if (!data || typeof data.text !== 'string' || !data.text.trim()) {
                throw new Error('AI вернул пустой ответ. Попробуйте переформулировать запрос.');
            }

            if (Number.isFinite(Number(data.bonus))) {
                bonusGenerations = Number(data.bonus);
                updateBonusUI();
            }

            return data.text.trim();
        } catch (error) {
            if (error?.name === 'AbortError') {
                throw new Error('Сервер отвечает слишком долго. Попробуйте ещё раз — запрос был остановлен за 12 секунд.');
            }
            if (error instanceof TypeError) {
                throw new Error('Не удалось связаться с сервером. Проверьте интернет-соединение и попробуйте снова.');
            }
            throw error;
        } finally {
            clearTimeout(timer);
        }
    }
    // ==================== БОНУСЫ ====================
    function updateBonusUI() {
        const value = Math.max(0, Number(bonusGenerations) || 0);
        const pill = $('bonusPillValue');
        const balance = $('balanceValue');
        if (pill) pill.textContent = String(value);
        if (balance) balance.textContent = String(value);

        const note = $('bonusModeNote');
        if (note) {
            note.textContent = bonusMode === 'server'
                ? 'Бонусы синхронизируются с сервером для вашего VK-аккаунта.'
                : 'Бонусы сохраняются локально на этом устройстве.';
        }
    }

    async function loadBonus() {
        const isRealVkUser = currentUserId && !String(currentUserId).startsWith('demo_');
        if (isRealVkUser) {
            await ensureLaunchParams();
            try {
                const response = await fetch('/api/user/bonus', {
                    method: 'GET',
                    headers: apiHeaders(),
                    cache: 'no-store',
                });
                const data = await parseResponse(response);
                if (response.ok && data && Number.isFinite(Number(data.bonus))) {
                    bonusGenerations = Number(data.bonus);
                    bonusMode = 'server';
                    updateBonusUI();
                    return;
                }
            } catch (error) {
                console.warn('Не удалось загрузить бонусы с сервера:', error?.message || error);
            }
        }

        const stored = parseInt(await storageGet('bonus'), 10);
        bonusGenerations = Number.isFinite(stored) && stored >= 0 ? stored : DEFAULT_BONUS;
        bonusMode = 'local';
        updateBonusUI();
    }

    async function persistLocalBonus() {
        if (bonusMode === 'local') {
            await storageSet('bonus', String(Math.max(0, bonusGenerations)));
        }
    }

    async function addBonus(amount) {
        const safeAmount = Math.max(1, Number(amount) || 0);

        if (bonusMode === 'server') {
            try {
                const response = await fetch('/api/user/add-bonus', {
                    method: 'POST',
                    headers: apiHeaders(),
                    body: JSON.stringify({ amount: safeAmount, vkQuery: vkQuery || undefined }),
                });
                const data = await parseResponse(response);
                if (!response.ok || !data || !Number.isFinite(Number(data.bonus))) {
                    throw new Error((data && data.error) || 'Не удалось начислить бонусы.');
                }
                bonusGenerations = Number(data.bonus);
                updateBonusUI();
                showToast(`Начислено +${safeAmount} бонусов.`);
                return true;
            } catch (error) {
                console.warn('Ошибка начисления бонусов:', error?.message || error);
                showToast('Не удалось начислить бонусы. Попробуйте позже.', true);
                return false;
            }
        }

        bonusGenerations += safeAmount;
        await persistLocalBonus();
        updateBonusUI();
        showToast(`Начислено +${safeAmount} бонусов.`);
        return true;
    }

    async function consumeLocalBonus() {
        if (bonusGenerations <= 0) return false;
        bonusGenerations -= 1;
        await persistLocalBonus();
        updateBonusUI();
        return true;
    }

    async function showRewardedAd() {
        if (!hasBridge() || !isInsideVk()) {
            showToast('Просмотр рекламы доступен внутри ВКонтакте. В браузере бонус начислим в демо-режиме.', false);
            return true;
        }

        try {
            const check = await withTimeout(
                bridgeSend('VKWebAppCheckNativeAds', { ad_format: 'reward', use_waterfall: true }, 4000),
                4200,
                null
            );
            if (check && check.result === false) {
                // Пробуем показать всё равно — некоторые клиенты не возвращают check корректно.
                console.warn('CheckNativeAds вернул result=false, пробуем показать рекламу.');
            }

            const result = await withTimeout(
                bridgeSend('VKWebAppShowNativeAds', { ad_format: 'reward', use_waterfall: true }, 60000),
                61000,
                null
            );

            if (!result) return false;
            if (result.result === true) return true;
            return false;
        } catch (error) {
            console.warn('Ошибка показа рекламы:', error?.message || error);
            return false;
        }
    }

    async function watchAdForBonus() {
        if (adInProgress) return;
        adInProgress = true;
        const btn = $('watchAdBtn');
        if (btn) btn.disabled = true;
        try {
            showToast('Запускаем рекламу...');
            const rewarded = await showRewardedAd();
            if (rewarded) {
                await addBonus(AD_BONUS);
            } else {
                showToast('Реклама не была завершена. Бонус не начислен.', true);
            }
        } finally {
            adInProgress = false;
            if (btn) btn.disabled = false;
        }
    }

    async function ensureBonusForGeneration() {
        if (bonusMode === 'server') return true;
        if (bonusGenerations > 0) return true;

        showToast('Бонусы закончились. Посмотрите рекламу, чтобы получить +5.', true);
        return false;
    }
    // ==================== ПРОМПТ / ГЕНЕРАЦИЯ ====================
    function getSelectedValue(containerId, attr, fallback) {
        const container = $(containerId);
        const active = container ? container.querySelector('.chip.active') : null;
        return active?.dataset?.[attr] || fallback;
    }

    function buildSystemPrompt() {
        return [
            'Ты профессиональный SMM-копирайтер для ВКонтакте.',
            'Пиши по-русски, без воды, без markdown-разметки (*, #, ```).',
            'Текст должен быть готов к публикации.',
            'Используй короткие абзацы и понятную структуру.',
        ].join(' ');
    }

    function buildUserPrompt(userTask) {
        const tone = getSelectedValue('toneChips', 'tone', 'viral');
        const format = getSelectedValue('formatChips', 'format', 'post');
        const length = getSelectedValue('lengthChips', 'length', 'medium');
        const emoji = $('emojiToggle')?.checked;
        const hashtags = $('hashtagsToggle')?.checked;
        const cta = $('ctaToggle')?.checked;

        const parts = [
            `Задача: ${userTask}`,
            `Формат: ${FORMAT_LABELS[format] || FORMAT_LABELS.post}.`,
            `Стиль: ${TONE_LABELS[tone] || TONE_LABELS.viral}.`,
            `Длина: ${LENGTH_LABELS[length] || LENGTH_LABELS.medium}.`,
            emoji ? 'Используй уместные эмодзи, но не перегружай текст.' : 'Не используй эмодзи.',
            hashtags ? 'Добавь 3-5 релевантных хештегов в конце.' : 'Не добавляй хештеги.',
            cta ? 'Обязательно добавь понятный призыв к действию в конце.' : 'Призыв к действию не обязателен.',
            'Сделай текст живым, конкретным и полезным для аудитории ВКонтакте.',
        ];

        if (format === 'reels') {
            parts.push('Структура сценария: Хук (0-2 сек) — Суть — Выгода/поворот — Финальный CTA.');
        }
        if (format === 'plan') {
            parts.push('Оформи как план по дням: День, идея, формат, пример заголовка/темы.');
        }

        return parts.join('\n');
    }

    function setGeneratingState(isLoading) {
        isGenerating = isLoading;
        const btn = $('generateBtn');
        const progress = $('progressWrap');
        const fill = $('progressFill');
        const status = $('resultStatus');
        const output = $('resultOutput');

        if (btn) {
            btn.disabled = isLoading;
            btn.querySelector('.btn-text').textContent = isLoading ? 'Генерируем...' : 'Сгенерировать';
            btn.querySelector('.btn-icon').textContent = isLoading ? '⏳' : '✨';
        }
        if (progress) progress.classList.toggle('active', isLoading);
        if (fill) fill.style.width = isLoading ? '35%' : '0%';
        if (status) status.textContent = isLoading ? 'AI готовит текст...' : (lastGeneratedText ? 'Готово' : 'Готов к генерации');
        if (output) output.classList.toggle('loading', isLoading);

        // Анимация прогресса до разумного предела.
        clearInterval(setGeneratingState._timer);
        if (isLoading && fill) {
            let value = 20;
            setGeneratingState._timer = setInterval(() => {
                value = Math.min(92, value + Math.random() * 12);
                fill.style.width = `${value}%`;
            }, 450);
        }
    }

    function setResultText(text, options = {}) {
        const output = $('resultOutput');
        const status = $('resultStatus');
        const normalized = normalizeText(text);

        if (output) {
            output.textContent = normalized || 'Пустой результат.';
            output.classList.toggle('error', Boolean(options.error));
            output.classList.toggle('loading', false);
        }
        if (status) status.textContent = options.status || (options.error ? 'Ошибка' : 'Готово');

        if (!options.error && normalized) {
            lastGeneratedText = normalized;
            updateMetrics(normalized);
        } else if (options.error) {
            updateMetrics(normalized);
        }
    }

    async function handleGenerate() {
        if (isGenerating) return;

        const input = $('promptInput');
        const userTask = normalizeText(input?.value || '');
        if (!userTask) {
            showToast('Введите тему или задачу для генерации.', true);
            input?.focus();
            return;
        }
        if (userTask.length < 4) {
            showToast('Слишком короткий запрос. Добавьте пару деталей.', true);
            input?.focus();
            return;
        }

        const okBonus = await ensureBonusForGeneration();
        if (!okBonus) return;

        const prompt = buildUserPrompt(userTask);
        const system = buildSystemPrompt();

        setGeneratingState(true);
        setResultText('Готовим текст... Обычно это занимает несколько секунд.', { status: 'Генерация', error: false });
        const output = $('resultOutput');
        if (output) output.classList.add('loading');

        try {
            const text = await callGenerate(prompt, system);

            // Для локального режима списываем бонус только после успешной генерации.
            if (bonusMode === 'local') {
                await consumeLocalBonus();
            }

            setResultText(text, { status: 'Готово' });
            await addToHistory({
                id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                createdAt: new Date().toISOString(),
                prompt: userTask,
                text,
                tone: getSelectedValue('toneChips', 'tone', 'viral'),
                format: getSelectedValue('formatChips', 'format', 'post'),
                favorite: false,
            });
            showToast('Текст готов.');
        } catch (error) {
            const message = error?.message || 'Не удалось сгенерировать текст.';
            setResultText(message, { status: 'Ошибка', error: true });
            showToast(message, true);
        } finally {
            setGeneratingState(false);
        }
    }

    async function refineResult(mode) {
        const baseText = normalizeText(lastGeneratedText || $('resultOutput')?.textContent || '');
        if (!baseText || baseText.startsWith('Здесь появится готовый текст') || baseText.startsWith('Готовим текст')) {
            showToast('Сначала сгенерируйте текст.', true);
            return;
        }
        if (isGenerating) return;

        const okBonus = await ensureBonusForGeneration();
        if (!okBonus) return;

        const instructions = {
            improve: 'Улучши текст: сделай его живее, конкретнее и сильнее по структуре. Сохрани смысл.',
            shorter: 'Сократи текст примерно на 30-40%, сохрани главную мысль, пользу и призыв к действию.',
            hook: 'Сделай текст более кликбейтным и цепляющим, усили заголовок/первую строку и добавь интригу. Без токсичности и кликбейта-обмана.',
        };

        const prompt = `${instructions[mode] || instructions.improve}\n\nИсходный текст:\n${baseText}`;
        const system = buildSystemPrompt();

        setGeneratingState(true);
        setResultText('Дорабатываем текст...', { status: 'Улучшение', error: false });
        $('resultOutput')?.classList.add('loading');

        try {
            const text = await callGenerate(prompt, system);
            if (bonusMode === 'local') {
                await consumeLocalBonus();
            }
            setResultText(text, { status: 'Готово' });
            showToast('Готово.');
        } catch (error) {
            const message = error?.message || 'Не удалось доработать текст.';
            setResultText(message, { status: 'Ошибка', error: true });
            showToast(message, true);
        } finally {
            setGeneratingState(false);
        }
    }
    // ==================== ДЕЙСТВИЯ С РЕЗУЛЬТАТОМ ====================
    async function copyResult() {
        const text = normalizeText(lastGeneratedText || $('resultOutput')?.textContent || '');
        if (!text || text.startsWith('Здесь появится готовый текст')) {
            showToast('Нет текста для копирования.', true);
            return;
        }

        try {
            await navigator.clipboard.writeText(text);
            showToast('Текст скопирован.');
            if (hasBridge() && isInsideVk()) {
                bridgeSend('VKWebAppTactileImpactOccurred', { style: 'light' }, 1000).catch(() => {});
            }
        } catch {
            // Fallback для WebView/браузеров без clipboard API.
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try {
                document.execCommand('copy');
                showToast('Текст скопирован.');
            } catch {
                showToast('Не удалось скопировать текст.', true);
            } finally {
                document.body.removeChild(ta);
            }
        }
    }

    async function publishToWall() {
        const text = normalizeText(lastGeneratedText || $('resultOutput')?.textContent || '');
        if (!text || text.startsWith('Здесь появится готовый текст')) {
            showToast('Сначала сгенерируйте текст.', true);
            return;
        }
        if (!hasBridge() || !isInsideVk()) {
            showToast('Публикация на стену доступна внутри ВКонтакте.', true);
            return;
        }
        try {
            await bridgeSend('VKWebAppShowWallPostBox', { message: text }, 15000);
            showToast('Окно публикации открыто.');
        } catch (error) {
            console.warn('WallPostBox error:', error?.message || error);
            showToast('Не удалось открыть окно публикации.', true);
        }
    }

    async function shareResult() {
        const text = normalizeText(lastGeneratedText || $('resultOutput')?.textContent || '');
        if (!hasBridge() || !isInsideVk()) {
            // Фолбэк: копируем текст.
            await copyResult();
            showToast('Ссылка/текст скопированы. Поделиться можно вручную.');
            return;
        }
        try {
            // VKWebAppShare принимает link; делимся ссылкой на приложение + текст через стену при желании.
            await bridgeSend('VKWebAppShare', { link: 'https://vk.com/app54474085' }, 10000);
        } catch (error) {
            console.warn('Share error:', error?.message || error);
            // Фолбэк на стену с текстом.
            if (text && !text.startsWith('Здесь появится готовый текст')) {
                try {
                    await bridgeSend('VKWebAppShowWallPostBox', { message: text }, 15000);
                    return;
                } catch {
                    // ignore
                }
            }
            showToast('Не удалось открыть шаринг.', true);
        }
    }

    // ==================== МЕТРИКИ / ЧЕКЛИСТ ====================
    function updateMetrics(text) {
        const normalized = normalizeText(text);
        const chars = normalized.length;
        const words = countWords(normalized);
        const readTime = readingTimeLabel(normalized);

        const hasHook = normalized.length > 0 && /^[^\n]{10,}/.test(normalized);
        const hasCta = /(подпиш|напиш|остав|перейд|узнай|закаж|жми|клик|коммент|напиши|поставь|забери|регистрируй|переходи)/i.test(normalized);
        const hasHashtags = /#[\p{L}\d_]+/u.test(normalized);
        const goodLength = chars >= 250 && chars <= 1800;
        const hasParagraphs = normalized.split(/\n{2,}/).length >= 2 || (normalized.split('\n').length >= 3 && chars > 180);

        const checks = [hasHook, hasCta, hasHashtags, goodLength, hasParagraphs];
        const score = Math.round((checks.filter(Boolean).length / checks.length) * 100);

        setText('metricChars', String(chars));
        setText('metricWords', String(words));
        setText('metricReadTime', readTime);
        setText('metricScore', `${score}%`);

        toggleCheck('checkHook', hasHook);
        toggleCheck('checkCta', hasCta);
        toggleCheck('checkHashtags', hasHashtags);
        toggleCheck('checkLength', goodLength);
        toggleCheck('checkParagraphs', hasParagraphs);
    }

    function setText(id, value) {
        const el = $(id);
        if (el) el.textContent = value;
    }

    function toggleCheck(id, ok) {
        const el = $(id);
        if (el) el.classList.toggle('ok', Boolean(ok));
    }

    function updateCharCounter() {
        const input = $('promptInput');
        const counter = $('charCounter');
        if (!input || !counter) return;
        counter.textContent = `${input.value.length}/2000`;
    }

    // ==================== ИСТОРИЯ / ИЗБРАННОЕ ====================
    async function loadHistory() {
        const raw = await storageGet('history');
        const parsed = safeJsonParse(raw, []);
        history = Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.text === 'string') : [];
        renderHistory();
    }

    async function saveHistory() {
        await storageSet('history', JSON.stringify(history.slice(0, MAX_HISTORY)));
    }

    async function addToHistory(item) {
        history.unshift(item);
        if (history.length > MAX_HISTORY) history = history.slice(0, MAX_HISTORY);
        await saveHistory();
        renderHistory();
    }

    async function toggleFavorite(id) {
        const item = history.find((h) => h.id === id);
        if (!item) return;
        item.favorite = !item.favorite;
        await saveHistory();
        renderHistory();
        syncFavoriteButton();
    }

    async function deleteHistoryItem(id) {
        history = history.filter((h) => h.id !== id);
        await saveHistory();
        renderHistory();
        syncFavoriteButton();
    }

    async function clearHistory() {
        if (!history.length) {
            showToast('История уже пуста.');
            return;
        }
        history = [];
        await saveHistory();
        renderHistory();
        syncFavoriteButton();
        showToast('История очищена.');
    }

    function filteredHistory() {
        if (historyFilter === 'favorites') return history.filter((h) => h.favorite);
        return history;
    }

    function renderHistory() {
        const list = $('historyList');
        if (!list) return;

        const items = filteredHistory();
        if (!items.length) {
            list.innerHTML = '<div class="empty-state">Пока здесь пусто. Сгенерируйте первый текст — он появится в истории.</div>';
            return;
        }

        list.innerHTML = items.map((item) => {
            const date = formatDate(item.createdAt);
            const title = escapeHtml((item.prompt || 'Без темы').slice(0, 80));
            const preview = escapeHtml((item.text || '').slice(0, 260));
            const favLabel = item.favorite ? '★ В избранном' : '☆ В избранное';
            return `
                <article class="history-card">
                    <div class="history-card-top">
                        <div>
                            <div class="history-meta">${date}</div>
                            <div class="history-title">${title}</div>
                        </div>
                    </div>
                    <div class="history-preview">${preview}${(item.text || '').length > 260 ? '…' : ''}</div>
                    <div class="history-actions">
                        <button class="mini-btn" data-action="use" data-id="${item.id}">Использовать</button>
                        <button class="mini-btn" data-action="copy" data-id="${item.id}">Копировать</button>
                        <button class="mini-btn" data-action="fav" data-id="${item.id}">${favLabel}</button>
                        <button class="mini-btn danger" data-action="delete" data-id="${item.id}">Удалить</button>
                    </div>
                </article>
            `;
        }).join('');
    }

    function formatDate(iso) {
        try {
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return '';
            return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        } catch {
            return '';
        }
    }

    function syncFavoriteButton() {
        const btn = $('favoriteBtn');
        if (!btn) return;
        const match = history.find((h) => h.text === lastGeneratedText);
        btn.textContent = match?.favorite ? '★' : '☆';
    }

    async function favoriteCurrentResult() {
        const text = normalizeText(lastGeneratedText);
        if (!text) {
            showToast('Сначала сгенерируйте текст.', true);
            return;
        }
        let item = history.find((h) => h.text === text);
        if (!item) {
            item = {
                id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                createdAt: new Date().toISOString(),
                prompt: normalizeText($('promptInput')?.value || 'Сохранённый результат'),
                text,
                tone: getSelectedValue('toneChips', 'tone', 'viral'),
                format: getSelectedValue('formatChips', 'format', 'post'),
                favorite: true,
            };
            history.unshift(item);
        } else {
            item.favorite = !item.favorite;
        }
        await saveHistory();
        renderHistory();
        syncFavoriteButton();
        showToast(item.favorite ? 'Добавлено в избранное.' : 'Убрано из избранного.');
    }

    // ==================== ШАБЛОНЫ ====================
    function renderTemplates() {
        const grid = $('templatesGrid');
        if (!grid) return;
        grid.innerHTML = TEMPLATES.map((tpl, index) => `
            <button class="template-card" data-template-index="${index}" type="button">
                <div class="template-icon">${tpl.icon}</div>
                <div class="template-title">${escapeHtml(tpl.title)}</div>
                <div class="template-desc">${escapeHtml(tpl.desc)}</div>
                <div class="template-meta">Нажмите, чтобы применить</div>
            </button>
        `).join('');
    }

    function applyTemplate(index) {
        const tpl = TEMPLATES[index];
        if (!tpl) return;

        const promptInput = $('promptInput');
        if (promptInput) promptInput.value = tpl.prompt;

        selectChip('toneChips', 'tone', tpl.tone);
        selectChip('formatChips', 'format', tpl.format);
        selectChip('lengthChips', 'length', tpl.length);
        updateCharCounter();
        switchTab('studio');
        showToast(`Шаблон «${tpl.title}» применён.`);
        promptInput?.focus();
    }

    function selectChip(containerId, attr, value) {
        const container = $(containerId);
        if (!container) return;
        container.querySelectorAll('.chip').forEach((chip) => {
            chip.classList.toggle('active', chip.dataset[attr] === value);
        });
    }
    // ==================== СТАТУС / HEALTH ====================
    async function refreshHealth() {
        setStatusBadge('statusAppMode', isInsideVk() ? 'VK Mini App' : 'браузер', isInsideVk() ? 'ok' : 'warn');
        setStatusBadge('statusAi', 'проверяем...', null);
        setStatusBadge('statusVk', 'проверяем...', null);

        try {
            const response = await fetch('/api/health', { method: 'GET', cache: 'no-store' });
            const data = await parseResponse(response);
            if (!response.ok || !data) throw new Error('bad health');

            const aiOk = Boolean(data?.ai?.configured);
            setStatusBadge('statusAi', aiOk ? 'готов' : 'не настроен', aiOk ? 'ok' : 'warn');

            const vkMode = data?.vk?.mode || 'unknown';
            let vkLabel = 'неизвестно';
            let vkClass = 'warn';
            if (vkMode === 'disabled-no-secret') { vkLabel = 'без секрета (fallback)'; vkClass = 'warn'; }
            else if (vkMode === 'soft-signature-with-fallback') { vkLabel = 'мягкая проверка'; vkClass = 'ok'; }
            else if (vkMode === 'strict-signature') { vkLabel = 'строгая проверка'; vkClass = 'ok'; }
            setStatusBadge('statusVk', vkLabel, vkClass);
        } catch {
            setStatusBadge('statusAi', 'нет ответа', 'bad');
            setStatusBadge('statusVk', 'нет ответа', 'bad');
        }
    }

    function setStatusBadge(id, text, cls) {
        const el = $(id);
        if (!el) return;
        el.textContent = text;
        el.classList.remove('ok', 'warn', 'bad');
        if (cls) el.classList.add(cls);
    }

    // ==================== НАВИГАЦИЯ / UI ====================
    function switchTab(tab) {
        activeTab = tab;
        document.querySelectorAll('.tab-panel').forEach((panel) => {
            panel.classList.toggle('active', panel.id === `tab-${tab}`);
        });
        document.querySelectorAll('.nav-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });

        if (tab === 'profile') {
            refreshHealth().catch(() => {});
        }
    }

    function bindChipGroup(containerId) {
        const container = $(containerId);
        if (!container) return;
        container.addEventListener('click', (event) => {
            const chip = event.target.closest('.chip');
            if (!chip || !container.contains(chip)) return;
            container.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
            chip.classList.add('active');
        });
    }

    function bindEvents() {
        bindChipGroup('toneChips');
        bindChipGroup('formatChips');
        bindChipGroup('lengthChips');

        $('promptInput')?.addEventListener('input', updateCharCounter);
        $('generateBtn')?.addEventListener('click', handleGenerate);
        $('copyBtn')?.addEventListener('click', copyResult);
        $('publishBtn')?.addEventListener('click', publishToWall);
        $('shareBtn')?.addEventListener('click', shareResult);
        $('favoriteBtn')?.addEventListener('click', favoriteCurrentResult);
        $('refineImproveBtn')?.addEventListener('click', () => refineResult('improve'));
        $('refineShorterBtn')?.addEventListener('click', () => refineResult('shorter'));
        $('refineHookBtn')?.addEventListener('click', () => refineResult('hook'));

        $('watchAdBtn')?.addEventListener('click', watchAdForBonus);
        $('refreshHealthBtn')?.addEventListener('click', refreshHealth);
        $('openProfileBtn')?.addEventListener('click', () => switchTab('profile'));

        $('clearHistoryBtn')?.addEventListener('click', clearHistory);

        document.querySelectorAll('.nav-btn').forEach((btn) => {
            btn.addEventListener('click', () => switchTab(btn.dataset.tab));
        });

        $('historyFilter')?.addEventListener('click', (event) => {
            const btn = event.target.closest('.segmented-btn');
            if (!btn) return;
            historyFilter = btn.dataset.filter || 'all';
            $('historyFilter').querySelectorAll('.segmented-btn').forEach((b) => b.classList.toggle('active', b === btn));
            renderHistory();
        });

        $('historyList')?.addEventListener('click', async (event) => {
            const btn = event.target.closest('[data-action]');
            if (!btn) return;
            const id = btn.dataset.id;
            const item = history.find((h) => h.id === id);
            if (!item) return;

            const action = btn.dataset.action;
            if (action === 'use') {
                $('promptInput').value = item.prompt || '';
                updateCharCounter();
                lastGeneratedText = item.text || '';
                setResultText(item.text || '', { status: 'Загружено из истории' });
                syncFavoriteButton();
                switchTab('studio');
                showToast('Текст загружен в студию.');
            } else if (action === 'copy') {
                lastGeneratedText = item.text || '';
                await copyResult();
            } else if (action === 'fav') {
                await toggleFavorite(id);
            } else if (action === 'delete') {
                await deleteHistoryItem(id);
            }
        });

        $('templatesGrid')?.addEventListener('click', (event) => {
            const card = event.target.closest('[data-template-index]');
            if (!card) return;
            applyTemplate(Number(card.dataset.templateIndex));
        });

        // Горячая клавиша Ctrl+Enter для генерации (удобно в браузере).
        $('promptInput')?.addEventListener('keydown', (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault();
                handleGenerate();
            }
        });
    }

    // ==================== ИНИЦИАЛИЗАЦИЯ ====================
    async function init() {
        bindEvents();
        renderTemplates();
        updateCharCounter();
        updateMetrics('');

        // Быстрый рендер без блокировки на VK.
        setStatusBadge('statusAppMode', isInsideVk() ? 'VK Mini App' : 'браузер', isInsideVk() ? 'ok' : 'warn');

        // VK init с таймаутом, чтобы не зависнуть на старте.
        try {
            const { inVk, user } = await initVkSafe();
            if (user?.id) {
                currentUserId = user.id;
                currentUserName = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Пользователь VK';
            } else if (inVk) {
                // Пробуем взять id из launch params.
                const params = new URLSearchParams(vkQuery);
                const id = Number(params.get('vk_user_id'));
                if (Number.isFinite(id) && id > 0) currentUserId = id;
            }

            if (!currentUserId) {
                // Демо-режим для браузера.
                let demoId = null;
                try { demoId = localStorage.getItem('aistudio_demo_id'); } catch { /* ignore */ }
                if (!demoId) {
                    demoId = `demo_${Date.now()}`;
                    try { localStorage.setItem('aistudio_demo_id', demoId); } catch { /* ignore */ }
                }
                currentUserId = demoId;
            }

            const nameEl = $('profileName');
            const subEl = $('profileSub');
            const avatarEl = $('profileAvatar');
            if (nameEl) nameEl.textContent = currentUserName;
            if (subEl) {
                subEl.textContent = inVk
                    ? 'Приложение открыто в ВКонтакте. Доступны публикация и реклама за бонусы.'
                    : 'Браузерный режим. Для публикации на стену откройте приложение в ВКонтакте.';
            }
            if (avatarEl) {
                const initials = currentUserName.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
                avatarEl.textContent = initials || 'AI';
            }

            const subtitle = $('headerSubtitle');
            if (subtitle) subtitle.textContent = inVk ? 'SMM-помощник внутри ВКонтакте' : 'SMM-помощник для ВКонтакте';
        } catch (error) {
            console.warn('Ошибка инициализации VK:', error?.message || error);
        }

        await loadBonus();
        await loadHistory();
        updateBonusUI();
        syncFavoriteButton();

        // Фоновая проверка health (не блокирует UI).
        refreshHealth().catch(() => {});
    }

    // Запуск
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
