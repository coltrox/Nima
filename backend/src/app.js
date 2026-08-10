import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRotas from './rotas/auth.rotas.js';
import questionarioRotas from './rotas/questionario.rotas.js';
import animalRotas from './rotas/animal.rotas.js';
import solicitacaoRotas from './rotas/solicitacao.rotas.js';
import tagRotas from './rotas/tag.rotas.js';
import ongRotas from './rotas/ong.rotas.js';
import totemRotas from './rotas/totem.rotas.js';
import voluntariadoRotas from './rotas/voluntariado.rotas.js';
import vaquinhaRotas from './rotas/vaquinha.rotas.js';
import devRotas from './rotas/dev.rotas.js';
import equipeRotas from './rotas/equipe.rotas.js';
import atividadeRotas from './rotas/atividade.rotas.js';
import guiaRotas from './rotas/guia.rotas.js';
import pedidoPatinhaRotas from './rotas/pedidoPatinha.rotas.js';
import eventoRotas from './rotas/evento.rotas.js';
import favoritoRotas from './rotas/favorito.rotas.js';
import { limiterGlobal } from './middlewares/rateLimit.js';

const app = express();

// Atrás do proxy do Render: confia no 1º proxy para pegar o IP real do cliente
// (essencial pro rate limit) e os cabeçalhos X-Forwarded-*.
app.set('trust proxy', 1);

// Middlewares Globais de Segurança e Parsing
app.use(helmet());

// CORS: em produção defina CORS_ORIGIN (lista separada por vírgula) com o(s)
// domínio(s) do site/painel. Sem a env, reflete a origem (aberto) — ok em dev,
// arriscado em produção. OBS: CORS só barra NAVEGADOR; o app mobile (nativo) não
// envia Origin e não é afetado — a trava real dele é o token JWT.
const origensPermitidas = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean);
if ((!origensPermitidas || !origensPermitidas.length) && process.env.NODE_ENV === 'production') {
  console.warn('[SEGURANCA] CORS_ORIGIN nao definido em producao — a API aceita qualquer origem. Defina CORS_ORIGIN com o dominio do site.');
}
app.use(cors({ origin: origensPermitidas && origensPermitidas.length ? origensPermitidas : true }));

// Corpo JSON limitado — evita payloads gigantes (DoS de memória).
app.use(express.json({ limit: '1mb' }));

// Rota raiz e Health check — ANTES do rate limit, para o Render e acessos diretos não serem barrados.
app.get('/', (req, res) => res.status(200).json({ status: 'ok', message: 'API Nima Backend operacional.' }));
app.get('/health', (req, res) => res.status(200).json({ status: 'ok', service: 'nima-backend' }));

// Rate limit geral por IP (depois do health, para não limitar o health check).
app.use(limiterGlobal);

// 1. Autenticação e Perfil (login, register, register-ong, complete-profile)
app.use('/api/auth', authRotas);
app.use('/api/auth', questionarioRotas);

// 2. Ecossistema de Animais e Smart Tags
app.use('/api', animalRotas);

// 3. Solicitações de adoção (tutor solicita; ONG faz a triagem com dossiê + IA)
app.use('/api', solicitacaoRotas);

// 4. Smart Tag antiperda + ficha pública, ONGs (mapa/PIX/links), Totem e voluntariado
app.use('/api', tagRotas);
app.use('/api', ongRotas);
app.use('/api', totemRotas);
app.use('/api', voluntariadoRotas);
app.use('/api', vaquinhaRotas);

// 4.1 Equipe: a própria ONG gerencia quem acessa o painel dela (/api/ong/equipe)
app.use('/api', equipeRotas);
app.use('/api', atividadeRotas);

// 4.2 Guias de cuidado: o app lê (/api/guias), o dev cadastra (/api/dev/guias)
app.use('/api', guiaRotas);

// 4.3 Pedidos de Patinha: tutor pede, ONG (evento/voluntariado) ou dev (compra) despacha
app.use('/api', pedidoPatinhaRotas);

// 4.4 Eventos da ONG (feira de adoção, mutirão). Presença confirmada é o que
//     libera uma Patinha — por isso vem antes das rotas do dev na leitura.
app.use('/api', eventoRotas);

// 4.5 Favoritos do tutor: lista privada por conta, sincronizada entre celulares.
app.use('/api', favoritoRotas);

// 5. Painel do desenvolvedor: homologação e gestão de ONGs (/api/dev/*)
app.use('/api', devRotas);

export default app;
