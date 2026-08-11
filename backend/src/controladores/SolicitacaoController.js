// Solicitações de adoção (RF07/RF08/RF10)
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';
import { computarMatch } from './MatchController.js';
import { urlAssinada } from '../servicos/documentos.js';

// O dossiê precisa estar completo para o tutor se candidatar: contato + documento
// + comprovante + endereço. O app coleta isso no botão "Adotar" antes de chamar
// esta rota; o backend é a rede de segurança (a ONG decide com base no dossiê).
function faltandoNoDossie(perfil) {
    const faltando = [];
    if (!perfil?.telefone) faltando.push('telefone');
    if (!perfil?.endereco) faltando.push('endereco');
    if (!perfil?.documento_path) faltando.push('documento');
    if (!perfil?.comprovante_path) faltando.push('comprovante');
    return faltando;
}

export const SolicitacaoController = {
    // RF07: tutor solicita adoção — o dossiê (questionário + parecer da IA) é anexado via tutor_id
    async criar(req, res) {
        try {
            const tutorId = req.userId;
            const { animal_id, mensagem } = req.body;
            if (!animal_id) return res.status(400).json({ error: 'animal_id é obrigatório.' });

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, status_posse').eq('id', animal_id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });
            if (animal.status_posse === 'Adotado') {
                return res.status(400).json({ error: 'Este animal já foi adotado.' });
            }

            // Dossiê completo é pré-requisito da candidatura (ver faltandoNoDossie).
            const { data: perfil, error: pErr } = await supabaseAdmin
                .from('profiles')
                .select('telefone, endereco, documento_path, comprovante_path')
                .eq('id', tutorId).maybeSingle();
            if (pErr) throw pErr;
            const faltando = faltandoNoDossie(perfil);
            if (faltando.length > 0) {
                return res.status(400).json({
                    error: 'Complete seu cadastro de adotante antes de se candidatar.',
                    code: 'dossie-incompleto',
                    faltando,
                });
            }

            const { data, error } = await supabaseAdmin
                .from('solicitacoes_adocao')
                .insert({ tutor_id: tutorId, animal_id, mensagem: mensagem ?? null })
                .select()
                .single();

            if (error) {
                if (error.code === '23505') {
                    return res.status(400).json({ error: 'Você já solicitou a adoção deste animal.' });
                }
                throw error;
            }

            // FLUXO 2 — parecer da DUPLA (adotante × este pet) para a ONG decidir.
            // REUSA o match que o tutor já calculou no "Ver match" (assim a ONG vê
            // a MESMA nota que ele viu); se não houver, calcula agora e salva.
            // Best-effort: se a análise falhar, a solicitação existe mesmo assim.
            try {
                let score, relatorio;
                const { data: matchSalvo } = await supabaseAdmin
                    .from('matches').select('score, relatorio')
                    .eq('tutor_id', tutorId).eq('animal_id', animal_id).maybeSingle();

                if (matchSalvo) {
                    ({ score, relatorio } = matchSalvo);
                } else {
                    const r = await computarMatch(tutorId, animal_id); // calcula e grava em matches
                    if (!r.ok) throw new Error(r.motivo);
                    score = r.score;
                    relatorio = r.relatorio;
                }

                await supabaseAdmin
                    .from('solicitacoes_adocao')
                    .update({ relatorio_ia: relatorio, score_ia: score, analise_status: 'pronto' })
                    .eq('id', data.id);
                data.relatorio_ia = relatorio;
                data.score_ia = score;
                data.analise_status = 'pronto';
            } catch (e) {
                await supabaseAdmin
                    .from('solicitacoes_adocao').update({ analise_status: 'indisponivel' }).eq('id', data.id);
                data.analise_status = 'indisponivel';
            }

            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar solicitação.', details: error.message });
        }
    },

    // Tutor consulta as próprias solicitações e o status de cada uma
    async listarMinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('solicitacoes_adocao')
                .select('*, animal:animais(id, nome, especie, raca, porte, idade, status_posse, fotos)')
                .eq('tutor_id', req.userId)
                .order('created_at', { ascending: false });

            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar solicitações.', details: error.message });
        }
    },

    // RF07/RF08/RF09: ONG vê as solicitações dos SEUS animais, com dossiê + parecer da IA do candidato
    async listarDaOng(req, res) {
        try {
            const ongId = req.ongId;

            // Inclui os já adotados: depois da transferência de posse o animal
            // perde `ong_id`, mas o histórico de candidaturas da ONG precisa
            // continuar visível — `ong_origem_id` é o que amarra isso.
            const { data: meusAnimais, error: aErr } = await supabaseAdmin
                .from('animais').select('id, nome, especie, raca, porte, idade, status_posse')
                .or(`ong_id.eq.${ongId},ong_origem_id.eq.${ongId}`);
            if (aErr) throw aErr;

            const idsAnimais = meusAnimais.map((a) => a.id);
            if (idsAnimais.length === 0) return res.json([]);

            const { data: sols, error: sErr } = await supabaseAdmin
                .from('solicitacoes_adocao')
                .select('*')
                .in('animal_id', idsAnimais)
                .order('created_at', { ascending: false });
            if (sErr) throw sErr;
            if (sols.length === 0) return res.json([]);

            const tutorIds = [...new Set(sols.map((s) => s.tutor_id))];

            const { data: perfis } = await supabaseAdmin
                .from('profiles')
                .select('id, nome, email, telefone, whatsapp, endereco, documento_tipo, documento_path, comprovante_path')
                .in('id', tutorIds);
            const { data: quests } = await supabaseAdmin
                .from('questionarios').select('*').in('tutor_id', tutorIds);

            const perfilPorId = Object.fromEntries((perfis || []).map((p) => [p.id, p]));
            const questPorTutor = Object.fromEntries((quests || []).map((q) => [q.tutor_id, q]));
            const animalPorId = Object.fromEntries(meusAnimais.map((a) => [a.id, a]));

            const resultado = await Promise.all(sols.map(async (s) => {
                const q = questPorTutor[s.tutor_id];
                const p = perfilPorId[s.tutor_id];
                // Documentos do dossiê por signed URL curta — só a ONG dona, aqui,
                // e por poucos minutos. O path bruto do bucket privado nunca sai.
                const documentos = p
                    ? {
                        tipo: p.documento_tipo ?? null,
                        // 10 min: tempo de a ONG revisar sem o link expirar no meio.
                        documento_url: await urlAssinada(p.documento_path, 600),
                        comprovante_url: await urlAssinada(p.comprovante_path, 600),
                    }
                    : null;
                // Não vaza os paths internos para o cliente.
                const candidato = p
                    ? { id: p.id, nome: p.nome, email: p.email, telefone: p.telefone, whatsapp: p.whatsapp, endereco: p.endereco }
                    : null;
                return {
                    ...s,
                    animal: animalPorId[s.animal_id] || null,
                    candidato,
                    // Dossiê do candidato (RF07): questionário + relatório do adotante
                    // (Fluxo 1) + documentos (RG/CNH + comprovante).
                    dossie: q || documentos
                        ? { status_analise: q?.status_analise, relatorio_ia: q?.relatorio_ia, respostas: q ?? null, documentos }
                        : null,
                    // Parecer da DUPLA (Fluxo 2): score final + relatório desta candidatura
                    // específica. É o "Relatório Exclusivo para a ONG".
                    analise: { status: s.analise_status, score: s.score_ia, relatorio: s.relatorio_ia },
                };
            }));

            return res.json(resultado);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar solicitações da ONG.', details: error.message });
        }
    },

    // RF10 — passo 1: ONG ACEITA ou RECUSA a candidatura. Aceitar NÃO transfere o
    // pet ainda: marca o animal como "Em Triagem" (sai da vitrine) e libera o
    // contato por WhatsApp para combinar a entrega. A posse só muda em `entregar`.
    async decidir(req, res) {
        try {
            const ongId = req.ongId;
            const { id } = req.params;
            const { status } = req.body;

            if (!['aprovada', 'recusada'].includes(status)) {
                return res.status(400).json({ error: "status deve ser 'aprovada' ou 'recusada'." });
            }

            const { data: sol, error: sErr } = await supabaseAdmin
                .from('solicitacoes_adocao').select('*').eq('id', id).maybeSingle();
            if (sErr) throw sErr;
            if (!sol) return res.status(404).json({ error: 'Solicitação não encontrada.' });
            if (sol.status === 'entregue') {
                return res.status(400).json({ error: 'Esta adoção já foi entregue e não pode mudar de status.' });
            }

            // Garante que o animal pertence à ONG logada
            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id, ong_origem_id, status_posse').eq('id', sol.animal_id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal || animal.ong_id !== ongId) {
                return res.status(403).json({ error: 'Esta solicitação não pertence à sua ONG.' });
            }

            const { data: atualizada, error: uErr } = await supabaseAdmin
                .from('solicitacoes_adocao').update({ status }).eq('id', id).select().single();
            if (uErr) throw uErr;

            if (status === 'aprovada') {
                // Reserva o pet: sai da vitrine sem trocar de dono. A transferência
                // só acontece em `entregar`. As outras candidaturas continuam de pé —
                // se a entrega não rolar, a ONG pode recusar esta e aceitar outra.
                if (animal.status_posse === 'Disponível') {
                    await supabaseAdmin
                        .from('animais').update({ status_posse: 'Em Triagem' }).eq('id', sol.animal_id);
                }
            } else {
                // Recusou. Se o pet estava reservado por causa desta candidatura e não
                // há outra aceita de pé, ele volta para a vitrine.
                if (animal.status_posse === 'Em Triagem') {
                    const { count } = await supabaseAdmin
                        .from('solicitacoes_adocao')
                        .select('id', { count: 'exact', head: true })
                        .eq('animal_id', sol.animal_id).eq('status', 'aprovada').neq('id', id);
                    if (!count) {
                        await supabaseAdmin
                            .from('animais').update({ status_posse: 'Disponível' }).eq('id', sol.animal_id);
                    }
                }
            }

            const { data: pet } = await supabaseAdmin
                .from('animais').select('nome').eq('id', sol.animal_id).maybeSingle();
            await registrarAtividade(req, {
                acao: status === 'aprovada' ? 'solicitacao.aprovar' : 'solicitacao.recusar',
                alvoTipo: 'solicitacao',
                alvoId: id,
                descricao: `${status === 'aprovada' ? 'aceitou a candidatura para' : 'recusou a adoção de'} ${pet?.nome ?? 'um pet'}`
            });

            return res.json({ message: `Solicitação ${status}.`, solicitacao: atualizada });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao decidir solicitação.', details: error.message });
        }
    },

    // RF10 — passo 2: ONG dá a adoção por ENTREGUE. É AQUI que a posse muda de
    // mãos. Só a partir daqui o pet aparece no "Meu Pet" do tutor.
    async entregar(req, res) {
        try {
            const ongId = req.ongId;
            const { id } = req.params;

            const { data: sol, error: sErr } = await supabaseAdmin
                .from('solicitacoes_adocao').select('*').eq('id', id).maybeSingle();
            if (sErr) throw sErr;
            if (!sol) return res.status(404).json({ error: 'Solicitação não encontrada.' });
            if (sol.status === 'entregue') {
                return res.status(400).json({ error: 'Esta adoção já foi entregue.' });
            }
            if (sol.status !== 'aprovada') {
                return res.status(400).json({ error: 'Aceite a candidatura antes de marcar como entregue.' });
            }

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id, ong_origem_id').eq('id', sol.animal_id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal || animal.ong_id !== ongId) {
                return res.status(403).json({ error: 'Esta solicitação não pertence à sua ONG.' });
            }

            // TRANSFERÊNCIA DE POSSE: o animal passa a ser do tutor. `ong_id` zera
            // (o CHECK animais_dono_unico exige exatamente um dono) e `ong_origem_id`
            // guarda quem publicou, para o animal continuar no acervo da ONG sob o
            // filtro "Adotados".
            await supabaseAdmin
                .from('animais')
                .update({
                    status_posse: 'Adotado',
                    tutor_id: sol.tutor_id,
                    ong_id: null,
                    ong_origem_id: animal.ong_origem_id ?? animal.ong_id,
                })
                .eq('id', sol.animal_id);

            // A PATINHA VAI JUNTO (migração 018). Se o pet já usava uma tag, ela está
            // fisicamente na coleira dele e sai da ONG com o animal. Não passa pelo
            // resgate por código: a ONG entregou o animal com a tag, sem dúvida de posse.
            await supabaseAdmin
                .from('tags')
                .update({
                    tutor_id: sol.tutor_id,
                    reservado_para: null,
                    recebida_em: new Date().toISOString(),
                })
                .eq('animal_id', sol.animal_id)
                .is('tutor_id', null);

            // Fecha as outras candidaturas do mesmo animal (pendentes ou aceitas).
            await supabaseAdmin
                .from('solicitacoes_adocao')
                .update({ status: 'recusada' })
                .eq('animal_id', sol.animal_id)
                .in('status', ['pendente', 'aprovada'])
                .neq('id', id);

            const { data: atualizada, error: uErr } = await supabaseAdmin
                .from('solicitacoes_adocao')
                .update({ status: 'entregue', entregue_em: new Date().toISOString() })
                .eq('id', id).select().single();
            if (uErr) throw uErr;

            const { data: pet } = await supabaseAdmin
                .from('animais').select('nome').eq('id', sol.animal_id).maybeSingle();
            await registrarAtividade(req, {
                acao: 'solicitacao.entregar',
                alvoTipo: 'solicitacao',
                alvoId: id,
                descricao: `entregou ${pet?.nome ?? 'um pet'} ao adotante`
            });

            return res.json({ message: 'Adoção entregue.', solicitacao: atualizada });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao registrar a entrega.', details: error.message });
        }
    }
};
