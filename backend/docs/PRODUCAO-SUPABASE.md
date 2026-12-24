# Criar o Supabase de PRODUÇÃO (separado do de testes)

O projeto atual (`zhlvrbaupzhjzsyzpbyz`) vira o **de testes**. Este guia cria um
**projeto novo, limpo, pra produção**. Só o passo 1 é seu (exige login na sua
conta Supabase — o Claude não cria projeto por você). O resto é copiar/colar.

> **NÃO delete o projeto de testes.** Ele fica como ambiente de dev.

---

## 1. Criar o projeto (você, no dashboard)
1. https://supabase.com → **New project**.
2. Nome: `nima-prod` (ou o que preferir). Região: **South America (São Paulo)**.
3. **Anote a senha do banco** que você definir (vai precisar). Guarde num lugar seguro.
4. Espere provisionar (~2 min).

## 2. Aplicar o schema (colar e rodar)
1. No projeto novo: **SQL Editor → New query**.
2. Abra `nima-backend/sql/schema_completo.sql`, **copie tudo**, cole no editor.
3. **Run**. Recria as 16 tabelas + índices + constraints (as 21 migrations juntas).
   - Se algum comando reclamar, me manda o erro — ajusto na hora.

## 3. Criar o bucket de fotos (Storage)
As fotos dos pets ficam no Storage. No projeto novo:
- **Storage → New bucket** → nome `animais` → marque **Public bucket** → Create.
- (ou rode `node scripts/criar_bucket_animais.cjs` apontando pro projeto novo.)

## 4. Pegar as chaves novas
No projeto novo: **Settings → API**. Copie:
- **Project URL** → vira `SUPABASE_URL`
- **service_role key** (secreta!) → vira `SUPABASE_SECRET_KEY`

## 5. Apontar o backend pro projeto novo
**Local** (`nima-backend/.env`): troque
```
SUPABASE_URL=<Project URL novo>
SUPABASE_SECRET_KEY=<service_role key novo>
```
Depois `touch src/server.js` (o nodemon recarrega o .env).

**Render** (produção): painel do serviço `nima-backend` → **Environment** →
edite `SUPABASE_URL` e `SUPABASE_SECRET_KEY` com os valores novos → **Save** →
o Render redeploya sozinho.

## 6. (Opcional) Popular com dados de demonstração
Se quiser pets/ONGs/vaquinhas de exemplo pra apresentação (mesma leva de antes):
```
npm run seed
```
Isso cria as ONGs demo, os 14 pets, vaquinhas e eventos **no projeto novo**
(cria também as contas de auth). Se quiser produção **100% limpa**, pule este passo
e cadastre tudo pelo app/painel.

## 7. Conferir
- `curl https://nima-backend-ofc.onrender.com/health` → `{"status":"ok"}`
- Logar no app/painel e ver se lista os dados do projeto novo.

---

## Checklist rápido
- [ ] Projeto `nima-prod` criado (senha do banco guardada)
- [ ] `schema_completo.sql` rodado no SQL Editor
- [ ] Bucket `animais` (público) criado
- [ ] `SUPABASE_URL` + `SUPABASE_SECRET_KEY` trocados (local **e** Render)
- [ ] (opcional) `npm run seed`
- [ ] `/health` ok + app enxergando o banco novo

## Débitos relacionados
- Rotar a senha antiga do Postgres do projeto de testes (foi usada em migrations).
- O n8n **não** usa mais o Postgres do Supabase (usa SQLite no disco) — ver `nima-n8n/render.yaml`.
