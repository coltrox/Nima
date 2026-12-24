-- 008: flag de conta ativa (suspensão global pelo dev), independente da homologação.
alter table public.profiles
  add column if not exists ativo boolean not null default true;

create index if not exists idx_profiles_cargo_ativo on public.profiles (cargo, ativo);
