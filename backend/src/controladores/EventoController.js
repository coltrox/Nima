// Eventos das ONGs (migração 018): feira de adoção, mutirão de castração,
// campanha na praça — coisa pontual, com data e local.
//
// NÃO substitui `vagas_voluntariado`. Vaga é trabalho contínuo ("precisamos de
// alguém para passear com os cães aos sábados"); evento acontece num dia, num
// lugar, e depois acaba. As duas convivem, e o tutor vê as duas em "Apoiar".
//
// O ciclo:
//   1. a ONG cria o evento
//   2. o tutor se candidata            → participacao 'pendente'
//   3. a ONG aceita                    → 'aceito'
//   4. DEPOIS do evento, a ONG marca quem apareceu → presente = true
//   5. presença confirmada libera o pedido de Patinha com origem 'evento'
//
// O passo 4 é o que dá sentido ao resto: candidatar-se não prova nada, e foi
// justamente por não haver prova que a origem 'doacao' saiu do modelo.
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

const SELECT_EVENTO = '*, ong:profiles(id, nome, slug, whatsapp, instagram)';
const SELECT_PARTICIPACAO = '*, usuario:profiles(id, nome, email, telefone)';

/** Conta as participações por evento, separando aceitos de presentes. */
async function contarParticipacoes(eventoIds) {
    if (!eventoIds.length) return {};
    const { data, error } = await supabaseAdmin
        .from('participacoes_evento')
        .select('evento_id, status, presente')
        .in('evento_id', eventoIds);
    if (error) throw error;

    const mapa = {};
    for (const p of data || []) {
        const m = (mapa[p.evento_id] ??= { candidatos: 0, aceitos: 0, presentes: 0 });
        m.candidatos += 1;
        if (p.status === 'aceito') m.aceitos += 1;
        if (p.presente) m.presentes += 1;
    }
    return mapa;
}

/** Junta os contadores ao evento para o front não recalcular. */
const comContagem = (evento, mapa) => {
    const c = mapa[evento.id] ?? { candidatos: 0, aceitos: 0, presentes: 0 };
    return {
        ...evento,
        ...c,
        cheio: evento.vagas != null && c.aceitos >= evento.vagas,
        // Marcar presença só faz sentido depois que o evento começou.
        ja_aconteceu: new Date(evento.data_fim ?? evento.data_inicio) <= new Date(),
    };
};

/** Lê e valida uma data vinda do body. */
function lerData(valor, obrigatoria) {
    if (valor === undefined || valor === null || valor === '') {
        return obrigatoria ? { ok: false } : { ok: true, data: null };
    }
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? { ok: false } : { ok: true, data: d.toISOString() };
}

/**
 * Carrega a participação e o evento dela, conferindo se o evento é da ONG
 * logada. Devolve `{ erro, status }` em vez de responder — quem chamou decide.
 */
async function carregarParticipacao(participacaoId, ongId) {
    const { data: participacao, error: pErr } = await supabaseAdmin
        .from('participacoes_evento').select('*').eq('id', participacaoId).maybeSingle();
    if (pErr) throw pErr;
    if (!participacao) return { erro: 'Participação não encontrada.', status: 404 };

    const { data: evento, error: eErr } = await supabaseAdmin
        .from('eventos').select('id, ong_id, titulo, vagas, data_inicio, data_fim')
        .eq('id', participacao.evento_id).maybeSingle();
    if (eErr) throw eErr;
    if (!evento || evento.ong_id !== ongId) {
        return { erro: 'Esta participação não é de um evento da sua ONG.', status: 403 };
    }

    return { participacao, evento };
}

