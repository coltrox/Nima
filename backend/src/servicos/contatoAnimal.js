// Regra única de contato da ficha pública (antiperda):
// mostra o contato do dono/tutor quando preenchido; senão, o da ONG responsável.
export function resolverContato(animal, ong) {
    const temDono = animal?.dono_nome || animal?.dono_telefone || animal?.dono_whatsapp;
    if (temDono) {
        return {
            tipo: 'tutor',
            nome: animal.dono_nome ?? null,
            telefone: animal.dono_telefone ?? null,
            whatsapp: animal.dono_whatsapp ?? null,
        };
    }
    if (ong) {
        return {
            tipo: 'ong',
            nome: ong.nome ?? null,
            telefone: ong.telefone ?? null,
            whatsapp: ong.whatsapp ?? null,
        };
    }
    return null;
}
