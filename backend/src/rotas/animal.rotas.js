import { Router } from 'express';
import { AnimalController } from '../controladores/AnimalController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js'; // Importação nomeada corrigida

const router = Router();

// Exemplos de aplicação direta com o seu req.userCargo mapeado:
router.post('/animais', verificarToken, verificarCargo(['ong', 'admin']), AnimalController.cadastrar);
router.get('/animais', verificarToken, AnimalController.listarTodos);
router.put('/animais/:id/vacinas', verificarToken, verificarCargo(['ong', 'admin']), AnimalController.atualizarProntuarioVacinas);

export default router;