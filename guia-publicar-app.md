# 📱 Guia: Transformar o Chat IA em App (Play Store + App Store)

> **Resumo em 1 minuto:** você não precisa reescrever o site. Basta (1) hospedar
> um backend simples para segurar a chave de API, (2) empacotar com **Capacitor**
> (seu HTML/JS vira app nativo), e (3) criar as contas de desenvolvedor:
> **Google Play = US$ 25 (única)** e **Apple = US$ 99/ano**. Prazo realista:
> **2 a 4 semanas** para publicar nas duas lojas.

---

## ⚠️ Antes de tudo: o que PRECISA mudar no seu app

O site atual guarda a chave de API **no aparelho do usuário** e o servidor roda
**na sua máquina**. Para um app público isso não funciona:

| Problema | Consequência |
|---|---|
| Chave de API embutida no app | Em **horas** alguém extrai e usa sua chave → conta estourada |
| Servidor `localhost` | Ninguém mais acessa — só você |
| App sem backend | Sem login, sem sincronização, sem controle de uso |

**Solução:** hospedar um backend simples (sua chave fica lá, os usuários nunca
a veem). O código `server.js` que já temos é praticamente esse backend — só
precisa subir para a nuvem.

### Opções de hospedagem (baratas)

| Serviço | Custo | Notas |
|---|---|---|
| **Cloudflare Workers** | Grátis (100 mil req/dia) | Perfeito p/ proxy de API; fácil |
| **Railway** | ~US$ 5/mês | Node.js sem configuração |
| **Render** | Grátis (adormece) / US$ 7 | Bom p/ começar |
| **Fly.io / Vercel** | Grátis–US$ 20 | Alternativas sólidas |

> 💡 **Estratégia de custo de tokens:** quem paga a conta de IA é você (a chave
> é sua). Opções: (a) app grátis com **limite diário por usuário** (ex.: 20
> mensagens/dia), (b) plano pago, ou (c) modo "BYOK" — usuário avançado cola a
> própria chave (funciona já hoje no seu site).

---

## 🧭 As 3 rotas para virar app

| Rota | Esforço | Android | iPhone | Custo extra |
|---|---|---|---|---|
| **A. PWA instalável** | Baixo | ✅ instala pelo Chrome | ✅ instala pelo Safari | R$ 0 |
| **B. Capacitor** (recomendada) | Médio | ✅ Play Store | ✅ App Store | US$ 25 + US$ 99/ano |
| **C. Flutter/React Native** | Alto | ✅ | ✅ | igual + meses de dev |

### Rota A — PWA (grátis, para começar hoje)
Adicione `manifest.json` + service worker ao site. No celular: "Adicionar à
tela inicial" → vira app com ícone e tela cheia. **Não entra na App Store**,
mas resolve 90% da necessidade de "ter no celular".

### Rota B — Capacitor (a recomendada para as lojas)
Empacota seu HTML/JS/JS em um app nativo com WebView:

```bash
npm install @capacitor/core @capacitor/cli
npx cap init "Chat IA" "br.com.seudominio.chatia" --web-dir=public
npm install @capacitor/android @capacitor/ios
npx cap add android
npx cap add ios        # só funciona em Mac (ou use CI, abaixo)
npx cap sync
# depois: abrir no Android Studio / Xcode e gerar o APK/AAB/IPA
```

> Sem Mac? Use **Codemagic**, **GitHub Actions** (macOS runner) ou **EAS Build**
> — eles compilam o iOS na nuvem. (~US$ 0–30/mês conforme o plano.)

---

## 🟢 Google Play Store (Android) — passo a passo

