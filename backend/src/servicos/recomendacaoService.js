// Recomendação de animais por compatibilidade (RF06): pontua os animais disponíveis
// com base nas preferências declaradas no questionário do tutor.
import supabaseAdmin from '../config/supabaseClient.js';

const norm = (s) => (s ?? '').toString().toLowerCase().trim();

// Trata respostas do tipo "Indiferente" / "Tanto faz" / "Qualquer" como sem filtro
const indiferente = (v) => !v || v.includes('indifer') || v.includes('tanto faz') || v.includes('qualquer');

const combina = (preferencia, valorAnimal) => {
    const p = norm(preferencia).replace('cachorro', 'cão').replace('gatos', 'gato').replace('cães', 'cão');
    const a = norm(valorAnimal);
    if (!p || !a) return false;
    return p.includes(a) || a.includes(p);
};

/**
 * Retorna os animais disponíveis ordenados por compatibilidade (0–100) com o questionário.
 */
export const recomendarAnimais = async (questionario) => {
    const { data: animais, error } = await supabaseAdmin
        .from('animais')
        // .select() PRECISA vir antes dos filtros: `from()` devolve um query
        // builder que ainda não tem .not()/.eq(). Chamar .not() aqui estoura
        // "not is not a function" e o controller responde 500.
        .select('*')
        // Pet de tutor (ong_id null) não entra em recomendação: não está para adoção.
        .not('ong_id', 'is', null)
        .eq('status_posse', 'Disponível');

    if (error) throw error;

    const prefEspecie = norm(questionario.preferencia_especie);
    const prefPorte = norm(questionario.porte_preferido);
    const prefIdade = norm(questionario.idade_preferida);

    const pontuar = (a) => {
        let score = 40; // base

        if (indiferente(prefEspecie)) score += 20;
        else if (combina(prefEspecie, a.especie)) score += 30;

        if (indiferente(prefPorte)) score += 15;
        else if (combina(prefPorte, a.porte)) score += 30;

        if (indiferente(prefIdade)) score += 10;
        else if (combina(prefIdade, a.idade)) score += 20;

        return Math.min(score, 100);
    };

    return animais
        .map((a) => ({ ...a, compatibilidade: pontuar(a) }))
        .sort((x, y) => y.compatibilidade - x.compatibilidade);
};
