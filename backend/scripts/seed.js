import 'dotenv/config';
import supabaseAdmin from '../src/config/supabaseClient.js';

// Contas de demonstração do ecossistema (útil para a apresentação do TCC).
// Defina SEED_SENHA no .env e rode: npm run seed
const SENHA = process.env.SEED_SENHA;
if (!SENHA || SENHA.length < 8) {
  console.error('Defina SEED_SENHA no .env, com pelo menos 8 caracteres.');
  process.exit(1);
}

const CONTAS_PADRAO = [
  { nome: 'Desenvolvedor Nima', email: 'dev-nima@gmail.org', cpf: '00000000001', cargo: 'desenvolvedor', telefone: '19999990001' },
  { nome: 'ONG Patinhas Felizes', email: 'contato@gmail.org', cpf: '00000000002', cargo: 'ong', telefone: '19999990002', cnpj: '00000000000100' }
];

// Procura um usuário do Auth pelo e-mail (listUsers é paginado).
async function acharUsuarioPorEmail(email) {
  const perPage = 200;
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const encontrado = data.users.find((u) => u.email === email);
    if (encontrado) return encontrado;
    if (data.users.length < perPage) break;
  }
  return null;
}

export const executarSeed = async () => {
  console.log('[SEED] Homologando contas padrão do ecossistema...');

  for (const conta of CONTAS_PADRAO) {
    try {
      let userId;

      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: conta.email,
        password: SENHA,
        email_confirm: true,
        user_metadata: { nome: conta.nome, cargo: conta.cargo }
      });

      if (authError) {
        // Se o usuário do Auth já existe, recupera o id para (re)criar o profile
        if (/already been registered|already registered/i.test(authError.message)) {
          const existente = await acharUsuarioPorEmail(conta.email);
          if (!existente) throw authError;
          userId = existente.id;
          console.log(`ℹ️ [SEED] Auth já existia: ${conta.email}`);
        } else {
          throw authError;
        }
      } else {
        userId = authData.user.id;
        console.log(`✅ [SEED] Auth criado: ${conta.email}`);
      }

      // Garante o profile de forma idempotente (repara usuários que ficaram sem profile)
      const { error: profileError } = await supabaseAdmin
        .from('profiles')
        .upsert({
          id: userId,
          nome: conta.nome,
          email: conta.email,
          cpf: conta.cpf,
          cargo: conta.cargo,
          telefone: conta.telefone ?? null,
          cnpj: conta.cnpj ?? null
        }, { onConflict: 'id' });

      if (profileError) throw profileError;

      console.log(`✅ [SEED] Profile OK: [${conta.cargo.toUpperCase()}] ${conta.email}`);
    } catch (error) {
      console.error(`❌ [SEED] Erro ao processar ${conta.email}:`, error.message);
    }
  }

  console.log('✅ [SEED] Processo concluído.');
};

// Permite executar diretamente: `npm run seed`
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('seed.js')) {
  executarSeed()
    .then(() => process.exit(0))
    .catch((error) => { console.error(error); process.exit(1); });
}
