import { Router } from 'express';
import { EquipeController } from '../controladores/EquipeController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// A própria ONG gerencia a equipe dela (escopo por req.ongId).
const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];

router.get('/ong/equipe', soOng, EquipeController.listar);
router.post('/ong/equipe', soOng, EquipeController.criar);
router.patch('/ong/equipe/:id/ativo', soOng, EquipeController.setAtivo);
router.patch('/ong/equipe/:id/permissoes', soOng, EquipeController.setPermissoes);

export default router;
