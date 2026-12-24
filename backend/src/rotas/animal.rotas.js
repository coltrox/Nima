import { Router } from 'express';
import multer from 'multer';
import { AnimalController } from '../controladores/AnimalController.js';
import { MatchController } from '../controladores/MatchController.js';
import { verificarToken, verificarCargo, exigirPermissao } from '../middlewares/authMiddleware.js';

const router = Router();

// Upload em memória (o buffer vai direto pro Supabase Storage). Limite 5 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Feed recomendado do tutor (precisa vir antes de '/animais/:id' para não colidir) — RF06
router.get('/animais/recomendados', verificarToken, AnimalController.recomendados);

// Mural de desaparecidos (antes de '/animais/:id') — RF15
router.get('/animais/desaparecidos', verificarToken, AnimalController.desaparecidos);

// Acervo da ONG logada (antes de '/animais/:id' para não colidir)
router.get('/animais/minhas', verificarToken, verificarCargo(['ong', 'desenvolvedor']), AnimalController.listarMinhas);

// Pets do TUTOR (registrados por ele no app). Qualquer usuário logado — o
// escopo é sempre `tutor_id = req.userId`, então ninguém vê o pet de outro.
// Precisa vir antes de '/animais/:id' para não ser capturado por ele.
router.get('/animais/meus', verificarToken, AnimalController.listarMeus);
router.post('/animais/meus', verificarToken, AnimalController.cadastrarMeu);
router.put('/animais/meus/:id', verificarToken, AnimalController.atualizarMeu);
router.delete('/animais/meus/:id', verificarToken, AnimalController.removerMeu);
// Carteira de vacinação editável pelo TUTOR — só nos pets dele (cadastrados ou
// adotados, ambos com tutor_id = req.userId). Antes de '/animais/:id'.
router.put('/animais/meus/:id/vacinas', verificarToken, AnimalController.atualizarVacinasMeu);
// Foto do pet do tutor (upload multipart). Escopo por tutor_id no controller.
router.post('/animais/meus/:id/fotos', verificarToken, upload.single('foto'), AnimalController.adicionarFotoMeu);

// Match sob demanda (adotante × este pet): GET traz o salvo, POST calcula/salva.
router.get('/animais/:id/match', verificarToken, MatchController.obter);
router.post('/animais/:id/match', verificarToken, MatchController.ver);

// Ficha pública do pet por id (antiperda) — PÚBLICA, sem auth. Usada pela web /pets/:id.
router.get('/pets/:id', AnimalController.fichaPublica);

// Listagem geral e ficha pública/detalhe
router.get('/animais', verificarToken, AnimalController.listarTodos);
router.get('/animais/:id', verificarToken, AnimalController.buscarPorId);

// Cadastro e manutenção (restrito a ONG/admin) — RF11, RF12, RF13, RF10/RF15
// Escrita exige a permissão 'animais' — membro sem ela só enxerga o acervo.
const escritaAnimais = [verificarToken, verificarCargo(['ong', 'desenvolvedor']), exigirPermissao('animais')];

router.post('/animais', escritaAnimais, AnimalController.cadastrar);
router.put('/animais/:id/vacinas', escritaAnimais, AnimalController.atualizarProntuarioVacinas);
router.put('/animais/:id/smart-tag', escritaAnimais, AnimalController.vincularSmartTag);
router.put('/animais/:id/status', escritaAnimais, AnimalController.atualizarStatus);
router.post('/animais/:id/fotos', escritaAnimais, upload.single('foto'), AnimalController.adicionarFoto);
router.put('/animais/:id/dono', escritaAnimais, AnimalController.atualizarDono);
router.delete('/animais/:id', escritaAnimais, AnimalController.remover);

export default router;
