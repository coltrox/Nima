import { Router } from 'express';
import { TagController } from '../controladores/TagController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// Leitura pública da tag (quem acha o pet escaneia) — RF14/RF17
//
// Desde a 023 o código é GLOBAL e único (nima-0001): a URL pública é
// /tags/<codigo>, sem slug de ONG. Aqui a API expõe /tag/:codigo (POST com
// geolocalização, GET simples) — é o que a web (TagRedirect) e o app chamam.
router.post('/tag/:smart_tag_id/leitura', TagController.lerTag);           // com geolocalização
router.get('/tag/:smart_tag_id', TagController.lerTag);                    // leitura simples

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
