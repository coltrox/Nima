import { Router } from 'express';
import { TagController } from '../controladores/TagController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// Leitura pública da tag (quem acha o pet escaneia) — RF14/RF17
router.post('/tag/:smart_tag_id/leitura', TagController.lerTag); // com geolocalização no corpo
router.get('/tag/:smart_tag_id', TagController.lerTag);          // leitura simples

// Registro de Patinhas (Smart Tags) — ONG/dev gerenciam o próprio estoque
const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];
router.get('/tags/minhas', soOng, TagController.listarMinhas);
router.post('/tags', soOng, TagController.criar);
router.put('/tags/:id/vincular', soOng, TagController.vincular);
router.put('/tags/:id/desvincular', soOng, TagController.desvincular);
router.delete('/tags/:id', soOng, TagController.remover);

// Histórico de leituras (dono/ONG) — RF18
router.get('/animais/:id/leituras', verificarToken, verificarCargo(['ong', 'desenvolvedor']), TagController.historico);

export default router;
