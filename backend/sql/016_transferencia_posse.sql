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
