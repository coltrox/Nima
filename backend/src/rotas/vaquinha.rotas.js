import { Router } from 'express';
import { VaquinhaController } from '../controladores/VaquinhaController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// ONG gerencia as próprias vaquinhas (cadastra o PIX dela)
router.post('/vaquinhas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), VaquinhaController.criar);
router.put('/vaquinhas/:id', verificarToken, verificarCargo(['ong', 'desenvolvedor']), VaquinhaController.atualizar);

// ONG lista as próprias vaquinhas (antes de '/vaquinhas/:id' para não colidir)
router.get('/vaquinhas/minhas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), VaquinhaController.listarMinhas);

// Usuário lista vaquinhas ativas e vê o PIX para doar
router.get('/vaquinhas', verificarToken, VaquinhaController.listar);
router.get('/vaquinhas/:id', verificarToken, VaquinhaController.detalhe);

export default router;
