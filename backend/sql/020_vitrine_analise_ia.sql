-- 020: Vitrine Inteligente + Análise de Adoção (dois fluxos de IA).
--
-- Guarda o que os dois fluxos produzem. Os fluxos rodam via n8n quando a
-- N8N_*_WEBHOOK_URL estiver configurada; sem ela, o backend usa um fallback
-- determinístico. As colunas são as mesmas nos dois caminhos.
--
-- Ver docs/superpowers/specs/2026-07-23-n8n-vitrine-adocao-design.md

begin;

-- FLUXO 1 — palavras-chave do tutor, extraídas das respostas do questionário.
-- Alimentam o ranking do feed junto com a proximidade geográfica. A lat/long
-- do tutor (o "de onde" do raio) já existe em profiles desde a 002.
alter table public.profiles
  add column if not exists palavras_chave jsonb not null default '[]'::jsonb;

comment on column public.profiles.palavras_chave is
  'Tags do perfil geradas do questionario (Fluxo 1): energia-alta, apartamento, etc. Usadas no ranking do feed.';

-- FLUXO 2 — parecer da dupla (adotante × pet escolhido) para a ONG decidir.
-- Fica na solicitação, não no questionário, porque é específico daquele pet.
alter table public.solicitacoes_adocao
  add column if not exists relatorio_ia   text,
  add column if not exists score_ia       integer check (score_ia is null or (score_ia between 0 and 100)),
  add column if not exists analise_status text not null default 'pendente'
    check (analise_status in ('pendente', 'pronto', 'indisponivel'));

comment on column public.solicitacoes_adocao.analise_status is
  'pendente = ainda nao analisada; pronto = tem parecer; indisponivel = analise falhou (LLM fora, etc).';

commit;
