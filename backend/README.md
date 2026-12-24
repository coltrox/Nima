# Nima: back-end

API do Nima, usada pelo site, pelo app e pelo painel das ONGs.

## Tecnologias

- **Node.js** e **Express**, para a API
- **Supabase**, para o banco PostgreSQL, o login e os arquivos
- **Multer**, para receber fotos e documentos
- **Helmet** e **express-rate-limit**, para a segurança
- **n8n**, opcional, para a análise com IA

## Como usar

1. Crie um projeto no [Supabase](https://supabase.com) e rode `sql/schema_completo.sql` no SQL Editor.
2. Instale as dependências e copie o arquivo de configuração:

```bash
npm install
cp .env.example .env
```

3. Preencha `SUPABASE_URL` e `SUPABASE_SECRET_KEY` no `.env`.
4. Crie os espaços para as fotos e os documentos:

```bash
node scripts/criar_bucket_animais.cjs
node scripts/criar_bucket_documentos.cjs
```

5. Inicie a API:

```bash
npm run dev
```

A API responde em `http://localhost:3000/api`. Para saber se ela está no ar, abra `http://localhost:3000/health`.

### Rotas

Todas começam com `/api`. Nas rotas com login, envie o token no cabeçalho:

```
Authorization: Bearer seu_token
```

Na coluna **Login**, "ONG" indica rotas da ONG, que o desenvolvedor também acessa.

#### Conta e perfil

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Cria a conta de tutor | Não |
| `POST` | `/auth/register-ong` | Cadastra uma ONG, que fica aguardando aprovação | Não |
| `POST` | `/auth/login` | Entra e devolve o token | Não |
| `GET` | `/auth/profile` | Mostra o próprio perfil | Sim |
| `PUT` | `/auth/profile` | Atualiza o próprio perfil | Sim |
| `POST` | `/auth/documentos` | Envia um documento do tutor | Sim |
| `POST` | `/auth/forgot-password` | Pede o código para trocar a senha | Não |
| `POST` | `/auth/verify-code` | Confere o código | Não |
| `POST` | `/auth/reset-password` | Define a senha nova | Não |
| `POST` | `/auth/complete-profile` | Salva o questionário de adoção | Sim |
| `GET` | `/auth/relatorio` | Mostra a análise do questionário | Sim |

#### Animais

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/animais` | Lista os animais | Sim |
| `GET` | `/animais/:id` | Mostra um animal | Sim |
| `GET` | `/animais/recomendados` | Lista os animais recomendados para o tutor | Sim |
| `GET` | `/animais/desaparecidos` | Mural de desaparecidos | Sim |
| `GET` | `/pets/:id` | Ficha pública do animal | Não |
| `GET` | `/animais/:id/match` | Mostra a compatibilidade salva | Sim |
| `POST` | `/animais/:id/match` | Calcula a compatibilidade com o tutor | Sim |
| `GET` | `/animais/minhas` | Lista os animais da ONG | ONG |
| `POST` | `/animais` | Cadastra um animal | ONG |
| `PUT` | `/animais/:id/vacinas` | Atualiza as vacinas | ONG |
| `PUT` | `/animais/:id/smart-tag` | Vincula uma tag ao animal | ONG |
| `PUT` | `/animais/:id/status` | Muda o status | ONG |
| `POST` | `/animais/:id/fotos` | Adiciona uma foto | ONG |
| `PUT` | `/animais/:id/dono` | Muda o tutor do animal | ONG |
| `DELETE` | `/animais/:id` | Remove um animal | ONG |

#### Pets do tutor

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/animais/meus` | Lista os próprios pets | Sim |
| `POST` | `/animais/meus` | Cadastra um pet | Sim |
| `PUT` | `/animais/meus/:id` | Atualiza um pet | Sim |
| `DELETE` | `/animais/meus/:id` | Remove um pet | Sim |
| `PUT` | `/animais/meus/:id/vacinas` | Atualiza as vacinas do pet | Sim |
| `POST` | `/animais/meus/:id/fotos` | Adiciona uma foto do pet | Sim |
| `GET` | `/favoritos` | Lista os favoritos | Sim |
| `POST` | `/favoritos` | Adiciona um favorito | Sim |
| `DELETE` | `/favoritos/:animalId` | Remove um favorito | Sim |
| `GET` | `/guias` | Lista os guias de cuidado | Sim |

#### Adoção

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `POST` | `/solicitacoes` | Pede a adoção de um animal | Sim |
| `GET` | `/solicitacoes/minhas` | Lista os próprios pedidos | Sim |
| `GET` | `/solicitacoes` | Lista os pedidos recebidos pela ONG | ONG |
| `PUT` | `/solicitacoes/:id` | Aprova ou recusa um pedido | ONG |
| `PUT` | `/solicitacoes/:id/entregar` | Confirma a entrega do animal | ONG |

#### Patinhas (tags NFC)

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/tag/:smart_tag_id` | Lê a tag | Não |
| `POST` | `/tag/:smart_tag_id/leitura` | Lê a tag e registra o local | Não |
| `GET` | `/animais/:id/leituras` | Histórico de leituras da tag | Sim |
| `GET` | `/patinhas/minhas` | Lista as Patinhas do tutor | Sim |
| `POST` | `/patinhas/resgatar` | Resgata uma Patinha pelo código | Sim |
| `POST` | `/patinhas/pedidos` | Pede uma Patinha | Sim |
| `GET` | `/patinhas/pedidos/meus` | Lista os próprios pedidos de Patinha | Sim |
| `DELETE` | `/patinhas/pedidos/:id` | Cancela um pedido | Sim |
| `GET` | `/tags/minhas` | Lista as tags da ONG | ONG |
| `PUT` | `/tags/:id/vincular` | Vincula a tag a um animal | ONG |
| `PUT` | `/tags/:id/desvincular` | Desfaz o vínculo | ONG |
| `PUT` | `/tags/:id/reservar` | Reserva a tag para um tutor | ONG |
| `DELETE` | `/tags/:id/reserva` | Cancela a reserva | ONG |
| `GET` | `/ong/patinhas/pedidos` | Lista os pedidos feitos à ONG | ONG |
| `PUT` | `/ong/patinhas/pedidos/:id` | Responde a um pedido | ONG |
| `GET` | `/totem/ongs` | Lista as ONGs para o totem | Não |
| `GET` | `/totem/ongs/:ongId/tags` | Lista as tags disponíveis da ONG | Não |

#### ONGs e equipe

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/ongs` | Lista as ONGs | Sim |
| `GET` | `/ong/equipe` | Lista a equipe da ONG | ONG |
| `POST` | `/ong/equipe` | Adiciona uma pessoa à equipe | ONG |
| `PATCH` | `/ong/equipe/:id/ativo` | Ativa ou suspende uma pessoa | ONG |
| `PATCH` | `/ong/equipe/:id/permissoes` | Muda as permissões de uma pessoa | ONG |
| `GET` | `/ong/atividades` | Registro de atividades da ONG | ONG |

#### Eventos

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/eventos` | Lista os eventos | Sim |
| `POST` | `/eventos/:id/participacoes` | Participa de um evento | Sim |
| `GET` | `/eventos/minhas-participacoes` | Lista as próprias participações | Sim |
| `DELETE` | `/eventos/participacoes/:id/sair` | Sai de um evento | Sim |
| `GET` | `/eventos/meus` | Lista os eventos da ONG | ONG |
| `POST` | `/eventos` | Cria um evento | ONG |
| `PUT` | `/eventos/:id` | Atualiza um evento | ONG |
| `DELETE` | `/eventos/:id` | Remove um evento | ONG |
| `GET` | `/eventos/participacoes` | Lista os participantes dos eventos da ONG | ONG |
| `PUT` | `/eventos/participacoes/:id` | Aceita ou recusa uma participação | ONG |
| `PUT` | `/eventos/participacoes/:id/presenca` | Marca a presença | ONG |
| `POST` | `/eventos/participacoes/:id/patinha` | Entrega uma Patinha ao participante | ONG |

#### Voluntariado

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/vagas` | Lista as vagas | Sim |
| `POST` | `/vagas/:id/inscricoes` | Faz a inscrição em uma vaga | Sim |
| `GET` | `/vagas/minhas` | Lista as vagas da ONG | ONG |
| `POST` | `/vagas` | Cria uma vaga | ONG |
| `DELETE` | `/vagas/:id` | Remove uma vaga | ONG |
| `GET` | `/vagas/inscricoes` | Lista as inscrições recebidas | ONG |
| `PUT` | `/vagas/inscricoes/:id` | Aceita ou recusa uma inscrição | ONG |

#### Vaquinhas

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/vaquinhas` | Lista as vaquinhas ativas | Sim |
| `GET` | `/vaquinhas/:id` | Mostra uma vaquinha | Sim |
| `GET` | `/vaquinhas/minhas` | Lista as vaquinhas da ONG | ONG |
| `POST` | `/vaquinhas` | Cria uma vaquinha | ONG |
| `PUT` | `/vaquinhas/:id` | Atualiza uma vaquinha | ONG |

#### Painel do desenvolvedor

| Método | Rota | O que faz | Login |
| :--- | :--- | :--- | :--- |
| `GET` | `/dev/overview` | Resumo geral | Desenvolvedor |
| `GET` | `/dev/ongs` | Lista as ONGs | Desenvolvedor |
| `PATCH` | `/dev/ongs/:id/homologar` | Aprova ou recusa uma ONG | Desenvolvedor |
| `PUT` | `/dev/ongs/:id` | Atualiza uma ONG | Desenvolvedor |
| `PUT` | `/dev/ongs/:id/tags` | Define quantas tags a ONG tem | Desenvolvedor |
| `GET` | `/dev/usuarios` | Lista os usuários | Desenvolvedor |
| `POST` | `/dev/usuarios` | Cria um usuário | Desenvolvedor |
| `PATCH` | `/dev/usuarios/:id/ativo` | Ativa ou suspende um usuário | Desenvolvedor |
| `GET` | `/dev/tags` | Lista as tags | Desenvolvedor |
| `POST` | `/dev/tags` | Cria tags em lote | Desenvolvedor |
| `DELETE` | `/dev/tags/:id` | Remove uma tag | Desenvolvedor |
| `GET` | `/dev/guias` | Lista os guias | Desenvolvedor |
| `POST` | `/dev/guias` | Cria um guia | Desenvolvedor |
| `PUT` | `/dev/guias/:id` | Atualiza um guia | Desenvolvedor |
| `DELETE` | `/dev/guias/:id` | Remove um guia | Desenvolvedor |
| `GET` | `/dev/patinhas/pedidos` | Lista as compras de Patinha | Desenvolvedor |
| `PUT` | `/dev/patinhas/pedidos/:id` | Responde a uma compra | Desenvolvedor |
