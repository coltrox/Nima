-- ============================================================
-- NIMA — SCHEMA COMPLETO (migrations 001..021 concatenadas)
-- Cole TUDO no SQL Editor do projeto Supabase NOVO e clique Run.
-- Gera a estrutura inteira. Dados demo (pets/ONGs) NAO entram aqui —
-- sao criados pelo app ou pelo seed.js, se voce quiser.
-- ============================================================

-- ------------------------------------------------------------
-- 001_init.sql
-- ------------------------------------------------------------
-- Nima — schema inicial no Postgres do Supabase
-- Rode este script uma vez em: Supabase Dashboard > SQL Editor > New query
--
-- Autenticação (login/senha/JWT) fica por conta do Supabase Auth (schema auth.*).
-- As tabelas abaixo guardam apenas os dados de negócio descritos na documentação do Nima.
--
-- RLS fica habilitada sem policies: o back-end acessa com a secret key (service role),
-- que ignora RLS por padrão. Isso bloqueia qualquer acesso direto via chave pública/anon.

-- 1. Perfis (RF01/RF02) — dados complementares ao auth.users
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    nome text not null,
    cpf text not null unique,
    cargo text not null default 'usuario' check (cargo in ('usuario', 'ong', 'desenvolvedor')),
    created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 2. Animais (RF11/RF12/RF13)
