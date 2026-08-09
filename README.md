# 💬 Chat IA — Clone do ChatGPT

Um site estilo ChatGPT que roda **no seu computador** e conversa com IA real
usando **a sua própria chave de API**. Nenhum dado seu passa por terceiros: a
chave fica salva apenas em `data/settings.json`, no seu PC.

## 📱 Como usar no celular (Android) — sem instalar nada

**1. Testar agora (mais fácil):** o site já roda em um servidor ao vivo — a
prévia que aparece no chat funciona no celular (o layout é responsivo).

**2. Versão portátil (sem Node):** baixe o arquivo **`mobile.html`** e abra
no Chrome do celular (ou "Adicionar à tela inicial" para virar um atalho de
app). Ele roda 100% no navegador:

- Conecta direto na API escolhida — **Gemini (grátis), Groq (grátis), OpenAI,
  OpenRouter ou Claude** (todos testados e liberados para uso no navegador)
- Chave e conversas ficam salvas no próprio aparelho (localStorage)
- Mesmas funções: streaming, histórico, markdown, tema claro/escuro
- Também disponível em `http://localhost:3000/mobile.html` quando o servidor
  está rodando

> ⚠️ A prévia de arquivo dentro do chat não tem acesso à internet (só visual).
> Para usar de verdade, **baixe o arquivo e abra no Chrome**.

**3. Termux (Node.js de verdade no Android):** para rodar a versão completa
com servidor no próprio celular:

```bash
# 1) Instale o Termux pela F-Droid (a versão da Play Store é desatualizada)
#    https://f-droid.org/packages/com.termux/
# 2) Dentro do Termux:
pkg update && pkg upgrade -y
pkg install nodejs -y

# 3) Copie a pasta chatgpt-clone para o celular (USB, Drive, etc.),
#    mova para Download e acesse:
cd ~/storage/downloads/chatgpt-clone
node server.js

# 4) Abra no Chrome do celular:
#    http://localhost:3000
```

> 💡 No Termux, use `termux-setup-storage` (primeira vez) para liberar acesso
> à pasta Download do celular.

## 🚀 Como rodar (no computador)

Requer [Node.js](https://nodejs.org) (qualquer versão 18+).

```bash
cd chatgpt-clone
node server.js
```

Abra **http://localhost:3000** no navegador.

> Dica: sem Node.js, basta abrir a pasta e dar dois cliques — mas o jeito
> recomendado é o comando acima.

## 🔑 Configurando a chave de API

1. Clique em **Configurações** (no rodapé da barra lateral).
2. Escolha o **provedor** — todos os principais são suportados:

| Provedor | Quanto custa | Onde pegar a chave |
|---|---|---|
| **Groq** | Grátis (tem limites) | https://console.groq.com/keys |
| **Google Gemini** | Tem camada gratuita | https://aistudio.google.com/apikey |
| **OpenAI** | Pago | https://platform.openai.com/api-keys |
| **OpenRouter** | Pago (vários modelos) | https://openrouter.ai/keys |
| **Anthropic Claude** | Pago | https://console.anthropic.com/settings/keys |
| **Personalizado** | Livre | Qualquer API OpenAI-compatível (Ollama, LM Studio, vLLM...) |

3. Escolha o **modelo** (ex.: `llama-3.3-70b-versatile` na Groq, `gemini-2.5-flash` no Gemini).
4. Cole a chave e clique em **Testar conexão** para confirmar.
5. **Salvar configurações** e pronto! 🎉

> 💡 **Sem cartão de crédito?** A **Groq** e o **Gemini** dão chaves gratuitas
> com limite mensal — ótimo para começar sem pagar nada.

## ✨ Funcionalidades

- 🤖 Respostas com IA real, em **tempo real** (streaming)
- 💬 **Histórico de conversas** salvo no navegador, **agrupado por data**
  (Hoje / Ontem / Esta semana / Anteriores) — criar, renomear, excluir
- 💡 **Chips de sugestão** após cada resposta (clique para continuar a conversa)
- ✏️ **Editar mensagens** enviadas (lápis na sua mensagem)
- 🎤 **Ditar mensagem por voz** (botão de microfone no campo de texto)
- 🔊 **Ouvir respostas em voz alta** (botão "Ouvir" em cada resposta)
- 🧠 **Seletor de modelo no topo** — troque o modelo com um clique
- 📱 **PWA instalável** — no celular: "Adicionar à tela inicial" vira um app
- 🔄 Regenerar resposta e parar a geração
- 📝 Markdown completo: negrito, listas, tabelas, citações e **blocos de código com botão copiar**
- 🌙 Tema escuro e claro
- 📱 Responsivo (funciona no celular)
- 🔒 A chave de API nunca sai do seu computador (ou do servidor, via variável de ambiente)

## 🌐 Colocar na internet

Veja o guia completo em **`deploy/DEPLOY.md`** — resumo:

1. **Link público imediato:** use a prévia ao vivo deste ambiente (temporário).
2. **Deploy permanente grátis:** Render (`deploy/render.yaml` já pronto) —
   ~10 min, com `API_KEY` definida no servidor os visitantes nem precisam
   configurar nada.

## 🗂️ Estrutura

```
chatgpt-clone/
├── server.js        # Servidor Node.js (sem dependências externas)
├── deploy/
│   ├── render.yaml  # Configuração pronta para o Render (nuvem grátis)
│   └── DEPLOY.md    # Guia para publicar na internet
├── public/
│   ├── index.html   # Interface
│   ├── style.css    # Estilos (tema claro/escuro)
│   ├── app.js       # Lógica do frontend
│   ├── manifest.json # PWA (instalável no celular)
│   ├── sw.js        # Service worker (cache/offline)
│   ├── icon-*.png   # Ícones do app
│   └── mobile.html  # Versão em arquivo único (sem servidor)
└── data/
    └── settings.json  # Sua chave (criado automaticamente)
```

## ⚠️ Notas

- O histórico fica no `localStorage` do navegador — se trocar de navegador ou
  limpar os dados do site, as conversas são apagadas.
- É um servidor local: **não exponha** a porta na internet com a chave salva.
- Modelos de IA podem errar. Revise respostas importantes.
