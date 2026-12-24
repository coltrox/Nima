import { Router } from 'express';
import { EventoController } from '../controladores/EventoController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// Eventos das ONGs (migração 018). Feira de adoção, mutirão, campanha: coisa
// pontual e datada, diferente das vagas de voluntariado (trabalho contínuo).
//
// ORDEM IMPORTA: as rotas com segmento literal ('meus', 'participacoes',
// 'minhas-participacoes') vêm antes das que têm ':id' na mesma posição.

const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];

// ---- ONG gerencia os próprios eventos ----
router.get('/eventos/meus', soOng, EventoController.listarMeus);
router.get('/eventos/participacoes', soOng, EventoController.participacoesDaOng);
router.put('/eventos/participacoes/:id', [...soOng, exigirPermissao('eventos')], EventoController.decidirParticipacao);
// Marcar presença é o passo que libera a Patinha — por isso é escrita, com permissão.
router.put('/eventos/participacoes/:id/presenca', [...soOng, exigirPermissao('eventos')], EventoController.marcarPresenca);
// Transferir uma Patinha do estoque direto pra posse do voluntário presente.
router.post('/eventos/participacoes/:id/patinha', [...soOng, exigirPermissao('eventos')], EventoController.transferirPatinha);

router.post('/eventos', [...soOng, exigirPermissao('eventos')], EventoController.criar);
router.put('/eventos/:id', [...soOng, exigirPermissao('eventos')], EventoController.atualizar);
router.delete('/eventos/:id', [...soOng, exigirPermissao('eventos')], EventoController.remover);

// ---- Tutor vê a agenda e se candidata ----
router.get('/eventos/minhas-participacoes', verificarToken, EventoController.minhasParticipacoes);
router.get('/eventos', verificarToken, EventoController.listar);
router.post('/eventos/:id/participacoes', verificarToken, EventoController.participar);
router.delete('/eventos/participacoes/:id/sair', verificarToken, EventoController.sairDoEvento);

export default router;
