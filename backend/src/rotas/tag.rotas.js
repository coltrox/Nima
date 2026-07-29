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

// Patinhas da ONG: ela NÃO cria/exclui (isso é do dev) — só lista, relaciona
// e entrega. Desde a 018 `tags.ong_id` é a ONG EMISSORA: a tag continua
// listada aqui depois de entregue, agora com o tutor dono ao lado.
const soOng = [verificarToken, verificarCargo(['ong', 'desenvolvedor'])];
router.get('/tags/minhas', soOng, TagController.listarMinhas);
router.put('/tags/:id/vincular', [...soOng, exigirPermissao('patinhas')], TagController.vincular);
router.put('/tags/:id/desvincular', [...soOng, exigirPermissao('patinhas')], TagController.desvincular);
// Reservar é a autorização de entrega: sem ela o resgate por código é recusado.
router.put('/tags/:id/reservar', [...soOng, exigirPermissao('patinhas')], TagController.reservar);
router.delete('/tags/:id/reserva', [...soOng, exigirPermissao('patinhas')], TagController.cancelarReserva);

// Patinhas do TUTOR (migração 018): as que já são dele, e o resgate por código.
router.get('/patinhas/minhas', verificarToken, TagController.minhasPatinhas);
router.post('/patinhas/resgatar', verificarToken, TagController.resgatar);

// Histórico de leituras (dono/ONG) — RF18. Sem verificarCargo: o TUTOR dono
// precisa ver as leituras do próprio pet. A autorização (dev / ONG-dona /
// tutor-dono) é feita dentro de TagController.historico.
router.get('/animais/:id/leituras', verificarToken, TagController.historico);

export default router;
