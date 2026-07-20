import { Router } from 'express';
import { AtividadeController } from '../controladores/AtividadeController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// A checagem de "só a conta principal" fica no controlador (precisa de req.ehDonoOng).
router.get('/ong/atividades', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AtividadeController.listar);

export default router;
