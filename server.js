/*
 * ============================================================
 *  ChatGPT Clone — servidor local (sem dependências externas)
 *  ------------------------------------------------------------
 *  - Serve os arquivos estáticos de /public
 *  - Guarda sua chave de API em data/settings.json (nunca vai
 *    para o navegador)
 *  - Proxy de streaming para: OpenAI, Groq, OpenRouter,
 *    Google Gemini, Anthropic Claude ou qualquer API
 *    compatível com OpenAI (base URL personalizada)
 *  - Rode com: node server.js
 * ============================================================
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

/* ---------------- Persistência das configurações ---------------- */

function loadSettings() {
  // Variáveis de ambiente (PROVIDER, API_KEY, MODEL, BASE_URL) valem mais que
  // o arquivo salvo — ideal para hospedar na nuvem sem expor a chave no app.
  let s = {};
  try { s = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) || {}; } catch { /* sem arquivo ainda */ }
  return {
    provider: process.env.PROVIDER || s.provider || 'openai',
    apiKey: process.env.API_KEY || s.apiKey || '',
    model: process.env.MODEL || s.model || '',
    baseUrl: process.env.BASE_URL || s.baseUrl || '',
  };
}

function saveSettings(s) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2));
}

/* -------------------- Configuração dos provedores -------------------- */

const PROVIDERS = {
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o3-mini', 'gpt-4-turbo'],
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  groq: {
    label: 'Groq (grátis)',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-2.5-32b', 'gemma2-9b-it', 'mixtral-8x7b-32768'],
    keyUrl: 'https://console.groq.com/keys',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    models: ['openai/gpt-4o-mini', 'openai/gpt-4o', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.3-70b-instruct'],
    keyUrl: 'https://openrouter.ai/keys',
  },
  gemini: {
    label: 'Google Gemini (grátis)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-flash'],
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  anthropic: {
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-opus-4-20250514', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  custom: {
    label: 'Personalizado (OpenAI-compatível)',
    baseUrl: '',
    defaultModel: '',
    models: [],
    keyUrl: '',
  },
};

function resolveProvider(settings) {
  const p = PROVIDERS[settings.provider] || PROVIDERS.openai;
  const baseUrl = settings.provider === 'custom' ? (settings.baseUrl || '').replace(/\/+$/, '') : p.baseUrl;
  const model = (settings.model || '').trim() || p.defaultModel;
  return { ...p, baseUrl, model };
}

/* --------------------- Chamadas aos provedores --------------------- */

// Converte o histórico {role, content} para o formato de cada API
function buildBody(provider, settings, messages) {
  const { model, baseUrl } = resolveProvider(settings);
  const last = messages[messages.length - 1];

  if (provider === 'gemini') {
    const contents = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    return {
      url: `${baseUrl}/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(settings.apiKey)}`,
      headers: {},
      body: JSON.stringify({ contents, generationConfig: { temperature: 0.9, maxOutputTokens: 8192 } }),
    };
  }

  if (provider === 'anthropic') {
    // Claude: a última mensagem precisa ser do usuário
    if (last && last.role === 'assistant') {
      messages = [...messages, { role: 'user', content: '[continue]' }];
    }
    const msgs = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.content }));
    return {
      url: `${baseUrl}/v1/messages`,
      headers: {
        'x-api-key': settings.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model, messages: msgs, max_tokens: 4096, stream: true }),
    };
  }

  // OpenAI-compatível (OpenAI, Groq, OpenRouter, custom)
  const headers = { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' };
  if (provider === 'openrouter') headers['HTTP-Referer'] = 'http://localhost:3000';
  return {
    url: `${baseUrl}/chat/completions`,
    headers,
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.9 }),
  };
}

// Lê eventos SSE do provedor e chama onText para cada trecho de texto
async function streamFromProvider(provider, settings, messages, onText, onDone, onError, signal) {
  const { body, url, headers } = buildBody(provider, settings, messages);
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body, signal });
  } catch (e) {
    if (e.name === 'AbortError') return onDone('aborted');
    return onError('Falha de rede ao falar com a API. Verifique sua conexão.');
  }
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j.error?.message || j.message || JSON.stringify(j).slice(0, 300);
    } catch {
      detail = (await res.text()).slice(0, 300);
    }
    return onError(`A API respondeu com erro ${res.status}: ${detail}`);
  }
  if (!res.body) return onError('A API não retornou um corpo de resposta.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      if (provider === 'anthropic') {
        // Eventos: event: content_block_delta / data: {...}
        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const raw = buffer.slice(0, idx); buffer = buffer.slice(idx + 2);
          const dataLine = raw.split('\n').find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          try {
            const ev = JSON.parse(dataLine.slice(5).trim());
            if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
              text += ev.delta.text; onText(ev.delta.text);
            }
            if (ev.type === 'message_delta' && ev.usage?.output_tokens === 0) { /* fim sinalizado por stream end */ }
          } catch { /* ignora */ }
        }
      } else if (provider === 'gemini') {
        let idx;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, idx); buffer = buffer.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const ev = JSON.parse(payload);
            const part = ev.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
            if (part) { text += part; onText(part); }
          } catch { /* ignora */ }
        }
      } else {
        // OpenAI-compatível: linhas "data: {...}"
        let idx;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, idx); buffer = buffer.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const ev = JSON.parse(payload);
            const delta = ev.choices?.[0]?.delta;
            const part = delta?.content || '';
            if (part) { text += part; onText(part); }
          } catch { /* ignora */ }
        }
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') return onDone('aborted');
    return onError('Erro ao ler a resposta da API.');
  }

  if (!text) {
    // Algumas APIs não retornam texto se a chave é inválida, mas retornam 200
    return onError('A API não retornou nenhum texto. Verifique sua chave e modelo.');
  }
  onDone('ok');
}

