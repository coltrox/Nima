import { Router } from 'express';
import { GuiaController } from '../controladores/GuiaController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// App do tutor: lê os guias ativos.
router.get('/guias', verificarToken, GuiaController.listar);

// Painel do dev: cadastra e edita o conteúdo. ONG não mexe em guia — o material
// é institucional da Nima, não de cada organização.
const soDev = [verificarToken, verificarCargo(['desenvolvedor'])];
router.get('/dev/guias', soDev, GuiaController.listarTodos);
router.post('/dev/guias', soDev, GuiaController.criar);
router.put('/dev/guias/:id', soDev, GuiaController.atualizar);
router.delete('/dev/guias/:id', soDev, GuiaController.remover);

export default router;
