import { Router } from 'express';
import multer from 'multer';
import { AuthController } from '../controladores/AuthController.js';
import { verificarToken } from '../middlewares/authMiddleware.js'; // Importação necessária para proteger a rota
import { limiterAuth } from '../middlewares/rateLimit.js'; // trava força-bruta nas rotas sensíveis

const router = Router();

// Upload em memória (buffer direto pro Storage privado). Limite 5 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Registro público — cria apenas 'usuario' (app mobile)
router.post('/register', limiterAuth, AuthController.register);

// Cadastro self-service de ONG (fica 'pendente' até o dev homologar)
router.post('/register-ong', limiterAuth, AuthController.registerOng);

// Rota de Login - Retorna o 'cargo' para o frontend redirecionar para a tela certa
router.post('/login', limiterAuth, AuthController.login);

/**
 * Nova Rota para buscar o perfil logado.
 * O frontend (homeService.js) já está configurado para chamar esta rota.
 * É essencial usar o 'verificarToken' para garantir que req.userId seja preenchido.
 */
router.get('/profile', verificarToken, AuthController.getProfile);
router.put('/profile', verificarToken, AuthController.updateProfile);

// Dossiê do tutor: sobe RG/CNH ou comprovante de endereço (bucket privado).
router.post('/documentos', verificarToken, upload.single('arquivo'), AuthController.uploadDocumento);

// Fluxo de Recuperação de Senha
router.post('/forgot-password', limiterAuth, AuthController.forgotPassword);
router.post('/verify-code', limiterAuth, AuthController.verifyCode);
router.post('/reset-password', limiterAuth, AuthController.resetPassword);

export default router;