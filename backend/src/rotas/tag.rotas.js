import { Router } from 'express';
import { TagController } from '../controladores/TagController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// Leitura pública da tag (quem acha o pet escaneia) — RF14/RF17
//
// Formato atual: /tag/<slug-da-ong>/<codigo>. O código é único POR ONG desde a
// migração 015, então o slug é o que desambigua. As rotas sem slug continuam
// existindo para não quebrar Patinhas já gravadas: resolvem quando o código
// existe em uma ONG só e devolvem 409 quando há mais de uma.
//
// ORDEM IMPORTA: '/tag/:smart_tag_id/leitura' e '/tag/:ongSlug/:smart_tag_id'
// têm os mesmos dois segmentos. A legada vem primeiro porque exige o literal
// 'leitura' no fim — assim ela não engole /tag/<slug>/<codigo>, e o inverso
// também não acontece.
router.post('/tag/:smart_tag_id/leitura', TagController.lerTag);            // legado, com geolocalização
router.post('/tag/:ongSlug/:smart_tag_id/leitura', TagController.lerTag);   // com geolocalização
router.get('/tag/:ongSlug/:smart_tag_id', TagController.lerTag);            // leitura simples
router.get('/tag/:smart_tag_id', TagController.lerTag);                     // legado, leitura simples

// Patinhas da ONG: ela NÃO cria/exclui (isso é do dev) — só lista e relaciona/tira
const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];
router.get('/tags/minhas', soOng, TagController.listarMinhas);
router.put('/tags/:id/vincular', [...soOng, exigirPermissao('patinhas')], TagController.vincular);
router.put('/tags/:id/desvincular', [...soOng, exigirPermissao('patinhas')], TagController.desvincular);

// Histórico de leituras (dono/ONG) — RF18
router.get('/animais/:id/leituras', verificarToken, verificarCargo(['ong', 'desenvolvedor']), TagController.historico);

export default router;