/* ------------------------- Teste de conexão ------------------------- */

async function testConnection(settings) {
  const provider = settings.provider;
  if (!settings.apiKey) return { ok: false, message: 'Nenhuma chave de API definida.' };
  const { model, baseUrl } = resolveProvider(settings);
  const signal = AbortSignal.timeout(20000);

  try {
    if (provider === 'gemini') {
      const r = await fetch(`${baseUrl}/models?key=${encodeURIComponent(settings.apiKey)}`, { signal });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        return { ok: false, message: j.error?.message || `Erro ${r.status}` };
      }
      const j = await r.json();
      const ok = j.models?.some((m) => m.name === `models/${model}`);
      return { ok, message: ok ? 'Chave válida!' : `Chave válida, mas o modelo "${model}" não foi encontrado.` };
    }

    if (provider === 'anthropic') {
      const r = await fetch(`${baseUrl}/v1/models`, {
        headers: { 'x-api-key': settings.apiKey, 'anthropic-version': '2023-06-01' },
        signal,
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        return { ok: false, message: j.error?.message || `Erro ${r.status}` };
      }
      return { ok: true, message: 'Chave válida!' };
    }

    // OpenAI-compatível
    const r = await fetch(`${baseUrl}/models`, { headers: { Authorization: `Bearer ${settings.apiKey}` }, signal });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      return { ok: false, message: j.error?.message || `Erro ${r.status}` };
    }
    const j = await r.json();
    const ok = !model || j.data?.some((m) => m.id === model);
    return { ok, message: ok ? 'Chave válida!' : `Chave válida, mas o modelo "${model}" não foi encontrado.` };
  } catch (e) {
    return { ok: false, message: 'Falha de rede ao testar a conexão.' };
  }
}

/* ------------------------- Servidor HTTP ------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // CORS (útil para acesso via preview externo)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  /* ------------------------------ API ------------------------------ */
  if (url.pathname === '/api/settings' && req.method === 'GET') {
    const s = loadSettings();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      provider: s.provider,
      model: s.model,
      baseUrl: s.baseUrl,
      hasKey: !!s.apiKey,
      providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, models: v.models, defaultModel: v.defaultModel, keyUrl: v.keyUrl }])),
    }));
  }

  if (url.pathname === '/api/settings' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { provider, apiKey, model, baseUrl } = JSON.parse(body);
      const s = loadSettings();
      if (provider) s.provider = provider;
      if (typeof apiKey === 'string' && apiKey.trim()) s.apiKey = apiKey.trim();
      if (model !== undefined) s.model = model.trim();
      if (baseUrl !== undefined) s.baseUrl = baseUrl.trim();
      saveSettings(s);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, hasKey: !!s.apiKey }));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, message: 'JSON inválido.' }));
    }
  }

  if (url.pathname === '/api/test' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const override = JSON.parse(body || '{}');
      // '___saved___' = "use a chave já salva" (o navegador nunca recebe a chave)
      if (override.apiKey === '___saved___') delete override.apiKey;
      const s = { ...loadSettings(), ...override };
      const r = await testConnection(s);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(r));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, message: 'JSON inválido.' }));
    }
  }

  if (url.pathname === '/api/chat' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    let parsed;
    try { parsed = JSON.parse(body); } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'JSON inválido.' }));
    }

    const settings = loadSettings();
    if (!settings.apiKey) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Nenhuma chave de API configurada. Abra as Configurações e adicione sua chave.' }));
    }
    if (!Array.isArray(parsed.messages) || parsed.messages.length === 0) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Nenhuma mensagem enviada.' }));
    }

    // Streaming SSE para o cliente
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const send = (type, payload) => res.write(`data: ${JSON.stringify({ type, ...payload })}\n\n`);

    const ac = new AbortController();
    req.on('close', () => ac.abort());

    await streamFromProvider(
      settings.provider,
      settings,
      parsed.messages,
      (t) => { try { send('delta', { text: t }); } catch {} },
      (status) => { try { send('done', { status }); res.end(); } catch {} },
      (msg) => { try { send('error', { message: msg }); res.end(); } catch {} },
      ac.signal
    );
    return;
  }

  /* ------------------------ Arquivos estáticos ------------------------ */
  let filePath = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 — Não encontrado');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 ChatGPT Clone rodando em http://localhost:${PORT}`);
  console.log('   Pressione Ctrl+C para parar.');
});
