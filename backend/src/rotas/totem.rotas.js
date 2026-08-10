import { Router } from 'express';
import { OngController } from '../controladores/OngController.js';
import { TagController } from '../controladores/TagController.js';

const router = Router();

// Rota pública para listar ONGs no Totem
router.get('/totem/ongs', OngController.listar);

// Rota pública para listar Tags disponíveis da ONG
router.get('/totem/ongs/:ongId/tags', TagController.listarDisponiveis);

export default router; // <-- Garanta que esta linha está no final do arquivo!
