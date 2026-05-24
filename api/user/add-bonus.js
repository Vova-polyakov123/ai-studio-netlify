const supabase = require('../_lib/supabase');

module.exports = async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const { userId, amount = 5 } = req.body;
    if (!userId) return res.status(401).json({ error: 'Missing user ID' });

    let { data, error } = await supabase
        .from('user_bonuses')
        .select('bonus')
        .eq('user_id', userId)
        .maybeSingle();

    if (error && error.code !== 'PGRST116') {
        console.error(error);
        return res.status(500).json({ error: 'Database error' });
    }
    const currentBonus = data?.bonus ?? 3;
    const newBonus = currentBonus + amount;
    const { error: upsertError } = await supabase
        .from('user_bonuses')
        .upsert({ user_id: userId, bonus: newBonus }, { onConflict: 'user_id' });

    if (upsertError) {
        console.error(upsertError);
        return res.status(500).json({ error: 'Failed to update bonus' });
    }
    res.json({ success: true, newBonus });
};