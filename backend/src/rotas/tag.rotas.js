import { Router } from 'express';
import { TagController } from '../controladores/TagController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// Leitura pública da tag (quem acha o pet escaneia) — RF14/RF17
router.post('/tag/:smart_tag_id/leitura', TagController.lerTag); // com geolocalização no corpo
router.get('/tag/:smart_tag_id', TagController.lerTag);          // leitura simples

// Histórico de leituras (dono/ONG) — RF18
router.get('/animais/:id/leituras', verificarToken, verificarCargo(['ong', 'desenvolvedor']), TagController.historico);

export default router;
