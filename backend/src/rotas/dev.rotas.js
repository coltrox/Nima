import { Router } from 'express';
import { DevController } from '../controladores/DevController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// Tudo aqui é exclusivo do desenvolvedor (governança / homologação de ONGs — RF16).
const soDev = [verificarToken, verificarCargo(['desenvolvedor'])];

router.get('/dev/ongs', soDev, DevController.listarOngs);
router.patch('/dev/ongs/:id/homologar', soDev, DevController.homologar);
router.put('/dev/ongs/:id', soDev, DevController.atualizarOng);

export default router;
