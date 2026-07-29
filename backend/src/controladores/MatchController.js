// Match sob demanda (adotante × ESTE pet).
//
// O tutor não vê a % na vitrine. Na ficha ele pede "Ver match": rodamos o
// Fluxo 2 (matchIA.analisarAdocao) e GUARDAMOS em `matches`. Fica salvo pra ele
// e é reusado quando solicita adoção — a ONG vê a mesma nota (ver
// SolicitacaoController.criar). Requer o questionário respondido (Fluxo 1).
//
// Importadores: rotas/animal.rotas.js e controladores/SolicitacaoController.js.
import supabaseAdmin from '../config/supabaseClient.js';
import { analisarAdocao, analisarAdocaoDeterministica } from '../servicos/matchIA.js';

/**
 * Calcula o match da dupla (tutor × pet), grava em `matches` e devolve o
 * resultado. Reutilizado pelo endpoint "Ver match" e pela solicitação de adoção.
 * @returns {{ok:true, score, relatorio, via, status} | {ok:false, motivo}}
 */
export async function computarMatch(tutorId, animalId) {
  const [{ data: questionario }, { data: pet }] = await Promise.all([
    supabaseAdmin.from('questionarios').select('*').eq('tutor_id', tutorId).maybeSingle(),
    supabaseAdmin.from('animais').select('*').eq('id', animalId).maybeSingle(),
  ]);
  if (!pet) return { ok: false, motivo: 'pet-nao-encontrado' };
  if (!questionario) return { ok: false, motivo: 'sem-questionario' };

  const analise = await analisarAdocao(questionario.relatorio_ia ?? null, pet, questionario);
  // A tabela exige score 0-100 NOT NULL. Se o n8n não devolveu nota, cai no
  // determinístico só para o número (mantém o parecer textual do n8n).
  const score = Number.isFinite(analise.score)
    ? analise.score
    : analisarAdocaoDeterministica(questionario, pet).score;

  await supabaseAdmin.from('matches').upsert(
    {
      tutor_id: tutorId,
      animal_id: animalId,
      score,
      relatorio: analise.relatorio,
      via: analise.via,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: 'tutor_id,animal_id' }
  );

  return { ok: true, score, relatorio: analise.relatorio, via: analise.via, status: 'pronto' };
}

export const MatchController = {
  // GET /animais/:id/match — devolve o match já salvo do tutor logado (ou existe:false)
  async obter(req, res) {
    try {
      const { data, error } = await supabaseAdmin
        .from('matches')
        .select('score, relatorio, via, criado_em, atualizado_em')
        .eq('tutor_id', req.userId)
        .eq('animal_id', req.params.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return res.status(200).json({ existe: false });
      return res.status(200).json({ existe: true, ...data });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao buscar o match.', details: error.message });
    }
  },

  // POST /animais/:id/match — calcula (Fluxo 2), salva e devolve. Requer questionário.
  async ver(req, res) {
    try {
      const r = await computarMatch(req.userId, req.params.id);
      if (!r.ok) {
        if (r.motivo === 'sem-questionario') {
          return res.status(400).json({ error: 'Responda o questionário primeiro para ver o match.', motivo: 'sem-questionario' });
        }
        return res.status(404).json({ error: 'Animal não encontrado.' });
      }
      return res.status(200).json({ score: r.score, relatorio: r.relatorio, via: r.via });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao gerar o match.', details: error.message });
    }
  },
};
