import { Router } from 'express';
import { OngController } from '../controladores/OngController.js';
import { verificarToken } from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/ongs', verificarToken, OngController.listar);        // mapa de ONGs (RF20)
router.get('/ongs/:id/pix', verificarToken, OngController.pix);   // PIX copia-e-cola (RF21)

export default router;
