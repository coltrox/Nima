// Recomendação de animais (RF06 + Vitrine Inteligente).
//
// Pontua os pets disponíveis por: preferências do questionário + alinhamento
// das PALAVRAS-CHAVE do perfil (Fluxo 1) + PROXIMIDADE geográfica. O "de onde"
// do raio é a lat/long do tutor; o "onde" do pet é a lat/long da ONG dona.
//
// Importadores: AnimalController.recomendados (o feed) e questionarioController
// (prévia ao salvar). Ver docs/superpowers/specs/2026-07-23-n8n-vitrine-adocao-design.md
import supabaseAdmin from '../config/supabaseClient.js';

const norm = (s) => (s ?? '').toString().toLowerCase().trim();
const indiferente = (v) => !v || v.includes('indifer') || v.includes('tanto faz') || v.includes('qualquer');

const combina = (preferencia, valorAnimal) => {
    const p = norm(preferencia).replace('cachorro', 'cão').replace('gatos', 'gato').replace('cães', 'cão');
    const a = norm(valorAnimal);
    if (!p || !a) return false;
    return p.includes(a) || a.includes(p);
};

// Distância em km entre dois pontos (Haversine) — mesma fórmula do mapa de ONGs.
function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const rad = (g) => (g * Math.PI) / 180;
    const dLat = rad(lat2 - lat1);
    const dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * @param {object} questionario  linha de `questionarios` (preferencia_especie, ...)
 * @param {object} opcoes
 *   tutor   { latitude, longitude, palavras_chave } — sem coords, o raio é ignorado
 *   raioKm  padrão 50
 *   todos   true = ignora o filtro de raio (mostra os de longe também)
 * @returns pets com `compatibilidade` (0–100) e `distancia_km` (ou null)
 */
export const recomendarAnimais = async (questionario, opcoes = {}) => {
    const { tutor = null, raioKm = 50, todos = false } = opcoes;

    const { data: animais, error } = await supabaseAdmin
        .from('animais')
        .select('*')
        // Pet de tutor (ong_id null) não entra: não está para adoção.
        .not('ong_id', 'is', null)
        .eq('status_posse', 'Disponível');
    if (error) throw error;

    // Coords das ONGs donas, numa consulta só (evita embed ambíguo — animais tem
    // 3 FKs para profiles: ong_id, ong_origem_id, tutor_id).
    const ongIds = [...new Set((animais || []).map((a) => a.ong_id).filter(Boolean))];
    let coordPorOng = {};
    if (ongIds.length) {
        const { data: ongs } = await supabaseAdmin
            .from('profiles').select('id, latitude, longitude').in('id', ongIds);
        coordPorOng = Object.fromEntries((ongs || []).map((o) => [o.id, o]));
    }

    const temCoordsTutor = tutor && Number.isFinite(tutor.latitude) && Number.isFinite(tutor.longitude);
    const palavras = Array.isArray(tutor?.palavras_chave) ? tutor.palavras_chave : [];

    const prefEspecie = norm(questionario?.preferencia_especie);
    const prefPorte = norm(questionario?.porte_preferido);
    const prefIdade = norm(questionario?.idade_preferida);

    const pontuar = (a, dist) => {
        let score = 40;

        if (indiferente(prefEspecie)) score += 15;
        else if (combina(prefEspecie, a.especie)) score += 25;
        else score -= 6;

        if (indiferente(prefPorte)) score += 10;
        else if (combina(prefPorte, a.porte)) score += 20;

        if (indiferente(prefIdade)) score += 8;
        else if (combina(prefIdade, a.idade)) score += 15;

        // Alinhamento por palavra-chave × temperamento/porte do pet.
        const petAtivo = /ativ|energ|brincalh|agitad/.test(norm(a.temperamento));
        const porte = norm(a.porte);
        if (petAtivo && palavras.includes('energia-alta')) score += 8;
        if (petAtivo && (palavras.includes('sem-passeios') || palavras.includes('energia-baixa'))) score -= 8;
        if (palavras.includes('apartamento') && porte.includes('grande')) score -= 10;
        if (palavras.includes('quintal-grande') && porte.includes('grande')) score += 6;

        // Proximidade: quanto mais perto, mais pontos (até +12 no raio).
        if (dist != null) score += Math.max(0, Math.round(12 * (1 - Math.min(dist, raioKm) / raioKm)));

        return Math.max(0, Math.min(100, score));
    };

    const enriquecidos = (animais || []).map((a) => {
        const ong = coordPorOng[a.ong_id];
        const dist = temCoordsTutor && ong && Number.isFinite(ong.latitude) && Number.isFinite(ong.longitude)
            ? haversineKm(tutor.latitude, tutor.longitude, ong.latitude, ong.longitude)
            : null;
        const distKm = dist == null ? null : Math.round(dist);
        return { ...a, distancia_km: distKm, compatibilidade: pontuar(a, dist) };
    });

    // Com coords e sem `todos`, corta pelo raio. Pet cuja ONG não tem coords fica
    // de fora do recorte por raio (aparece só com ?todos=1).
    let lista = enriquecidos;
    if (temCoordsTutor && !todos) {
        lista = enriquecidos.filter((a) => a.distancia_km != null && a.distancia_km <= raioKm);
    }

    return lista.sort((x, y) =>
        (y.compatibilidade - x.compatibilidade)
        || ((x.distancia_km ?? Number.MAX_SAFE_INTEGER) - (y.distancia_km ?? Number.MAX_SAFE_INTEGER)));
};
