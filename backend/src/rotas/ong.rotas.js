import { Router } from 'express';
import { OngController } from '../controladores/OngController.js';
import { verificarToken } from '../middlewares/authMiddleware.js';

const router = Router();

// Rota protegida usada pelo Painel Admin / App
router.get('/ongs', verificarToken, OngController.listar);

export default router;
