(function () {
    'use strict';

    async function close() {
        if (typeof window.vkBridge === 'undefined') return;
        try {
            await window.vkBridge.send('VKWebAppInit');
            setTimeout(async () => {
                try {
                    await window.vkBridge.send('VKWebAppCloseWebView', { status: 'success' });
                } catch (error) {
                    console.warn('Не удалось закрыть WebView:', error);
                }
            }, 1500);
        } catch (error) {
            console.warn('VK Bridge init failed:', error);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', close, { once: true });
    } else {
        close();
    }
})();
