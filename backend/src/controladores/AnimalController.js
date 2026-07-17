// src/controladores/AnimalController.js
import { randomUUID } from 'node:crypto';
import supabaseAdmin from '../config/supabaseClient.js';
import { recomendarAnimais } from '../servicos/recomendacaoService.js';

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
    createdAt: row.created_at,
    updatedAt: row.updated_at
};

export const AnimalController = {
    // RF11: Cadastro completo de animais por uma ONG
    async cadastrar(req, res) {
        try {
            const { nome, especie, raca, porte, idade, temperamento, fotos } = req.body;
            const ong_id = req.userId; // dono = ONG logada (nunca confiar no body)

            if (!nome || !especie || !raca || !porte || !idade || !temperamento) {
                return res.status(400).json({ error: 'Campos obrigatórios ausentes.' });
            }

            const { data, error } = await supabaseAdmin
                .from('animais')
                .insert({ nome, especie, raca, porte, idade, temperamento, fotos: fotos ?? [], ong_id })
                .select()
                .single();

            if (error) throw error;

            return res.status(201).json(mapAnimal(data));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao cadastrar animal.', details: error.message });
        }
    },

    // Listagem Geral (usada para alimentar o feed do Adotante)
    async listarTodos(req, res) {
        try {
            const { data, error } = await supabaseAdmin.from('animais').select('*');
            if (error) throw error;
            return res.status(200).json(data.map(mapAnimal));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao buscar animais.', details: error.message });
        }
    },

    // Animais da ONG logada (para o painel gerenciar o próprio acervo)
    async listarMinhas(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('animais').select('*').eq('ong_id', req.userId)
                .order('created_at', { ascending: false });
            if (error) throw error;
            return res.status(200).json(data.map(mapAnimal));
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

            const lista = await recomendarAnimais(questionario);
            return res.status(200).json(lista.map((a) => ({ ...mapAnimal(a), compatibilidade: a.compatibilidade })));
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

            return res.status(200).json(mapAnimal(data));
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
                .select()
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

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
                .select()
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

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
                .select()
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(404).json({ error: 'Animal não encontrado.' });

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
            if (animal.ong_id !== req.userId) {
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
    }
};
