-- 012: permissões por membro da equipe + log de atividades da ONG.

-- Permissões da pessoa dentro da organização. '{}' = só leitura.
-- Chaves: animais, candidaturas, patinhas, vaquinhas, vagas.
-- A conta principal (ong_id null) ignora este campo: manda em tudo.
alter table public.profiles
  add column if not exists permissoes jsonb not null default '{}'::jsonb;

-- Linha do tempo da organização. Só a conta principal lê (checado na API).
create table if not exists public.atividades (
  id         uuid primary key default gen_random_uuid(),
  ong_id     uuid not null references public.profiles(id) on delete cascade,
  -- set null (não cascade): remover a pessoa não apaga a história dela.
  ator_id    uuid references public.profiles(id) on delete set null,
  -- snapshot do nome: sobrevive à exclusão do perfil, mantém o log legível.
  ator_nome  text not null,
  acao       text not null,
  alvo_tipo  text,
  -- text porque os alvos têm tipos diferentes (animais.id bigint, tags.id uuid).
  alvo_id    text,
  descricao  text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_atividades_ong
  on public.atividades (ong_id, created_at desc);

alter table public.atividades enable row level security;
