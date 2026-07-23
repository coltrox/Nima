// Pedidos de Patinha (migração 017).
//
// O tutor pede; quem atende é a ONG (doação/voluntariado) ou o dev (compra).
// Atender significa reservar uma tag do estoque e, se o pedido apontar um pet,
// já deixar vinculada.
//
// A diferença que move este controlador: só UMA das origens é verificável.
//   voluntariado → o banco sabe. Exige inscrição 'aceito' numa vaga da ONG.
//   doacao       → o banco NÃO sabe. O PIX é da própria ONG e acontece fora do
//                  app; a confirmação é humana, olhando o extrato.
//   compra       → não passa por ONG; é venda da Nima e precisa de endereço.
import supabaseAdmin from '../config/supabaseClient.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

const SELECT_COMPLETO =
    '*, tutor:profiles!pedidos_patinha_tutor_id_fkey(id, nome, email, telefone), '
    + 'ong:profiles!pedidos_patinha_ong_id_fkey(id, nome, slug), '
    + 'animal:animais(id, nome, especie), tag:tags(id, codigo, numero)';

const CAMPOS_ENTREGA = [
    'entrega_nome', 'entrega_cep', 'entrega_linha1',
    'entrega_linha2', 'entrega_cidade', 'entrega_uf',
];

/** O tutor fez trabalho voluntário aceito nesta ONG? Única origem checável. */
async function temVoluntariadoAceito(tutorId, ongId) {
    const { data: vagas, error: vErr } = await supabaseAdmin
        .from('vagas_voluntariado').select('id').eq('ong_id', ongId);
    if (vErr) throw vErr;
    if (!vagas?.length) return false;

    const { data, error } = await supabaseAdmin
        .from('inscricoes_voluntariado')
        .select('id')
        .eq('usuario_id', tutorId)
        .eq('status', 'aceito')
        .in('vaga_id', vagas.map((v) => v.id))
        .limit(1);
    if (error) throw error;
    return (data || []).length > 0;
}