create table if not exists public.animais (
    id bigint generated always as identity primary key,
    nome varchar(100) not null,
    especie text not null check (especie in ('Cão', 'Gato')),
    raca varchar(100) not null,
    porte text not null check (porte in ('Pequeno', 'Médio', 'Grande')),
    idade varchar(50) not null,
    temperamento text not null,
    fotos jsonb not null default '[]'::jsonb,
    prontuario_vacinas jsonb not null default '[]'::jsonb,
    status_posse text not null default 'Disponível'
        check (status_posse in ('Disponível', 'Em Triagem', 'Adotado', 'Desaparecido')),
    smart_tag_id text unique,
    ong_id uuid not null references public.profiles (id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists animais_ong_id_idx on public.animais (ong_id);

alter table public.animais enable row level security;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists set_updated_at on public.animais;
create trigger set_updated_at
    before update on public.animais
    for each row
    execute function public.set_updated_at();

-- 3. Questionário de estilo de vida (RF04) — um por tutor
create table if not exists public.questionarios (
    id uuid primary key default gen_random_uuid(),
    tutor_id uuid not null unique references public.profiles (id) on delete cascade,
    tempo_sozinho text not null,
    nivel_energia text not null,
    frequencia_passeios text not null,
    principal_responsavel text not null,
    tipo_residencia text not null,
    ambiente_seguro_fugas text not null,
    acesso_interior_casa text not null,
    existem_criancas text not null,
    faixa_etaria_criancas text not null default 'Não se aplica',
    outros_animais text not null,
    preferencia_especie text not null,
    porte_preferido text not null,
    idade_preferida text not null,
    alergia_pelos text not null,
    reserva_custos_vet text not null,
    planejamento_viagens text not null,
    ja_teve_animais text not null,
    classificacao_experiencia text not null,
    motivo_adocao text not null,
    ciente_responsabilidade text not null
);

alter table public.questionarios enable row level security;


-- ------------------------------------------------------------
-- 002_expand.sql
-- ------------------------------------------------------------
-- Nima — migração 002: expandir profiles e adicionar o parecer da IA (n8n)
-- Rode no Supabase (SQL Editor) OU deixe o processo automatizado aplicar.
-- Aditiva e idempotente (add column if not exists) — não altera o que já existe.

-- 1. profiles: dados de contato e campos específicos de ONG (RF01/RF02)
alter table public.profiles add column if not exists email     text;
alter table public.profiles add column if not exists telefone  text;
alter table public.profiles add column if not exists cnpj      text;
alter table public.profiles add column if not exists endereco  text;
alter table public.profiles add column if not exists latitude  double precision;
alter table public.profiles add column if not exists longitude double precision;

-- Unicidade apenas quando o campo está preenchido
create unique index if not exists profiles_email_key on public.profiles (email) where email is not null;
create unique index if not exists profiles_cnpj_key  on public.profiles (cnpj)  where cnpj  is not null;

-- Backfill do email a partir do Supabase Auth (para os perfis já existentes)
update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id and p.email is null;

-- 2. questionarios: resultado da análise semântica da IA via n8n (RF05/RF09)
alter table public.questionarios add column if not exists relatorio_ia   text;                              -- parecer em markdown
alter table public.questionarios add column if not exists score_ia       integer;                           -- Nota Final X/100
alter table public.questionarios add column if not exists status_analise text not null default 'pendente';  -- pendente|processando|concluido|erro
alter table public.questionarios add column if not exists analisado_em   timestamptz;

-- Restringe os valores válidos de status_analise
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'questionarios_status_analise_check') then
    alter table public.questionarios
      add constraint questionarios_status_analise_check
      check (status_analise in ('pendente','processando','concluido','erro'));
  end if;
end $$;


-- ------------------------------------------------------------
-- 003_reset_code.sql
-- ------------------------------------------------------------
-- Nima — migração 003: código próprio de recuperação de senha (OTP de 6 dígitos)
-- A senha continua no Supabase Auth; estas colunas guardam só o código temporário.

alter table public.profiles add column if not exists reset_code        text;
alter table public.profiles add column if not exists reset_code_expira timestamptz;


-- ------------------------------------------------------------
-- 004_solicitacoes.sql
-- ------------------------------------------------------------
-- Nima — migração 004: solicitações de adoção (RF07/RF08/RF10)
-- O dossiê do candidato (questionário + parecer da IA) é vinculado via tutor_id.

create table if not exists public.solicitacoes_adocao (
    id uuid primary key default gen_random_uuid(),
    tutor_id uuid not null references public.profiles (id) on delete cascade,
    animal_id bigint not null references public.animais (id) on delete cascade,
    status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
    mensagem text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (tutor_id, animal_id)  -- um pedido por tutor/animal
);

create index if not exists solicitacoes_animal_idx on public.solicitacoes_adocao (animal_id);
create index if not exists solicitacoes_tutor_idx  on public.solicitacoes_adocao (tutor_id);
create index if not exists solicitacoes_status_idx on public.solicitacoes_adocao (status);

alter table public.solicitacoes_adocao enable row level security;

-- Reaproveita a função set_updated_at() criada na migração 001
drop trigger if exists set_updated_at on public.solicitacoes_adocao;
create trigger set_updated_at
    before update on public.solicitacoes_adocao
    for each row
    execute function public.set_updated_at();


-- ------------------------------------------------------------
-- 005_engajamento_antiperda.sql
-- ------------------------------------------------------------
-- Nima — migração 005: antiperda (leituras de tag), voluntariado e campos de ONG
-- RF15/RF17/RF18/RF20/RF21/RF22/RF23

-- profiles: PIX e redes sociais (RF21/RF23)
alter table public.profiles add column if not exists pix_key   text;
alter table public.profiles add column if not exists whatsapp  text;
alter table public.profiles add column if not exists instagram text;

-- RF17/RF18: leituras da Smart Tag (geolocalização antiperda)
create table if not exists public.leituras_tag (
    id uuid primary key default gen_random_uuid(),
    animal_id bigint not null references public.animais (id) on delete cascade,
    latitude double precision,
    longitude double precision,
    user_agent text,
    lida_em timestamptz not null default now()
);
create index if not exists leituras_tag_animal_idx on public.leituras_tag (animal_id);
alter table public.leituras_tag enable row level security;

-- RF22: vagas de voluntariado
create table if not exists public.vagas_voluntariado (
    id uuid primary key default gen_random_uuid(),
    ong_id uuid not null references public.profiles (id) on delete cascade,
    titulo text not null,
    descricao text,
    ativa boolean not null default true,
    created_at timestamptz not null default now()
);
create index if not exists vagas_ong_idx on public.vagas_voluntariado (ong_id);
alter table public.vagas_voluntariado enable row level security;

-- RF22: inscrições nas vagas
create table if not exists public.inscricoes_voluntariado (
    id uuid primary key default gen_random_uuid(),
    vaga_id uuid not null references public.vagas_voluntariado (id) on delete cascade,
    usuario_id uuid not null references public.profiles (id) on delete cascade,
    mensagem text,
    status text not null default 'pendente' check (status in ('pendente', 'aceito', 'recusado')),
    created_at timestamptz not null default now(),
    unique (vaga_id, usuario_id)
);
create index if not exists inscricoes_vaga_idx on public.inscricoes_voluntariado (vaga_id);
alter table public.inscricoes_voluntariado enable row level security;


-- ------------------------------------------------------------
-- 006_vaquinhas.sql
-- ------------------------------------------------------------
-- Nima — migração 006: vaquinhas (RF21, modelo correto)
-- O sistema NÃO gera PIX. A ONG cria uma vaquinha e cola o PIX dela própria
-- (copia-e-cola gerado no banco/app dela). O sistema só guarda e divulga.

create table if not exists public.vaquinhas (
    id uuid primary key default gen_random_uuid(),
    ong_id uuid not null references public.profiles (id) on delete cascade,
    titulo text not null,
    descricao text,
    meta numeric(10,2),                 -- objetivo de arrecadação (opcional)
    pix_copia_cola text not null,       -- o PIX da própria ONG (colado por ela)
    pix_chave text,                     -- chave PIX para exibição (opcional)
    ativa boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists vaquinhas_ong_idx on public.vaquinhas (ong_id);
alter table public.vaquinhas enable row level security;

-- Reaproveita a função set_updated_at() da migração 001
drop trigger if exists set_updated_at on public.vaquinhas;
create trigger set_updated_at
    before update on public.vaquinhas
    for each row
    execute function public.set_updated_at();


-- ------------------------------------------------------------
-- 007_homologacao.sql
-- ------------------------------------------------------------
-- 007_homologacao.sql
-- Homologação de ONGs pelo desenvolvedor (auth por role).
-- A ONG se cadastra sozinha (status 'pendente') e só loga após o dev aprovar.

-- ONG pode se identificar só por CNPJ (protetor autônomo usa CPF).
-- Por isso o CPF deixa de ser obrigatório (segue unique quando preenchido).
alter table public.profiles alter column cpf drop not null;

alter table public.profiles
  add column if not exists homologacao_status text
    check (homologacao_status in ('pendente', 'aprovada', 'rejeitada')),
  add column if not exists homologacao_motivo text,
  add column if not exists descricao text,
  add column if not exists homologado_em timestamptz,
  add column if not exists homologado_por uuid references public.profiles (id);

-- ONGs já existentes (ex.: conta demo) continuam funcionando: viram 'aprovada'.
update public.profiles
   set homologacao_status = 'aprovada'
 where cargo = 'ong'
   and homologacao_status is null;

-- Acelera a fila de homologação (dev filtra por cargo + status).
create index if not exists idx_profiles_homologacao
  on public.profiles (cargo, homologacao_status);


-- ------------------------------------------------------------
-- 008_gestao_usuarios.sql
-- ------------------------------------------------------------
-- 008: flag de conta ativa (suspensão global pelo dev), independente da homologação.
alter table public.profiles
  add column if not exists ativo boolean not null default true;

create index if not exists idx_profiles_cargo_ativo on public.profiles (cargo, ativo);


-- ------------------------------------------------------------
-- 009_dono_animal.sql
-- ------------------------------------------------------------
-- 009: contato do dono/tutor do animal (para a ficha pública antiperda).
-- Opcional; quando preenchido, tem prioridade sobre o contato da ONG na ficha.
alter table public.animais
  add column if not exists dono_nome text,
  add column if not exists dono_telefone text,
  add column if not exists dono_whatsapp text;


-- ------------------------------------------------------------
-- 010_tags.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 011_equipe.sql
-- ------------------------------------------------------------
-- 011: equipe. Separa PESSOA de ORGANIZAÇÃO.
-- Membro de uma ONG aponta para o perfil da ONG dona; o dono fica com ong_id NULL (ele É a ONG).
alter table public.profiles
  add column if not exists ong_id uuid references public.profiles(id) on delete cascade;

create index if not exists idx_profiles_ong on public.profiles (ong_id);


-- ------------------------------------------------------------
-- 012_atividades_permissoes.sql
-- ------------------------------------------------------------
-- 012: permissões por membro da equipe + log de atividades da ONG.

-- Permissões da pessoa dentro da organização. '{}' = só leitura.
-- Chaves: animais, candidaturas, patinhas, vaquinhas, vagas.
-- A conta principal (ong_id null) ignora este campo: manda em tudo.
alter table public.profiles
  add column if not exists permissoes jsonb not null default '{}'::jsonb;

-- Linha do tempo da organização. Só a conta principal lê (checado na API).
create table if not exists public.atividades (
  id         uuid primary key default gen_random_uuid(),
  ong_id     uuid not null references public.profiles(id) on delete cascade,
  -- set null (não cascade): remover a pessoa não apaga a história dela.
  ator_id    uuid references public.profiles(id) on delete set null,
  -- snapshot do nome: sobrevive à exclusão do perfil, mantém o log legível.
  ator_nome  text not null,
  acao       text not null,
  alvo_tipo  text,
  -- text porque os alvos têm tipos diferentes (animais.id bigint, tags.id uuid).
  alvo_id    text,
  descricao  text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_atividades_ong
  on public.atividades (ong_id, created_at desc);

alter table public.atividades enable row level security;


-- ------------------------------------------------------------
-- 013_suspensao_cascata.sql
-- ------------------------------------------------------------
-- 013: marca quem foi suspenso junto com a ONG (cascata), para a reativação
-- devolver só essas pessoas — sem ressuscitar quem a própria ONG suspendeu.
alter table public.profiles
  add column if not exists suspenso_com_ong boolean not null default false;


-- ------------------------------------------------------------
-- 014_vagas_total.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 015_app_tutor_guias_tags.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 016_transferencia_posse.sql
-- ------------------------------------------------------------
-- 016: adoção aprovada transfere a posse do animal.
--
-- Antes, aprovar só marcava `status_posse = 'Adotado'` e o pet continuava com
-- `ong_id` da organização — ou seja, no banco ele nunca virava do tutor. Era
-- por isso que "meus pets" no app dependia de vasculhar as solicitações.
--
-- Agora a aprovação faz: tutor_id = adotante, ong_id = null.
--
-- Só que zerar ong_id apagaria o animal do acervo da ONG, e ela precisa
-- continuar vendo o que deu para adoção. Daí `ong_origem_id`: registra quem
-- publicou o animal e NUNCA muda. O acervo da ONG passa a ser
-- "ong_id = eu OU ong_origem_id = eu", e o painel filtra por status.

begin;

alter table public.animais
  add column if not exists ong_origem_id uuid references public.profiles (id);

comment on column public.animais.ong_origem_id is
  'ONG que publicou o animal para adocao. Preservado apos a transferencia de posse, para o historico do acervo.';

-- Backfill: quem tem dono-ONG hoje tem essa mesma ONG como origem.
update public.animais
   set ong_origem_id = ong_id
 where ong_id is not null and ong_origem_id is null;

create index if not exists animais_ong_origem_idx on public.animais (ong_origem_id);

-- ------------------------------------------------------------------
-- UMA Patinha por pet.
--
-- `TagController.vincular` só gravava `tags.animal_id` e sobrescrevia
-- `animais.smart_tag_id`, sem checar se o animal já tinha tag. Resultado: N
-- tags apontando para o mesmo pet, e como o `lerTag` resolve pela tabela
-- `tags`, TODOS os códigos antigos continuavam abrindo a ficha dele.
--
-- Limpeza antes do índice: onde houver mais de uma tag no mesmo animal,
-- mantém a que bate com `animais.smart_tag_id` (a última vinculada, que é a
-- que está fisicamente na coleira); no empate, a mais antiga. As demais
-- voltam para o estoque livre.
with ranqueadas as (
  select t.id,
         row_number() over (
           partition by t.animal_id
           order by (case when a.smart_tag_id = t.codigo then 0 else 1 end), t.created_at
         ) as posicao
    from public.tags t
    join public.animais a on a.id = t.animal_id
   where t.animal_id is not null
)
update public.tags set animal_id = null
 where id in (select id from ranqueadas where posicao > 1);

create unique index if not exists tags_animal_unico
  on public.tags (animal_id) where animal_id is not null;

commit;


-- ------------------------------------------------------------
-- 017_pedidos_patinha.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 018_patinha_com_dono_e_eventos.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 019_favoritos.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 020_vitrine_analise_ia.sql
-- ------------------------------------------------------------
-- 020: Vitrine Inteligente + Análise de Adoção (dois fluxos de IA).
--
-- Guarda o que os dois fluxos produzem. Os fluxos rodam via n8n quando a
-- N8N_*_WEBHOOK_URL estiver configurada; sem ela, o backend usa um fallback
-- determinístico. As colunas são as mesmas nos dois caminhos.
--
-- Ver docs/superpowers/specs/2026-07-23-n8n-vitrine-adocao-design.md

begin;

-- FLUXO 1 — palavras-chave do tutor, extraídas das respostas do questionário.
-- Alimentam o ranking do feed junto com a proximidade geográfica. A lat/long
-- do tutor (o "de onde" do raio) já existe em profiles desde a 002.
alter table public.profiles
  add column if not exists palavras_chave jsonb not null default '[]'::jsonb;

comment on column public.profiles.palavras_chave is
  'Tags do perfil geradas do questionario (Fluxo 1): energia-alta, apartamento, etc. Usadas no ranking do feed.';

-- FLUXO 2 — parecer da dupla (adotante × pet escolhido) para a ONG decidir.
-- Fica na solicitação, não no questionário, porque é específico daquele pet.
alter table public.solicitacoes_adocao
  add column if not exists relatorio_ia   text,
  add column if not exists score_ia       integer check (score_ia is null or (score_ia between 0 and 100)),
  add column if not exists analise_status text not null default 'pendente'
    check (analise_status in ('pendente', 'pronto', 'indisponivel'));

comment on column public.solicitacoes_adocao.analise_status is
  'pendente = ainda nao analisada; pronto = tem parecer; indisponivel = analise falhou (LLM fora, etc).';

commit;


-- ------------------------------------------------------------
-- 021_matches.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- 022_fluxo_adocao_entregue.sql
-- ------------------------------------------------------------
-- 022: adoção em DOIS PASSOS (aceitar → entregar) + dossiê do tutor.
-- pendente → aprovada (aceita; combina por WhatsApp) → entregue (transfere tudo).
-- A transferência de posse+tag só roda em 'entregue' (ver SolicitacaoController).

begin;

alter table public.solicitacoes_adocao drop constraint if exists solicitacoes_adocao_status_check;
alter table public.solicitacoes_adocao add constraint solicitacoes_adocao_status_check
  check (status in ('pendente', 'aprovada', 'entregue', 'recusada'));

alter table public.solicitacoes_adocao
  add column if not exists entregue_em timestamptz;

-- Dossiê do tutor (nível de perfil). Arquivos vão para o bucket PRIVADO
-- 'documentos'; guardamos só o path e geramos signed URL sob demanda.
alter table public.profiles
  add column if not exists documento_tipo   text check (documento_tipo is null or documento_tipo in ('RG', 'CNH')),
  add column if not exists documento_path    text,
  add column if not exists comprovante_path  text;

commit;

