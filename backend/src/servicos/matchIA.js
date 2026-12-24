// Dois fluxos de IA — Vitrine Inteligente (Fluxo 1) e Análise de Adoção (Fluxo 2).
//
// PRINCÍPIO: cada fluxo tenta o webhook do n8n e, se ele não estiver
// configurado/no ar, usa um FALLBACK DETERMINÍSTICO em Node. Mesmo contrato de
// saída nos dois caminhos, então a demo funciona sem LLM e ligar o n8n depois
// é drop-in. Ver docs/superpowers/specs/2026-07-23-n8n-vitrine-adocao-design.md
//
// Importadores: questionarioController (Fluxo 1), SolicitacaoController (Fluxo 2),
// recomendacaoService (reusa gerarPalavrasChave para o ranking).

const norm = (s) => (s ?? '').toString().toLowerCase().trim();
const inclui = (txt, ...termos) => termos.some((t) => norm(txt).includes(t));

// ------------------------------------------------------------ FLUXO 1: TAGS
// Mapa determinístico resposta→palavra-chave. As colunas são as de
// `questionarios` (nivel_energia, tipo_residencia, ...).
export function gerarPalavrasChave(q = {}) {
  const tags = new Set();
  const add = (...t) => t.forEach((x) => x && tags.add(x));

  const tempo = norm(q.tempo_sozinho);
  if (tempo.includes('menos de 4')) add('muito-presente');
  else if (tempo.includes('4 e 8')) add('meio-periodo');
  else if (tempo.includes('mais de 8')) add('passa-o-dia-fora');

  const energia = norm(q.nivel_energia);
  if (energia.includes('alto')) add('energia-alta');
  else if (energia.includes('moderado')) add('energia-moderada');
  else if (energia.includes('baixo')) add('energia-baixa');

  const passeios = norm(q.frequencia_passeios);
  if (passeios.includes('intensa')) add('passeios-intensos');
  else if (passeios.includes('moderada')) add('passeios-moderados');
  else if (passeios.includes('leve')) add('passeios-leves');
  else if (passeios.includes('nenhuma')) add('sem-passeios');

  const lar = norm(q.tipo_residencia);
  if (lar.includes('apartamento')) { add('apartamento'); add(lar.includes('sem tela') ? 'sem-tela' : 'com-tela'); }
  else if (lar.includes('quintal grande')) add('quintal-grande');
  else if (lar.includes('quintal pequeno')) add('quintal-pequeno');

  if (norm(q.existem_criancas) === 'sim') add('tem-criancas');
  if (q.outros_animais && !inclui(q.outros_animais, 'não', 'nao', 'informado', 'nenhum')) add('tem-outros-animais');

  const especie = norm(q.preferencia_especie);
  if (especie.includes('gato')) add('quer-gato');
  else if (especie.includes('cã') || especie.includes('cachorro') || especie.includes('cao')) add('quer-cao');

  const porte = norm(q.porte_preferido);
  if (porte.includes('pequeno')) add('porte-pequeno');
  else if (porte.includes('médio') || porte.includes('medio')) add('porte-medio');
  else if (porte.includes('grande')) add('porte-grande');

  const idade = norm(q.idade_preferida);
  if (idade.includes('filhote')) add('quer-filhote');
  else if (idade.includes('adulto')) add('quer-adulto');
  else if (idade.includes('idoso')) add('quer-idoso');

  if (norm(q.alergia_pelos) === 'sim') add('alergia-pelos');
  if (norm(q.classificacao_experiencia).includes('experiente')) add('experiente');
  else if (norm(q.classificacao_experiencia).includes('nenhuma')) add('iniciante');
  if (norm(q.reserva_custos_vet) === 'sim') add('tem-reserva-vet');

  return [...tags];
}

