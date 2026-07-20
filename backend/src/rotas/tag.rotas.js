import { Router } from 'express';
import { TagController } from '../controladores/TagController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// Leitura pública da tag (quem acha o pet escaneia) — RF14/RF17
router.post('/tag/:smart_tag_id/leitura', TagController.lerTag); // com geolocalização no corpo
router.get('/tag/:smart_tag_id', TagController.lerTag);          // leitura simples

// Patinhas da ONG: ela NÃO cria/exclui (isso é do dev) — só lista e relaciona/tira
const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];
router.get('/tags/minhas', soOng, TagController.listarMinhas);
router.put('/tags/:id/vincular', [...soOng, exigirPermissao('patinhas')], TagController.vincular);
router.put('/tags/:id/desvincular', [...soOng, exigirPermissao('patinhas')], TagController.desvincular);

// Histórico de leituras (dono/ONG) — RF18
router.get('/animais/:id/leituras', verificarToken, verificarCargo(['ong', 'desenvolvedor']), TagController.historico);

export default router;
