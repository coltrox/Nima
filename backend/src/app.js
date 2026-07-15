// src/app.js
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRotas from './rotas/auth.rotas.js';
import questionarioRotas from './rotas/questionario.rotas.js';
import animalRotas from './rotas/animal.rotas.js';
import solicitacaoRotas from './rotas/solicitacao.rotas.js';
import tagRotas from './rotas/tag.rotas.js';
import ongRotas from './rotas/ong.rotas.js';
import voluntariadoRotas from './rotas/voluntariado.rotas.js';
import vaquinhaRotas from './rotas/vaquinha.rotas.js';

const app = express();

// Middlewares Globais de Segurança e Parsing
app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check — usado pelo Render para verificar se o serviço está no ar
app.get('/health', (req, res) => res.status(200).json({ status: 'ok', service: 'nima-backend' }));

// 1. Rotas de Autenticação e Perfil de Usuário
// Centraliza endpoints como /api/auth/login, /api/auth/register e /api/auth/complete-profile
app.use('/api/auth', authRotas);
app.use('/api/auth', questionarioRotas);

// 2. Rotas do Ecossistema de Animais e Smart Tags
// Centraliza endpoints como /api/animais, /api/animais/:id/vacinas, etc.
app.use('/api', animalRotas);

// 3. Solicitações de adoção (tutor solicita; ONG faz a triagem com dossiê + IA)
app.use('/api', solicitacaoRotas);

// 4. Smart Tag antiperda + ficha pública, ONGs (mapa/PIX/links) e voluntariado
app.use('/api', tagRotas);
app.use('/api', ongRotas);
app.use('/api', voluntariadoRotas);
app.use('/api', vaquinhaRotas);

export default app;