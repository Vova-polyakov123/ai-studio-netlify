/* AI Контент Студия PRO — клиентская логика */
(function () {
    'use strict';
    console.info('[AI Studio] build 2026-12-11-1');

    // ==================== Константы ====================
    const DEFAULT_BONUS = 10;
    const AD_BONUS = 5;
    const MAX_HISTORY = 30;
    const MAX_SECTION_HISTORY = 20;
    const MAX_REVIEWS = 30;

    const modes = [
        { id: 'ads', label: 'Реклама', hint: 'Продающий текст', color: '#ff7a00', instruction: 'напиши продающий рекламный текст.' },
        { id: 'post', label: 'Пост', hint: 'Полезный контент', color: '#3498db', instruction: 'напиши полезный пост с советами.' },
        { id: 'sales', label: 'Продажи', hint: 'Оффер', color: '#2ecc71', instruction: 'создай продающий оффер.' },
        { id: 'idea', label: 'Идеи', hint: 'Креатив', color: '#9b59b6', instruction: 'предложи 5 креативных идей.' },
        { id: 'motivation', label: 'Мотивация', hint: 'Энергия', color: '#e74c3c', instruction: 'напиши мотивирующий текст.' },
        { id: 'scripts', label: 'Сценарии', hint: 'Сценарий видео', color: '#16a085', instruction: 'сценарий Reels 30-60 сек.' },
        { id: 'chat', label: 'Ответы', hint: 'Скрипт', color: '#f39c12', instruction: 'напиши 2 варианта ответа.' },
        { id: 'viral', label: 'Вирус', hint: 'Шок-контент', color: '#d35400', instruction: 'вирусный пост с интригой.' },
        { id: 'business', label: 'Бизнес', hint: 'Оффер B2B', color: '#2c3e50', instruction: 'деловой пост с оффером.' },
    ];

    const SYSTEM_PROMPT =
        'Ты профессиональный копирайтер. Пиши на русском, ярко, с эмодзи, без markdown-разметки. Ответ — только текст поста.';

    // ==================== Состояние ====================
    let currentUserId = null;
    let currentUserName = 'Пользователь';
    let bonusGenerations = DEFAULT_BONUS;
    let bonusMode = 'local'; // 'server' | 'local'
    let reviews = [];
    let historyArr = [];
    let followHistory = [];
    let planHistory = [];
    let postHistory = [];
    let currentMode = 'ads';
    let currentStar = 0;
    let reviewModalDirty = false;
    let initialized = false;
    let adInProgress = false;

    const busy = { generate: false, follow: false, plan: false, post: false };

    class InsufficientBonusError extends Error {
        constructor(message) {
            super(message);
            this.name = 'InsufficientBonusError';
        }
    }

    // VK launch-параметры нужны серверу для проверки подписи.
    // Параметры могут прийти в query (?vk_...) или в hash (#vk_... / #?vk_...).
    function extractLaunchQuery() {
        const search = location.search.startsWith('?') ? location.search.slice(1) : location.search;
        if (search) return search;
        const hash = (location.hash || '').replace(/^#/, '');
        if (!hash) return '';
        const candidate = hash.startsWith('?') ? hash.slice(1) : hash;
        // Берём hash только если это действительно launch-параметры VK, а не навигация.
        return /(?:^|&)vk_/.test(candidate) ? candidate : '';
    }

    let vkQuery = extractLaunchQuery();
    let launchParamsRequested = false;

    function hasBridge() {
        return typeof window.vkBridge !== 'undefined';
    }

    function isInsideVk() {
        if (/(^|&)vk_user_id=/.test(vkQuery)) return true;
        if (/(^|\.)vk\.com$/.test(location.hostname)) return true;
        try {
            if (document.referrer && /(^|\.)vk\.com(\/|$)/.test(document.referrer)) return true;
            if (location.ancestorOrigins && Array.from(location.ancestorOrigins).some((o) => /(^|\.)vk\.com$/.test(o))) {
                return true;
            }
        } catch (error) {
            /* некоторые WebView не дают доступ к referrer/ancestorOrigins */
        }
        return false;
    }

    /** VK Bridge без риска зависнуть: промис всегда завершается по таймауту. */
    function bridgeSend(method, params, timeoutMs = 5000) {
        return new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error(`${method}: таймаут`));
            }, timeoutMs);

            const finish = (callback, value) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                callback(value);
            };

            try {
                window.vkBridge
                    .send(method, params)
                    .then((result) => finish(resolve, result))
                    .catch((error) => finish(reject, error));
            } catch (error) {
                finish(reject, error);
            }
        });
    }

    // ==================== Утилиты ====================
    function $(id) {
        return document.getElementById(id);
    }

    /**
     * Гарантирует наличие подписанных launch-параметров VK.
     * Если в URL их нет (например, VK открыл приложение с hash-навигацией),
     * запрашиваем их через VK Bridge. Без подписи сервер отклонит генерацию.
     */
    async function ensureLaunchParams() {
        if (/(?:^|&)vk_user_id=/.test(vkQuery) && /(?:^|&)sign=/.test(vkQuery)) {
            return vkQuery;
        }
        if (!hasBridge() || !isInsideVk() || launchParamsRequested) return vkQuery;
        launchParamsRequested = true;

        try {
            const params = await bridgeSend('VKWebAppGetLaunchParams', {}, 4000);
            if (!params || !params.vk_user_id) return vkQuery;

            const search = new URLSearchParams();
            Object.keys(params).forEach((key) => {
                if (key === 'sign' || key.startsWith('vk_')) {
                    search.set(key, String(params[key]));
                }
            });
            const built = search.toString();
            if (!/(^|&)sign=/.test(built)) return vkQuery;

            vkQuery = built;
            if (!currentUserId) currentUserId = Number(params.vk_user_id) || null;
            if (!currentUserName || currentUserName === 'Пользователь') {
                currentUserName = params.vk_first_name || currentUserName;
            }
        } catch (error) {
            console.warn('VKWebAppGetLaunchParams недоступен:', error);
        }

        return vkQuery;
    }

    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value).replace(/[&<>"']/g, (char) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        }[char]));
    }

    function showToast(message, isError = false) {
        const toast = $('toastMsg');
        if (!toast) return;
        toast.textContent = message;
        toast.style.opacity = '1';
        toast.style.background = isError ? '#b91c1c' : '#1e2a32';
        clearTimeout(showToast.timer);
        showToast.timer = setTimeout(() => {
            toast.style.opacity = '0';
        }, 3000);
    }

    function customConfirm(message) {
        return new Promise((resolve) => {
            const modal = $('confirmModal');
            if (!modal) return resolve(false);

            $('confirmMessage').innerText = message;
            modal.style.display = 'flex';
            document.body.classList.add('modal-open');

            const finish = (value) => {
                modal.style.display = 'none';
                document.body.classList.remove('modal-open');
                $('confirmYes').onclick = null;
                $('confirmNo').onclick = null;
                modal.onclick = null;
                resolve(value);
            };

            $('confirmYes').onclick = () => finish(true);
            $('confirmNo').onclick = () => finish(false);
            modal.onclick = (event) => {
                if (event.target === modal) finish(false);
            };
        });
    }

    function safeJsonParse(raw, fallback) {
        if (!raw) return fallback;
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : fallback;
        } catch (error) {
            console.warn('Повреждённые данные в хранилище, сбрасываю:', error);
            return fallback;
        }
    }

    function setBusy(button, isBusy, busyText) {
        if (!button) return;
        if (isBusy) {
            button.dataset.idleText = button.innerText;
            button.innerText = busyText;
            button.disabled = true;
        } else {
            button.innerText = button.dataset.idleText || button.innerText;
            button.disabled = false;
        }
    }

    function applyFormat(text, format) {
        const lines = String(text).split('\n');
        if (format === 'bullet') {
            return lines.map((line) => (line.trim() ? `• ${line.trim()}` : '')).join('\n');
        }
        if (format === 'numbered') {
            let index = 1;
            return lines.map((line) => (line.trim() ? `${index++}. ${line.trim()}` : '')).join('\n');
        }
        return text;
    }

    // ==================== Хранилище ====================
    function scopedKey(key) {
        return currentUserId ? `${key}_${currentUserId}` : key;
    }

    function useVkStorage() {
        return hasBridge() && isInsideVk();
    }

    async function storageGet(key) {
        const fullKey = scopedKey(key);
        if (useVkStorage()) {
            try {
                const result = await bridgeSend('VKWebAppStorageGet', { keys: [fullKey] });
                return result.keys[0]?.value ?? null;
            } catch (error) {
                console.warn('VK Storage read failed, fallback to localStorage:', error);
            }
        }
        try {
            return localStorage.getItem(fullKey);
        } catch (error) {
            console.warn('localStorage read failed:', error);
            return null;
        }
    }

    async function storageSet(key, value) {
        const fullKey = scopedKey(key);
        if (useVkStorage()) {
            try {
                await bridgeSend('VKWebAppStorageSet', { key: fullKey, value: String(value) });
                return;
            } catch (error) {
                console.warn('VK Storage write failed, fallback to localStorage:', error);
            }
        }
        try {
            localStorage.setItem(fullKey, String(value));
        } catch (error) {
            console.warn('localStorage write failed:', error);
        }
    }

    // ==================== API ====================
    function delay(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function apiHeaders() {
        const headers = { 'Content-Type': 'application/json' };
        if (vkQuery) headers['X-VK-Query'] = vkQuery;
        if (currentUserId && !String(currentUserId).startsWith('demo_')) {
            headers['X-User-Id'] = String(currentUserId);
        }
        return headers;
    }

    async function parseResponse(response) {
        let raw = '';
        try {
            raw = await response.text();
        } catch (error) {
            // WebKit (Safari / VK WebView) иногда падает при чтении response.text().
            // Запасной путь через arrayBuffer + TextDecoder.
            try {
                const buffer = await response.arrayBuffer();
                raw = new TextDecoder('utf-8').decode(buffer);
            } catch {
                return null;
            }
        }
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    async function callGenerate(prompt, system) {
        await ensureLaunchParams();
        const timeoutMs = 12000;
        const maxAttempts = 2;
        let response = null;

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            const startedAt = Date.now();

            try {
                response = await fetch('/api/generate', {
                    method: 'POST',
                    headers: apiHeaders(),
                    body: JSON.stringify({ prompt, system }),
                    signal: controller.signal,
                });
            } catch (error) {
                if (attempt === maxAttempts) {
                    throw new Error(
                        error && error.name === 'AbortError'
                            ? 'Сервер не ответил вовремя. Попробуйте ещё раз.'
                            : 'Нет связи с сервером. Проверьте подключение к интернету.',
                    );
                }
                await delay(700);
                continue;
            } finally {
                clearTimeout(timer);
            }

            // Быстрый сбой (AI/платформа) — повторяем сразу. Долгий таймаут
            // повторять бессмысленно: пользователь и так уже ждал.
            const failedFast = Date.now() - startedAt < 3000;
            if (failedFast && [502, 503, 504].includes(response.status) && attempt < maxAttempts) {
                await delay(700);
                continue;
            }

            break;
        }

        const data = await parseResponse(response);

        if (response.status === 402) {
            if (data && Number.isFinite(Number(data.bonus))) {
                bonusGenerations = Number(data.bonus);
                updateBonusDisplay();
            }
            throw new InsufficientBonusError('Нет генераций');
        }

        if (response.status === 401) {
            throw new Error('Откройте приложение через ВКонтакте — без этого сервер не может проверить пользователя.');
        }

        if (!response.ok) {
            throw new Error((data && data.error) || `Ошибка сервера (HTTP ${response.status})`);
        }

        if (!data || typeof data.text !== 'string' || !data.text.trim()) {
            throw new Error('Пустой ответ от AI. Попробуйте ещё раз.');
        }

        if (Number.isFinite(Number(data.bonus))) {
            bonusGenerations = Number(data.bonus);
            updateBonusDisplay();
        }

        return data.text;
    }

    async function loadBonus() {
        const isRealVkUser = currentUserId && !String(currentUserId).startsWith('demo_');

        if (isRealVkUser) {
            await ensureLaunchParams();
            try {
                const response = await fetch('/api/user/bonus', {
                    headers: apiHeaders(),
                    cache: 'no-store',
                });
                if (response.ok) {
                    const data = await parseResponse(response);
                    if (data && Number.isFinite(Number(data.bonus))) {
                        bonusGenerations = Number(data.bonus);
                        bonusMode = 'server';
                        return;
                    }
                }
            } catch (error) {
                console.warn('Серверный учёт бонусов недоступен:', error);
            }
        }

        const stored = parseInt(await storageGet('bonus'), 10);
        bonusGenerations = Number.isFinite(stored) && stored >= 0 ? stored : DEFAULT_BONUS;
        bonusMode = 'local';
    }

    async function addBonus(amount) {
        if (bonusMode === 'server') {
            await ensureLaunchParams();
            try {
                const response = await fetch('/api/user/add-bonus', {
                    method: 'POST',
                    headers: apiHeaders(),
                    body: JSON.stringify({ amount }),
                });
                const data = await parseResponse(response);
                if (!response.ok || !data || !Number.isFinite(Number(data.bonus))) {
                    throw new Error((data && data.error) || 'Не удалось начислить бонусы');
                }
                bonusGenerations = Number(data.bonus);
                updateBonusDisplay();
                showToast(`🎉 +${amount} генераций! Теперь ${bonusGenerations}`);
                return;
            } catch (error) {
                console.warn(error);
                showToast('Не удалось начислить бонусы. Попробуйте позже.', true);
                return;
            }
        }

        bonusGenerations += amount;
        await saveAllData();
        updateBonusDisplay();
        showToast(`🎉 +${amount} генераций! Теперь ${bonusGenerations}`);
    }

    async function showRewardedAd() {
        if (!hasBridge() || !isInsideVk()) {
            showToast('Демо-режим: бонусы начислены без рекламы', false);
            return true;
        }

        return new Promise((resolve) => {
            let settled = false;
            let timer = null;

            const handler = (event) => {
                const detail = event && event.detail;
                if (!detail || detail.type !== 'VKWebAppShowNativeAdsResult') return;
                const data = detail.data || {};
                finish(Boolean(data.rewarded === true || data.result === true));
            };

            const finish = (value) => {
                if (settled) return;
                settled = true;
                if (timer) clearTimeout(timer);
                try {
                    window.vkBridge.unsubscribe(handler);
                } catch (error) {
                    /* ignore */
                }
                resolve(value);
            };

            window.vkBridge.subscribe(handler);
            timer = setTimeout(() => finish(false), 60000);

            (async () => {
                try {
                    const check = await bridgeSend('VKWebAppCheckNativeAds', { ad_format: 'rewarded' });
                    if (!check || !check.result) {
                        showToast('Реклама недоступна, попробуйте позже', true);
                        finish(false);
                        return;
                    }
                    const result = await bridgeSend('VKWebAppShowNativeAds', { ad_format: 'rewarded' }, 120000);
                    if (result && result.result === false) finish(false);
                } catch (error) {
                    console.warn('Rewarded ad failed:', error);
                    showToast('Реклама недоступна, попробуйте позже', true);
                    finish(false);
                }
            })();
        });
    }

    async function watchAdForBonus() {
        const confirmed = await customConfirm('Нет генераций. Посмотреть рекламу и получить +5?');
        if (!confirmed) return false;

        const completed = await showRewardedAd();
        if (!completed) {
            showToast('Реклама не досмотрена — бонус не получен', true);
            return false;
        }

        await addBonus(AD_BONUS);
        return true;
    }

    /**
     * Возвращает текст генерации, списывая бонус.
     * В серверном режиме бонус списывает сервер (атомарно), в локальном — клиент
     * и только после успешного ответа.
     */
    async function requestWithBonus(prompt, system) {
        if (bonusMode === 'server') {
            try {
                return await callGenerate(prompt, system);
            } catch (error) {
                if (!(error instanceof InsufficientBonusError)) throw error;
            }
            if (!(await watchAdForBonus())) {
                throw new InsufficientBonusError('Недостаточно генераций');
            }
            return callGenerate(prompt, system);
        }

        if (bonusGenerations <= 0 && !(await watchAdForBonus())) {
            throw new InsufficientBonusError('Недостаточно генераций');
        }

        const text = await callGenerate(prompt, system);
        bonusGenerations = Math.max(0, bonusGenerations - 1);
        await saveAllData();
        updateBonusDisplay();
        return text;
    }

    async function handleBonusButton() {
        if (adInProgress) return;
        adInProgress = true;
        try {
            const completed = await showRewardedAd();
            if (completed) await addBonus(AD_BONUS);
            else showToast('Реклама не досмотрена — бонус не получен', true);
        } finally {
            adInProgress = false;
        }
    }

    // ==================== Генераторы ====================
    async function generate() {
        if (busy.generate) return;

        const theme = $('input').value.trim();
        if (!theme) {
            showToast('Введите тему', true);
            return;
        }

        busy.generate = true;
        const button = $('generateBtn');
        const result = $('result');
        setBusy(button, true, '⏳ Генерация...');
        result.innerText = '🧠 ИИ думает...';

        try {
            const mode = modes.find((item) => item.id === currentMode) || modes[0];
            const prompt = `Тема: ${theme}\nЗадача: ${mode.instruction}`;
            const text = await requestWithBonus(prompt, SYSTEM_PROMPT);

            result.textContent = text;
            historyArr.unshift({ question: theme, answer: text, date: new Date().toLocaleString() });
            if (historyArr.length > MAX_HISTORY) historyArr.pop();
            await saveAllData();
            renderHistory();
            showToast('✅ Текст сгенерирован');
        } catch (error) {
            if (error instanceof InsufficientBonusError) {
                result.innerText = '❌ Недостаточно генераций.';
            } else {
                result.innerText = error.message;
                showToast(error.message, true);
            }
        } finally {
            busy.generate = false;
            setBusy(button, false);
        }
    }

    async function generateFollow() {
        if (busy.follow) return;

        const keywords = $('followKeywords').value.trim();
        const target = $('followTarget').value.trim();
        const format = $('followFormat').value;

        if (!keywords && !target) {
            showToast('Заполните хотя бы одно поле', true);
            return;
        }

        busy.follow = true;
        const button = $('startFollowBtn');
        const result = $('followResult');
        setBusy(button, true, '⏳ ...');
        result.style.display = 'block';
        result.textContent = '🧠 Генерация...';

        try {
            const prompt =
                `Составь стратегию массфоловинга для VK. Ключевые слова: ${keywords || 'не указаны'}. ` +
                `Целевая аудитория: ${target || 'не указана'}. Дай 8-10 конкретных рекомендаций.`;
            const raw = await requestWithBonus(prompt, SYSTEM_PROMPT);
            const text = applyFormat(raw, format);

            result.textContent = text;
            followHistory.unshift({ input: `${keywords}|${target}`, result: text, date: new Date().toLocaleString() });
            if (followHistory.length > MAX_SECTION_HISTORY) followHistory.pop();
            await saveAllData();
            renderFollowHistory();
            showToast('✅ Стратегия готова');
        } catch (error) {
            if (error instanceof InsufficientBonusError) {
                result.textContent = '❌ Недостаточно генераций.';
                showToast(error.message, true);
            } else {
                result.textContent = error.message;
                showToast(error.message, true);
            }
        } finally {
            busy.follow = false;
            setBusy(button, false);
        }
    }

    async function generatePlan() {
        if (busy.plan) return;

        const niche = $('planNiche').value.trim();
        const format = $('planFormat').value;
        if (!niche) {
            showToast('Укажите нишу', true);
            return;
        }

        busy.plan = true;
        const button = $('generatePlanBtn');
        const result = $('planResult');
        setBusy(button, true, '⏳ ...');
        result.style.display = 'block';
        result.textContent = '📊 Создаём план...';

        try {
            const prompt =
                `Составь контент-план на неделю для ниши "${niche}" в VK. ` +
                'Для каждого дня: тема, тип поста, идея. Будь креативен и конкретен.';
            const raw = await requestWithBonus(prompt, SYSTEM_PROMPT);
            const text = applyFormat(raw, format);

            result.textContent = text;
            planHistory.unshift({ input: niche, result: text, date: new Date().toLocaleString() });
            if (planHistory.length > MAX_SECTION_HISTORY) planHistory.pop();
            await saveAllData();
            renderPlanHistory();
            showToast('✅ Контент-план создан');
        } catch (error) {
            if (error instanceof InsufficientBonusError) {
                result.textContent = '❌ Недостаточно генераций.';
                showToast(error.message, true);
            } else {
                result.textContent = error.message;
                showToast(error.message, true);
            }
        } finally {
            busy.plan = false;
            setBusy(button, false);
        }
    }

    async function generatePost() {
        if (busy.post) return;

        const topic = $('postTopic').value.trim();
        if (!topic) {
            showToast('Введите тему поста', true);
            return;
        }

        busy.post = true;
        const button = $('generatePostTextBtn');
        const textarea = $('postText');
        setBusy(button, true, '⏳ ...');
        textarea.value = '🧠 Генерация...';

        try {
            const prompt =
                `Напиши креативный пост для VK на тему "${topic}". ` +
                'Используй эмодзи, короткие предложения, вовлекай аудиторию. Длина: 300-500 символов.';
            const text = await requestWithBonus(prompt, SYSTEM_PROMPT);

            textarea.value = text;
            postHistory.unshift({ input: topic, result: text, date: new Date().toLocaleString() });
            if (postHistory.length > MAX_SECTION_HISTORY) postHistory.pop();
            await saveAllData();
            renderPostHistory();
            showToast('✅ Пост готов');
        } catch (error) {
            if (error instanceof InsufficientBonusError) {
                textarea.value = '❌ Недостаточно генераций.';
                showToast(error.message, true);
            } else {
                textarea.value = error.message;
                showToast(error.message, true);
            }
        } finally {
            busy.post = false;
            setBusy(button, false);
        }
    }

    // ==================== Рендер истории и отзывов ====================
    function renderHistory() {
        const container = $('historyList');
        if (!container) return;
        if (!historyArr.length) {
            container.innerHTML = "<div class='history-empty'>📭 Пусто</div>";
            return;
        }

        container.innerHTML = historyArr.map((item, index) => (
            `<div class="history-item" data-idx="${index}">` +
            `<div>❓ ${escapeHtml(String(item.question || '').substring(0, 60))}</div>` +
            `<div class="history-preview">${escapeHtml(String(item.answer || '').substring(0, 80))}...</div>` +
            '</div>'
        )).join('');

        container.querySelectorAll('.history-item').forEach((element) => {
            element.addEventListener('click', () => {
                const item = historyArr[Number(element.dataset.idx)];
                if (!item) return;
                $('input').value = item.question || '';
                const counterEl = document.getElementById('charCounter');
                if (counterEl) counterEl.textContent = `${($('input')?.value || '').length}/200`;
                $('result').textContent = item.answer || '';
                showToast('📋 Загружено');
            });
        });
    }

    function renderSectionHistory(containerId, list, dataAttribute, onSelect) {
        const container = $(containerId);
        if (!container) return;
        if (!list.length) {
            container.innerHTML = "<div class='history-empty'>📭 Пусто</div>";
            return;
        }

        container.innerHTML = list.map((item, index) => (
            `<div class="history-item" ${dataAttribute}="${index}">` +
            `<div>${escapeHtml(String(item.input || '').substring(0, 60))}</div>` +
            `<div class="history-preview">${escapeHtml(String(item.result || '').substring(0, 80))}...</div>` +
            '</div>'
        )).join('');

        container.querySelectorAll(`[${dataAttribute}]`).forEach((element) => {
            element.addEventListener('click', () => {
                const item = list[Number(element.getAttribute(dataAttribute))];
                if (item) onSelect(item);
            });
        });
    }

    function renderFollowHistory() {
        renderSectionHistory('followHistoryList', followHistory, 'data-follow-idx', (item) => {
            $('followResult').textContent = item.result;
        });
    }

    function renderPlanHistory() {
        renderSectionHistory('planHistoryList', planHistory, 'data-plan-idx', (item) => {
            $('planResult').textContent = item.result;
        });
    }

    function renderPostHistory() {
        renderSectionHistory('postHistoryList', postHistory, 'data-post-idx', (item) => {
            $('postText').value = item.result;
        });
    }

    function renderReviews() {
        const container = $('reviewsList');
        if (!container) return;
        if (!reviews.length) {
            container.innerHTML = '<p>✨ Нет отзывов. Будьте первым!</p>';
            return;
        }

        container.innerHTML = reviews.map((review) => {
            const rating = Math.max(0, Math.min(5, Number(review.star) || 0));
            const stars = `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`;
            return (
                '<div style="display:flex; justify-content:space-between; margin-bottom:8px;">' +
                `<b>${escapeHtml(review.name)}</b> <span style="color:gold;">${stars}</span></div>` +
                `<div style="margin-bottom:12px;">${escapeHtml(review.text)}</div><hr>`
            );
        }).join('');
    }

    function renderStars() {
        document.querySelectorAll('#starRating .star').forEach((star) => {
            star.classList.toggle('selected', Number(star.dataset.value) <= currentStar);
        });
    }

    // ==================== Экран и инициализация ====================
    function showApp() {
        $('onboard').style.display = 'none';
        $('appContainer').style.display = 'block';
        const status = document.querySelector('.topStatus');
        if (status) status.style.display = 'block';
        $('flyingRobotWrapper').style.display = 'block';
    }

    function updateBonusDisplay() {
        const button = $('rewardsBtn');
        if (button) button.innerText = `🎁 Бонус (${bonusGenerations})`;
    }

    async function loadAllData() {
        historyArr = safeJsonParse(await storageGet('history'), []);
        reviews = safeJsonParse(await storageGet('reviews'), []);
        followHistory = safeJsonParse(await storageGet('followHistory'), []);
        planHistory = safeJsonParse(await storageGet('planHistory'), []);
        postHistory = safeJsonParse(await storageGet('postHistory'), []);

        await loadBonus();
        updateBonusDisplay();
        renderHistory();
        renderFollowHistory();
        renderPlanHistory();
        renderPostHistory();
        renderReviews();
    }

    async function saveAllData() {
        if (bonusMode === 'local') {
            await storageSet('bonus', String(bonusGenerations));
        }
        await storageSet('history', JSON.stringify(historyArr.slice(0, MAX_HISTORY)));
        await storageSet('reviews', JSON.stringify(reviews.slice(0, MAX_REVIEWS)));
        await storageSet('followHistory', JSON.stringify(followHistory.slice(0, MAX_SECTION_HISTORY)));
        await storageSet('planHistory', JSON.stringify(planHistory.slice(0, MAX_SECTION_HISTORY)));
        await storageSet('postHistory', JSON.stringify(postHistory.slice(0, MAX_SECTION_HISTORY)));
    }

    async function acceptTerms() {
        await storageSet('onboarded', 'true');
        showApp();
        await loadAllData();
        buildModesGrid();
        renderTemplates();
        showToast(`🎉 Добро пожаловать! У вас ${bonusGenerations} генераций.`);
    }

    async function checkOnboard() {
        const onboarded = await storageGet('onboarded');
        if (onboarded === 'true') {
            showApp();
            await loadAllData();
            buildModesGrid();
            renderTemplates();
            showToast(`✨ С возвращением! У вас ${bonusGenerations} генераций.`);
            return;
        }
        $('onboard').style.display = 'flex';
    }

    function buildModesGrid() {
        const container = $('modesGrid');
        if (!container) return;

        container.innerHTML = '';
        modes.forEach((mode) => {
            const card = document.createElement('div');
            card.className = `mode-card${currentMode === mode.id ? ' active' : ''}`;
            card.innerHTML = `${escapeHtml(mode.label)}<div class="mode-hint">${escapeHtml(mode.hint)}</div>`;
            card.style.setProperty('--c', mode.color);
            card.onclick = () => {
                currentMode = mode.id;
                document.querySelectorAll('.mode-card').forEach((item) => item.classList.remove('active'));
                card.classList.add('active');
                $('tipPanel').innerHTML = `💡 ${escapeHtml(mode.label)}: ${escapeHtml(mode.hint)}`;
            };
            container.appendChild(card);
        });

        const active = modes.find((mode) => mode.id === currentMode) || modes[0];
        $('tipPanel').innerHTML = `💡 ${escapeHtml(active.label)}: ${escapeHtml(active.hint)}`;
    }

    function renderTemplates() {
        const container = $('templateGrid');
        if (!container) return;

        container.innerHTML =
            '<div class="template-card" data-url="https://supa.ru">🇷🇺 SUPA<br><small>Баннеры с водяным знаком</small></div>' +
            '<div class="template-card" data-url="https://pixlr.com/ru/">✏️ Pixlr<br><small>Редактор с ИИ</small></div>';

        container.querySelectorAll('.template-card').forEach((card) => {
            card.addEventListener('click', async () => {
                const url = card.dataset.url;
                const confirmed = await customConfirm(
                    `Вы покидаете ВКонтакте и переходите на внешний сайт: ${url}. Продолжить?`,
                );
                if (confirmed) window.open(url, '_blank', 'noopener,noreferrer');
            });
        });
    }

    // ==================== Модальные окна ====================
    function getTermsText() {
        return (
            '<div class="legal-text"><p><strong>AI Контент Студия PRO</strong> — генерация через KodikRouter.</p>' +
            '<h4>Условия</h4><p>Ответственность за контент лежит на пользователе. ' +
            'Бонус начисляется только после полного просмотра рекламы.</p>' +
            '<h4>Контакты</h4><p>Email: ai_content_studio@mail.ru</p></div>'
        );
    }

    function getPrivacyText() {
        return (
            '<div class="legal-text"><p><strong>Политика конфиденциальности</strong></p>' +
            '<p>Собираем: имя, VK ID (для синхронизации), отзывы. ' +
            'Данные хранятся в VK Storage и не передаются третьим лицам.</p>' +
            '<p>Email: ai_content_studio@mail.ru</p></div>'
        );
    }

    function showLegalDoc(title, content) {
        $('infoTitle').innerText = title;
        $('infoMessage').innerHTML = content;
        $('infoModal').style.display = 'flex';
        document.body.classList.add('modal-open');
    }

    function closeInfoModal() {
        $('infoModal').style.display = 'none';
        document.body.classList.remove('modal-open');
    }

    function resetReviewModal() {
        $('reviewName').value = '';
        $('reviewText').value = '';
        currentStar = 0;
        renderStars();
        $('reviewNameCounter').innerText = '0/50';
        $('reviewTextCounter').innerText = '0/500';
        reviewModalDirty = false;
    }

    function closeReviewModal() {
        $('reviewModal').style.display = 'none';
        document.body.classList.remove('modal-open');
        resetReviewModal();
    }

    function safeCopy(text) {
        navigator.clipboard
            .writeText(text)
            .then(() => showToast('✅ Скопировано!'))
            .catch(() => showToast('❌ Не удалось скопировать', true));
    }

    // ==================== Обработчики ====================
    function bindEvents() {
        $('acceptTermsBtn')?.addEventListener('click', acceptTerms);

        $('showTermsLink')?.addEventListener('click', (event) => {
            event.preventDefault();
            showLegalDoc('📜 Пользовательское соглашение', getTermsText());
        });

        $('showPolicyLink')?.addEventListener('click', (event) => {
            event.preventDefault();
            showLegalDoc('🔒 Политика конфиденциальности', getPrivacyText());
        });

        $('generateBtn')?.addEventListener('click', generate);
        $('startFollowBtn')?.addEventListener('click', generateFollow);
        $('generatePlanBtn')?.addEventListener('click', generatePlan);
        $('generatePostTextBtn')?.addEventListener('click', generatePost);
        $('rewardsBtn')?.addEventListener('click', handleBonusButton);

        const charCounter = $('charCounter');
        const syncCharCounter = () => {
            const inputEl = $('input');
            if (charCounter) charCounter.textContent = `${inputEl ? inputEl.value.length : 0}/200`;
        };
        $('input')?.addEventListener('input', syncCharCounter);
        syncCharCounter();

        $('copyBtn')?.addEventListener('click', () => {
            const text = $('result').innerText;
            if (text && !text.includes('Введите тему') && !text.includes('Генерация')) safeCopy(text);
            else showToast('Нет текста для копирования', true);
        });

        $('copyFollowBtn')?.addEventListener('click', () => {
            const text = $('followResult').textContent;
            if (text && text.trim() && !text.includes('Генерация')) safeCopy(text);
            else showToast('Нет результата', true);
        });

        $('copyPlanBtn')?.addEventListener('click', () => {
            const text = $('planResult').textContent;
            if (text && text.trim() && !text.includes('Создаём')) safeCopy(text);
            else showToast('Нет результата', true);
        });

        $('copyPostBtn')?.addEventListener('click', () => {
            const text = $('postText').value;
            if (text && text.trim()) safeCopy(text);
            else showToast('Нет текста', true);
        });

        $('shareBtn')?.addEventListener('click', async () => {
            if (!hasBridge() || !isInsideVk()) {
                showToast('Поделиться можно только внутри VK', true);
                return;
            }
            try {
                await bridgeSend('VKWebAppShare', { link: location.href });
            } catch (error) {
                console.warn('Share failed:', error);
                showToast('Не удалось поделиться', true);
            }
        });

        $('reviewsBtn')?.addEventListener('click', () => {
            resetReviewModal();
            $('reviewModal').style.display = 'flex';
            document.body.classList.add('modal-open');
            renderReviews();
        });

        $('closeReviewsModal')?.addEventListener('click', async () => {
            if (reviewModalDirty && !(await customConfirm('Закрыть? Данные потеряются.'))) return;
            closeReviewModal();
        });

        $('submitReviewBtn')?.addEventListener('click', async () => {
            const name = $('reviewName').value.trim();
            const text = $('reviewText').value.trim();
            if (!text) {
                showToast('Напишите отзыв', true);
                return;
            }
            if (currentStar === 0) {
                showToast('Поставьте оценку', true);
                return;
            }

            reviews.unshift({
                name: name || currentUserName,
                text,
                star: currentStar,
                date: new Date().toISOString(),
            });
            if (reviews.length > MAX_REVIEWS) reviews.pop();

            await saveAllData();
            renderReviews();
            closeReviewModal();
            showToast('❤️ Спасибо за отзыв!');
        });

        $('reviewName')?.addEventListener('input', () => {
            reviewModalDirty = true;
            $('reviewNameCounter').innerText = `${$('reviewName').value.length}/50`;
        });

        $('reviewText')?.addEventListener('input', () => {
            reviewModalDirty = true;
            $('reviewTextCounter').innerText = `${$('reviewText').value.length}/500`;
        });

        document.querySelectorAll('#starRating .star').forEach((star) => {
            star.addEventListener('click', () => {
                currentStar = Number(star.dataset.value);
                renderStars();
                reviewModalDirty = true;
            });
        });

        function bindClear(buttonId, getList, clear, render, message) {
            $(buttonId)?.addEventListener('click', async () => {
                if (!getList().length) {
                    showToast('Список уже пуст', true);
                    return;
                }
                if (!(await customConfirm(message))) return;

                clear();
                await saveAllData();
                render();
                showToast('🗑️ Очищено');
            });
        }

        bindClear('clearHistoryBtn', () => historyArr, () => { historyArr = []; }, renderHistory, 'Очистить историю?');
        bindClear('clearFollowHistoryBtn', () => followHistory, () => { followHistory = []; }, renderFollowHistory, 'Очистить историю стратегий?');
        bindClear('clearPlanHistoryBtn', () => planHistory, () => { planHistory = []; }, renderPlanHistory, 'Очистить историю планов?');
        bindClear('clearPostHistoryBtn', () => postHistory, () => { postHistory = []; }, renderPostHistory, 'Очистить историю постов?');

        document.querySelectorAll('.tab-btn').forEach((button) => {
            button.addEventListener('click', () => {
                const id = button.dataset.tab;
                document.querySelectorAll('.tab-btn').forEach((item) => item.classList.remove('active'));
                button.classList.add('active');
                document.querySelectorAll('.tab-content').forEach((item) => item.classList.remove('active'));
                const tab = $(`tab-${id}`);
                if (tab) tab.classList.add('active');
                if (id === 'generator') buildModesGrid();
            });
        });

        $('footerTerms')?.addEventListener('click', (event) => {
            event.preventDefault();
            showLegalDoc('📜 Пользовательское соглашение', getTermsText());
        });

        $('footerPolicy')?.addEventListener('click', (event) => {
            event.preventDefault();
            showLegalDoc('🔒 Политика конфиденциальности', getPrivacyText());
        });

        $('closeInfoModal')?.addEventListener('click', closeInfoModal);
        $('infoOkBtn')?.addEventListener('click', closeInfoModal);

        window.addEventListener('click', (event) => {
            if (event.target === $('reviewModal')) closeReviewModal();
            if (event.target === $('infoModal')) closeInfoModal();
        });
    }

    // ==================== Инициализация VK ====================
    async function initVK() {
        if (initialized) return;
        initialized = true;

        if (hasBridge() && isInsideVk()) {
            try {
                await bridgeSend('VKWebAppInit');
                await ensureLaunchParams();
                try {
                    const user = await bridgeSend('VKWebAppGetUserInfo');
                    if (user && user.id) {
                        currentUserId = user.id;
                        currentUserName = user.first_name || 'Пользователь';
                    }
                } catch (error) {
                    console.warn('Не удалось получить данные пользователя VK:', error);
                }
            } catch (error) {
                console.warn('VK Bridge init failed:', error);
            }
        }

        const isDemo = !currentUserId;
        if (isDemo) {
            // Стабильный демо-ID: иначе ключи localStorage меняются при каждой загрузке
            // и бонусы/история теряются.
            let demoId = null;
            try {
                demoId = localStorage.getItem('demoId');
            } catch (error) {
                console.warn('localStorage read failed:', error);
            }
            if (!demoId) {
                demoId = `demo_${Date.now()}`;
                try {
                    localStorage.setItem('demoId', demoId);
                } catch (error) {
                    console.warn('localStorage write failed:', error);
                }
            }
            currentUserId = demoId;
        }

        $('greetingBlock').innerHTML = isDemo
            ? '✨ Приветствую! (демо-режим)<br><span style="font-size:13px;">Откройте приложение внутри VK для полной версии</span>'
            : `✨ Приветствую, ${escapeHtml(currentUserName)}!<br><span style="font-size:13px;">Что сегодня напишем?</span>`;

        await checkOnboard();
    }

    bindEvents();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initVK, { once: true });
    } else {
        initVK();
    }
})();