export const EventoController = {
    // ------------------------------------------------------------------ ONG

    async criar(req, res) {
        try {
            const { titulo, descricao, local, endereco, data_inicio, data_fim, vagas } = req.body;

            if (!titulo) return res.status(400).json({ error: 'Dê um título ao evento.' });
            if (!local) return res.status(400).json({ error: 'Informe o local do evento.' });

            const inicio = lerData(data_inicio, true);
            if (!inicio.ok) return res.status(400).json({ error: 'Informe uma data de início válida.' });

            const fim = lerData(data_fim, false);
            if (!fim.ok) return res.status(400).json({ error: 'A data de término não é válida.' });
            if (fim.data && fim.data < inicio.data) {
                return res.status(400).json({ error: 'O término não pode ser antes do início.' });
            }

            let limite = null;
            if (vagas !== undefined && vagas !== null && vagas !== '') {
                limite = Number(vagas);
                if (!Number.isInteger(limite) || limite < 1) {
                    return res.status(400).json({ error: 'A quantidade de voluntários deve ser um inteiro maior que zero.' });
                }
            }

            const { data, error } = await supabaseAdmin
                .from('eventos')
                .insert({
                    ong_id: req.ongId,
                    titulo,
                    descricao: descricao ?? null,
                    local,
                    endereco: endereco ?? null,
                    data_inicio: inicio.data,
                    data_fim: fim.data,
                    vagas: limite,
                })
                .select(SELECT_EVENTO).single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'evento.criar',
                alvoTipo: 'evento',
                alvoId: data.id,
                descricao: `criou o evento "${data.titulo}" em ${data.local}`,
            });

            return res.status(201).json(comContagem(data, {}));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar o evento.', details: error.message });
        }
    },

    /** Eventos da ONG logada, inclusive os encerrados. */
    async listarMeus(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('eventos').select(SELECT_EVENTO)
                .eq('ong_id', req.ongId)
                .order('data_inicio', { ascending: false });
            if (error) throw error;

            const mapa = await contarParticipacoes((data || []).map((e) => e.id));
            return res.json((data || []).map((e) => comContagem(e, mapa)));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar seus eventos.', details: error.message });
        }
    },

    async atualizar(req, res) {
        try {
            const { id } = req.params;

            const { data: evento, error: eErr } = await supabaseAdmin
                .from('eventos').select('id, ong_id, titulo').eq('id', id).maybeSingle();
            if (eErr) throw eErr;
            if (!evento) return res.status(404).json({ error: 'Evento não encontrado.' });
            if (evento.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Este evento não é da sua ONG.' });
            }

            const patch = {};
            for (const campo of ['titulo', 'descricao', 'local', 'endereco']) {
                if (req.body[campo] !== undefined) patch[campo] = req.body[campo];
            }
            if (req.body.ativo !== undefined) patch.ativo = !!req.body.ativo;

            for (const [campo, obrigatoria] of [['data_inicio', true], ['data_fim', false]]) {
                if (req.body[campo] === undefined) continue;
                const d = lerData(req.body[campo], obrigatoria);
                if (!d.ok) return res.status(400).json({ error: `Data inválida em ${campo}.` });
                patch[campo] = d.data;
            }

            if (req.body.vagas !== undefined) {
                const v = req.body.vagas;
                if (v === null || v === '') patch.vagas = null;
                else {
                    const n = Number(v);
                    if (!Number.isInteger(n) || n < 1) {
                        return res.status(400).json({ error: 'A quantidade de voluntários deve ser um inteiro maior que zero.' });
                    }
                    patch.vagas = n;
                }
            }

            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ error: 'Nada para atualizar.' });
            }

            const { data, error } = await supabaseAdmin
                .from('eventos').update(patch).eq('id', id).select(SELECT_EVENTO).single();
            if (error) throw error;

            const mapa = await contarParticipacoes([id]);
            return res.json(comContagem(data, mapa));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar o evento.', details: error.message });
        }
    },

    async remover(req, res) {
        try {
            const { id } = req.params;

            const { data: evento, error: eErr } = await supabaseAdmin
                .from('eventos').select('id, ong_id, titulo').eq('id', id).maybeSingle();
            if (eErr) throw eErr;
            if (!evento) return res.status(404).json({ error: 'Evento não encontrado.' });
            if (evento.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Este evento não é da sua ONG.' });
            }

            // As participações vão junto pelo ON DELETE CASCADE. Os pedidos de
            // Patinha ficam (evento_id vira null) — quem já recebeu não perde
            // a Patinha porque o evento saiu da agenda.
            const { error } = await supabaseAdmin.from('eventos').delete().eq('id', id);
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'evento.remover',
                alvoTipo: 'evento',
                alvoId: id,
                descricao: `excluiu o evento "${evento.titulo}"`,
            });

            return res.json({ message: 'Evento removido.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao remover o evento.', details: error.message });
        }
    },

    /** Candidatos aos eventos da ONG. */
    async participacoesDaOng(req, res) {
        try {
            const { data: eventos, error: eErr } = await supabaseAdmin
                .from('eventos').select('id, titulo, data_inicio').eq('ong_id', req.ongId);
            if (eErr) throw eErr;

            const ids = (eventos || []).map((e) => e.id);
            if (!ids.length) return res.json([]);

            const { data, error } = await supabaseAdmin
                .from('participacoes_evento').select(SELECT_PARTICIPACAO)
                .in('evento_id', ids)
                .order('created_at', { ascending: false });
            if (error) throw error;

            const porEvento = Object.fromEntries((eventos || []).map((e) => [e.id, e]));
            return res.json((data || []).map((p) => ({
                ...p,
                evento_titulo: porEvento[p.evento_id]?.titulo,
                evento_data: porEvento[p.evento_id]?.data_inicio,
            })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar participações.', details: error.message });
        }
    },

    /** ONG aceita/recusa um candidato. */
    async decidirParticipacao(req, res) {
        try {
            const { id } = req.params;
            const { status } = req.body;

            if (!['aceito', 'recusado', 'pendente'].includes(status)) {
                return res.status(400).json({ error: "status deve ser 'aceito', 'recusado' ou 'pendente'." });
            }

            const alvo = await carregarParticipacao(id, req.ongId);
            if (alvo.erro) return res.status(alvo.status).json({ error: alvo.erro });

            // Respeita o limite de voluntários. Quem já estava aceito não conta de novo.
            if (status === 'aceito' && alvo.participacao.status !== 'aceito' && alvo.evento.vagas != null) {
                const mapa = await contarParticipacoes([alvo.evento.id]);
                const aceitos = mapa[alvo.evento.id]?.aceitos ?? 0;
                if (aceitos >= alvo.evento.vagas) {
                    return res.status(400).json({
                        error: `O evento já está com todas as ${alvo.evento.vagas} posições preenchidas.`,
                    });
                }
            }

            const { data, error } = await supabaseAdmin
                .from('participacoes_evento').update({ status }).eq('id', id)
                .select(SELECT_PARTICIPACAO).single();
            if (error) throw error;

            const verbo = { aceito: 'aceitou', recusado: 'recusou', pendente: 'reabriu a análise de' }[status];
            await registrarAtividade(req, {
                acao: `evento.${status}`,
                alvoTipo: 'participacao_evento',
                alvoId: id,
                descricao: `${verbo} ${data.usuario?.nome ?? 'um voluntário'} no evento "${alvo.evento.titulo}"`,
            });

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao decidir a participação.', details: error.message });
        }
    },

    /**
     * Marca (ou desmarca) a presença. É este passo que libera a Patinha.
     *
     * Duas travas de bom senso: só quem foi aceito pode ser marcado presente,
     * e só depois que o evento começou — presença não se declara na véspera.
     */
    async marcarPresenca(req, res) {
        try {
            const { id } = req.params;
            const presente = req.body.presente !== false; // padrão: marcar

            const alvo = await carregarParticipacao(id, req.ongId);
            if (alvo.erro) return res.status(alvo.status).json({ error: alvo.erro });

            if (presente && alvo.participacao.status !== 'aceito') {
                return res.status(400).json({ error: 'Aceite a candidatura antes de marcar presença.' });
            }

            const comecou = new Date(alvo.evento.data_inicio) <= new Date();
            if (presente && !comecou) {
                return res.status(400).json({
                    error: 'O evento ainda não começou. A presença é marcada depois que ele acontece.',
                });
            }

            const { data, error } = await supabaseAdmin
                .from('participacoes_evento')
                .update({ presente, presenca_em: presente ? new Date().toISOString() : null })
                .eq('id', id).select(SELECT_PARTICIPACAO).single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: presente ? 'evento.presenca' : 'evento.presenca_removida',
                alvoTipo: 'participacao_evento',
                alvoId: id,
                descricao: `${presente ? 'confirmou' : 'desfez'} a presença de ${data.usuario?.nome ?? 'um voluntário'} no evento "${alvo.evento.titulo}"`,
            });

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao marcar presença.', details: error.message });
        }
    },

    /**
     * TRANSFERE uma Patinha do estoque da ONG direto para a posse de um
     * voluntário com presença confirmada no evento (decisão do usuário
     * 2026-07-31: "botão transferir patinha → 1 patinha vai pra posse do tutor").
     *
     * Diferente do pedido de Patinha (que RESERVA e exige o tutor digitar o
     * código), aqui a ONG entrega em mãos no próprio evento — não há dúvida de
     * posse, então a tag vai direto para `tutor_id`. O tutor depois vincula ao
     * pet dele. Registra um `pedidos_patinha` (origem 'evento') para histórico e
     * para a trava de uma Patinha por presença/evento.
     */
    async transferirPatinha(req, res) {
        try {
            const { id } = req.params; // participacao_id

            const alvo = await carregarParticipacao(id, req.ongId);
            if (alvo.erro) return res.status(alvo.status).json({ error: alvo.erro });
            if (!alvo.participacao.presente) {
                return res.status(400).json({ error: 'Confirme a presença deste voluntário antes de transferir a Patinha.' });
            }

            const tutorId = alvo.participacao.usuario_id;
            const eventoId = alvo.evento.id;

            // Uma Patinha por presença: se já houve entrega (pedido não recusado)
            // para esta dupla tutor×evento, barra antes de mexer no estoque.
            const { data: jaTem } = await supabaseAdmin
                .from('pedidos_patinha').select('id')
                .eq('tutor_id', tutorId).eq('evento_id', eventoId).neq('status', 'recusado').maybeSingle();
            if (jaTem) {
                return res.status(409).json({ error: 'Este voluntário já recebeu uma Patinha por este evento.' });
            }

            // Primeira Patinha livre do estoque da ONG (sem pet, sem dono, sem reserva).
            const { data: livre, error: lErr } = await supabaseAdmin
                .from('tags').select('id, codigo, numero')
                .eq('ong_id', req.ongId).is('animal_id', null).is('tutor_id', null).is('reservado_para', null)
                .order('numero', { ascending: true }).limit(1).maybeSingle();
            if (lErr) throw lErr;
            if (!livre) {
                return res.status(400).json({ error: 'Sua ONG não tem Patinhas livres no estoque.' });
            }

            // Transfere a posse (conditional update evita corrida entre dois cliques).
            const { data: tag, error: tErr } = await supabaseAdmin
                .from('tags')
                .update({ tutor_id: tutorId, reservado_para: null, recebida_em: new Date().toISOString() })
                .eq('id', livre.id).is('tutor_id', null).is('reservado_para', null)
                .select('id, codigo, numero').maybeSingle();
            if (tErr) throw tErr;
            if (!tag) return res.status(409).json({ error: 'Essa Patinha acabou de sair do estoque. Tente de novo.' });

            // Histórico + trava de duplicidade (pedidos_patinha_evento_unico). Best-effort:
            // a transferência já aconteceu; se o registro falhar, não desfazemos a posse.
            const { data: pedido } = await supabaseAdmin
                .from('pedidos_patinha')
                .insert({ tutor_id: tutorId, ong_id: req.ongId, origem: 'evento', evento_id: eventoId, tag_id: tag.id, status: 'entregue' })
                .select().maybeSingle();

            await registrarAtividade(req, {
                acao: 'evento.patinha',
                alvoTipo: 'participacao_evento',
                alvoId: id,
                descricao: `transferiu a Patinha ${tag.codigo} a um voluntário no evento "${alvo.evento.titulo}"`,
            });

            return res.json({ message: `Patinha ${tag.codigo} transferida.`, tag, pedido: pedido ?? null });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao transferir a Patinha.', details: error.message });
        }
    },

    // ---------------------------------------------------------------- TUTOR

    /** Agenda pública: eventos ativos que ainda não terminaram. */
    async listar(req, res) {
        try {
            // Uma hora de folga para o evento que está acontecendo agora não
            // sumir da lista no meio do dia.
            const corte = new Date(Date.now() - 60 * 60 * 1000).toISOString();

            const { data, error } = await supabaseAdmin
                .from('eventos').select(SELECT_EVENTO)
                .eq('ativo', true)
                .or(`data_fim.gte.${corte},and(data_fim.is.null,data_inicio.gte.${corte})`)
                .order('data_inicio', { ascending: true });
            if (error) throw error;

            const ids = (data || []).map((e) => e.id);
            const mapa = await contarParticipacoes(ids);

            // "Eu já me candidatei?" — evita o botão que só falha ao ser tocado.
            const { data: minhas } = ids.length
                ? await supabaseAdmin
                    .from('participacoes_evento').select('evento_id, status, presente')
                    .eq('usuario_id', req.userId).in('evento_id', ids)
                : { data: [] };
            const porEvento = Object.fromEntries((minhas || []).map((p) => [p.evento_id, p]));

            return res.json((data || []).map((e) => ({
                ...comContagem(e, mapa),
                minha_participacao: porEvento[e.id] ?? null,
            })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar eventos.', details: error.message });
        }
    },

    /** Eventos em que o tutor se candidatou, com o que cada um libera. */
    async minhasParticipacoes(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('participacoes_evento')
                .select(`*, evento:eventos(${SELECT_EVENTO})`)
                .eq('usuario_id', req.userId)
                .order('created_at', { ascending: false });
            if (error) throw error;

            // Presença confirmada libera o pedido — a menos que já tenha sido
            // usada num pedido que não foi recusado.
            const { data: pedidos } = await supabaseAdmin
                .from('pedidos_patinha').select('evento_id, status')
                .eq('tutor_id', req.userId).not('evento_id', 'is', null);
            const usados = new Set(
                (pedidos || []).filter((p) => p.status !== 'recusado').map((p) => p.evento_id)
            );

            return res.json((data || []).map((p) => ({
                ...p,
                patinha_disponivel: p.presente && !usados.has(p.evento_id),
                patinha_ja_pedida: usados.has(p.evento_id),
            })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar suas participações.', details: error.message });
        }
    },

    /** Tutor se candidata a ajudar num evento. */
    async participar(req, res) {
        try {
            const { id } = req.params;
            const { mensagem } = req.body;

            const { data: evento, error: eErr } = await supabaseAdmin
                .from('eventos').select('id, ativo, vagas, data_inicio, data_fim').eq('id', id).maybeSingle();
            if (eErr) throw eErr;
            if (!evento) return res.status(404).json({ error: 'Evento não encontrado.' });
            if (!evento.ativo) return res.status(400).json({ error: 'Este evento não está mais aberto.' });

            if (new Date(evento.data_fim ?? evento.data_inicio) < new Date()) {
                return res.status(400).json({ error: 'Este evento já aconteceu.' });
            }

            if (evento.vagas != null) {
                const mapa = await contarParticipacoes([id]);
                if ((mapa[id]?.aceitos ?? 0) >= evento.vagas) {
                    return res.status(400).json({ error: 'Este evento já está com todas as posições preenchidas.' });
                }
            }

            const { data, error } = await supabaseAdmin
                .from('participacoes_evento')
                .insert({ evento_id: id, usuario_id: req.userId, mensagem: mensagem ?? null })
                .select().single();
            if (error) {
                if (error.code === '23505') return res.status(400).json({ error: 'Você já se candidatou a este evento.' });
                if (error.code === '23503') return res.status(404).json({ error: 'Evento não encontrado.' });
                throw error;
            }
            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao se candidatar.', details: error.message });
        }
    },

    /** Desiste, enquanto a ONG ainda não decidiu. */
    async sairDoEvento(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('participacoes_evento').delete()
                .eq('id', req.params.id).eq('usuario_id', req.userId).eq('status', 'pendente')
                .select().maybeSingle();
            if (error) throw error;
            if (!data) {
                return res.status(404).json({ error: 'Candidatura não encontrada ou já analisada pela ONG.' });
            }
            return res.json({ message: 'Candidatura retirada.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao retirar a candidatura.', details: error.message });
        }
    },
};
