// Favoritos do tutor (migração 019).
//
// Antes viviam só no aparelho (AsyncStorage do app); agora ficam por conta, no
// servidor, e acompanham o login em qualquer celular. Favoritar é intenção
// PRIVADA — não gera solicitação nem avisa a ONG.
import supabaseAdmin from '../config/supabaseClient.js';

export const FavoritoController = {
  // Os pets favoritados, completos, do mais recente ao mais antigo. Devolve o
  // animal inteiro para a tela mostrar o card mesmo quando o pet já saiu da
  // vitrine (por exemplo, foi adotado).
  async listar(req, res) {
    try {
      const { data, error } = await supabaseAdmin
        .from('favoritos')
        .select('created_at, animal:animais(*)')
        .eq('tutor_id', req.userId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      // Um favorito pode ficar órfão por um instante entre o pet sumir e o
      // cascade rodar; filtra o nulo por segurança.
      const pets = (data || []).map((f) => f.animal).filter(Boolean);
      return res.json(pets);
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao listar favoritos.', details: error.message });
    }
  },

  async adicionar(req, res) {
    try {
      const { animal_id } = req.body;
      if (!animal_id) return res.status(400).json({ error: 'Informe o pet (animal_id).' });

      const { error } = await supabaseAdmin
        .from('favoritos')
        .insert({ tutor_id: req.userId, animal_id });

      if (error) {
        // 23505 = já era favorito. Idempotente: trata como sucesso.
        if (error.code === '23505') return res.status(200).json({ favorito: true });
        if (error.code === '23503') return res.status(404).json({ error: 'Pet não encontrado.' });
        throw error;
      }
      return res.status(201).json({ favorito: true });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao favoritar.', details: error.message });
    }
  },

  async remover(req, res) {
    try {
      const { animalId } = req.params;
      const { error } = await supabaseAdmin
        .from('favoritos')
        .delete()
        .eq('tutor_id', req.userId)
        .eq('animal_id', animalId);
      if (error) throw error;
      // Idempotente também na remoção: tirar o que já não estava lá é sucesso.
      return res.json({ favorito: false });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao desfavoritar.', details: error.message });
    }
  },
};
