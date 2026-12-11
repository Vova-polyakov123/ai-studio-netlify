import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import generateHandler from './api/generate.js';
import healthHandler from './api/health.js';
import bonusHandler from './api/user/bonus.js';
import addBonusHandler from './api/user/add-bonus.js';
import { config } from './api/_lib/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

app.all('/api/health', (req, res) => healthHandler(req, res));
app.all('/api/generate', (req, res) => generateHandler(req, res));
app.all('/api/user/bonus', (req, res) => bonusHandler(req, res));
app.all('/api/user/add-bonus', (req, res) => addBonusHandler(req, res));

app.use(
    express.static(path.join(__dirname, 'public'), {
        dotfiles: 'deny',
        extensions: ['html'],
        index: 'index.html',
        setHeaders(res, filePath) {
            if (filePath.endsWith('.html')) {
                res.setHeader('Cache-Control', 'no-cache');
            }
        },
    }),
);

app.use((req, res) => {
    res.status(404).json({ error: 'Маршрут не найден.' });
});

app.use((error, req, res, next) => {
    console.error('[server]', error?.message || error);
    if (res.headersSent) return next(error);
    res.status(500).json({ error: 'Внутренняя ошибка сервера.' });
});

app.listen(config.port, () => {
    console.log(`Локальный сервер: http://localhost:${config.port}`);
    console.log(`AI настроен: ${config.kodikApiKey ? 'да' : 'нет (KODIK_API_KEY не задан)'}`);
    console.log(`Модели: ${config.models.join(', ')}`);
    console.log(`Проверка VK подписи: ${config.vkAppSecret ? (config.vkSignatureRequired ? 'строгая' : 'мягкая (fallback)') : 'выключена (VK_APP_SECRET не задан)'}`);
    console.log(`Серверный бонусный сервис: ${config.supabaseUrl && config.supabaseServiceRoleKey ? 'да' : 'нет (используется клиентское хранение)'}`);
});