1. **Conta de desenvolvedor** → https://play.google.com/console — **US$ 25,
   pagamento único** [1](https://www.iconikai.com/blog/google-play-developer-account-fee-2026)
2. **Verificação de identidade**: documento (RG/CNH) + selfie; o nome do
   documento precisa bater com o do cartão de pagamento. Ative 2FA.
3. ⚠️ **Novidade importante:** contas pessoais novas precisam fazer um
   **teste fechado com 12 testadores por 14 dias** antes de publicar em
   produção [1](https://www.iconikai.com/blog/google-play-developer-account-fee-2026)
   → use Testers via "Closed testing" (os testadores só precisam de um
   link + aceitar o convite).
4. **Gerar o app assinado**: Android Studio → Build → Generate Signed
   Bundle/APK → **.aab** (assinatura = keystore; guarde com senha!).
5. **Ficha da loja**: ícone (512×512), capa (1024×500), **screenshots**
   (mínimo 2; recomendo 6–8), descrição, categoria, classificação etária
   (questionário) e formulário **"Segurança dos dados"** (data safety).
6. **Política de privacidade**: obrigatória — precisa de uma URL pública
   (pode hospedar uma página simples no seu próprio site).
7. **Enviar para revisão** — normalmente 2–7 dias úteis.

> 💰 **Se quiser cobrar** por planos no app: precisa de conta de empresa
> (CNPJ) + processador de pagamento. Para começar: **grátis com limite**.

---

## 🍎 Apple App Store (iPhone) — passo a passo

1. **Conta de desenvolvedor** → https://developer.apple.com — **US$ 99/ano**
   (renova todo ano; sem pagar, o app sai da loja) [2](https://www.groovyweb.co/blog/how-much-does-it-cost-app-store)
2. **Mac com Xcode** (ou CI na nuvem: Codemagic/GitHub Actions/EAS).
3. `npx cap add ios` → abrir no Xcode → configurar **assinatura** (certificado
   + provisioning; o Xcode gerencia automaticamente com sua conta).
4. **App Store Connect** → criar app → preencher ficha: ícones, **screenshots
   (6.7" e 6.5")**, descrição, **privacy labels** (o que o app coleta).
5. **TestFlight** para testar com até **10.000 testadores** antes do
   lançamento [3](https://www.trifleck.com/blog/what-does-the-99-apple-developer-get-you).
6. ⚠️ **Regra 4.2 da Apple:** apps que são só um "site dentro de um WebView"
   podem ser **rejeitados**. Para passar com folga:
   - O app precisa ter função real (chat funciona, históricos, etc.) e
   - Adicione pelo menos 1–2 recursos nativos (ex.: notificações push,
     compartilhar, atalho de voz/Siri, widget).
7. **Enviar para revisão** — normalmente 24–48h.

---

## 💸 Custos totais (resumo realista)

| Item | Custo |
|---|---|
| Google Play (única) | **US$ 25** |
| Apple Developer (anual) | **US$ 99/ano** |
| Backend hospedado | US$ 0–20/mês |
| Tokens de IA (seus usuários) | variável (limite por usuário!) |
| CI para build iOS (se não tiver Mac) | US$ 0–30/mês |
| CNPJ (só se for cobrar) | R$ 0–150/mês |

**Custo mínimo para publicar: ~US$ 124 + backend.** Você pode começar na
Google Play (mais barata e sem Mac) e fazer a Apple depois.

---

## 🚫 Alternativa rápida (sem loja)

- **APK direto**: gere o APK no Android Studio e compartilhe o link — amigos
  instalam com "permitir fontes desconhecidas". Grátis e em 1 dia.
- **TestFlight**: beta do iPhone sem publicar (precisa da conta US$ 99).
- **PWA**: link no WhatsApp → abre como app no celular. ZERO custo, hoje.

---

## ✅ Checklist final (ordem recomendada)

- [ ] Escolher nome + domínio do app (ex.: `meuchatia.com.br`)
- [ ] Hospedar o backend (`server.js` na nuvem) com sua chave
- [ ] Trocar o endereço da API no app para o domínio público
- [ ] Criar política de privacidade (obrigatória nas 2 lojas) — mencione LGPD
- [ ] Fazer logo + ícone + screenshots (6–8 telas bonitas)
- [ ] Publicar **APK direto** para testar com amigos (1º dia)
- [ ] Conta Google Play (US$ 25) → teste fechado 12 testadores/14 dias
- [ ] Publicar na Play Store
- [ ] Conta Apple (US$ 99) → TestFlight → revisão → App Store
- [ ] Adicionar 1–2 recursos nativos (push/notificação) para passar na Apple

---

## ⏱️ Linha do tempo realista

| Semana | O que fazer |
|---|---|
| 1 | Backend na nuvem + APK direto + testar com amigos |
| 2 | Conta Google Play + teste fechado (14 dias) + ficha da loja |
| 3 | Publicação Play + conta Apple + TestFlight |
| 4 | Ajustes da revisão da Apple → lançamento nas duas lojas 🎉 |

> Quer ajuda? Posso: subir o backend para a nuvem (configurar o deploy),
> criar o manifesto PWA, gerar ícone e screenshots, ou montar a página de
> política de privacidade. É só pedir!
