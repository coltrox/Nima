# Nima: n8n

Automação que analisa as respostas do questionário de adoção com IA. O uso é opcional: sem ela, a API faz o cálculo sozinha.

## Tecnologias

- **n8n**, para a automação
- **OpenAI**, para escrever a análise e a nota

## Como usar

1. Inicie o n8n:

```bash
npx n8n
```

2. Abra `http://localhost:5678` e crie a conta local.
3. Importe os arquivos `nima-analise-adocao.json` e `nima-vitrine.json`.
4. Em **Credentials**, cadastre a sua chave da OpenAI e escolha essa credencial nos nós da OpenAI.
5. Ative os dois fluxos.
6. No `backend/.env`, preencha os endereços:

```env
N8N_ADOCAO_WEBHOOK_URL=http://localhost:5678/webhook/nima-analise-adocao
N8N_VITRINE_WEBHOOK_URL=http://localhost:5678/webhook/nima-vitrine
```

O arquivo `render.yaml` serve para publicar o n8n no Render.
