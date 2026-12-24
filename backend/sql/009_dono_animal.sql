-- 009: contato do dono/tutor do animal (para a ficha pública antiperda).
-- Opcional; quando preenchido, tem prioridade sobre o contato da ONG na ficha.
alter table public.animais
  add column if not exists dono_nome text,
  add column if not exists dono_telefone text,
  add column if not exists dono_whatsapp text;
