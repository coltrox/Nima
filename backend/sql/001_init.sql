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
