import { Router } from 'express';
import { SolicitacaoController } from '../controladores/SolicitacaoController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// Tutor: cria e acompanha suas solicitações
router.post('/solicitacoes', verificarToken, SolicitacaoController.criar);
router.get('/solicitacoes/minhas', verificarToken, SolicitacaoController.listarMinhas);

// ONG/desenvolvedor: triagem (com dossiê + IA) e decisão
router.get('/solicitacoes', verificarToken, verificarCargo(['ong', 'desenvolvedor']), SolicitacaoController.listarDaOng);
// Ler o dossiê é liberado a todo membro; DECIDIR (aceitar/recusar) exige permissão.
router.put('/solicitacoes/:id', verificarToken, verificarCargo(['ong', 'desenvolvedor']), exigirPermissao('candidaturas'), SolicitacaoController.decidir);
// Passo 2: marcar como ENTREGUE (transfere posse + tag). Mesma permissão de decidir.
router.put('/solicitacoes/:id/entregar', verificarToken, verificarCargo(['ong', 'desenvolvedor']), exigirPermissao('candidaturas'), SolicitacaoController.entregar);

export default router;
