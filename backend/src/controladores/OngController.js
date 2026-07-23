// ONGs: mapa (RF20) e links externos (RF23). Doações via PIX ficam nas vaquinhas.
import supabaseAdmin from '../config/supabaseClient.js';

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
                .select('id, nome, email, telefone, cnpj, endereco, latitude, longitude, whatsapp, instagram, slug')
                .eq('cargo', 'ong')
                // Só INSTITUIÇÕES. Membro de equipe compartilha o cargo 'ong' e
                // se distingue por ter `ong_id`; sem este filtro o mapa listava
                // pessoas da equipe como se fossem organizações.
                .is('ong_id', null);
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
    }
};
