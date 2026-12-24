import { Router } from 'express';
import { FavoritoController } from '../controladores/FavoritoController.js';
import { verificarToken } from '../middlewares/authMiddleware.js';

const router = Router();

// Favoritos do tutor (migração 019). Privado: exige token e é sempre escopado
// ao próprio usuário (req.userId), nunca por parâmetro.
router.get('/favoritos', verificarToken, FavoritoController.listar);
router.post('/favoritos', verificarToken, FavoritoController.adicionar);
router.delete('/favoritos/:animalId', verificarToken, FavoritoController.remover);

export default router;
