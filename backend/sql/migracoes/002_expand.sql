-- Nima — migração 002: expandir profiles e adicionar o parecer da IA (n8n)
-- Rode no Supabase (SQL Editor) OU deixe o processo automatizado aplicar.
-- Aditiva e idempotente (add column if not exists) — não altera o que já existe.

-- 1. profiles: dados de contato e campos específicos de ONG (RF01/RF02)
alter table public.profiles add column if not exists email     text;
alter table public.profiles add column if not exists telefone  text;
alter table public.profiles add column if not exists cnpj      text;
alter table public.profiles add column if not exists endereco  text;
alter table public.profiles add column if not exists latitude  double precision;
alter table public.profiles add column if not exists longitude double precision;

-- Unicidade apenas quando o campo está preenchido
create unique index if not exists profiles_email_key on public.profiles (email) where email is not null;
create unique index if not exists profiles_cnpj_key  on public.profiles (cnpj)  where cnpj  is not null;

-- Backfill do email a partir do Supabase Auth (para os perfis já existentes)
update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id and p.email is null;

-- 2. questionarios: resultado da análise semântica da IA via n8n (RF05/RF09)
alter table public.questionarios add column if not exists relatorio_ia   text;                              -- parecer em markdown
alter table public.questionarios add column if not exists score_ia       integer;                           -- Nota Final X/100
alter table public.questionarios add column if not exists status_analise text not null default 'pendente';  -- pendente|processando|concluido|erro
alter table public.questionarios add column if not exists analisado_em   timestamptz;

-- Restringe os valores válidos de status_analise
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'questionarios_status_analise_check') then
    alter table public.questionarios
      add constraint questionarios_status_analise_check
      check (status_analise in ('pendente','processando','concluido','erro'));
  end if;
end $$;
