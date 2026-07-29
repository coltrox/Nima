// Rate limiting por IP (RF de segurança). Requer app.set('trust proxy', 1) no
// app.js para o IP real chegar corretamente atrás do proxy do Render.
//
// Importadores: app.js (limiterGlobal) e rotas/auth.rotas.js (limiterAuth).
import rateLimit from 'express-rate-limit';

// Limite GERAL por IP — barra abuso/DoS leve sem atrapalhar o uso normal do app.
export const limiterGlobal = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 300,                 // ~20 req/min por IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Muitas requisições. Tente novamente em alguns minutos.' },
});

// Limite ESTRITO para rotas sensíveis (login, cadastro, recuperação de senha):
// trava força-bruta de credenciais.
export const limiterAuth = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 20,                  // 20 tentativas por IP na janela
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' },
});
