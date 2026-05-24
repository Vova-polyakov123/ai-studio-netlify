const supabase = require('../_lib/supabase');

module.exports = async (req, res) => {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'Missing user ID' });

    const { data, error } = await supabase
        .from('user_bonuses')
        .select('bonus')
        .eq('user_id', userId)
        .maybeSingle();

    if (error) {
        console.error(error);
        return res.status(500).json({ error: 'Database error' });
    }
    const bonus = data?.bonus ?? 3;
    res.json({ bonus });
};