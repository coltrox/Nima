import 'dotenv/config';
import app from './app.js';

const PORT = process.env.PORT || 3000;

// As contas de demonstração são criadas sob demanda via `npm run seed`,
// não a cada boot — mantém o start no Render limpo e rápido.
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor backend rodando na porta ${PORT}`);
    console.log(`🔗 API base ativa em: http://localhost:${PORT}`);
});
