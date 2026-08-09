# 🌐 Como colocar o Chat IA na internet (para todo mundo acessar)

O servidor já está preparado para subir para qualquer nuvem — é Node.js puro,
sem dependências. Escolha o caminho:

---

## 🟢 Opção 1 — Testar agora (link público imediato)

Enquanto este ambiente está ativo, o site fica disponível em um link público
gerado automaticamente. Qualquer pessoa com o link abre e usa o site:

- Acesse a **prévia ao vivo** (painel LIVE PREVIEW) e copie o endereço
- O link tem o formato `https://3000-XXXX.e2b.app`
- ⚠️ Este link é temporário (vive enquanto a sessão estiver ativa) — use para
  mostrar "como tá ficando" para amigos e clientes agora mesmo.

---

## 🟡 Opção 2 — Deploy grátis no Render (link permanente em ~10 minutos)

O Render é uma nuvem com plano grátis. Passo a passo:

1. Crie uma conta grátis em **https://render.com** (pode entrar com GitHub).
2. Coloque o projeto no GitHub (ou GitLab):
   ```bash
   cd chatgpt-clone
   git init && git add . && git commit -m "Chat IA v2"
   # crie um repositório no GitHub e rode:
   git remote add origin https://github.com/SEU_USUARIO/chat-ia.git
   git push -u origin main
   ```
3. No Render: **New → Blueprint** → selecione o repositório.
   O arquivo `deploy/render.yaml` já está configurado — o Render sobe o
   servidor sozinho. ✅
4. No painel do serviço criado, adicione as **variáveis de ambiente**:
   | Variável | Valor |
   |---|---|
   | `API_KEY` | sua chave de API (fica segura no servidor) |
   | `PROVIDER` | ex.: `groq`, `openai`, `gemini`, `anthropic` |
   | `MODEL` | ex.: `llama-3.3-70b-versatile` |
5. Pronto! O Render te dá um link público tipo `https://chat-ia.onrender.com`
   — compartilhe com todo mundo. 🎉

> 💡 Com `API_KEY` definida no servidor, os visitantes **não precisam
> configurar nada**: o chat já abre funcionando. As configurações no navegador
> continuam disponíveis para quem quiser usar a própria chave (BYOK).

> ⚠️ No plano grátis o serviço "adormece" após ~15 min sem uso e acorda em
> ~30–60s na primeira visita. Perfeito para testar; para produção, o plano
> pago (US$ 7/mês) remove essa espera.

---

## 🔵 Opção 3 — Outras nuvens (todas rodam `node server.js`)

| Serviço | Custo | Como |
|---|---|---|
| **Railway** | ~US$ 5/mês | `railway up` na pasta, define `API_KEY` etc. |
| **Fly.io** | grátis para 1 app pequeno | `fly launch` → `fly deploy` |
| **VPS (qualquer)** | US$ 3–6/mês | `node server.js` com PM2/nginx |
| **Cloudflare Workers** | grátis | requer adaptar para serverless (fale comigo) |

Em todos: defina `API_KEY`, `PROVIDER` e `MODEL` como variáveis de ambiente.

---

## 🔧 Depois do deploy — o que ajustar

- **Domínio próprio (opcional):** no Render, aba *Settings → Custom Domain*
  (ex.: `chat.meusite.com.br`). DNS aponta um CNAME.
- **HTTPS:** o Render já dá HTTPS grátis automaticamente.
- **Manifest/PWA:** os arquivos `manifest.json`, `sw.js` e ícones já estão no
  site — quem abrir pelo celular pode "Adicionar à tela inicial" e o site vira
  um app instalável.

---

## 🔒 Segurança (importante)

- A `API_KEY` fica **somente no servidor** (variável de ambiente) — nunca
  dentro do app/navegador.
- Quem paga os tokens é você (dono da chave). Recomendo colocar um limite:
  ex.: controle por IP no servidor (posso implementar se quiser) ou plano pago.
- O arquivo `data/settings.json` é criado em runtime; no Render use as
  variáveis de ambiente (mais confiável que o disco efêmero).
