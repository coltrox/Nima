-- 021: Match sob demanda, salvo por tutor+pet.
--
-- O tutor NÃO vê a porcentagem na vitrine. Na ficha do pet ele clica em
-- "Ver match": o backend roda o Fluxo 2 (adotante × ESTE pet) e guarda aqui o
-- score + parecer. Fica salvo pra ele e é REUSADO quando ele solicita adoção —
-- assim a ONG vê exatamente a mesma nota. Ver src/servicos/matchIA.js.
create table if not exists public.matches (
  id            bigint generated always as identity primary key,
  tutor_id      uuid   not null references public.profiles(id) on delete cascade,
  animal_id     bigint not null references public.animais(id)  on delete cascade,
  score         int    not null check (score >= 0 and score <= 100),
  relatorio     text,
  via           text,               -- 'n8n' | 'fallback' (origem do parecer)
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (tutor_id, animal_id)       -- um match por dupla; "Ver match" faz upsert
);

create index if not exists idx_matches_tutor  on public.matches(tutor_id);
create index if not exists idx_matches_animal on public.matches(animal_id);
