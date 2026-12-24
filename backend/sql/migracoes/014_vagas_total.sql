-- 014: quantidade de pessoas por vaga de voluntariado.
-- null = sem limite (a ONG aceita quantos quiser); preenchimento = inscrições 'aceito'.
alter table public.vagas_voluntariado
  add column if not exists total_vagas integer;

alter table public.vagas_voluntariado
  drop constraint if exists vagas_total_positivo;
alter table public.vagas_voluntariado
  add constraint vagas_total_positivo check (total_vagas is null or total_vagas > 0);

create index if not exists inscricoes_status_idx
  on public.inscricoes_voluntariado (vaga_id, status);
