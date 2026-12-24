-- 015: o app do tutor ganha vida própria.
--
-- Três mudanças independentes, todas exigidas por pedidos que não cabiam no
-- schema atual:
--
--  1. TUTOR DONO DE PET. `animais.ong_id` era NOT NULL — um pet só podia
--     pertencer a uma ONG. O tutor agora registra o próprio animal, então
--     ong_id vira opcional e entra `tutor_id`. Um pet tem EXATAMENTE um dono
--     (ONG ou tutor), garantido por CHECK.
--
--  2. GUIAS EDITÁVEIS. A tela Guia do app era texto fixo no código. Vira
--     conteúdo cadastrado pelo dev, agrupado por categoria.
--
--  3. PATINHAS POR ONG. `tags.codigo` era único GLOBAL, o que forçava
--     numeração corrida entre todas as ONGs (NIMA-0001, 0002, … no total).
--     Com o código da ONG na URL (/tag/<slug>/NIMA-0001) cada ONG tem a
--     própria sequência 1..N, então a unicidade passa a ser por (ong_id, codigo)
--     e entra `numero` para o dev poder ajustar a quantidade mantendo a ordem.

begin;

-- ---------------------------------------------------------------- 1. TUTOR
alter table public.animais
  add column if not exists tutor_id uuid references public.profiles (id) on delete cascade;

alter table public.animais alter column ong_id drop not null;

-- Exatamente um dono: ou a ONG, ou o tutor. Nunca os dois, nunca nenhum.
alter table public.animais drop constraint if exists animais_dono_unico;
alter table public.animais add constraint animais_dono_unico
  check ((ong_id is not null and tutor_id is null)
      or (ong_id is null and tutor_id is not null));

create index if not exists animais_tutor_id_idx on public.animais (tutor_id);

-- ---------------------------------------------------------------- 2. GUIAS
create table if not exists public.guias (
  id uuid primary key default gen_random_uuid(),
  categoria text not null,
  titulo text not null,
  resumo text,
  conteudo text not null,
  icone text,
  -- 'rapido' aparece na faixa de leitura curta da tela Guia; 'completo' na
  -- listagem por categoria. Sem enum rígido: o dev pode inventar seções depois.
  tipo text not null default 'completo' check (tipo in ('rapido', 'completo')),
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists guias_categoria_idx on public.guias (categoria, ordem);
alter table public.guias enable row level security;

drop trigger if exists guias_set_updated_at on public.guias;
create trigger guias_set_updated_at
  before update on public.guias
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- 3. PATINHAS
-- Slug da ONG: entra na URL da Patinha (/tag/<slug>/<codigo>).
alter table public.profiles add column if not exists slug text;

-- Backfill: primeiras 12 letras do nome + 5 caracteres do id, o que garante
-- unicidade sem depender de extensão de random.
update public.profiles
   set slug = 'ong-' || left(regexp_replace(lower(coalesce(nome, 'ong')), '[^a-z0-9]+', '', 'g'), 12)
              || '-' || left(replace(id::text, '-', ''), 5)
 where cargo = 'ong' and slug is null;

create unique index if not exists profiles_slug_key on public.profiles (slug) where slug is not null;

-- Numeração POR ONG (1..N). O dev ajusta a quantidade e a sequência continua
-- fechada: setar 8 numa ONG com 10 remove as de número 9 e 10.
alter table public.tags add column if not exists numero integer;

with ordenadas as (
  select id, row_number() over (partition by ong_id order by created_at, codigo) as n
    from public.tags
)
update public.tags t set numero = o.n from ordenadas o
 where t.id = o.id and t.numero is null;

-- A unicidade do código deixa de ser global e passa a ser por ONG: duas ONGs
-- podem ter NIMA-0001 porque a URL carrega o slug de cada uma.
alter table public.tags drop constraint if exists tags_codigo_key;
create unique index if not exists tags_ong_codigo_key on public.tags (ong_id, codigo);
create unique index if not exists tags_ong_numero_key on public.tags (ong_id, numero);

-- Mesmo motivo em animais.smart_tag_id: com códigos repetidos entre ONGs, a
-- unicidade global passaria a rejeitar vínculo legítimo. A fonte da verdade do
-- vínculo é a tabela `tags`, que já tem unique (ong_id, codigo).
alter table public.animais drop constraint if exists animais_smart_tag_id_key;

commit;
