import express from 'express';
import { salvarQuestionario, obterRelatorio } from '../controladores/questionarioController.js';
import { verificarToken as authMiddleware } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Salva as respostas, dispara a análise da IA (n8n) e retorna o parecer + recomendações
router.post('/complete-profile', authMiddleware, salvarQuestionario);

// Consulta o parecer da IA já gerado para o tutor logado
router.get('/relatorio', authMiddleware, obterRelatorio);

export default router;
