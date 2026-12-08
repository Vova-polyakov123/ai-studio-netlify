import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

let client = null;

/**
 * Клиент Supabase с service-role ключом (только сервер!).
 * Возвращает null, если Supabase не сконфигурирован — приложение продолжает
 * работать с клиентским учётом бонусов.
 */
export function getSupabase() {
    if (!config.supabaseUrl || !config.supabaseServiceRoleKey) return null;
    if (!client) {
        client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return client;
}
