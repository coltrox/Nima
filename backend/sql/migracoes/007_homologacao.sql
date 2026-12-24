-- 007_homologacao.sql
-- Homologação de ONGs pelo desenvolvedor (auth por role).
-- A ONG se cadastra sozinha (status 'pendente') e só loga após o dev aprovar.

-- ONG pode se identificar só por CNPJ (protetor autônomo usa CPF).
-- Por isso o CPF deixa de ser obrigatório (segue unique quando preenchido).
alter table public.profiles alter column cpf drop not null;

alter table public.profiles
  add column if not exists homologacao_status text
    check (homologacao_status in ('pendente', 'aprovada', 'rejeitada')),
  add column if not exists homologacao_motivo text,
  add column if not exists descricao text,
  add column if not exists homologado_em timestamptz,
  add column if not exists homologado_por uuid references public.profiles (id);

-- ONGs já existentes (ex.: conta demo) continuam funcionando: viram 'aprovada'.
update public.profiles
   set homologacao_status = 'aprovada'
 where cargo = 'ong'
   and homologacao_status is null;

-- Acelera a fila de homologação (dev filtra por cargo + status).
create index if not exists idx_profiles_homologacao
  on public.profiles (cargo, homologacao_status);
