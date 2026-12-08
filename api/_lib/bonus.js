import { getSupabase } from './supabase.js';

export const DEFAULT_BONUS = 10;
export const MAX_BONUS_AMOUNT = 50;

function isMissingFunction(error) {
    return error && (error.code === 'PGRST202' || error.code === '42883');
}

async function ensureRow(db, userId) {
    const { error } = await db
        .from('user_bonuses')
        .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (error) throw error;
}

async function readBonus(db, userId) {
    const { data, error } = await db
        .from('user_bonuses')
        .select('bonus')
        .eq('user_id', userId)
        .maybeSingle();
    if (error) throw error;
    return data?.bonus ?? null;
}

export async function getBonus(userId) {
    const db = getSupabase();
    if (!db) return null;

    let bonus = await readBonus(db, userId);
    if (bonus !== null) return bonus;

    await ensureRow(db, userId);
    bonus = await readBonus(db, userId);
    return bonus ?? DEFAULT_BONUS;
}

async function consumeFallback(db, userId, amount) {
    const current = await getBonus(userId);
    if (current === null || current < amount) return null;

    const { data, error } = await db
        .from('user_bonuses')
        .update({ bonus: current - amount, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('bonus', current)
        .select('bonus')
        .maybeSingle();

    if (error) throw error;
    return data?.bonus ?? null;
}

/** Списывает бонусы. Возвращает новый баланс или null, если бонусов не хватает. */
export async function consumeBonus(userId, amount = 1) {
    const db = getSupabase();
    if (!db) return null;
    const value = Math.max(1, Math.min(MAX_BONUS_AMOUNT, Math.trunc(amount) || 1));

    const { data, error } = await db.rpc('consume_bonus', { p_user_id: userId, p_amount: value });
    if (!error) return typeof data === 'number' ? data : null;
    if (!isMissingFunction(error)) throw error;

    return consumeFallback(db, userId, value);
}

async function addFallback(db, userId, amount) {
    const current = await getBonus(userId);
    if (current === null) return null;

    const { data, error } = await db
        .from('user_bonuses')
        .update({ bonus: current + amount, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('bonus', current)
        .select('bonus')
        .maybeSingle();

    if (error) throw error;
    return data?.bonus ?? null;
}

/** Начисляет бонусы. Возвращает новый баланс. */
export async function addBonus(userId, amount = 5) {
    const db = getSupabase();
    if (!db) return null;
    const value = Math.max(1, Math.min(MAX_BONUS_AMOUNT, Math.trunc(amount) || 5));

    const { data, error } = await db.rpc('add_bonus', { p_user_id: userId, p_amount: value });
    if (!error) return typeof data === 'number' ? data : null;
    if (!isMissingFunction(error)) throw error;

    return addFallback(db, userId, value);
}

export async function refundBonus(userId, amount = 1) {
    try {
        return await addBonus(userId, amount);
    } catch (error) {
        console.error('refundBonus failed:', error?.message || error);
        return null;
    }
}
