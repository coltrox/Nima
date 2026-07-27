import supabaseAdmin from '../config/supabaseClient.js';
import { analisarPerfil } from '../servicos/matchIA.js';
import { recomendarAnimais } from '../servicos/recomendacaoService.js';

// Rótulos legíveis das 20 perguntas (alinhados ao prompt da IA no n8n)
const ROTULOS = {
  tempo_sozinho: '1. Tempo disponível para o animal',
  nivel_energia: '2. Nível de energia do adotante',
  frequencia_passeios: '3. Frequência de passeios',
  principal_responsavel: '4. Existência de responsável principal',
  tipo_residencia: '5. Tipo de residência',
  ambiente_seguro_fugas: '6. Segurança contra fugas',
  acesso_interior_casa: '7. Acesso ao interior da residência',
  existem_criancas: '8. Presença de crianças',
  faixa_etaria_criancas: '9. Faixa etária das crianças',
  outros_animais: '10. Existência de outros animais',
  preferencia_especie: '11. Espécie desejada',
  porte_preferido: '12. Porte desejado',
  idade_preferida: '13. Idade desejada',
  alergia_pelos: '14. Existência de alergias',
  reserva_custos_vet: '15. Reserva financeira para despesas veterinárias',
  planejamento_viagens: '16. Planejamento para viagens',
  ja_teve_animais: '17. Experiência anterior com animais',
  classificacao_experiencia: '18. Nível de experiência declarado',
  motivo_adocao: '19. Motivo para adoção',
  ciente_responsabilidade: '20. Consciência da responsabilidade de longo prazo'
};

export const salvarQuestionario = async (req, res) => {
  try {
    const tutorId = req.userId;
    if (!tutorId) return res.status(401).json({ message: "Usuário não autenticado." });

    const incomingAnswers = req.body;
    if (!incomingAnswers || Object.keys(incomingAnswers).length === 0) {
      return res.status(400).json({ message: "Nenhuma resposta enviada." });
    }

    // Mapeamento dos IDs numéricos do front para as colunas da tabela questionarios
    const dadosMapeados = {
      tutor_id: tutorId,
      tempo_sozinho: incomingAnswers['1'],
      nivel_energia: incomingAnswers['2'],
      frequencia_passeios: incomingAnswers['3'],
      principal_responsavel: incomingAnswers['4'],
      tipo_residencia: incomingAnswers['5'],
      ambiente_seguro_fugas: incomingAnswers['6'],
      acesso_interior_casa: incomingAnswers['7'],
      existem_criancas: incomingAnswers['8'],
      faixa_etaria_criancas: incomingAnswers['9'] || 'Não se aplica',
      outros_animais: incomingAnswers['10'],
      preferencia_especie: incomingAnswers['11'],
      porte_preferido: incomingAnswers['12'],
      idade_preferida: incomingAnswers['13'],
      alergia_pelos: incomingAnswers['14'],
      reserva_custos_vet: incomingAnswers['15'],
      planejamento_viagens: incomingAnswers['16'],
      ja_teve_animais: incomingAnswers['17'],
      classificacao_experiencia: incomingAnswers['18'],
      motivo_adocao: incomingAnswers['19'],
      ciente_responsabilidade: incomingAnswers['20'],
      status_analise: 'processando'
    };

    // Upsert por tutor_id (um questionário por tutor)
    const { data: questionario, error } = await supabaseAdmin
      .from('questionarios')
      .upsert(dadosMapeados, { onConflict: 'tutor_id' })
      .select()
      .single();

    if (error) throw error;

    // FLUXO 1 — Vitrine Inteligente. Gera as palavras-chave do perfil + o
    // relatório do adotante (via n8n quando configurado; senão determinístico).
    const { data: perfil } = await supabaseAdmin
      .from('profiles').select('nome, email, latitude, longitude').eq('id', tutorId).maybeSingle();

    const respostasRotuladas = {};
    for (const [coluna, rotulo] of Object.entries(ROTULOS)) {
      respostasRotuladas[rotulo] = questionario[coluna];
    }

    const analise = await analisarPerfil(
      { id: tutorId, nome: perfil?.nome ?? null, email: perfil?.email ?? null, respostas_rotuladas: respostasRotuladas },
      questionario
    );

    // Palavras-chave ficam no PERFIL (alimentam o feed); o relatório do adotante
    // fica no questionário (o Fluxo 2 reusa sem regenerar). O tutor não recebe
    // score geral — o score é da DUPLA, calculado na solicitação (Fluxo 2).
    await supabaseAdmin
      .from('profiles')
      .update({ palavras_chave: analise.palavras_chave })
      .eq('id', tutorId);

    const { data: atualizado } = await supabaseAdmin
      .from('questionarios')
      .update({
        relatorio_ia: analise.relatorio,
        status_analise: 'concluido',
        analisado_em: new Date().toISOString()
      })
      .eq('tutor_id', tutorId)
      .select()
      .single();

    // Prévia do feed já com raio + palavras-chave (RF06 / Vitrine Inteligente).
    const recomendados = await recomendarAnimais(atualizado ?? questionario, {
      tutor: {
        latitude: perfil?.latitude,
        longitude: perfil?.longitude,
        palavras_chave: analise.palavras_chave,
      },
    });

    return res.status(200).json({
      message: "Questionário processado com sucesso!",
      success: true,
      data: atualizado ?? questionario,
      analise: {
        status: 'concluido',
        via: analise.via,
        relatorio: analise.relatorio,
        palavras_chave: analise.palavras_chave,
      },
      recomendados
    });

  } catch (error) {
    console.error("Erro no controlador do questionário:", error);
    return res.status(500).json({
      message: "Erro interno no servidor ao salvar respostas.",
      error: error.message
    });
  }
};

// Consulta o parecer da IA já gerado para o tutor logado (RF09 — leitura pela ONG/tutor)
export const obterRelatorio = async (req, res) => {
  try {
    const tutorId = req.userId;

    const { data, error } = await supabaseAdmin
      .from('questionarios')
      .select('status_analise, score_ia, relatorio_ia, analisado_em')
      .eq('tutor_id', tutorId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Questionário ainda não respondido." });

    return res.json(data);
  } catch (error) {
    console.error("Erro ao obter relatório:", error);
    return res.status(500).json({ message: "Erro ao obter relatório." });
  }
};
