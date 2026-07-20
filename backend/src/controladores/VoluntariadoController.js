// Voluntariado (RF22): ONG publica vagas, usuários se inscrevem, ONG aceita/recusa.
// A vaga tem `total_vagas` (null = sem limite) e o preenchimento é a contagem
// de inscrições com status 'aceito' — daí sai o "2/10" das telas.
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

// Conta os aceitos de várias vagas de uma vez: { [vaga_id]: n }
async function contarAceitos(vagaIds) {
    if (!vagaIds.length) return {};
    const { data, error } = await supabaseAdmin
        .from('inscricoes_voluntariado')
        .select('vaga_id')
        .eq('status', 'aceito')
        .in('vaga_id', vagaIds);
    if (error) throw error;
    const mapa = {};
    for (const i of data || []) mapa[i.vaga_id] = (mapa[i.vaga_id] || 0) + 1;
    return mapa;
}

// Acrescenta `preenchidas` e `cheia` — o front não precisa recalcular nada.
const comVagas = (vaga, aceitos) => {
    const preenchidas = aceitos[vaga.id] || 0;
    return {
        ...vaga,
        preenchidas,
        cheia: vaga.total_vagas != null && preenchidas >= vaga.total_vagas,
    };
};

// Normaliza o total vindo do body: vazio/null = sem limite.
function lerTotal(valor) {
    if (valor === undefined || valor === null || valor === '') return { ok: true, total: null };
    const n = Number(valor);
    if (!Number.isInteger(n) || n < 1) return { ok: false };
    return { ok: true, total: n };
}

export const VoluntariadoController = {
    // ONG cria uma vaga de voluntariado
    async criarVaga(req, res) {
        try {
            const { titulo, descricao, total_vagas } = req.body;
            if (!titulo) return res.status(400).json({ error: 'Título é obrigatório.' });

            const t = lerTotal(total_vagas);
            if (!t.ok) return res.status(400).json({ error: 'A quantidade de pessoas deve ser um número inteiro maior que zero.' });

            const { data, error } = await supabaseAdmin
                .from('vagas_voluntariado')
                .insert({ ong_id: req.ongId, titulo, descricao: descricao ?? null, total_vagas: t.total })
                .select().single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'vaga.criar',
                alvoTipo: 'vaga',
                alvoId: data.id,
                descricao: `abriu a vaga de voluntariado "${data.titulo}"${t.total ? ` (${t.total} vaga${t.total === 1 ? '' : 's'})` : ''}`
            });

            return res.status(201).json({ ...data, preenchidas: 0, cheia: false });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar vaga.', details: error.message });
        }
    },

    // Exclui a vaga (só a ONG dona). As inscrições vão junto pelo ON DELETE CASCADE.
    async removerVaga(req, res) {
        try {
            const { id } = req.params;

            const { data: vaga, error: vErr } = await supabaseAdmin
                .from('vagas_voluntariado').select('id, ong_id, titulo').eq('id', id).maybeSingle();
            if (vErr) throw vErr;
            if (!vaga) return res.status(404).json({ error: 'Vaga não encontrada.' });
            if (vaga.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Esta vaga não pertence à sua ONG.' });
            }

            const { error } = await supabaseAdmin.from('vagas_voluntariado').delete().eq('id', id);
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'vaga.remover',
                alvoTipo: 'vaga',
                alvoId: id,
                descricao: `excluiu a vaga de voluntariado "${vaga.titulo}"`
            });

            return res.json({ message: 'Vaga removida.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao remover vaga.', details: error.message });
        }
    },

    // Vagas da ONG logada (inclui inativas)
    async listarMinhasVagas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('vagas_voluntariado').select('*').eq('ong_id', req.ongId)
                .order('created_at', { ascending: false });
            if (error) throw error;

            const aceitos = await contarAceitos((data || []).map((v) => v.id));
            return res.json((data || []).map((v) => comVagas(v, aceitos)));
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

            const aceitos = await contarAceitos((data || []).map((v) => v.id));
            return res.json((data || []).map((v) => comVagas(v, aceitos)));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar vagas.', details: error.message });
        }
    },

    // Usuário se inscreve numa vaga
    async inscrever(req, res) {
        try {
            const { id } = req.params; // vaga id
            const { mensagem } = req.body;

            // Vaga cheia não recebe inscrição nova — evita fila para algo que não existe.
            const { data: vaga, error: vErr } = await supabaseAdmin
                .from('vagas_voluntariado').select('id, ativa, total_vagas').eq('id', id).maybeSingle();
            if (vErr) throw vErr;
            if (!vaga) return res.status(404).json({ error: 'Vaga não encontrada.' });
            if (!vaga.ativa) return res.status(400).json({ error: 'Esta vaga não está mais aberta.' });

            if (vaga.total_vagas != null) {
                const aceitos = await contarAceitos([id]);
                if ((aceitos[id] || 0) >= vaga.total_vagas) {
                    return res.status(400).json({ error: 'Esta vaga já está com todas as posições preenchidas.' });
                }
            }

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

    // ONG aceita/recusa um candidato. Aceitar é o que preenche a vaga.
    async decidirInscricao(req, res) {
        try {
            const { id } = req.params; // inscrição id
            const { status } = req.body;

            if (!['aceito', 'recusado', 'pendente'].includes(status)) {
                return res.status(400).json({ error: "status deve ser 'aceito', 'recusado' ou 'pendente'." });
            }

            const { data: insc, error: iErr } = await supabaseAdmin
                .from('inscricoes_voluntariado')
                .select('id, vaga_id, status, candidato:profiles(nome)')
                .eq('id', id).maybeSingle();
            if (iErr) throw iErr;
            if (!insc) return res.status(404).json({ error: 'Inscrição não encontrada.' });

            const { data: vaga, error: vErr } = await supabaseAdmin
                .from('vagas_voluntariado').select('id, ong_id, titulo, total_vagas').eq('id', insc.vaga_id).maybeSingle();
            if (vErr) throw vErr;
            if (!vaga || vaga.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Esta inscrição não pertence à sua ONG.' });
            }

            // Não deixa passar do limite — quem já estava aceito não conta de novo.
            if (status === 'aceito' && insc.status !== 'aceito' && vaga.total_vagas != null) {
                const aceitos = await contarAceitos([vaga.id]);
                if ((aceitos[vaga.id] || 0) >= vaga.total_vagas) {
                    return res.status(400).json({ error: `A vaga já está completa (${vaga.total_vagas}/${vaga.total_vagas}).` });
                }
            }

            const { data, error } = await supabaseAdmin
                .from('inscricoes_voluntariado').update({ status }).eq('id', id)
                .select('*, candidato:profiles(id, nome, email, telefone)').single();
            if (error) throw error;

            const verbo = { aceito: 'aceitou', recusado: 'recusou', pendente: 'reabriu a análise de' }[status];
            await registrarAtividade(req, {
                acao: `vaga.${status}`,
                alvoTipo: 'inscricao',
                alvoId: id,
                descricao: `${verbo} ${data.candidato?.nome ?? 'um voluntário'} na vaga "${vaga.titulo}"`
            });

            const aceitos = await contarAceitos([vaga.id]);
            return res.json({
                ...data,
                preenchidas: aceitos[vaga.id] || 0,
                total_vagas: vaga.total_vagas,
            });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao decidir inscrição.', details: error.message });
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
