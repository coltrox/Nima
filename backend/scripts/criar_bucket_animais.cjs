// Cria (uma vez) o bucket público de fotos de animais no Supabase Storage.
// Uso: node scripts/criar_bucket_animais.cjs
// Requer SUPABASE_URL e SUPABASE_SECRET_KEY no .env (service role — só roda no servidor).
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

(async () => {
  const { data, error } = await sb.storage.createBucket('animais', {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/*'],
  });
  if (error && !/already exists/i.test(error.message)) {
    console.error('Falha ao criar bucket:', error.message);
    process.exit(1);
  }
  console.log('bucket animais ok', data || '(já existia)');
})();
