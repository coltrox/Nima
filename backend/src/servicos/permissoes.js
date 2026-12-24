// Fonte única das permissões de um membro da equipe da ONG.
// A conta principal (dono) tem tudo sempre — estas chaves só valem para membros.

export const CHAVES_PERMISSAO = ['animais', 'candidaturas', 'patinhas', 'vaquinhas', 'vagas', 'eventos'];

// Aceita só as chaves conhecidas e só booleanos: nada de chave inventada
// entrando no jsonb por um body malicioso.
export function sanitizarPermissoes(bruto) {
    const limpo = {};
    if (!bruto || typeof bruto !== 'object') return limpo;
    for (const chave of CHAVES_PERMISSAO) {
        if (bruto[chave] === true) limpo[chave] = true;
    }
    return limpo;
}
