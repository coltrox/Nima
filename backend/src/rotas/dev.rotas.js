import { Router } from 'express';
import { DevController } from '../controladores/DevController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// Tudo aqui é exclusivo do desenvolvedor (governança / homologação de ONGs — RF16).
const soDev = [verificarToken, verificarCargo(['desenvolvedor'])];

// Governança de ONGs
router.get('/dev/ongs', soDev, DevController.listarOngs);
router.patch('/dev/ongs/:id/homologar', soDev, DevController.homologar);
router.put('/dev/ongs/:id', soDev, DevController.atualizarOng);

// Visão geral + gestão de todos os usuários
router.get('/dev/overview', soDev, DevController.overview);
router.get('/dev/usuarios', soDev, DevController.listarUsuarios);
router.post('/dev/usuarios', soDev, DevController.criarUsuario);
router.patch('/dev/usuarios/:id/ativo', soDev, DevController.setUsuarioAtivo);

// Patinhas (Smart Tags): o dev fabrica o lote pra ONG; a ONG só relaciona depois
router.post('/dev/tags', soDev, DevController.criarTagsLote);
router.get('/dev/tags', soDev, DevController.listarTags);
router.delete('/dev/tags/:id', soDev, DevController.removerTag);

export default router;
