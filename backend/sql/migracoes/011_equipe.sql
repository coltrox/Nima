-- 011: equipe. Separa PESSOA de ORGANIZAÇÃO.
-- Membro de uma ONG aponta para o perfil da ONG dona; o dono fica com ong_id NULL (ele É a ONG).
alter table public.profiles
  add column if not exists ong_id uuid references public.profiles(id) on delete cascade;

create index if not exists idx_profiles_ong on public.profiles (ong_id);
