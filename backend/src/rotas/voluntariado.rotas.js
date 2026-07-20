import { Router } from 'express';
import { VoluntariadoController } from '../controladores/VoluntariadoController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// ONG gerencia vagas e vê candidatos
router.post('/vagas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), exigirPermissao('vagas'), VoluntariadoController.criarVaga);
router.get('/vagas/minhas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), VoluntariadoController.listarMinhasVagas);
router.get('/vagas/inscricoes', verificarToken, verificarCargo(['ong', 'desenvolvedor']), VoluntariadoController.inscricoesDaOng);

// Usuário lista vagas ativas e se inscreve
router.get('/vagas', verificarToken, VoluntariadoController.listarVagas);
router.post('/vagas/:id/inscricoes', verificarToken, VoluntariadoController.inscrever);

export default router;
