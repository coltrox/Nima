// Smart Tag antiperda + ficha pública (RF14/RF17/RF18)
import supabaseAdmin from '../config/supabaseClient.js';
import { resolverContato } from '../servicos/contatoAnimal.js';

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
            const { smart_tag_id } = req.params;
            const { latitude, longitude } = req.body || {};

            const { data: animal, error } = await supabaseAdmin
                .from('animais').select('*').eq('smart_tag_id', smart_tag_id).maybeSingle();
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

    // RF18: histórico de leituras (onde/quando a tag foi escaneada) — dono/ONG do animal
    async historico(req, res) {
        try {
            const { id } = req.params; // animal id

            const { data: animal, error: aErr } = await supabaseAdmin
                .from('animais').select('ong_id').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!animal) return res.status(404).json({ error: 'Animal não encontrado.' });
            if (req.userCargo === 'ong' && animal.ong_id !== req.userId) {
                return res.status(403).json({ error: 'Este animal não pertence à sua ONG.' });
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
