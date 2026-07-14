import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error('SUPABASE_URL e SUPABASE_SECRET_KEY precisam estar definidos no .env');
}

const opcoes = {
    auth: {
        autoRefreshToken: false,
        persistSession: false
    }
};

// Cliente administrativo (secret key / service role): roda apenas no back-end e ignora RLS.
// IMPORTANTE: nunca use este cliente para signInWithPassword/verifyOtp — essas chamadas
// trocam o header de autorização para o token do usuário e as consultas seguintes passariam
// a respeitar RLS. Para isso use criarClientAuth() (cliente descartável).
const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, opcoes);

// Cliente isolado e descartável, usado só para verificar credenciais / OTP,
// sem contaminar a sessão do cliente administrativo.
export const criarClientAuth = () => createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, opcoes);

export default supabaseAdmin;
