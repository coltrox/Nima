// src/controladores/AnimalController.js
import { randomUUID } from 'node:crypto';
import supabaseAdmin from '../config/supabaseClient.js';
import { recomendarAnimais } from '../servicos/recomendacaoService.js';
import { resolverContato } from '../servicos/contatoAnimal.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

const mapAnimal = (row) => row && {
    id: row.id,
    nome: row.nome,
    especie: row.especie,
    raca: row.raca,
    porte: row.porte,
    idade: row.idade,
    temperamento: row.temperamento,
    fotos: row.fotos,
    prontuario_vacinas: row.prontuario_vacinas,
    status_posse: row.status_posse,
    smart_tag_id: row.smart_tag_id,
    ong_id: row.ong_id,
    tutor_id: row.tutor_id ?? null,
    // Quem publicou o animal para adoção. Sobrevive à transferência de posse.
    ong_origem_id: row.ong_origem_id ?? null,
    dono_nome: row.dono_nome ?? null,
    dono_telefone: row.dono_telefone ?? null,
    dono_whatsapp: row.dono_whatsapp ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
};

// Ficha pública (antiperda): não expõe ong_id nem dados internos do dono além do contato.
const mapFichaPublica = (row) => row && {
    id: row.id,
    nome: row.nome,
    especie: row.especie,
    raca: row.raca,
    porte: row.porte,
    idade: row.idade,
    temperamento: row.temperamento,
    fotos: row.fotos,
    prontuario_vacinas: row.prontuario_vacinas,
    status_posse: row.status_posse
};