export const PedidoPatinhaController = {
    // ---------------------------------------------------------------- TUTOR
    async criar(req, res) {
        try {
            const { origem, ong_id, animal_id, observacao } = req.body;

            if (!['compra', 'doacao', 'voluntariado'].includes(origem)) {
                return res.status(400).json({ error: "origem deve ser 'compra', 'doacao' ou 'voluntariado'." });
            }

            // Compra é com a Nima (sem ONG) e exige endereço; as outras duas
            // são com uma ONG específica.
            if (origem === 'compra') {
                const faltando = ['entrega_nome', 'entrega_cep', 'entrega_linha1', 'entrega_cidade', 'entrega_uf']
                    .filter((c) => !req.body[c]);
                if (faltando.length) {
                    return res.status(400).json({ error: 'Informe o endereço de entrega completo.', faltando });
                }
            } else {
                if (!ong_id) return res.status(400).json({ error: 'Escolha a ONG.' });

                const { data: ong, error: oErr } = await supabaseAdmin
                    .from('profiles').select('id, cargo, ong_id').eq('id', ong_id).maybeSingle();
                if (oErr) throw oErr;
                // Organização = cargo 'ong' SEM ong_id. Membro de equipe não atende pedido.
                if (!ong || ong.cargo !== 'ong' || ong.ong_id) {
                    return res.status(404).json({ error: 'ONG não encontrada.' });
                }

                if (origem === 'voluntariado' && !(await temVoluntariadoAceito(req.userId, ong_id))) {
                    return res.status(400).json({
                        error: 'Não encontramos um voluntariado aceito seu nesta ONG. Inscreva-se numa vaga e aguarde ser aceito.',
                    });
                }
            }

            // O pet precisa ser do próprio tutor — senão daria para pedir tag
            // para o animal de outra pessoa.
            if (animal_id) {
                const { data: pet, error: pErr } = await supabaseAdmin
                    .from('animais').select('id, tutor_id').eq('id', animal_id).maybeSingle();
                if (pErr) throw pErr;
                if (!pet || pet.tutor_id !== req.userId) {
                    return res.status(403).json({ error: 'Este pet não é seu.' });
                }
            }

            const registro = { tutor_id: req.userId, origem, observacao: observacao ?? null };
            if (origem === 'compra') {
                for (const c of CAMPOS_ENTREGA) registro[c] = req.body[c] ?? null;
            } else {
                registro.ong_id = ong_id;
            }
            if (animal_id) registro.animal_id = animal_id;

            const { data, error } = await supabaseAdmin
                .from('pedidos_patinha').insert(registro).select(SELECT_COMPLETO).single();

            if (error) {
                // Índice pedidos_patinha_aberto_unico.
                if (error.code === '23505') {
                    return res.status(409).json({ error: 'Você já tem um pedido em aberto por aqui. Acompanhe o andamento dele.' });
                }
                throw error;
            }
            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao criar o pedido.', details: error.message });
        }
    },

    async listarMeus(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('pedidos_patinha').select(SELECT_COMPLETO)
                .eq('tutor_id', req.userId)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar seus pedidos.', details: error.message });
        }
    },

    /** Cancelar só faz sentido enquanto ninguém despachou nada. */
    async cancelar(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('pedidos_patinha').delete()
                .eq('id', req.params.id).eq('tutor_id', req.userId).eq('status', 'pendente')
                .select().maybeSingle();
            if (error) throw error;
            if (!data) {
                return res.status(404).json({ error: 'Pedido não encontrado ou já em andamento.' });
            }
            return res.json({ message: 'Pedido cancelado.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao cancelar o pedido.', details: error.message });
        }
    },

    // ------------------------------------------------------- ONG (atende)
    async listarDaOng(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('pedidos_patinha').select(SELECT_COMPLETO)
                .eq('ong_id', req.ongId)
                .order('created_at', { ascending: false });
            if (error) throw error;

            // Quantas tags livres a ONG ainda tem — é o limite prático de
            // quantos pedidos ela consegue atender agora.
            const { data: livres } = await supabaseAdmin
                .from('tags').select('id, codigo, numero')
                .eq('ong_id', req.ongId).is('animal_id', null)
                .order('numero', { ascending: true });

            return res.json({ pedidos: data, tags_livres: livres || [] });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar pedidos.', details: error.message });
        }
    },

    /**
     * Atende um pedido. Aceita `status`, `resposta` e `tag_id`.
     *
     * Ao informar `tag_id` e o pedido apontar um pet, a tag é vinculada de
     * verdade — é o mesmo caminho de TagController.vincular, então vale a
     * regra de uma Patinha por pet (índice tags_animal_unico da 016).
     */
    async decidir(req, res) {
        try {
            const { id } = req.params;
            const { status, resposta, tag_id } = req.body;
            const ehDev = req.userCargo === 'desenvolvedor';

            const STATUS_VALIDOS = ['pendente', 'aprovado', 'enviado', 'entregue', 'recusado'];
            if (status && !STATUS_VALIDOS.includes(status)) {
                return res.status(400).json({ error: `status deve ser um de: ${STATUS_VALIDOS.join(', ')}.` });
            }

            const { data: pedido, error: pErr } = await supabaseAdmin
                .from('pedidos_patinha').select('*').eq('id', id).maybeSingle();
            if (pErr) throw pErr;
            if (!pedido) return res.status(404).json({ error: 'Pedido não encontrado.' });

            // Pedido de compra é do dev; pedido com ONG é da ONG dona.
            const meu = pedido.ong_id ? pedido.ong_id === req.ongId : ehDev;
            if (!meu && !ehDev) {
                return res.status(403).json({ error: 'Este pedido não é da sua ONG.' });
            }

            const patch = {};
            if (status) patch.status = status;
            if (resposta !== undefined) patch.resposta = resposta;

            if (tag_id) {
                const { data: tag, error: tErr } = await supabaseAdmin
                    .from('tags').select('id, ong_id, codigo, animal_id').eq('id', tag_id).maybeSingle();
                if (tErr) throw tErr;
                if (!tag) return res.status(404).json({ error: 'Patinha não encontrada.' });
                if (pedido.ong_id && tag.ong_id !== pedido.ong_id) {
                    return res.status(403).json({ error: 'Esta Patinha não é do estoque da sua ONG.' });
                }
                if (tag.animal_id && tag.animal_id !== pedido.animal_id) {
                    return res.status(409).json({ error: `A Patinha ${tag.codigo} já está em outro pet.` });
                }
                patch.tag_id = tag_id;

                // Vincula ao pet do pedido, se houver. Sem pet, a tag só fica
                // reservada — o vínculo acontece quando o tutor cadastrar o animal.
                if (pedido.animal_id) {
                    const { data: emUso } = await supabaseAdmin
                        .from('tags').select('id, codigo').eq('animal_id', pedido.animal_id)
                        .neq('id', tag_id).maybeSingle();
                    if (emUso) {
                        return res.status(409).json({
                            error: `Este pet já usa a Patinha ${emUso.codigo}. Desvincule antes.`,
                        });
                    }

                    const { error: vErr } = await supabaseAdmin
                        .from('tags').update({ animal_id: pedido.animal_id }).eq('id', tag_id);
                    if (vErr) {
                        if (vErr.code === '23505') {
                            return res.status(409).json({ error: 'Este pet já tem uma Patinha vinculada.' });
                        }
                        throw vErr;
                    }
                    await supabaseAdmin
                        .from('animais').update({ smart_tag_id: tag.codigo }).eq('id', pedido.animal_id);
                }
            }

            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ error: 'Nada para atualizar.' });
            }

            const { data, error } = await supabaseAdmin
                .from('pedidos_patinha').update(patch).eq('id', id).select(SELECT_COMPLETO).single();
            if (error) throw error;

            if (status) {
                const verbo = {
                    aprovado: 'aprovou', enviado: 'enviou', entregue: 'entregou',
                    recusado: 'recusou', pendente: 'reabriu',
                }[status];
                await registrarAtividade(req, {
                    acao: `patinha.${status}`,
                    alvoTipo: 'pedido_patinha',
                    alvoId: id,
                    descricao: `${verbo} o pedido de Patinha de ${data.tutor?.nome ?? 'um tutor'}`,
                });
            }

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar o pedido.', details: error.message });
        }
    },

    // ------------------------------------------------------- DEV (compras)
    async listarCompras(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('pedidos_patinha').select(SELECT_COMPLETO)
                .is('ong_id', null)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar compras.', details: error.message });
        }
    },
};
