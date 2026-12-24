-- 022: adoção em DOIS PASSOS (aceitar → entregar) + dossiê do tutor.
--
-- Antes, "aprovar" a candidatura já transferia a posse do pet e a Patinha na
-- mesma ação: aprovar == entregar. Na prática a ONG precisa de um passo no meio
-- — aceitar o adotante, combinar por WhatsApp (foto do local onde o animal vai
-- ficar, encontro) e só então, com o animal já em mãos do tutor, dar por
-- ENTREGUE.
--
-- Fluxo novo:  pendente → aprovada (aceita; combina) → entregue (transfere tudo)
--              'recusada' continua podendo acontecer a qualquer momento.
--
-- A transferência de posse+tag SAI do branch 'aprovada' (no controller) e passa
-- a rodar só em 'entregue'. Entre aceitar e entregar o pet fica 'Em Triagem'
-- (sai da vitrine sem trocar de dono); se a ONG recusar antes de entregar e não
-- houver outra candidatura aceita, o pet volta a 'Disponível'.

begin;

alter table public.solicitacoes_adocao drop constraint if exists solicitacoes_adocao_status_check;
alter table public.solicitacoes_adocao add constraint solicitacoes_adocao_status_check
  check (status in ('pendente', 'aprovada', 'entregue', 'recusada'));

alter table public.solicitacoes_adocao
  add column if not exists entregue_em timestamptz;

comment on column public.solicitacoes_adocao.entregue_em is
  'Quando a ONG deu o pet por entregue. So aqui a posse+tag passam ao tutor.';

-- ==================================================================
-- DOSSIÊ DO TUTOR
-- ==================================================================
--
-- Dados de nível de PERFIL: o tutor preenche uma vez (ao adotar / no perfil) e
-- reusa em todas as candidaturas. telefone/whatsapp/endereco já existem desde a
-- 002/005. Faltam o documento de identidade e o comprovante de endereço.
--
-- Os ARQUIVOS (RG/CNH e comprovante) vão para o bucket PRIVADO 'documentos'
-- (criado por scripts/criar_bucket_documentos.cjs). Guardamos só o PATH do
-- objeto e geramos uma signed URL curta para a ONG que analisa a candidatura.
-- Nunca URL pública: é documento de identidade (privacidade / LGPD).

alter table public.profiles
  add column if not exists documento_tipo   text check (documento_tipo is null or documento_tipo in ('RG', 'CNH')),
  add column if not exists documento_path    text,
  add column if not exists comprovante_path  text;

comment on column public.profiles.documento_path is
  'Caminho do objeto no bucket privado documentos (RG/CNH). Signed URL gerada sob demanda para a ONG.';
comment on column public.profiles.comprovante_path is
  'Caminho do comprovante de endereco no bucket privado documentos.';

commit;
