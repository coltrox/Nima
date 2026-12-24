// Instala as dependências das três partes: npm run setup
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

for (const parte of ['backend', 'web', 'app']) {
  console.log(`\nInstalando ${parte}...`);
  const { status } = spawnSync('npm install', { cwd: join(raiz, parte), stdio: 'inherit', shell: true });
  if (status !== 0) process.exit(status ?? 1);
}

const env = join(raiz, 'backend', '.env');
if (!existsSync(env)) {
  copyFileSync(join(raiz, 'backend', '.env.example'), env);
  console.log('\nCriei o arquivo backend/.env. Preencha com as chaves do seu Supabase.');
}
console.log('\nPronto. Para iniciar tudo: npm run dev');
