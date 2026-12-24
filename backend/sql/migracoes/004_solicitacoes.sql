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
