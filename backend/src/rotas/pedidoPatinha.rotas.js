import { Router } from 'express';
import { PedidoPatinhaController } from '../controladores/PedidoPatinhaController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// TUTOR — pede e acompanha. Escopo sempre por `tutor_id = req.userId`.
router.post('/patinhas/pedidos', verificarToken, PedidoPatinhaController.criar);
router.get('/patinhas/pedidos/meus', verificarToken, PedidoPatinhaController.listarMeus);
router.delete('/patinhas/pedidos/:id', verificarToken, PedidoPatinhaController.cancelar);

// ONG — atende os pedidos feitos a ela (doação e voluntariado).
// Ler é liberado a todo membro; DESPACHAR exige a permissão 'patinhas',
// a mesma que já governa vincular/desvincular tag.
const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];
router.get('/ong/patinhas/pedidos', soOng, PedidoPatinhaController.listarDaOng);
router.put('/ong/patinhas/pedidos/:id', [...soOng, exigirPermissao('patinhas')], PedidoPatinhaController.decidir);

// DEV — compras não passam por ONG; quem despacha é a Nima.
const soDev = [verificarToken, verificarCargo(['desenvolvedor'])];
router.get('/dev/patinhas/pedidos', soDev, PedidoPatinhaController.listarCompras);
router.put('/dev/patinhas/pedidos/:id', soDev, PedidoPatinhaController.decidir);

export default router;
