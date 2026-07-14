import { Router } from 'express';
import { SolicitacaoController } from '../controladores/SolicitacaoController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// Tutor: cria e acompanha suas solicitações
router.post('/solicitacoes', verificarToken, SolicitacaoController.criar);
router.get('/solicitacoes/minhas', verificarToken, SolicitacaoController.listarMinhas);

// ONG/desenvolvedor: triagem (com dossiê + IA) e decisão
router.get('/solicitacoes', verificarToken, verificarCargo(['ong', 'desenvolvedor']), SolicitacaoController.listarDaOng);
router.put('/solicitacoes/:id', verificarToken, verificarCargo(['ong', 'desenvolvedor']), SolicitacaoController.decidir);

export default router;
