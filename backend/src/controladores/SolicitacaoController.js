// Solicitações de adoção (RF07/RF08/RF10)
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';
import { computarMatch } from './MatchController.js';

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
                .from('profiles').select('id, nome, email, telefone').in('id', tutorIds);
            const { data: quests } = await supabaseAdmin
                .from('questionarios').select('*').in('tutor_id', tutorIds);

            const perfilPorId = Object.fromEntries((perfis || []).map((p) => [p.id, p]));
            const questPorTutor = Object.fromEntries((quests || []).map((q) => [q.tutor_id, q]));
            const animalPorId = Object.fromEntries(meusAnimais.map((a) => [a.id, a]));

            const resultado = sols.map((s) => {
                const q = questPorTutor[s.tutor_id];
                return {
                    ...s,
                    animal: animalPorId[s.animal_id] || null,
                    candidato: perfilPorId[s.tutor_id] || null,
                    // Dossiê do candidato (RF07) + relatório do adotante (Fluxo 1, do questionário).
                    dossie: q
                        ? { status_analise: q.status_analise, relatorio_ia: q.relatorio_ia, respostas: q }
                        : null,
                    // Parecer da DUPLA (Fluxo 2): score final + relatório desta candidatura
                    // específica. É o "Relatório Exclusivo para a ONG".
                    analise: { status: s.analise_status, score: s.score_ia, relatorio: s.relatorio_ia },
                };
            });

            return res.json(resultado);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar solicitações da ONG.', details: error.message });
        }
    },

    // RF10: ONG aprova/recusa. Ao aprovar, o animal vira "Adotado" e as demais pendentes são recusadas.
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

            // Garante que o animal pertence à ONG logada
            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id, ong_origem_id').eq('id', sol.animal_id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal || animal.ong_id !== ongId) {
                return res.status(403).json({ error: 'Esta solicitação não pertence à sua ONG.' });
            }

            const { data: atualizada, error: uErr } = await supabaseAdmin
                .from('solicitacoes_adocao').update({ status }).eq('id', id).select().single();
            if (uErr) throw uErr;

            if (status === 'aprovada') {
                // TRANSFERÊNCIA DE POSSE: o animal passa a ser do tutor.
                // `ong_id` zera (o CHECK animais_dono_unico exige exatamente um
                // dono) e `ong_origem_id` guarda quem publicou, para o animal
                // continuar aparecendo no acervo da ONG sob o filtro "Adotados".
                await supabaseAdmin
                    .from('animais')
                    .update({
                        status_posse: 'Adotado',
                        tutor_id: sol.tutor_id,
                        ong_id: null,
                        ong_origem_id: animal.ong_origem_id ?? animal.ong_id,
                    })
                    .eq('id', sol.animal_id);

                // A PATINHA VAI JUNTO (migração 018). Se o pet já usava uma tag,
                // ela está fisicamente na coleira dele e sai da ONG com o animal.
                // Deixá-la com a ONG faria o dono do objeto e o dono do pet
                // serem pessoas diferentes.
                //
                // Não passa pelo resgate por código: aqui não há dúvida de
                // intenção nem de posse — a ONG entregou o animal com a tag.
                await supabaseAdmin
                    .from('tags')
                    .update({
                        tutor_id: sol.tutor_id,
                        reservado_para: null,
                        recebida_em: new Date().toISOString(),
                    })
                    .eq('animal_id', sol.animal_id)
                    .is('tutor_id', null);

                // Recusa automaticamente as outras solicitações pendentes do mesmo animal
                await supabaseAdmin
                    .from('solicitacoes_adocao')
                    .update({ status: 'recusada' })
                    .eq('animal_id', sol.animal_id)
                    .eq('status', 'pendente')
                    .neq('id', id);
            }

            const { data: pet } = await supabaseAdmin
                .from('animais').select('nome').eq('id', sol.animal_id).maybeSingle();
            await registrarAtividade(req, {
                acao: status === 'aprovada' ? 'solicitacao.aprovar' : 'solicitacao.recusar',
                alvoTipo: 'solicitacao',
                alvoId: id,
                descricao: `${status === 'aprovada' ? 'aprovou' : 'recusou'} a adoção de ${pet?.nome ?? 'um pet'}`
            });

            return res.json({ message: `Solicitação ${status}.`, solicitacao: atualizada });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao decidir solicitação.', details: error.message });
        }
    }
};