// Relatório textual curto do adotante (Fluxo 1) — insumo do Fluxo 2.
function relatorioAdotante(q = {}, tags = []) {
  const linhas = [
    `Perfil de rotina: ${q.tempo_sozinho ?? 'não informado'}, energia ${q.nivel_energia ?? '—'}, passeios ${q.frequencia_passeios ?? '—'}.`,
    `Moradia: ${q.tipo_residencia ?? 'não informada'}${norm(q.existem_criancas) === 'sim' ? ', com crianças' : ''}${tags.includes('tem-outros-animais') ? ', com outros animais' : ''}.`,
    `Preferências: ${q.preferencia_especie ?? 'indiferente'}, porte ${q.porte_preferido ?? 'indiferente'}, ${q.idade_preferida ?? 'qualquer idade'}.`,
    `Experiência: ${q.classificacao_experiencia ?? 'não informada'}. Reserva veterinária: ${q.reserva_custos_vet ?? '—'}.`,
    `Motivo declarado: ${q.motivo_adocao ?? 'não informado'}.`,
    `Palavras-chave: ${tags.join(', ') || '—'}.`,
  ];
  return linhas.join('\n');
}

// ---------------------------------------------------- FLUXO 2: ANÁLISE DA DUPLA
// Score determinístico do encaixe entre adotante e o pet escolhido + parecer.
export function analisarAdocaoDeterministica(q = {}, pet = {}, tags = null) {
  const palavras = tags ?? gerarPalavrasChave(q);
  const porte = norm(pet.porte);
  const especie = norm(pet.especie);
  const temperamento = norm(pet.temperamento);
  const petAtivo = inclui(temperamento, 'ativ', 'energ', 'brincalh', 'agitad');

  let score = 60;
  const pros = [];
  const contras = [];

  if (palavras.includes('quer-gato') && especie.includes('gato')) { score += 8; pros.push('Espécie desejada (gato) confere.'); }
  else if (palavras.includes('quer-cao') && (especie.includes('cã') || especie.includes('cao'))) { score += 8; pros.push('Espécie desejada (cão) confere.'); }
  else if (palavras.includes('quer-gato') || palavras.includes('quer-cao')) { score -= 6; contras.push('Espécie do pet difere da preferência declarada.'); }

  if (palavras.includes('apartamento') && porte.includes('grande')) {
    if (petAtivo || palavras.includes('energia-alta')) { score -= 22; contras.push('Apartamento com cão de porte grande e muita energia — combinação exigente.'); }
    else { score -= 8; contras.push('Porte grande em apartamento pede atenção com espaço e exercício.'); }
  }
  if (palavras.includes('quintal-grande') && porte.includes('grande')) { score += 10; pros.push('Quintal grande acomoda bem o porte grande.'); }
  const portePref = porte.includes('médio') || porte.includes('medio') ? 'medio' : porte;
  if (palavras.includes(`porte-${portePref}`)) { score += 8; pros.push('Porte do pet bate com a preferência.'); }

  if (petAtivo && (palavras.includes('energia-alta') || palavras.includes('passeios-intensos') || palavras.includes('passeios-moderados'))) {
    score += 12; pros.push('Pet ativo com adotante disposto a gastar energia.');
  } else if (petAtivo && (palavras.includes('sem-passeios') || palavras.includes('energia-baixa') || palavras.includes('passa-o-dia-fora'))) {
    score -= 14; contras.push('Pet ativo com rotina de pouco tempo/passeio — risco de ansiedade.');
  }

  // Gato em apartamento sem tela. O questionário já distinguia 'com-tela' de
  // 'sem-tela', mas a análise ignorava o dado — e é justamente o ponto de
  // atenção mais comum na adoção de gatos, pelo risco de queda. Não
  // desqualifica a adoção: a prática das ONGs é aceitar mediante compromisso de
  // instalar a tela antes da entrega, e é isso que o parecer passa a registrar.
  if (especie.includes('gato') && palavras.includes('sem-tela')) {
    score -= 16;
    contras.push('Apartamento sem tela de proteção com gato: há risco de queda. A adoção continua viável, porém condicionada à instalação das telas antes da entrega — registre o compromisso do adotante por escrito.');
  } else if (especie.includes('gato') && palavras.includes('com-tela')) {
    score += 6;
    pros.push('Apartamento já telado, condição adequada para gato.');
  }

  // Alergia a pelos declarada na residência. Também era coletada e ignorada.
  if (palavras.includes('alergia-pelos')) {
    score -= 18;
    contras.push('Há relato de alergia a pelos na residência. Confirme se houve orientação médica e se o adotante está ciente das medidas necessárias: limpeza frequente, restrição de acesso ao quarto e acompanhamento do quadro.');
    if (especie.includes('gato') && palavras.includes('sem-tela')) {
      score -= 5;
      contras.push('Alergia a pelos somada a apartamento sem tela: são duas condições a resolver antes da entrega. Convém registrar ambas no termo de adoção.');
    }
  }

  if (palavras.includes('tem-criancas') && inclui(temperamento, 'dócil', 'docil', 'calm', 'crianç', 'crianc')) { score += 6; pros.push('Temperamento adequado para casa com crianças.'); }
  else if (palavras.includes('tem-criancas') && petAtivo) {
    score -= 8;
    contras.push('Casa com crianças e pet de temperamento agitado: recomenda-se apresentação supervisionada antes da entrega definitiva.');
  }
  if (palavras.includes('experiente')) { score += 5; pros.push('Adotante experiente.'); }
  else if (palavras.includes('iniciante') && petAtivo) { score -= 5; contras.push('Adotante iniciante com pet mais exigente.'); }
  if (palavras.includes('tem-reserva-vet')) { score += 4; pros.push('Possui reserva para custos veterinários.'); }
  else { contras.push('Não declarou reserva financeira para o veterinário.'); }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const veredito = score >= 75 ? 'Forte compatibilidade' : score >= 55 ? 'Compatibilidade razoável, com pontos de atenção' : 'Baixa compatibilidade — avalie com cuidado';
  const relatorio = [
    `**Score da dupla: ${score}/100 — ${veredito}.**`,
    '',
    `**Pet:** ${pet.nome ?? '—'} (${pet.especie ?? '—'}, porte ${pet.porte ?? '—'}, ${pet.idade ?? '—'}).`,
    '',
    pros.length ? `**A favor:**\n- ${pros.join('\n- ')}` : '**A favor:** —',
    '',
    contras.length ? `**Atenção:**\n- ${contras.join('\n- ')}` : '**Atenção:** nenhum ponto crítico.',
    '',
    '_Análise automática determinística. Para o parecer com IA, configure o fluxo do n8n._',
  ].join('\n');

  return { relatorio, score };
}

