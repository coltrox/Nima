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
