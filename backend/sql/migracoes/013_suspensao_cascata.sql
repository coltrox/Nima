-- 013: marca quem foi suspenso junto com a ONG (cascata), para a reativação
-- devolver só essas pessoas — sem ressuscitar quem a própria ONG suspendeu.
alter table public.profiles
  add column if not exists suspenso_com_ong boolean not null default false;