// -------------------------------------------------------- PONTE COM O n8n
async function chamarN8n(url, payload) {
  if (!url) return { ok: false, motivo: 'webhook não configurado' };
  try {
    const resp = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(120000),
    });
    if (!resp.ok) return { ok: false, motivo: `n8n HTTP ${resp.status}` };
    const ct = resp.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await resp.json() : { relatorio: await resp.text() };
    return { ok: true, data };
  } catch (e) {
    return { ok: false, motivo: e.name === 'TimeoutError' ? 'tempo limite do n8n' : e.message };
  }
}

/**
 * FLUXO 1 — perfil → { palavras_chave, relatorio }.
 * Tenta N8N_VITRINE_WEBHOOK_URL; senão, determinístico.
 */
export async function analisarPerfil(tutor, questionario) {
  const n8n = await chamarN8n(process.env.N8N_VITRINE_WEBHOOK_URL, { tutor, respostas: questionario });
  if (n8n.ok) {
    const d = n8n.data;
    const palavras = Array.isArray(d.palavras_chave) ? d.palavras_chave : gerarPalavrasChave(questionario);
    return { via: 'n8n', palavras_chave: palavras, relatorio: d.relatorio ?? d.report ?? relatorioAdotante(questionario, palavras) };
  }
  const palavras = gerarPalavrasChave(questionario);
  return { via: 'fallback', motivo: n8n.motivo, palavras_chave: palavras, relatorio: relatorioAdotante(questionario, palavras) };
}

/**
 * FLUXO 2 — (relatório do adotante + pet) → { relatorio, score, status }.
 * Tenta N8N_ADOCAO_WEBHOOK_URL; senão, determinístico.
 */
export async function analisarAdocao(relatorioAdotanteTexto, pet, questionario) {
  const n8n = await chamarN8n(process.env.N8N_ADOCAO_WEBHOOK_URL, {
    relatorio_adotante: relatorioAdotanteTexto, animal: pet, respostas: questionario,
  });
  if (n8n.ok) {
    const d = n8n.data;
    const score = Number.isFinite(d.score) ? d.score : (Number.isFinite(d.nota) ? d.nota : null);
    return { via: 'n8n', relatorio: d.relatorio ?? d.report ?? null, score, status: 'pronto' };
  }
  const det = analisarAdocaoDeterministica(questionario, pet);
  return { via: 'fallback', motivo: n8n.motivo, relatorio: det.relatorio, score: det.score, status: 'pronto' };
}
