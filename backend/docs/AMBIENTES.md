# Ambientes: TESTE (dev) x PRODUÇÃO

Dois bancos Supabase separados. **Nunca desenvolva direto na produção.**

| | TESTE (dev) | PRODUÇÃO |
|---|---|---|
| Supabase | `zhlvrbaupzhjzsyzpbyz` (antigo, **com dados demo**) | `zfkcoegudsvhgujonymr` (novo, **limpo**) |
| Backend | local: `npm run dev` (:3000), lê o `.env` local | **Render** (`nima-backend-ofc.onrender.com`), auto-deploy do `main` |
| n8n (IA) | local: `npx n8n` (:5678) → GPT | (subir no Render perto da apresentação) |
| App | `npx expo start` → acha o backend local; cai pro Render se ele estiver fora | build publicado → Render |
| Web/painel | `npm run dev` com `VITE_API_URL=http://localhost:3000/api` | Hostinger com `VITE_API_URL` = Render |

## Rodar em TESTE (dev)
1. **backend**: `npm run dev` (pasta `backend`) — usa o `.env` local (Supabase de testes).
2. **n8n** (opcional, pra IA com GPT): `npx n8n` e ativar os 2 workflows. Sem ele, a IA cai no determinístico.
3. **app**: `npx expo start` — o `api.js` aponta pro backend local automaticamente.
4. Mexe à vontade: só o banco de **testes** é afetado.

## Subir pra PRODUÇÃO
1. Testou local e está ok? Então `git push origin main` (backend/app/web).
2. **Render redeploya o backend sozinho** ao detectar o push no `main`.
3. ⚠️ **Migração nova?** Rode a MESMA migração no **Supabase de produção** também
   (SQL Editor ou pg). O deploy do código NÃO cria tabela — se esquecer, o código
   novo bate em tabela/coluna que não existe em prod. (No teste você já aplicou ao
   desenvolver; produção é um passo manual à parte.)
4. Conferir: `curl https://nima-backend-ofc.onrender.com/health` → `{"status":"ok"}`.

## Regra de ouro
- **Código** promove por `git push` (Render auto-deploy).
- **Banco (migração)** promove **manualmente** nos DOIS Supabase — teste ao desenvolver, produção ao subir. Não há runner automático.
- Segredos (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `CORS_ORIGIN`, `N8N_*`) ficam nas envs do Render (prod) e no `.env` local (dev) — nunca no git.

Ver também [PRODUCAO-SUPABASE.md](PRODUCAO-SUPABASE.md).
