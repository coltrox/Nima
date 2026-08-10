import { Router } from 'express';
import { OngController } from '../controladores/OngController.js';
import { verificarToken } from '../middlewares/authMiddleware.js';

const router = Router();

// Rota pública para listar ONGs no Totem e App
router.get('/ongs', OngController.listar);

export default router;
