# Nima

Plataforma de adoção responsável de pets. Foi o meu TCC, feito em equipe.

## Partes do projeto

| Pasta | O que é |
| :--- | :--- |
| [`backend`](backend) | API usada por todas as partes |
| [`web`](web) | Site e painel das ONGs |
| [`app`](app) | Aplicativo de celular |
| [`n8n`](n8n) | Automação que faz a análise com IA |

## Tecnologias

- **Back-end:** Node.js, Express e Supabase (PostgreSQL)
- **Site:** React, Vite e Styled Components
- **App:** React Native e Expo
- **IA:** n8n e OpenAI

## Como usar

Você precisa do Node.js 20 ou mais novo, de um projeto no [Supabase](https://supabase.com) e do Expo Go no celular.

Baixe o projeto e instale tudo:

```bash
git clone https://github.com/coltrox/nima.git
cd nima
npm run setup
```

Preencha `SUPABASE_URL` e `SUPABASE_SECRET_KEY` no arquivo `backend/.env`. O passo a passo do banco está no [README do back-end](backend/README.md).

Inicie o back-end, o site e o app com um comando só:

```bash
npm run dev
```

- **API:** `http://localhost:3000`
- **Site:** `http://localhost:5173`
- **App:** leia o QR code com o Expo Go. O celular e o computador devem estar na mesma rede Wi-Fi.

Para parar tudo, aperte `Ctrl + C`.

Para iniciar uma parte só, use `npm run dev:backend`, `npm run dev:web` ou `npm run dev:app`.

O n8n é opcional. Sem ele, a API calcula a compatibilidade sozinha.
