-- 010: registro de Patinhas (Smart Tags) como entidade própria.
-- Uma tag pertence a uma ONG e pode estar livre (animal_id null) ou vinculada a um pet.
create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  ong_id uuid not null references public.profiles(id) on delete cascade,
  animal_id bigint references public.animais(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_tags_ong on public.tags (ong_id);
create index if not exists idx_tags_animal on public.tags (animal_id);
