-- 018: a Patinha passa a ter DONO PESSOA, e eventos entram no lugar da doação.
--
-- Três mudanças de modelo, decididas em 2026-07-23.
--
-- ------------------------------------------------------------------
-- 1. A TAG SAI DA POSSE DA ONG
--
-- Até aqui `tags.ong_id` era o único dono possível. Agora a tag pode passar
-- para uma pessoa: a ONG entrega em mãos, o tutor digita o código no app e a
-- Patinha vira dele. O mesmo acontece sozinho numa adoção — se o pet adotado
-- já tinha tag, ela acompanha o animal.
--
-- DECISÃO: `ong_id` NÃO é zerado na transferência. Ele deixa de significar
-- "dono" e passa a significar "quem emitiu". Três motivos:
--   · `unique (ong_id, codigo)` e `unique (ong_id, numero)` dependem dele —
--     zerar quebraria a numeração 1..N de todo mundo;
--   · a URL impressa na tag física é /tag/<slug-da-ong>/<codigo>. A tag é um
--     objeto que já está no mundo, gravado; o link não pode parar de resolver;
--   · a ONG precisa continuar vendo o que emitiu.
-- Quem responde "de quem é esta Patinha hoje" é `tutor_id`.
--
-- POR QUE EXISTE `reservado_para`
-- Os códigos são sequenciais (NIMA-0001, NIMA-0002…). Se bastasse digitar o
-- código para virar dono, qualquer pessoa adivinharia a Patinha de qualquer
-- outra em segundos. Então o resgate exige DUAS provas ao mesmo tempo:
--   · a ONG reservou aquela tag para aquele tutor  → intenção de quem entrega
--   · o tutor sabe o código                        → posse do objeto físico
--
-- ------------------------------------------------------------------
-- 2. EVENTOS
--
-- Feira de adoção, mutirão de castração, campanha na praça: coisa pontual,
-- com data e local. NÃO substitui `vagas_voluntariado`, que é trabalho
-- contínuo — as duas convivem. Depois do evento a ONG marca quem apareceu, e
-- a presença confirmada libera o resgate de uma Patinha.
--
-- ------------------------------------------------------------------
-- 3. 'doacao' SAI, 'evento' ENTRA
--
-- A doação era a origem que ninguém conseguia verificar: o PIX é da ONG e
-- acontece fora do app. Presença em evento é verificável — a ONG marca.
-- `pedidos_patinha` está vazia, então a troca é limpa, sem migrar dados.

begin;

-- ==================================================================
-- 1. POSSE DA PATINHA
-- ==================================================================

alter table public.tags
  add column if not exists tutor_id       uuid references public.profiles (id) on delete set null,
  add column if not exists reservado_para uuid references public.profiles (id) on delete set null,
  add column if not exists recebida_em    timestamptz;

comment on column public.tags.ong_id is
  'ONG que EMITIU a tag. Nunca muda: sustenta unique(ong_id,codigo), a numeracao e a URL publica /tag/<slug>/<codigo>.';
comment on column public.tags.tutor_id is
  'Dono atual quando a Patinha saiu do estoque da ONG. Nulo = ainda com a ONG.';
comment on column public.tags.reservado_para is
  'Tutor autorizado a resgatar esta tag. Sem reserva o resgate e recusado: os codigos sao sequenciais e seriam adivinhaveis.';

-- Uma tag já entregue não fica reservada para ninguém: a reserva é consumida
-- no resgate. Sem isto, uma tag poderia mostrar dois candidatos a dono.
alter table public.tags drop constraint if exists tags_reserva_consumida;
alter table public.tags add constraint tags_reserva_consumida
  check (tutor_id is null or reservado_para is null);

create index if not exists tags_tutor_idx     on public.tags (tutor_id)       where tutor_id is not null;
create index if not exists tags_reservada_idx on public.tags (reservado_para) where reservado_para is not null;

-- Prefixo do código, escolhido pela ONG/dev. Antes era 'NIMA' fixo no código.
alter table public.profiles
  add column if not exists prefixo_tag text not null default 'NIMA';

comment on column public.profiles.prefixo_tag is
  'Prefixo dos codigos de Patinha desta ONG (ex.: NIMA-0001, PATAS-0001). A unicidade e por ONG desde a 015.';

-- ==================================================================
-- 2. EVENTOS
-- ==================================================================

create table if not exists public.eventos (
  id     uuid primary key default gen_random_uuid(),
  ong_id uuid not null references public.profiles (id) on delete cascade,

  titulo    text not null,
  descricao text,
  local     text not null,
  endereco  text,

  -- `data_fim` é opcional: a maioria dos eventos é de um dia só.
  data_inicio timestamptz not null,
  data_fim    timestamptz,

  -- Nulo = sem limite de voluntários.
  vagas integer check (vagas is null or vagas > 0),

  -- Encerrado ou cancelado sai da lista do app sem perder o histórico.
  ativo boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists eventos_ong_idx  on public.eventos (ong_id, data_inicio desc);
create index if not exists eventos_data_idx on public.eventos (data_inicio) where ativo;

alter table public.eventos enable row level security;

drop trigger if exists eventos_set_updated_at on public.eventos;
create trigger eventos_set_updated_at
  before update on public.eventos
  for each row execute function public.set_updated_at();

create table if not exists public.participacoes_evento (
  id         uuid not null primary key default gen_random_uuid(),
  evento_id  uuid not null references public.eventos  (id) on delete cascade,
  usuario_id uuid not null references public.profiles (id) on delete cascade,

  mensagem text,
  status   text not null default 'pendente'
    check (status in ('pendente', 'aceito', 'recusado')),

  -- Marcado pela ONG DEPOIS do evento. É isto que libera a Patinha —
  -- candidatar-se não basta, tem que ter aparecido.
  presente    boolean not null default false,
  presenca_em timestamptz,

  created_at timestamptz not null default now(),

  -- Uma candidatura por pessoa por evento.
  unique (evento_id, usuario_id)
);

create index if not exists participacoes_evento_idx  on public.participacoes_evento (evento_id, status);
create index if not exists participacoes_usuario_idx on public.participacoes_evento (usuario_id);

alter table public.participacoes_evento enable row level security;

-- ==================================================================
-- 3. ORIGEM 'evento' EM pedidos_patinha
-- ==================================================================

-- De onde veio o direito: liga o pedido à presença que o justifica, para a
-- ONG conferir sem procurar e para o backend recusar quem não esteve lá.
alter table public.pedidos_patinha
  add column if not exists evento_id uuid references public.eventos (id) on delete set null;

alter table public.pedidos_patinha drop constraint if exists pedidos_patinha_origem_check;
alter table public.pedidos_patinha add constraint pedidos_patinha_origem_check
  check (origem in ('compra', 'evento', 'voluntariado'));

-- Um pedido por evento por pessoa. Sem isto, quem foi a uma feira pediria uma
-- Patinha por dia até a ONG perceber. O recusado não conta: o tutor pode
-- corrigir os dados e pedir de novo.
create unique index if not exists pedidos_patinha_evento_unico
  on public.pedidos_patinha (tutor_id, evento_id)
  where evento_id is not null and status <> 'recusado';

commit;