export const AnimalController = {
    // RF11: Cadastro completo de animais por uma ONG
    async cadastrar(req, res) {
        try {
            const { nome, especie, raca, porte, idade, temperamento, fotos, dono_nome, dono_telefone, dono_whatsapp } = req.body;
            const ong_id = req.ongId; // dono = ORGANIZAÇÃO da pessoa logada (nunca confiar no body)

            if (!nome || !especie || !raca || !porte || !idade || !temperamento) {
                return res.status(400).json({ error: 'Campos obrigatórios ausentes.' });
            }

            const { data, error } = await supabaseAdmin
                .from('animais')
                .insert({
                    nome, especie, raca, porte, idade, temperamento, fotos: fotos ?? [],
                    ong_id,
                    // Origem = a própria ONG. Fica registrado desde o cadastro
                    // para o acervo não perder o animal quando ele for adotado.
                    ong_origem_id: ong_id,
                    dono_nome: dono_nome ?? null,
                    dono_telefone: dono_telefone ?? null,
                    dono_whatsapp: dono_whatsapp ?? null
                })
                .select()
                .single();

            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'animal.criar',
                alvoTipo: 'animal',
                alvoId: data.id,
                descricao: `cadastrou o pet ${data.nome}`
            });

            return res.status(201).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao cadastrar animal.', details: error.message });
        }
    },

    // Listagem Geral (usada para alimentar o feed do Adotante).
    // Pet de tutor (ong_id null) fica de fora: é animal particular, não está para adoção.
    async listarTodos(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('animais').select('*').not('ong_id', 'is', null);
            if (error) throw error;
            return res.status(200).json(data.map(mapAnimal));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar animais.', details: error.message });
        }
    },

    // ---------------------------------------------------------------- PET DO TUTOR
    // O tutor registra o próprio animal pelo app. O dono é sempre o token
    // (tutor_id), nunca o corpo da requisição — e ong_id fica null, o que o
    // CHECK animais_dono_unico garante ser a única outra combinação válida.
    async cadastrarMeu(req, res) {
        try {
            const { nome, especie, raca, porte, idade, temperamento, fotos } = req.body;

            if (!nome || !especie) {
                return res.status(400).json({ error: 'Nome e espécie são obrigatórios.' });
            }

            const { data, error } = await supabaseAdmin
                .from('animais')
                .insert({
                    nome,
                    especie,
                    // A ONG preenche tudo no painel; o tutor não deveria travar num
                    // formulário longo, então o que ele não souber vira 'Não informado'
                    // (as colunas são NOT NULL desde a 001).
                    raca: raca || 'Não informado',
                    porte: porte || 'Médio',
                    idade: idade || 'Não informado',
                    temperamento: temperamento || 'Não informado',
                    fotos: Array.isArray(fotos) ? fotos : [],
                    ong_id: null,
                    tutor_id: req.userId,
                    // Pet particular nasce como "Adotado": já tem dono, não entra em vitrine.
                    status_posse: 'Adotado',
                })
                .select()
                .single();

            if (error) throw error;
            return res.status(201).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao cadastrar seu pet.', details: error.message });
        }
    },

    // Pets que o tutor registrou. Os que ele ADOTOU vêm por /solicitacoes/minhas —
    // a tela junta as duas listas.
    async listarMeus(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('animais').select('*').eq('tutor_id', req.userId)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.status(200).json(data.map(mapAnimal));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar seus pets.', details: error.message });
        }
    },

    async atualizarMeu(req, res) {
        try {
            const { id } = req.params;
            const patch = {};
            for (const campo of ['nome', 'especie', 'raca', 'porte', 'idade', 'temperamento', 'fotos', 'status_posse']) {
                if (req.body[campo] !== undefined) patch[campo] = req.body[campo];
            }
            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
            }

            const { data, error } = await supabaseAdmin
                .from('animais').update(patch)
                .eq('id', id).eq('tutor_id', req.userId)   // escopo: só o próprio pet
                .select().maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Pet não encontrado.' });
            return res.status(200).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar seu pet.', details: error.message });
        }
    },

    async removerMeu(req, res) {
        try {
            const { id } = req.params;
            const { data, error } = await supabaseAdmin
                .from('animais').delete()
                .eq('id', id).eq('tutor_id', req.userId)
                .select().maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Pet não encontrado.' });
            return res.json({ message: 'Pet removido.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao remover seu pet.', details: error.message });
        }
    },

    // Carteira de vacinação editável pelo TUTOR — só nos pets dele (cadastrados
    // ou adotados, ambos com tutor_id = req.userId). Recebe o array completo.
    async atualizarVacinasMeu(req, res) {
        try {
            const { id } = req.params;
            const { prontuario_vacinas } = req.body;
            if (!Array.isArray(prontuario_vacinas)) {
                return res.status(400).json({ error: 'prontuario_vacinas deve ser uma lista.' });
            }
            const { data, error } = await supabaseAdmin
                .from('animais').update({ prontuario_vacinas })
                .eq('id', id).eq('tutor_id', req.userId)   // escopo: só o próprio pet
                .select().maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Pet não encontrado.' });
            return res.status(200).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar a carteira de vacinação.', details: error.message });
        }
    },

    // Upload de foto para um pet DO TUTOR (cadastrado ou adotado por ele).
    // Escopo por tutor_id; pet de outro devolve 404. Bucket público 'animais'.
    async adicionarFotoMeu(req, res) {
        try {
            const { id } = req.params;
            if (!req.file) return res.status(400).json({ error: 'Arquivo "foto" não enviado.' });

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, tutor_id, fotos').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal || animal.tutor_id !== req.userId) {
                return res.status(404).json({ error: 'Pet não encontrado.' });
            }

            const ext = (req.file.mimetype.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
            const caminho = `${id}/${randomUUID()}.${ext}`;

            const { error: upErr } = await supabaseAdmin.storage
                .from('animais')
                .upload(caminho, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
            if (upErr) throw upErr;

            const { data: pub } = supabaseAdmin.storage.from('animais').getPublicUrl(caminho);
            const novasFotos = [...(animal.fotos || []), pub.publicUrl];

            const { data, error } = await supabaseAdmin
                .from('animais').update({ fotos: novasFotos }).eq('id', id).eq('tutor_id', req.userId)
                .select().single();
            if (error) throw error;

            return res.status(201).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao enviar foto.', details: error.message });
        }
    },

    // Animais da ONG logada (para o painel gerenciar o próprio acervo).
    //
    // Inclui os que ela JÁ DEU para adoção: ao aprovar, o animal perde `ong_id`
    // e vai para o tutor, mas `ong_origem_id` continua apontando para a ONG.
    // Assim o painel mostra o histórico e filtra por status ("Adotados").
    // `adotado_por_outro` diz à interface que aquele registro é só leitura.
    async listarMinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('animais').select('*')
                .or(`ong_id.eq.${req.ongId},ong_origem_id.eq.${req.ongId}`)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.status(200).json(
                data.map((row) => ({ ...mapAnimal(row), sob_gestao: row.ong_id === req.ongId }))
            );
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar seus animais.', details: error.message });
        }
    },

    // RF06: Feed recomendado — animais ordenados por compatibilidade com o questionário do tutor
    async recomendados(req, res) {
        try {
            const { data: questionario, error } = await supabaseAdmin
                .from('questionarios')
                .select('*')
                .eq('tutor_id', req.userId)
                .maybeSingle();

            if (error) throw error;
            if (!questionario) {
                return res.status(400).json({ error: 'Responda o questionário primeiro para receber recomendações.' });
            }

            // Localização e palavras-chave do tutor alimentam o raio + ranking.
            const { data: perfil } = await supabaseAdmin
                .from('profiles').select('latitude, longitude, palavras_chave').eq('id', req.userId).maybeSingle();

            const raioKm = Number(req.query.raio) > 0 ? Number(req.query.raio) : 50;
            const todos = req.query.todos === '1' || req.query.todos === 'true';

            const lista = await recomendarAnimais(questionario, {
                tutor: {
                    latitude: perfil?.latitude,
                    longitude: perfil?.longitude,
                    palavras_chave: perfil?.palavras_chave,
                },
                raioKm,
                todos,
            });
            return res.status(200).json(lista.map((a) => ({
                ...mapAnimal(a),
                compatibilidade: a.compatibilidade,
                distancia_km: a.distancia_km,
            })));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao gerar recomendações.', details: error.message });
        }
    },

    // RF15: mural colaborativo de animais desaparecidos
    async desaparecidos(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('animais').select('*').eq('status_posse', 'Desaparecido');
            if (error) throw error;
            return res.status(200).json(data.map(mapAnimal));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar desaparecidos.', details: error.message });
        }
    },

    // Buscar detalhes de um animal específico (Ficha pública / Consulta)
    async buscarPorId(req, res) {
        try {
            const { id } = req.params;
            const { data, error } = await supabaseAdmin.from('animais').select('*').eq('id', id).maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

            const pet = mapAnimal(data);

            // ONG responsável — para o tutor conhecer o perfil da ONG na ficha.
            if (data.ong_id) {
                const { data: ong } = await supabaseAdmin
                    .from('profiles')
                    .select('nome, endereco, telefone, whatsapp, instagram, latitude, longitude')
                    .eq('id', data.ong_id).maybeSingle();
                if (ong) pet.ong = ong;
            }

            return res.status(200).json(pet);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar animal.', details: error.message });
        }
    },

    // RF12: Atualizar prontuário digital e histórico vacinal editável pela ONG
    async atualizarProntuarioVacinas(req, res) {
        try {
            const { id } = req.params;
            const { prontuario_vacinas } = req.body;

            const { data, error } = await supabaseAdmin
                .from('animais')
                .update({ prontuario_vacinas })
                .eq('id', id)
                .eq('ong_id', req.ongId)
                .select()
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

            await registrarAtividade(req, {
                acao: 'animal.vacinas',
                alvoTipo: 'animal',
                alvoId: id,
                descricao: `atualizou a carteira de vacinação de ${data.nome}`
            });

            return res.status(200).json({ message: 'Prontuário vacinal atualizado com sucesso.', animal: mapAnimal(data) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar prontuário.', details: error.message });
        }
    },

    // RF13: Vincular o ID de uma Smart Tag física a um animal específico
    async vincularSmartTag(req, res) {
        try {
            const { id } = req.params;
            const { smart_tag_id } = req.body;

            if (!smart_tag_id) {
                return res.status(400).json({ error: 'ID da Smart Tag não fornecido.' });
            }

            const { data: tagEmUso, error: tagError } = await supabaseAdmin
                .from('animais')
                .select('id')
                .eq('smart_tag_id', smart_tag_id)
                .maybeSingle();

            if (tagError) throw tagError;
            if (tagEmUso && String(tagEmUso.id) !== String(id)) {
                return res.status(400).json({ error: 'Esta Smart Tag já está vinculada a outro animal.' });
            }

            const { data, error } = await supabaseAdmin
                .from('animais')
                .update({ smart_tag_id })
                .eq('id', id)
                .eq('ong_id', req.ongId)
                .select()
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

            await registrarAtividade(req, {
                acao: 'animal.smarttag',
                alvoTipo: 'animal',
                alvoId: id,
                descricao: `vinculou uma Patinha a ${data.nome}`
            });

            return res.status(200).json({ message: 'Smart Tag vinculada com sucesso.', animal: mapAnimal(data) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao vincular Smart Tag.', details: error.message });
        }
    },

    // RF10 / RF15: Atualizar status do animal (Ex: Mudar para 'Desaparecido' ou 'Adotado')
    async atualizarStatus(req, res) {
        try {
            const { id } = req.params;
            const { status_posse } = req.body;

            const { data, error } = await supabaseAdmin
                .from('animais')
                .update({ status_posse })
                .eq('id', id)
                .eq('ong_id', req.ongId)
                .select()
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

            await registrarAtividade(req, {
                acao: 'animal.status',
                alvoTipo: 'animal',
                alvoId: id,
                descricao: `mudou o status de ${data.nome} para ${data.status_posse}`
            });

            return res.status(200).json({ message: 'Status do animal updated com sucesso.', animal: mapAnimal(data) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar status.', details: error.message });
        }
    },

    // Upload de uma foto do animal (multipart via multer). Só o dono envia.
    async adicionarFoto(req, res) {
        try {
            const { id } = req.params;
            if (!req.file) return res.status(400).json({ error: 'Arquivo "foto" não enviado.' });

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id, fotos').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });
            if (animal.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Este animal não pertence à sua ONG.' });
            }

            const ext = (req.file.mimetype.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
            const caminho = `${id}/${randomUUID()}.${ext}`;

            const { error: upErr } = await supabaseAdmin.storage
                .from('animais')
                .upload(caminho, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
            if (upErr) throw upErr;

            const { data: pub } = supabaseAdmin.storage.from('animais').getPublicUrl(caminho);
            const novasFotos = [...(animal.fotos || []), pub.publicUrl];

            const { data, error } = await supabaseAdmin
                .from('animais').update({ fotos: novasFotos }).eq('id', id).select().single();
            if (error) throw error;

            return res.status(201).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao enviar foto.', details: error.message });
        }
    },

    // Ficha pública do pet por id (antiperda) — pública, sem auth e sem registrar leitura.
    // Usada pela rota web /pets/:id (link compartilhável). O /tag/:codigo passa por lerTag (loga geo).
    async fichaPublica(req, res) {
        try {
            const { id } = req.params;
            const { data: animal, error } = await supabaseAdmin
                .from('animais').select('*').eq('id', id).maybeSingle();
            if (error) throw error;
            if (!animal) return res.status(404).json({ error: 'Pet não encontrado.' });

            const { data: ong } = await supabaseAdmin
                .from('profiles').select('nome, telefone, whatsapp').eq('id', animal.ong_id).maybeSingle();

            return res.json({ animal: mapFichaPublica(animal), contato: resolverContato(animal, ong) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao carregar a ficha.', details: error.message });
        }
    },

    // ONG/dev preenche o contato do dono/tutor (para a ficha pública). Só o dono do animal.
    async atualizarDono(req, res) {
        try {
            const { id } = req.params;
            const { dono_nome, dono_telefone, dono_whatsapp } = req.body;

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });
            if (animal.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Este animal não pertence à sua ONG.' });
            }

            const patch = {};
            if (dono_nome !== undefined) patch.dono_nome = dono_nome || null;
            if (dono_telefone !== undefined) patch.dono_telefone = dono_telefone || null;
            if (dono_whatsapp !== undefined) patch.dono_whatsapp = dono_whatsapp || null;

            const { data, error } = await supabaseAdmin
                .from('animais').update(patch).eq('id', id).select().single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'animal.dono',
                alvoTipo: 'animal',
                alvoId: id,
                descricao: `atualizou o contato do dono de ${data.nome}`
            });

            return res.json({ message: 'Contato do dono atualizado.', animal: mapAnimal(data) });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar contato do dono.', details: error.message });
        }
    },

    // Exclui um animal (só o dono/ONG). Remove dependentes antes; a Patinha vinculada volta a ficar livre.
    async remover(req, res) {
        try {
            const { id } = req.params;
            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('id, ong_id, nome').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });
            if (animal.ong_id !== req.ongId) {
                return res.status(403).json({ error: 'Este animal não pertence à sua ONG.' });
            }

            // Remove dependências (evita erro de FK) e libera as Patinhas vinculadas.
            await supabaseAdmin.from('solicitacoes_adocao').delete().eq('animal_id', id);
            await supabaseAdmin.from('leituras_tag').delete().eq('animal_id', id);
            await supabaseAdmin.from('tags').update({ animal_id: null }).eq('animal_id', id);

            const { error } = await supabaseAdmin.from('animais').delete().eq('id', id);
            if (error) throw error;

            await registrarAtividade(req, {
                acao: 'animal.remover',
                alvoTipo: 'animal',
                alvoId: id,
                descricao: `excluiu o pet ${animal.nome ?? id}`
            });

            return res.json({ message: 'Animal removido.' });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao remover animal.', details: error.message });
        }
    }
};
