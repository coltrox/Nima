# n8n — Análise de Adoção por IA (Nima)

Workflow que recebe as respostas do questionário, chama a **OpenAI** com o prompt de
avaliação e devolve o parecer + nota para o backend. Arquivo: [`nima-analise-adocao.json`](./nima-analise-adocao.json).

```
Webhook (POST /nima-analise-adocao)
   → Montar Prompt (formata as respostas)
   → OpenAI Chat (gpt-4o-mini)
   → Extrair Parecer + Nota (pega o texto e a "Nota Final: X/100")
   → Responder ao Backend  →  { "relatorio": "...", "score": 87 }
```

O backend (`src/servicos/n8nService.js`) manda `{ tutor, respostas }` para a
`N8N_WEBHOOK_URL` e já sabe ler tanto `{ relatorio, score }` quanto texto puro.

---

## 1. Rodar o n8n localmente

Escolha um dos dois:

```bash
# opção A — npx (precisa Node 20+)
npx n8n

# opção B — Docker (recomendado; dados persistidos no volume)
docker run -it --rm -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Abra `http://localhost:5678` e crie a conta local (fica só na sua máquina).

## 2. Importar o workflow

No n8n: **⋯ (menu) → Import from File →** selecione `n8n/nima-analise-adocao.json`.

## 3. Adicionar a credencial da OpenAI

1. **Credentials → New → OpenAI** → cole sua API key (platform.openai.com/api-keys).
2. Abra o nó **OpenAI Chat** e selecione essa credencial no campo *Credential to connect with*.
   (O nó usa a autenticação predefinida da OpenAI — a key **não** fica salva no JSON.)

> Modelo padrão: `gpt-4o-mini` (barato e bom). Para trocar, edite o campo `model` no nó OpenAI Chat.

## 4. Ativar e pegar a URL do webhook

- Ligue o toggle **Active** (canto superior direito).
- A URL de **produção** fica: `http://localhost:5678/webhook/nima-analise-adocao`
- Para testar no editor use o botão **Listen for test event** → URL `.../webhook-test/nima-analise-adocao`

## 5. Conectar o backend

No `.env` do backend (e no painel do Render) defina:

```
N8N_WEBHOOK_URL=http://localhost:5678/webhook/nima-analise-adocao
```

Reinicie o backend. Agora `POST /api/auth/complete-profile` passa a devolver
`analise.status = "concluido"`, o `relatorio_ia` e o `score_ia`.

### Teste rápido (sem o app)
```bash
curl -X POST http://localhost:5678/webhook/nima-analise-adocao \
  -H "Content-Type: application/json" \
  -d '{"tutor":{"nome":"Teste"},"respostas":{"1. Tempo disponível":"6h/dia","11. Espécie desejada":"Cão"}}'
```
Deve voltar um JSON com `relatorio` (markdown) e `score`.

---

## 6. Subir o n8n no Render (deixar o fluxo "on")

1. **New → Web Service → Deploy an existing image** → imagem `docker.n8n.io/n8nio/n8n:latest`.
2. **Disk**: adicione um disco (ex.: 1GB) montado em `/home/node/.n8n` — sem isso o n8n perde workflows/credenciais a cada deploy.
3. **Environment** (variáveis):
   ```
   N8N_HOST=<seu-servico>.onrender.com
   N8N_PROTOCOL=https
   WEBHOOK_URL=https://<seu-servico>.onrender.com/
   N8N_PORT=10000                 # bata com a porta que o Render expõe
   N8N_ENCRYPTION_KEY=<uma-string-longa-aleatoria>
   GENERIC_TIMEZONE=America/Sao_Paulo
   ```
4. Faça o deploy, abra a URL, importe o workflow e recadastre a credencial da OpenAI.
5. No backend (Render), atualize `N8N_WEBHOOK_URL` para
   `https://<seu-servico-n8n>.onrender.com/webhook/nima-analise-adocao`.

> ⚠️ Free tier do Render **hiberna** por inatividade — o primeiro request ao n8n pode
> demorar ~50s (ou falhar por timeout na análise). Para um fluxo sempre-on, use uma
> instância paga do Render, ou n8n Cloud / Railway. O backend não quebra se o n8n
> estiver fora: a análise só fica com `status = "pendente"`.
