import { Router } from 'express';
import { OngController } from '../controladores/OngController.js';
import { TagController } from '../controladores/TagController.js'; // Ajuste o nome/caminho conforme seu projeto

const router = Router();

// Rota pública para listar ONGs no Totem
router.get('/totem/ongs', OngController.listar);

// Rota pública para listar Tags disponíveis de uma ONG específica
router.get('/totem/ongs/:ongId/tags', TagController.listarDisponiveis); 

export default router;
