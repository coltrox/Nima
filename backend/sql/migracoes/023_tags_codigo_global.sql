-- =====================================================================
-- 023_tags_codigo_global.sql
-- Codigo da Patinha volta a ser GLOBAL e unico, em minusculas: nima-0001.
--
-- Reverte duas decisoes anteriores:
--   * 015 tornou o codigo unico POR ONG e pos o slug na URL (/tag/<slug>/<cod>);
--   * 018 criou o prefixo por ONG (profiles.prefixo_tag: NIMA-, PATAS-...).
--
-- Agora o codigo sozinho identifica a Patinha. A URL publica passa a ser
-- https://adotenima.com.br/tags/<codigo>, sem slug e sem prefixo de ONG.
--
-- Seguro renumerar: os dados sao de teste/limpos e NENHUMA tag fisica foi
-- gravada ainda com o codigo antigo -- e justamente o gravador (Wokwi/NFC)
-- que estamos configurando agora com o formato novo.
-- =====================================================================

begin;

-- 1) Renumera TODAS as tags numa sequencia global unica, em minusculas.
--    Ordem estavel: por ONG (mais antiga primeiro) e pela numeracao dela.
with ordenadas as (
  select t.id,
         row_number() over (
           order by p.created_at nulls last, t.ong_id, t.numero, t.created_at, t.codigo
         ) as g
    from public.tags t
    left join public.profiles p on p.id = t.ong_id
)
update public.tags t
   set codigo = 'nima-' || lpad(o.g::text, 4, '0')
  from ordenadas o
 where t.id = o.id;

-- 2) Sincroniza o smart_tag_id dos pets com o novo codigo da tag vinculada.
update public.animais a
   set smart_tag_id = t.codigo
  from public.tags t
 where t.animal_id = a.id;

-- 3) Unicidade GLOBAL do codigo (desfaz o unique(ong_id,codigo) da 015/018).
--    numero continua unico por ONG (tags_ong_numero_key) para a lista 1..N.
drop index if exists public.tags_ong_codigo_key;
create unique index if not exists tags_codigo_key on public.tags (codigo);

commit;

comment on column public.tags.codigo is
  'Codigo global unico da Patinha (nima-0001). URL publica: https://adotenima.com.br/tags/<codigo>. Sem prefixo por ONG nem slug (revertido pela 023).';
