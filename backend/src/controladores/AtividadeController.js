// Linha do tempo da organização. Leitura restrita à conta principal da ONG.
import supabaseAdmin from '../config/supabaseClient.js';

export const AtividadeController = {
    async listar(req, res) {
        try {
            // Só o dono da ONG (e o dev) leem o log. Membro não vigia membro.
            if (req.userCargo !== 'desenvolvedor' && !req.ehDonoOng) {
                return res.status(403).json({ error: 'Apenas a conta principal da ONG vê o histórico.' });
            }

            const { ator_id, limit } = req.query;
            const teto = Math.min(Number(limit) || 100, 300);

            let q = supabaseAdmin
                .from('atividades')
                .select('id, ator_id, ator_nome, acao, alvo_tipo, alvo_id, descricao, created_at')
                .eq('ong_id', req.ongId)          // uma ONG nunca lê o log de outra
                .order('created_at', { ascending: false })
                .limit(teto);

            if (ator_id) q = q.eq('ator_id', ator_id);

            const { data, error } = await q;
            if (error) throw error;

            return res.json(data || []);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar atividades.', details: error.message });
        }
    }
};
