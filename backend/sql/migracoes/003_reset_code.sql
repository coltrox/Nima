-- Nima — migração 003: código próprio de recuperação de senha (OTP de 6 dígitos)
-- A senha continua no Supabase Auth; estas colunas guardam só o código temporário.

alter table public.profiles add column if not exists reset_code        text;
alter table public.profiles add column if not exists reset_code_expira timestamptz;
