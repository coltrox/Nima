import { Router } from 'express';
import multer from 'multer';
import { AnimalController } from '../controladores/AnimalController.js';
import { verificarToken, verificarCargo } from '../middlewares/authMiddleware.js';

const router = Router();

// Upload em memória (o buffer vai direto pro Supabase Storage). Limite 5 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Feed recomendado do tutor (precisa vir antes de '/animais/:id' para não colidir) — RF06
router.get('/animais/recomendados', verificarToken, AnimalController.recomendados);

// Mural de desaparecidos (antes de '/animais/:id') — RF15
router.get('/animais/desaparecidos', verificarToken, AnimalController.desaparecidos);

// Acervo da ONG logada (antes de '/animais/:id' para não colidir)
router.get('/animais/minhas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.listarMinhas);

// Ficha pública do pet por id (antiperda) — PÚBLICA, sem auth. Usada pela web /pets/:id.
router.get('/pets/:id', AnimalController.fichaPublica);

// Listagem geral e ficha pública/detalhe
router.get('/animais', verificarToken, AnimalController.listarTodos);
router.get('/animais/:id', verificarToken, AnimalController.buscarPorId);

// Cadastro e manutenção (restrito a ONG/admin) — RF11, RF12, RF13, RF10/RF15
router.post('/animais', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.cadastrar);
router.put('/animais/:id/vacinas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.atualizarProntuarioVacinas);
router.put('/animais/:id/smart-tag', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.vincularSmartTag);
router.put('/animais/:id/status', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.atualizarStatus);
router.post('/animais/:id/fotos', verificarToken, verificarCargo(['ong', 'desenvolvedor']), upload.single('foto'), AnimalController.adicionarFoto);
router.put('/animais/:id/dono', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.atualizarDono);
router.delete('/animais/:id', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.remover);

export default router;
