// Vaquinhas (RF21): a ONG cadastra o PRÓPRIO PIX; o sistema só divulga (não gera nada).
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

export const VaquinhaController = {
    // ONG cria uma vaquinha colando o PIX dela própria
    async criar(req, res) {
        try {
            const { titulo, descricao, meta, pix_copia_cola, pix_chave } = req.body;
            if (!titulo || !pix_copia_cola) {
                return res.status(400).json({ error: 'Título e o PIX (copia e cola) são obrigatórios.' });
            }

            const { data, error } = await supabaseAdmin
                .from('vaquinhas')
                .insert({
                    ong_id: req.ongId,
                    titulo,
                    descricao: descricao ?? null,
                    meta: meta ?? null,
                    pix_copia_cola,
                    pix_chave: pix_chave ?? null
                })
                .select().single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'vaquinha.criar',
                alvoTipo: 'vaquinha',
                alvoId: data.id,
                descricao: `criou a vaquinha "${data.titulo}"`
            });

            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar vaquinha.', details: error.message });
        }
    },

    // Vaquinhas da ONG logada (inclui inativas — para o painel gerenciar)
    async listarMinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('vaquinhas').select('*').eq('ong_id', req.ongId)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar suas vaquinhas.', details: error.message });
        }
    },

    // Lista as vaquinhas ativas de todas as ONGs (o usuário vê o PIX para doar)
    async listar(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('vaquinhas')
                .select('*, ong:profiles(id, nome, whatsapp, instagram)')
                .eq('ativa', true)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar vaquinhas.', details: error.message });
        }
    },

    // Detalhe de uma vaquinha (com o PIX para copiar/gerar QR no front)
    async detalhe(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('vaquinhas')
                .select('*, ong:profiles(id, nome, whatsapp, instagram)')
                .eq('id', req.params.id).maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Vaquinha não encontrada.' });
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar vaquinha.', details: error.message });
        }
    },

    // ONG edita/desativa a própria vaquinha
    async atualizar(req, res) {
        try {
            const { id } = req.params;

            const { data: vaquinha, error: vErr } = await supabaseAdmin
                .from('vaquinhas').select('ong_id').eq('id', id).maybeSingle();
            if (vErr) throw vErr;
            if (!vaquinha) return res.status(404).json({ error: 'Vaquinha não encontrada.' });
            if (vaquinha.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Esta vaquinha não pertence à sua ONG.' });
            }

            const patch = {};
            for (const campo of ['titulo', 'descricao', 'meta', 'pix_copia_cola', 'pix_chave', 'ativa']) {
                if (req.body[campo] !== undefined) patch[campo] = req.body[campo];
            }

            const { data, error } = await supabaseAdmin
                .from('vaquinhas').update(patch).eq('id', id).select().single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'vaquinha.atualizar',
                alvoTipo: 'vaquinha',
                alvoId: data.id,
                descricao: `atualizou a vaquinha "${data.titulo}"`
            });

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar vaquinha.', details: error.message });
        }
    }
};
