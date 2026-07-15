// ONGs: mapa (RF20), PIX (RF21) e links externos (RF23)
import supabaseAdmin from '../config/supabaseClient.js';
import { gerarPixCopiaECola } from '../servicos/pixService.js';

// Distância aproximada em km entre dois pontos (Haversine)
const haversine = (lat1, lon1, lat2, lon2) => {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const OngController = {
    // RF20/RF23: lista ONGs com geolocalização, contato e links (alimenta o mapa do tutor).
    // Se ?lat= &lng= vierem, calcula distância e ordena da mais próxima para a mais distante.
    async listar(req, res) {
        try {
            const { data, error } = await supabaseAdmin
                .from('profiles')
                .select('id, nome, email, telefone, cnpj, endereco, latitude, longitude, whatsapp, instagram, pix_key')
                .eq('cargo', 'ong');
            if (error) throw error;

            const { lat, lng } = req.query;
            if (lat && lng) {
                const la = parseFloat(lat), lo = parseFloat(lng);
                return res.json(
                    data
                        .map((o) => ({
                            ...o,
                            distancia_km: (o.latitude != null && o.longitude != null)
                                ? Number(haversine(la, lo, o.latitude, o.longitude).toFixed(2))
                                : null
                        }))
                        .sort((a, b) => (a.distancia_km ?? Infinity) - (b.distancia_km ?? Infinity))
                );
            }
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar ONGs.', details: error.message });
        }
    },

    // RF21: gera o PIX copia-e-cola da ONG (o front renderiza o QR a partir da string)
    async pix(req, res) {
        try {
            const { id } = req.params;
            const { valor } = req.query;

            const { data: ong, error } = await supabaseAdmin
                .from('profiles').select('nome, pix_key, endereco').eq('id', id).eq('cargo', 'ong').maybeSingle();
            if (error) throw error;
            if (!ong) return res.status(404).json({ error: 'ONG não encontrada.' });
            if (!ong.pix_key) return res.status(400).json({ error: 'Esta ONG ainda não cadastrou uma chave PIX.' });

            const copiaECola = gerarPixCopiaECola({
                chave: ong.pix_key, nome: ong.nome, cidade: ong.endereco || 'BRASIL', valor
            });
            return res.json({ chave: ong.pix_key, nome: ong.nome, valor: valor ?? null, copiaECola });
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao gerar PIX.', details: error.message });
        }
    }
};
