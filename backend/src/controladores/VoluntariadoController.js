// Voluntariado (RF22): ONG publica vagas, usuários se inscrevem, ONG vê candidatos
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

export const VoluntariadoController = {
    // ONG cria uma vaga de voluntariado
    async criarVaga(req, res) {
        try {
            const { titulo, descricao } = req.body;
            if (!titulo) return res.status(400).json({ error: 'Título é obrigatório.' });

            const { data, error } = await supabaseAdmin
                .from('vagas_voluntariado')
                .insert({ ong_id: req.ongId, titulo, descricao: descricao ?? null })
                .select().single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'vaga.criar',
                alvoTipo: 'vaga',
                alvoId: data.id,
                descricao: `abriu a vaga de voluntariado "${data.titulo}"`
            });

            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar vaga.', details: error.message });
        }
    },

    // Vagas da ONG logada (inclui inativas)
    async listarMinhasVagas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('vagas_voluntariado').select('*').eq('ong_id', req.ongId)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar suas vagas.', details: error.message });
        }
    },

    // Lista todas as vagas ativas (de todas as ONGs), com dados de contato da ONG
    async listarVagas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('vagas_voluntariado')
                .select('*, ong:profiles(id, nome, whatsapp, instagram)')
                .eq('ativa', true)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar vagas.', details: error.message });
        }
    },

    // Usuário se inscreve numa vaga
    async inscrever(req, res) {
        try {
            const { id } = req.params; // vaga id
            const { mensagem } = req.body;

            const { data, error } = await supabaseAdmin
                .from('inscricoes_voluntariado')
                .insert({ vaga_id: id, usuario_id: req.userId, mensagem: mensagem ?? null })
                .select().single();
            if (error) {
                if (error.code === '23505') return res.status(400).json({ error: 'Você já se inscreveu nesta vaga.' });
                if (error.code === '23503') return res.status(404).json({ error: 'Vaga não encontrada.' });
                throw error;
            }
            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao se inscrever.', details: error.message });
        }
    },

    // ONG vê as inscrições nas SUAS vagas (candidatos)
    async inscricoesDaOng(req, res) {
        try {
            const { data: vagas, error: vErr } = await supabaseAdmin
                .from('vagas_voluntariado').select('id, titulo').eq('ong_id', req.ongId);
            if (vErr) throw vErr;

            const ids = vagas.map((v) => v.id);
            if (ids.length === 0) return res.json([]);

            const { data: inscricoes, error: iErr } = await supabaseAdmin
                .from('inscricoes_voluntariado')
                .select('*, candidato:profiles(id, nome, email, telefone)')
                .in('vaga_id', ids)
                .order('created_at', { ascending: false });
            if (iErr) throw iErr;

            const tituloPorVaga = Object.fromEntries(vagas.map((v) => [v.id, v.titulo]));
            return res.json(inscricoes.map((i) => ({ ...i, vaga_titulo: tituloPorVaga[i.vaga_id] })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar inscrições.', details: error.message });
        }
    }
};
