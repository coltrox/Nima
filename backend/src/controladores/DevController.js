import supabaseAdmin from '../config/supabaseClient.js';

// Painel do desenvolvedor: homologação e gestão de ONGs (RF16).
// Todas as rotas passam por verificarToken + verificarCargo(['desenvolvedor']).
export const DevController = {
    // Lista ONGs, opcionalmente filtradas por status (?status=pendente|aprovada|rejeitada).
    listarOngs: async (req, res) => {
        try {
            const { status } = req.query;
            let query = supabaseAdmin
                .from('profiles')
                .select('id, nome, email, cpf, cnpj, telefone, whatsapp, instagram, endereco, descricao, homologacao_status, homologacao_motivo, homologado_em, created_at')
                .eq('cargo', 'ong')
                .order('created_at', { ascending: false });

            if (status) query = query.eq('homologacao_status', status);

            const { data, error } = await query;
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao listar ONGs.", error: error.message });
        }
    },

    // Aprova ou rejeita uma ONG. body: { acao: 'aprovar'|'rejeitar', motivo? }
    homologar: async (req, res) => {
        try {
            const { id } = req.params;
            const { acao, motivo } = req.body;

            if (!['aprovar', 'rejeitar'].includes(acao)) {
                return res.status(400).json({ message: "Ação inválida. Use 'aprovar' ou 'rejeitar'." });
            }

            // Garante que o alvo é mesmo uma ONG antes de mexer no status.
            const { data: alvo, error: erroAlvo } = await supabaseAdmin
                .from('profiles')
                .select('id, cargo')
                .eq('id', id)
                .maybeSingle();
            if (erroAlvo) throw erroAlvo;
            if (!alvo || alvo.cargo !== 'ong') {
                return res.status(404).json({ message: "ONG não encontrada." });
            }

            const patch = {
                homologacao_status: acao === 'aprovar' ? 'aprovada' : 'rejeitada',
                homologacao_motivo: acao === 'rejeitar' ? (motivo ?? null) : null,
                homologado_em: new Date().toISOString(),
                homologado_por: req.userId
            };

            const { data, error } = await supabaseAdmin
                .from('profiles')
                .update(patch)
                .eq('id', id)
                .select('id, nome, homologacao_status, homologacao_motivo')
                .single();
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao homologar ONG.", error: error.message });
        }
    },

    // Dev edita as infos de contato/cadastro de uma ONG.
    atualizarOng: async (req, res) => {
        try {
            const { id } = req.params;
            const permitidos = ['nome', 'email', 'telefone', 'whatsapp', 'instagram', 'endereco', 'descricao', 'cnpj', 'latitude', 'longitude'];
            const patch = {};
            for (const campo of permitidos) {
                if (campo in req.body) patch[campo] = req.body[campo];
            }
            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ message: "Nenhum campo válido para atualizar." });
            }

            const { data, error } = await supabaseAdmin
                .from('profiles')
                .update(patch)
                .eq('id', id)
                .eq('cargo', 'ong')
                .select('id, nome, email, telefone, whatsapp, instagram, endereco, descricao, cnpj')
                .maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ message: "ONG não encontrada." });
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao atualizar ONG.", error: error.message });
        }
    }
};
