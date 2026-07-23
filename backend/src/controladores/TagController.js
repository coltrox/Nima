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
    // RF14/RF17: leitura pública da tag — registra geolocalização + horário e devolve a ficha pública.
    // Aceita GET (leitura simples) e POST (com { latitude, longitude } capturados pelo navegador).
    async lerTag(req, res) {
        try {
            const { smart_tag_id, ongSlug } = req.params; // smart_tag_id é o código da Patinha
            const { latitude, longitude } = req.body || {};

            // Desde a migração 015 o código é único POR ONG, não globalmente:
            // /tag/<slug>/<codigo>. Com o slug, a busca é exata. Sem ele (link
            // antigo), só resolve se o código existir em uma única ONG.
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

            // Contato para exibir na ficha: dono/tutor se preenchido, senão a ONG responsável
            const { data: ong } = await supabaseAdmin
                .from('profiles').select('nome, telefone, whatsapp').eq('id', animal.ong_id).maybeSingle();

            return res.json({ animal: fichaPublica(animal), contato: resolverContato(animal, ong) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao ler a tag.', details: error.message });
        }
    },

    // Lista as Patinhas da ONG (com o pet vinculado, se houver).
    async listarMinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('tags')
                .select('*, animal:animais(id, nome, especie, status_posse)')
                .eq('ong_id', req.ongId)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar Patinhas.', details: error.message });
        }
    },

    // Vincula uma Patinha (da ONG) a um pet (da ONG). Sincroniza animais.smart_tag_id.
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

            // Um pet usa UMA Patinha. Sem isto dava para empilhar várias no
            // mesmo animal, e todos os códigos continuavam abrindo a ficha dele
            // (o lerTag resolve pela tabela `tags`, não pelo smart_tag_id).
            // O índice único tags_animal_unico é a trava real; esta checagem
            // existe para devolver uma mensagem útil em vez de erro de banco.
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
                // Corrida entre dois cliques: o índice único barra o segundo.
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

    // Solta a Patinha (volta a ficar livre) e limpa o smart_tag_id do pet.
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

    // RF18: histórico de leituras (onde/quando a tag foi escaneada) — dono/ONG do animal
    async historico(req, res) {
        try {
            const { id } = req.params; // animal id

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('ong_id, tutor_id').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });

            // Quem pode ver o histórico: o dev, a ONG dona, ou o tutor dono do pet.
            // (Antes a rota era fechada para tutor, o que deixava o app sem as
            // leituras do próprio animal.)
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
