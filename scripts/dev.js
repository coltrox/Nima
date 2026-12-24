// Sobe o back-end, o site e o app juntos: npm run dev
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORTA_API = 3000;
const PORTA_WEB = 5173;

function parar(mensagem) {
  console.error(`\n${mensagem}\n`);
  process.exit(1);
}

// O celular não enxerga "localhost", então o app usa o IP do computador na rede.
// Placas virtuais (WSL, VPN, máquinas virtuais) ficam por último.
function ipDaRede() {
  const virtual = /vethernet|virtual|vmware|wsl|docker|hamachi|tailscale|vpn/i;
  const enderecos = Object.entries(networkInterfaces()).flatMap(([nome, lista]) =>
    (lista ?? [])
      .filter((e) => e.family === 'IPv4' && !e.internal && !e.address.startsWith('169.254.'))
      .map((e) => ({ ip: e.address, virtual: virtual.test(nome) })),
  );
  return (enderecos.find((e) => !e.virtual) ?? enderecos[0])?.ip ?? 'localhost';
}

function portaLivre(porta) {
  return new Promise((resolver) => {
    const teste = createServer();
    teste.once('error', () => resolver(false));
    teste.listen(porta, () => teste.close(() => resolver(true)));
  });
}

for (const parte of ['backend', 'web', 'app']) {
  if (!existsSync(join(raiz, parte, 'node_modules'))) parar('Faltam dependências. Rode antes: npm run setup');
}

const env = join(raiz, 'backend', '.env');
const textoEnv = existsSync(env) ? readFileSync(env, 'utf8') : '';
if (!/^SUPABASE_URL=\S+/m.test(textoEnv) || !/^SUPABASE_SECRET_KEY=\S+/m.test(textoEnv)) {
  parar('Preencha SUPABASE_URL e SUPABASE_SECRET_KEY no arquivo backend/.env');
}

for (const porta of [PORTA_API, PORTA_WEB]) {
  if (!(await portaLivre(porta))) parar(`A porta ${porta} já está em uso. Feche o programa que está nela e tente de novo.`);
}

const api = `http://${process.env.NIMA_IP || ipDaRede()}:${PORTA_API}`;
const processos = [];
let encerrando = false;

function encerrar(codigo = 0) {
  if (encerrando) return;
  encerrando = true;
  for (const p of processos) {
    if (p.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else p.kill('SIGTERM');
  }
  process.exit(codigo);
}

function iniciar(parte, comando, variaveis, direto = false) {
  const p = spawn(comando, {
    cwd: join(raiz, parte),
    env: { ...process.env, ...variaveis },
    shell: true,
    stdio: direto ? 'inherit' : ['ignore', 'pipe', 'pipe'],
  });
  if (!direto) {
    for (const saida of [p.stdout, p.stderr]) {
      createInterface({ input: saida }).on('line', (linha) => linha.trim() && console.log(`[${parte}] ${linha}`));
    }
  }
  p.on('exit', (codigo) => {
    if (encerrando) return;
    console.error(`\n[${parte}] parou. Encerrando os outros.`);
    encerrar(codigo ?? 1);
  });
  processos.push(p);
}

process.on('SIGINT', () => encerrar());
process.on('SIGTERM', () => encerrar());

console.log(`\nAPI   ${api}\nSite  http://localhost:${PORTA_WEB}\nApp   leia o QR code com o Expo Go\n`);

iniciar('backend', 'npm run dev', { PORT: String(PORTA_API) });
iniciar('web', `npm run dev -- --port ${PORTA_WEB} --strictPort`, { VITE_API_URL: `http://localhost:${PORTA_API}` });
// O Expo usa o terminal direto, para mostrar o QR code e aceitar os atalhos.
iniciar('app', 'npm start', { EXPO_PUBLIC_API_URL: `${api}/api` }, true);
