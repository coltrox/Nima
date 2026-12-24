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
