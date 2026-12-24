-- 019: favoritos do tutor no banco.
--
-- Antes os favoritos moravam só no AsyncStorage do aparelho — trocar de celular
-- perdia a lista. Agora ficam por conta, no servidor, e acompanham o login.
--
-- Favoritar é uma intenção PRIVADA: não gera solicitação nem avisa a ONG. Por
-- isso a tabela é mínima — só quem favoritou e qual pet.

begin;

create table if not exists public.favoritos (
  id         uuid   primary key default gen_random_uuid(),
  tutor_id   uuid   not null references public.profiles (id) on delete cascade,
  -- animais.id é bigint (não uuid). Se o pet some, o favorito vai junto.
  animal_id  bigint not null references public.animais (id) on delete cascade,
  created_at timestamptz not null default now(),

  -- Um pet favoritado uma vez só por pessoa. É a trava que deixa o "favoritar"
  -- ser idempotente: um toque duplo não cria duas linhas.
  unique (tutor_id, animal_id)
);

create index if not exists favoritos_tutor_idx on public.favoritos (tutor_id, created_at desc);

alter table public.favoritos enable row level security;

commit;
