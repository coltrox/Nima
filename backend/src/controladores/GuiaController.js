// Guias de cuidado exibidos na tela Guia do app.
//
// O conteúdo deixou de ser texto fixo no app e passou a ser cadastrado pelo
// desenvolvedor, agrupado por categoria (Saúde, Bem-estar, …) e por tipo:
// 'rapido' (leitura curta, faixa do topo) ou 'completo' (artigo da categoria).
//
// Leitura é liberada a qualquer usuário logado; escrita é exclusiva do dev.
import supabaseAdmin from '../config/supabaseClient.js';

const CAMPOS = ['categoria', 'titulo', 'resumo', 'conteudo', 'icone', 'tipo', 'ordem', 'ativo'];

const montarPatch = (body) => {
    const patch = {};
    for (const campo of CAMPOS) {
        if (body[campo] !== undefined) patch[campo] = body[campo];
    }
    return patch;
};

export const GuiaController = {
    // App: só os ativos, já na ordem de exibição.
    async listar(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('guias').select('*').eq('ativo', true)
                .order('categoria', { ascending: true })
                .order('ordem', { ascending: true });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar guias.', details: error.message });
        }
    },

    // Painel dev: inclui os inativos, para poder reativar.
    async listarTodos(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('guias').select('*')
                .order('categoria', { ascending: true })
                .order('ordem', { ascending: true });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar guias.', details: error.message });
        }
    },

    async criar(req, res) {
        try {
            const patch = montarPatch(req.body);
            if (!patch.categoria || !patch.titulo || !patch.conteudo) {
                return res.status(400).json({ error: 'Categoria, título e conteúdo são obrigatórios.' });
            }

            const { data, error } = await supabaseAdmin
                .from('guias').insert(patch).select().single();
            if (error) throw error;
            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar guia.', details: error.message });
        }
    },

    async atualizar(req, res) {
        try {
            const patch = montarPatch(req.body);
            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
            }

            const { data, error } = await supabaseAdmin
                .from('guias').update(patch).eq('id', req.params.id).select().maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Guia não encontrado.' });
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar guia.', details: error.message });
        }
    },

    async remover(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('guias').delete().eq('id', req.params.id).select().maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Guia não encontrado.' });
            return res.json({ message: 'Guia removido.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao remover guia.', details: error.message });
        }
    },
};
