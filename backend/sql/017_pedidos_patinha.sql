-- 017: pedidos de Patinha.
--
-- Antes, "como conseguir uma Patinha" era só texto no app: o tutor tinha que
-- falar com a ONG por fora e nada ficava registrado. Agora o pedido existe
-- como dado, com origem, status e rastro de quem despachou.
--
-- TRÊS ORIGENS, e elas NÃO se verificam do mesmo jeito:
--
--   voluntariado → VERIFICÁVEL. O backend confere se o tutor tem inscrição
--                  'aceito' numa vaga da ONG. Se não tiver, recusa na hora.
--   doacao       → NÃO verificável. O PIX é da própria ONG e acontece fora do
--                  app; não há webhook nem comprovante no banco. Quem confirma
--                  é a ONG, olhando o extrato dela.
--   compra       → NÃO passa por ONG. É venda da Nima, atendida pelo dev, e
--                  precisa de endereço de entrega.
--
-- Por isso `ong_id` é opcional: pedido de compra não tem ONG.

begin;

create table if not exists public.pedidos_patinha (
  id uuid primary key default gen_random_uuid(),

  tutor_id uuid not null references public.profiles (id) on delete cascade,
  -- Nulo em pedidos de compra (atendidos pela Nima, não por uma ONG).
  ong_id   uuid references public.profiles (id) on delete cascade,

  origem text not null check (origem in ('compra', 'doacao', 'voluntariado')),
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovado', 'enviado', 'entregue', 'recusado')),

  -- Para qual pet é. Opcional: dá para pedir antes de cadastrar o animal.
  animal_id bigint references public.animais (id) on delete set null,
  -- Preenchido quando o pedido é atendido: qual Patinha do estoque saiu.
  tag_id    uuid   references public.tags (id)    on delete set null,

  -- Recado do tutor (ex.: "doei R$ 50 na campanha da ração dia 12").
  observacao text,
  -- Resposta de quem atendeu: motivo da recusa, código de rastreio, etc.
  resposta   text,

  -- Entrega. Só faz sentido em 'compra', mas fica aberto para a ONG que
  -- queira enviar pelo correio em vez de entregar em mãos.
  entrega_nome   text,
  entrega_cep    text,
  entrega_linha1 text,
  entrega_linha2 text,
  entrega_cidade text,
  entrega_uf     text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pedidos_patinha_tutor_idx on public.pedidos_patinha (tutor_id, created_at desc);
create index if not exists pedidos_patinha_ong_idx   on public.pedidos_patinha (ong_id, status);

-- Um pedido ABERTO por vez em cada destino. Sem isto, um toque duplo no botão
-- viraria dois pedidos e a ONG despacharia duas tags para a mesma pessoa.
-- `coalesce` porque ong_id é nulo em compra e NULL nunca é igual a NULL.
create unique index if not exists pedidos_patinha_aberto_unico
  on public.pedidos_patinha (tutor_id, coalesce(ong_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status in ('pendente', 'aprovado', 'enviado');

alter table public.pedidos_patinha enable row level security;

drop trigger if exists pedidos_patinha_set_updated_at on public.pedidos_patinha;
create trigger pedidos_patinha_set_updated_at
  before update on public.pedidos_patinha
  for each row execute function public.set_updated_at();

commit;
