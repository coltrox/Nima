// Smart Tag antiperda + ficha pública (RF14/RF17/RF18)
import supabaseAdmin from '../config/supabaseClient.js';
import { resolverContato } from '../servicos/contatoAnimal.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

const fichaPublica = (a) => a && {
    id: a.id, nome: a.nome, especie: a.especie, raca: a.raca, porte: a.porte,
    idade: a.idade, temperamento: a.temperamento, fotos: a.fotos,
    prontuario_vacinas: a.prontuario_vacinas, status_posse: a.status_posse
};

export const TagController = {
    // Método utilizado pelo Totem físico/ESP32 para listar tags livres da ONG
    async listarDisponiveis(req, res) {
        try {
            const { ongId } = req.params;

            const { data, error } = await supabaseAdmin
                .from('tags')
                .select('id, codigo, animal_id')
                .eq('ong_id', ongId)
                .is('animal_id', null)
                .order('numero', { ascending: true });

            if (error) throw error;

            const tagsFormatadas = (data || []).map((t) => ({
                id: t.codigo,
                nome: t.codigo,
                _id: t.id
            }));

            return res.json(tagsFormatadas);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar tags disponíveis.', details: error.message });
        }
    },

    // RF14/RF17: leitura pública da tag — registra geolocalização + horário e devolve a ficha pública.
    // Aceita GET (leitura simples) e POST (com { latitude, longitude } capturados pelo navegador).
    async lerTag(req, res) {
        try {
            const { smart_tag_id, ongSlug } = req.params; // smart_tag_id é o código da Patinha
            const { latitude, longitude } = req.body || {};

            let consultaTag = supabaseAdmin.from('tags').select('animal_id, ong_id').eq('codigo', smart_tag_id);

            if (ongSlug) {
                const { data: ong } = await supabaseAdmin
                    .from('profiles').select('id').eq('slug', ongSlug).maybeSingle();
                if (!ong) return res.status(404).json({ error: 'ONG não encontrada.' });
                consultaTag = consultaTag.eq('ong_id', ong.id);
            }

            const { data: encontradas, error: tagErr } = await consultaTag;
            if (tagErr) throw tagErr;

            if (!ongSlug && (encontradas || []).length > 1) {
                return res.status(409).json({
                    error: 'Este código existe em mais de uma ONG. Use o link completo da Patinha, com o código da ONG.',
                });
            }

            const tag = (encontradas || [])[0] ?? null;
            if (tag && !tag.animal_id) {
                return res.status(404).json({ error: 'Patinha ainda não vinculada a um pet.' });
            }

            const query = tag && tag.animal_id
                ? supabaseAdmin.from('animais').select('*').eq('id', tag.animal_id)
                : supabaseAdmin.from('animais').select('*').eq('smart_tag_id', smart_tag_id);
            const { data: animal, error } = await query.maybeSingle();
            if (error) throw error;
            if (!animal) return res.status(404).json({ error: 'Tag não vinculada a nenhum animal.' });

            await supabaseAdmin.from('leituras_tag').insert({
                animal_id: animal.id,
                latitude: latitude ?? null,
                longitude: longitude ?? null,
                user_agent: req.headers['user-agent'] ?? null
            });

            const { data: ong } = await supabaseAdmin
                .from('profiles').select('nome, telefone, whatsapp').eq('id', animal.ong_id).maybeSingle();

            return res.json({ animal: fichaPublica(animal), contato: resolverContato(animal, ong) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao ler a tag.', details: error.message });
        }
    },

    // Lista as Patinhas EMITIDAS pela ONG (com o pet e o dono, se houver).
    async listarMinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('tags')
                .select(
                    '*, animal:animais(id, nome, especie, status_posse), '
                    + 'tutor:profiles!tags_tutor_id_fkey(id, nome, email), '
                    + 'reservada:profiles!tags_reservado_para_fkey(id, nome, email), '
                    + 'ong:profiles!tags_ong_id_fkey(id, nome, slug)'
                )
                .eq('ong_id', req.ongId)
                .order('numero', { ascending: true });
            if (error) throw error;
            return res.json((data || []).map((t) => ({
                ...t,
                url_publica: t.ong?.slug ? `/tag/${t.ong.slug}/${t.codigo}` : `/tag/${t.codigo}`,
            })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar Patinhas.', details: error.message });
        }
    },

    /** A ONG reserva uma Patinha para um tutor (migração 018). */
    async reservar(req, res) {
        try {
            const { id } = req.params;
            const { tutor_id, email } = req.body;

            if (!tutor_id && !email) {
                return res.status(400).json({ error: 'Informe o tutor (tutor_id ou email).' });
            }

            const { data: tag, error: tErr } = await supabaseAdmin
                .from('tags').select('id, ong_id, codigo, tutor_id').eq('id', id).maybeSingle();
            if (tErr) throw tErr;
            if (!tag) return res.status(404).json({ error: 'Patinha não encontrada.' });
            if (tag.ong_id !== req.ongId) return res.status(403).json({ error: 'Esta Patinha não é da sua ONG.' });
            if (tag.tutor_id) {
                return res.status(409).json({ error: `A Patinha ${tag.codigo} já foi entregue e tem dono.` });
            }

            const consulta = supabaseAdmin.from('profiles').select('id, nome, email, cargo');
            const { data: tutor, error: uErr } = await (tutor_id
                ? consulta.eq('id', tutor_id)
                : consulta.eq('email', String(email).trim().toLowerCase())).maybeSingle();
            if (uErr) throw uErr;
            if (!tutor) return res.status(404).json({ error: 'Tutor não encontrado.' });
            if (tutor.cargo !== 'usuario') {
                return res.status(400).json({ error: 'A Patinha é entregue a um tutor, não a uma conta de ONG ou do dev.' });
            }

            const { data, error } = await supabaseAdmin
                .from('tags').update({ reservado_para: tutor.id }).eq('id', id)
                .select('*, reservada:profiles!tags_reservado_para_fkey(id, nome, email)').single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'tag.reservar',
                alvoTipo: 'tag',
                alvoId: id,
                descricao: `reservou a Patinha ${tag.codigo} para ${tutor.nome}`,
            });

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao reservar a Patinha.', details: error.message });
        }
    },

    /** Desfaz a reserva */
    async cancelarReserva(req, res) {
        try {
            const { id } = req.params;

            const { data: tag, error: tErr } = await supabaseAdmin
                .from('tags').select('id, ong_id, codigo, tutor_id').eq('id', id).maybeSingle();
            if (tErr) throw tErr;
            if (!tag) return res.status(404).json({ error: 'Patinha não encontrada.' });
            if (tag.ong_id !== req.ongId) return res.status(403).json({ error: 'Esta Patinha não é da sua ONG.' });
            if (tag.tutor_id) {
                return res.status(409).json({
                    error: `A Patinha ${tag.codigo} já tem dono. Cancelar a reserva não desfaz uma entrega.`,
                });
            }

            const { data, error } = await supabaseAdmin
                .from('tags').update({ reservado_para: null }).eq('id', id).select().single();
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao cancelar a reserva.', details: error.message });
        }
    },

    /** Patinhas que são do tutor logado. */
    async minhasPatinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('tags')
                .select(
                    '*, animal:animais(id, nome, especie, fotos), '
                    + 'ong:profiles!tags_ong_id_fkey(id, nome, slug)'
                )
                .eq('tutor_id', req.userId)
                .order('recebida_em', { ascending: false });
            if (error) throw error;

            return res.json((data || []).map((t) => ({
                ...t,
                url_publica: t.ong?.slug ? `/tag/${t.ong.slug}/${t.codigo}` : `/tag/${t.codigo}`,
            })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar suas Patinhas.', details: error.message });
        }
    },

    /** Resgate da Patinha pelo tutor */
    async resgatar(req, res) {
        try {
            const codigo = String(req.body.codigo || '').trim();
            const { ongSlug } = req.body;
            if (!codigo) return res.status(400).json({ error: 'Digite o código da Patinha.' });

            let consulta = supabaseAdmin
                .from('tags').select('id, codigo, ong_id, tutor_id, reservado_para').eq('codigo', codigo);

            if (ongSlug) {
                const { data: ong } = await supabaseAdmin
                    .from('profiles').select('id').eq('slug', ongSlug).maybeSingle();
                if (!ong) return res.status(404).json({ error: 'ONG não encontrada.' });
                consulta = consulta.eq('ong_id', ong.id);
            }

            const { data: encontradas, error: bErr } = await consulta;
            if (bErr) throw bErr;

            let candidatas = encontradas || [];
            if (candidatas.length > 1) {
                const minhas = candidatas.filter((t) => t.reservado_para === req.userId);
                if (minhas.length === 1) candidatas = minhas;
                else {
                    return res.status(409).json({
                        error: 'Este código existe em mais de uma ONG. Informe qual ONG entregou a Patinha.',
                    });
                }
            }

            const tag = candidatas[0] ?? null;
            if (!tag) return res.status(404).json({ error: 'Não encontramos uma Patinha com esse código.' });

            if (tag.tutor_id === req.userId) {
                return res.status(409).json({ error: 'Esta Patinha já é sua.' });
            }
            if (tag.tutor_id) {
                return res.status(409).json({ error: 'Esta Patinha já tem dono.' });
            }
            if (tag.reservado_para !== req.userId) {
                return res.status(403).json({
                    error: 'Esta Patinha não está reservada para você. Peça à ONG que a reserve no nome da sua conta.',
                });
            }

            const { data, error } = await supabaseAdmin
                .from('tags')
                .update({ tutor_id: req.userId, reservado_para: null, recebida_em: new Date().toISOString() })
                .eq('id', tag.id)
                .eq('reservado_para', req.userId)
                .select('*, ong:profiles!tags_ong_id_fkey(id, nome, slug)')
                .maybeSingle();
            if (error) throw error;
            if (!data) {
                return res.status(409).json({ error: 'Esta Patinha acabou de mudar de situação. Recarregue e tente de novo.' });
            }

            return res.json({ message: `Patinha ${data.codigo} é sua!`, tag: data });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao resgatar a Patinha.', details: error.message });
        }
    },

    // Vincula uma Patinha a um pet.
    async vincular(req, res) {
        try {
            const { id } = req.params;
            const { animal_id } = req.body;
            if (!animal_id) return res.status(400).json({ error: 'Informe o pet (animal_id).' });

            const { data: tag, error: tErr } = await supabaseAdmin
                .from('tags').select('id, ong_id, codigo').eq('id', id).maybeSingle();
            if (tErr) throw tErr;
            if (!tag) return res.status(404).json({ error: 'Patinha não encontrada.' });
            if (tag.ong_id !== req.ongId) return res.status(403).json({ error: 'Esta Patinha não é da sua ONG.' });

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id').eq('id', animal_id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });
            if (animal.ong_id !== req.ongId) return res.status(403).json({ error: 'Este animal não é da sua ONG.' });

            const { data: jaVinculada, error: jErr } = await supabaseAdmin
                .from('tags').select('id, codigo').eq('animal_id', animal_id).neq('id', id).maybeSingle();
            if (jErr) throw jErr;
            if (jaVinculada) {
                return res.status(409).json({
                    error: `Este pet já usa a Patinha ${jaVinculada.codigo}. Desvincule-a antes de vincular outra.`,
                    tag_atual: jaVinculada,
                });
            }

            const { data, error } = await supabaseAdmin
                .from('tags').update({ animal_id }).eq('id', id).select().single();
            if (error) {
                if (error.code === '23505') {
                    return res.status(409).json({ error: 'Este pet já tem uma Patinha vinculada.' });
                }
                throw error;
            }
            await supabaseAdmin.from('animais').update({ smart_tag_id: tag.codigo }).eq('id', animal_id);

            await registrarAtividade(req, {
                acao: 'tag.vincular',
                alvoTipo: 'tag',
                alvoId: id,
                descricao: `vinculou a Patinha ${tag.codigo} a um pet`
            });

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao vincular Patinha.', details: error.message });
        }
    },

    // Desvincula a Patinha
    async desvincular(req, res) {
        try {
            const { id } = req.params;
            const { data: tag, error: tErr } = await supabaseAdmin
                .from('tags').select('id, ong_id, codigo, animal_id').eq('id', id).maybeSingle();
            if (tErr) throw tErr;
            if (!tag) return res.status(404).json({ error: 'Patinha não encontrada.' });
            if (tag.ong_id !== req.ongId) return res.status(403).json({ error: 'Esta Patinha não é da sua ONG.' });

            if (tag.animal_id) {
                await supabaseAdmin.from('animais')
                    .update({ smart_tag_id: null }).eq('id', tag.animal_id).eq('smart_tag_id', tag.codigo);
            }
            const { data, error } = await supabaseAdmin
                .from('tags').update({ animal_id: null }).eq('id', id).select().single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'tag.desvincular',
                alvoTipo: 'tag',
                alvoId: id,
                descricao: `desvinculou a Patinha ${tag.codigo}`
            });

            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao desvincular Patinha.', details: error.message });
        }
    },

    // RF18: histórico de leituras
    async historico(req, res) {
        try {
            const { id } = req.params;

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('ong_id, tutor_id').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });

            const ehDev = req.userCargo === 'desenvolvedor';
            const ehOngDona = animal.ong_id && animal.ong_id === req.ongId;
            const ehTutorDono = animal.tutor_id && animal.tutor_id === req.userId;
            if (!ehDev && !ehOngDona && !ehTutorDono) {
                return res.status(403).json({ error: 'Você não tem acesso ao histórico deste animal.' });
            }

            const { data, error } = await supabaseAdmin
                .from('leituras_tag').select('*').eq('animal_id', id).order('lida_em', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar histórico de leituras.', details: error.message });
        }
    }
};
