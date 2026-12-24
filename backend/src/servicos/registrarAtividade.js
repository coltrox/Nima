import supabaseAdmin from '../config/supabaseClient.js';

/**
 * Grava uma linha na linha do tempo da ONG.
 *
 * Fire-and-forget de propósito: uma falha de auditoria NUNCA pode derrubar a
 * operação que o usuário pediu. Perder uma linha de log é melhor que perder o
 * cadastro do pet. Por isso engole o erro (só loga no console do servidor).
 *
 * Ator e organização saem sempre do token (req), nunca do body.
 */
export async function registrarAtividade(req, { acao, alvoTipo = null, alvoId = null, descricao }) {
    try {
        const { error } = await supabaseAdmin.from('atividades').insert({
            ong_id: req.ongId,
            ator_id: req.userId,
            ator_nome: req.userNome || 'Alguém da equipe',
            acao,
            alvo_tipo: alvoTipo,
            alvo_id: alvoId === null || alvoId === undefined ? null : String(alvoId),
            descricao
        });
        if (error) console.error('[atividades] falha ao registrar:', error.message);
    } catch (e) {
        console.error('[atividades] falha ao registrar:', e.message);
    }
}
