// Cria (uma vez) o bucket PRIVADO de documentos do tutor (RG/CNH + comprovante
// de endereço) no Supabase Storage.
//
// Uso: node scripts/criar_bucket_documentos.cjs
// Requer SUPABASE_URL e SUPABASE_SECRET_KEY no .env (service role — só no servidor).
//
// PRIVADO de propósito: documento de identidade não pode ter URL pública. A ONG
// que analisa a candidatura recebe uma signed URL curta, gerada sob demanda.
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

(async () => {
  const { data, error } = await sb.storage.createBucket('documentos', {
    public: false,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/*', 'application/pdf'],
  });
  if (error && !/already exists/i.test(error.message)) {
    console.error('Falha ao criar bucket documentos:', error.message);
    process.exit(1);
  }
  console.log('bucket documentos ok', data || '(já existia)');
})();
