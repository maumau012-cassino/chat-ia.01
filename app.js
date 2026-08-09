/* ============================================================
 *  ChatGPT Clone — frontend
 *  - Streaming de respostas via SSE
 *  - Histórico de conversas (localStorage)
 *  - Markdown + blocos de código com botão copiar
 *  - Tema claro/escuro, renomear/apagar conversas
 * ============================================================ */

'use strict';

/* --------------------------- Estado --------------------------- */
const state = {
  conversations: [],      // [{ id, title, messages: [{role, content}], createdAt }]
  currentId: null,
  settings: null,         // { provider, model, baseUrl, hasKey, providers }
  generating: false,
  abortController: null,
  editing: null,          // { convId, idx } — mensagem sendo editada
};

const LS_CONVERSATIONS = 'chatclone.conversations.v1';
const LS_THEME = 'chatclone.theme';

/* --------------------------- Helpers --------------------------- */
const $ = (sel) => document.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), ms);
}

function scrollToBottom(smooth = true) {
  const el = $('#messages');
  el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ------------------------- Persistência ------------------------- */
function saveConversations() {
  localStorage.setItem(LS_CONVERSATIONS, JSON.stringify(state.conversations));
}

function loadConversations() {
  try {
    state.conversations = JSON.parse(localStorage.getItem(LS_CONVERSATIONS)) || [];
  } catch {
    state.conversations = [];
  }
}

/* --------------------------- API calls --------------------------- */
async function fetchSettings() {
  const res = await fetch('/api/settings');
  state.settings = await res.json();
  updateKeyStatus();
}

async function saveSettings(payload) {
  const res = await fetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.message || 'Falha ao salvar.');
  state.settings.hasKey = j.hasKey;
  updateKeyStatus();
}

/* --------------------------- Markdown --------------------------- */
function renderMarkdown(md) {
  md = md.replace(/\r\n/g, '\n');
  const codeBlocks = [];

  // 1) Extrai blocos de código cercados
  md = md.replace(/```([\w+#.-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const id = `\u0000CB${codeBlocks.length}\u0000`;
    codeBlocks.push({ lang: (lang || '').trim(), code: code.replace(/\n$/, '') });
    return id;
  });

  // 2) Escapa HTML (os blocos já viraram placeholders seguros)
  md = escapeHtml(md);

  const lines = md.split('\n');
  const html = [];
  let i = 0;

  const inline = (text) => {
    if (!text) return '';
    let t = text;
    // links [texto](url)
    t = t.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    // código inline
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    // negrito
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // itálico
    t = t.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    // tachado
    t = t.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    return t;
  };

  while (i < lines.length) {
    const line = lines[i];

    // placeholder de código
    if (line.startsWith('\u0000CB')) {
      const m = line.match(/^\u0000CB(\d+)\u0000$/);
      if (m) {
        const cb = codeBlocks[+m[1]];
        const langLabel = cb.lang ? escapeHtml(cb.lang) : 'código';
        html.push(
          `<div class="code-block"><div class="code-head"><span>${langLabel}</span>` +
          `<button class="btn-copy-code" data-code="${m[1]}">` +
          `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>` +
          `Copiar</button></div><pre class="code-body"><code>${escapeHtml(cb.code)}</code></pre></div>`
        );
        i++;
        continue;
      }
    }

    // tabela
    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const header = line.split('|').slice(1, -1).map((c) => inline(c.trim()));
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(lines[i].split('|').slice(1, -1).map((c) => inline(c.trim())));
        i++;
      }
      html.push(
        `<table><thead><tr>${header.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` +
        `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      );
      continue;
    }

    // heading
    const hm = line.match(/^(#{1,4})\s+(.*)$/);
    if (hm) {
      const lvl = hm[1].length;
      html.push(`<h${lvl}>${inline(hm[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // hr
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      html.push('<hr/>');
      i++;
      continue;
    }

    // blockquote (agrupa linhas consecutivas)
    if (/^\s*&gt;\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*&gt;\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*&gt;\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${inline(quote.join('<br/>'))}</blockquote>`);
      continue;
    }

    // lista (agrupa itens consecutivos)
    const lm = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (lm) {
      const ordered = /\d/.test(lm[1]);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (!m) break;
        items.push(`<li>${inline(m[2])}</li>`);
        i++;
      }
      html.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`);
      continue;
    }

    // parágrafo (agrupa linhas até linha em branco)
    if (line.trim() !== '') {
      const para = [];
      while (i < lines.length && lines[i].trim() !== '' && !/^\u0000CB\d+\u0000$/.test(lines[i].trim()) && !/^(#{1,4})\s/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s/.test(lines[i])) {
        para.push(lines[i].trim());
        i++;
      }
      html.push(`<p>${inline(para.join(' '))}</p>`);
      continue;
    }

    i++;
  }

  return html.join('');
}

/* ------------------------- Render de mensagens ------------------------- */
function msgHtml(msg, idx) {
  if (msg.role === 'user') {
    return `
    <div class="msg-row user" data-idx="${idx}">
      <div class="msg-avatar user">EU</div>
      <div class="msg-content user">${escapeHtml(msg.content)}</div>
      <div class="msg-actions">
        <button class="action-edit" title="Editar mensagem">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/></svg>
          Editar
        </button>
      </div>
    </div>`;
  }
  return `
  <div class="msg-row assistant" data-idx="${idx}">
    <div class="msg-avatar assistant">
      <svg viewBox="0 0 24 24" width="18" height="18"><defs><linearGradient id="lg${idx}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10a37f"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs><path fill="url(#lg${idx})" d="M12 2l2.1 5.6L20 9.7l-4.3 3.6.9 6.1L12 16.4 7.4 19.4l.9-6.1L4 9.7l5.9-2.1z"/></svg>
    </div>
    <div class="msg-content markdown">${renderMarkdown(msg.content)}</div>
    <div class="msg-actions">
      <button class="action-copy" title="Copiar resposta">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        Copiar
      </button>
      ${'speechSynthesis' in window ? `
      <button class="action-speak" title="Ouvir resposta">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14"/></svg>
        Ouvir
      </button>` : ''}
      <button class="action-regenerate" title="Gerar novamente">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/></svg>
        Regenerar
      </button>
    </div>
    <div class="suggestions">${suggestionChips(msg.content).map((c) => `<button class="chip-send" data-send="${escapeHtml(c)}">${c}</button>`).join('')}</div>
  </div>`;
}

/* Chips de sugestão após cada resposta (gerados do conteúdo, não precisam ser salvos) */
function suggestionChips(content) {
  const hasCode = /```/.test(content || '');
  return ['Resuma isso em 3 pontos', hasCode ? 'Explique o código passo a passo' : 'Dê exemplos práticos', 'Continue'];
}

function renderMessages() {
  const conv = currentConversation();
  const el = $('#messages');
  el.innerHTML = '';
  if (!conv) {
    $('#empty-state').classList.remove('hidden');
    $('#header-title').textContent = 'Nova conversa';
    return;
  }
  $('#empty-state').classList.add('hidden');
  $('#header-title').textContent = conv.title;
  conv.messages.forEach((m, i) => {
    el.insertAdjacentHTML('beforeend', msgHtml(m, i));
  });
  scrollToBottom(false);
}

/* --------------------------- Conversas --------------------------- */
function currentConversation() {
  return state.conversations.find((c) => c.id === state.currentId) || null;
}

function newConversation() {
  state.currentId = null;
  renderMessages();
  renderSidebar();
  $('#input').focus();
  if (window.innerWidth <= 768) closeSidebar();
}

function selectConversation(id) {
  state.currentId = id;
  renderMessages();
  renderSidebar();
  if (window.innerWidth <= 768) closeSidebar();
}

function deleteConversation(id) {
  state.conversations = state.conversations.filter((c) => c.id !== id);
  if (state.currentId === id) state.currentId = null;
  saveConversations();
  renderMessages();
  renderSidebar();
  toast('Conversa excluída.');
}

function renameConversation(id) {
  const conv = state.conversations.find((c) => c.id === id);
  if (!conv) return;
  const title = prompt('Novo título para a conversa:', conv.title);
  if (title === null) return;
  conv.title = title.trim().slice(0, 80) || conv.title;
  saveConversations();
  renderSidebar();
  if (state.currentId === id) $('#header-title').textContent = conv.title;
}

function groupLabel(ts) {
  if (!ts) return 'Anteriores';
  const d = new Date(ts);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400000);
  if (diff <= 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  if (diff < 7) return 'Esta semana';
  return 'Anteriores';
}

function convItemHtml(c) {
  return `
    <div class="conv-item ${c.id === state.currentId ? 'active' : ''}" data-id="${c.id}" data-ctx="1">
      <span class="conv-icon">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
      </span>
      <span class="conv-title">${escapeHtml(c.title)}</span>
      <span class="conv-actions">
        <button class="conv-rename" data-id="${c.id}" title="Renomear">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/></svg>
        </button>
        <button class="conv-delete" data-id="${c.id}" title="Excluir">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
        </button>
      </span>
    </div>`;
}

function renderSidebar() {
  const list = $('#conversation-list');
  if (state.conversations.length === 0) {
    list.innerHTML = `<div class="conv-list-empty">Seu histórico de conversas aparece aqui.<br/>Elas ficam salvas neste navegador.</div>`;
    return;
  }
  const groups = [];
  for (const c of state.conversations) {
    const label = groupLabel(c.createdAt);
    let g = groups.find((x) => x.label === label);
    if (!g) { g = { label, items: [] }; groups.push(g); }
    g.items.push(c);
  }
  list.innerHTML = groups.map((g) => `
    <div class="conv-group">
      <div class="conv-group-label">${g.label}</div>
      ${g.items.map(convItemHtml).join('')}
    </div>`).join('');
}

/* --------------------------- Envio / streaming --------------------------- */
async function sendMessage(text) {
  if (state.generating) return;
  if (!state.settings || !state.settings.hasKey) {
    openSettings();
    return;
  }

  text = text.trim();
  if (!text) return;

  // garante que existe uma conversa
  let conv = currentConversation();
  if (!conv) {
    conv = {
      id: uid(),
      title: text.slice(0, 44) + (text.length > 44 ? '…' : ''),
      messages: [],
      createdAt: Date.now(),
    };
    state.conversations.unshift(conv);
    state.currentId = conv.id;
    renderSidebar();
    $('#empty-state').classList.add('hidden');
    $('#header-title').textContent = conv.title;
  }

  conv.messages.push({ role: 'user', content: text });
  conv.messages.push({ role: 'assistant', content: '' });
  saveConversations();

  // limpa a tela vazia se for a primeira mensagem
  renderMessages();

  const lastIdx = conv.messages.length - 1;
  const msgEl = $('#messages').querySelector(`.msg-row[data-idx="${lastIdx}"]`);
  const contentEl = msgEl.querySelector('.msg-content');
  const sugEl = msgEl.querySelector('.suggestions');
  if (sugEl) sugEl.classList.add('hidden');
  contentEl.innerHTML = '<span class="typing-dots"><span></span><span></span><span></span></span>';
  scrollToBottom();

  state.generating = true;
  state.abortController = new AbortController();
  setComposerState();

  // troca o botão de enviar por "parar"
  const sendBtn = $('#btn-send');
  sendBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: conv.messages.filter((m) => m.content || m.role === 'user') }),
      signal: state.abortController.signal,
    });

    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || `Erro ${res.status}`);
    }
    if (!res.body) throw new Error('Resposta vazia do servidor.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let errorMsg = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const line = raw.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line.slice(5)); } catch { continue; }

        if (ev.type === 'delta') {
          fullText += ev.text;
          const caret = state.generating && !errorMsg ? '<span class="cursor-caret"></span>' : '';
          contentEl.innerHTML = renderMarkdown(fullText) + caret;
          conv.messages[lastIdx].content = fullText;
          saveConversations();
          scrollToBottom();
        } else if (ev.type === 'error') {
          errorMsg = ev.message;
        } else if (ev.type === 'done') {
          if (ev.status === 'aborted') errorMsg = 'Geração interrompida.';
        }
      }
    }

    if (errorMsg) {
      conv.messages[lastIdx].content = '';
      contentEl.innerHTML = errorHtml(errorMsg);
      // remove a resposta que falhou do histórico (fica só a mensagem do usuário)
      conv.messages.pop();
      if (conv.messages.length === 1) {
        // a primeira interação falhou: volta para a tela inicial
        state.conversations = state.conversations.filter((c) => c.id !== conv.id);
        state.currentId = null;
        renderSidebar();
        renderMessages();
      } else {
        saveConversations();
      }
    } else if (fullText) {
      contentEl.innerHTML = renderMarkdown(fullText);
      if (sugEl) {
        sugEl.classList.remove('hidden');
        sugEl.innerHTML = suggestionChips(fullText).map((c) => `<button class="chip-send" data-send="${escapeHtml(c)}">${c}</button>`).join('');
      }
    }
    saveConversations();
  } catch (e) {
    if (e.name === 'AbortError') {
      contentEl.innerHTML = renderMarkdown(conv.messages[lastIdx].content || '');
      toast('Geração interrompida.');
    } else {
      conv.messages[lastIdx].content = '';
      contentEl.innerHTML = errorHtml(e.message || 'Erro desconhecido.');
      saveConversations();
    }
  } finally {
    state.generating = false;
    state.abortController = null;
    setComposerState();
    renderSidebar();
  }
}

function errorHtml(message) {
  return `<div class="msg-error">
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
    <span>${escapeHtml(message)}</span>
  </div>`;
}

function regenerate() {
  const conv = currentConversation();
  if (!conv || state.generating) return;
  // remove a última resposta do assistente
  while (conv.messages.length && conv.messages[conv.messages.length - 1].role === 'assistant') {
    conv.messages.pop();
  }
  const lastUser = [...conv.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) return;
  saveConversations();
  renderMessages();
  sendMessage(lastUser.content);
}

function stopGeneration() {
  if (state.abortController) state.abortController.abort();
}

function setComposerState() {
  const input = $('#input');
  const sendBtn = $('#btn-send');
  input.disabled = state.generating;
  if (!state.generating) {
    sendBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>`;
  }
  updateWarning();
}

function updateWarning() {
  const warn = $('#composer-warning');
  const hasKey = state.settings && state.settings.hasKey;
  warn.classList.toggle('hidden', !!hasKey || state.generating);
  if (!hasKey && state.settings) {
    const prov = state.settings.providers[state.settings.provider];
    $('#composer-warning-text').textContent = `Nenhuma chave de API configurada (${prov ? prov.label : ''}). Configure para começar a conversar.`;
  }
  if (hasKey) {
    $('#input').focus();
  }
}

/* --------------------------- Configurações --------------------------- */
function openSettings() {
  const s = state.settings;
  if (!s) return;

  const provSel = $('#provider-select');
  provSel.innerHTML = Object.entries(s.providers)
    .map(([k, v]) => `<option value="${k}" ${k === s.provider ? 'selected' : ''}>${v.label}</option>`)
    .join('');

  $('#model-input').value = s.model || s.providers[s.provider].defaultModel;
  $('#baseurl-input').value = s.baseUrl || '';
  $('#apikey-input').value = '';
  $('#test-result').className = 'test-result';
  $('#test-result').textContent = '';
  updateModelDatalist();
  updateKeyLink();
  $('#custom-url-field').classList.toggle('hidden', s.provider !== 'custom');
  $('#settings-modal').classList.remove('hidden');
}

function closeSettings() {
  $('#settings-modal').classList.add('hidden');
}

function updateModelDatalist() {
  const s = state.settings;
  const prov = s.providers[$('#provider-select').value];
  const dl = $('#model-options');
  dl.innerHTML = prov.models.map((m) => `<option value="${m}"></option>`).join('');
  const cur = $('#model-input').value;
  if (!cur || !prov.models.includes(cur)) {
    $('#model-input').value = prov.defaultModel;
  }
}

function updateKeyLink() {
  const s = state.settings;
  const prov = s.providers[$('#provider-select').value];
  const link = $('#key-link');
  if (prov.keyUrl) {
    link.href = prov.keyUrl;
    link.classList.remove('hidden');
  } else {
    link.classList.add('hidden');
  }
}

function updateKeyStatus() {
  const dot = $('#key-status');
  if (!state.settings) return;
  dot.classList.toggle('ok', state.settings.hasKey);
  dot.classList.toggle('warn', !state.settings.hasKey);
  dot.title = state.settings.hasKey ? 'Chave configurada' : 'Sem chave de API';
}

async function handleSaveSettings() {
  const provider = $('#provider-select').value;
  const apiKey = $('#apikey-input').value;
  const model = $('#model-input').value.trim();
  const baseUrl = $('#baseurl-input').value.trim();

  const payload = { provider, model };
  if (apiKey) payload.apiKey = apiKey;
  if (provider === 'custom') payload.baseUrl = baseUrl;

  try {
    await saveSettings(payload);
    state.settings.provider = provider;
    state.settings.model = model;
    if (apiKey) state.settings.hasKey = true;
    updateModelChip();
    toast('Configurações salvas! ✅');
    closeSettings();
    updateWarning();
  } catch (e) {
    toast('Erro ao salvar: ' + e.message, 4000);
  }
}

async function handleTestConnection() {
  const provider = $('#provider-select').value;
  const apiKey = $('#apikey-input').value || (state.settings && state.settings.hasKey ? '___saved___' : '');
  const model = $('#model-input').value.trim();
  const baseUrl = $('#baseurl-input').value.trim();

  if (!apiKey) {
    showTestResult('Cole sua chave de API antes de testar.', 'err');
    return;
  }
  const btn = $('#btn-test');
  btn.disabled = true;
  $('#test-label').textContent = 'Testando...';
  btn.querySelector('.test-spinner').classList.remove('hidden');

  try {
    const res = await fetch('/api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, apiKey, model, baseUrl }),
    });
    const j = await res.json();
    showTestResult(j.message, j.ok ? 'ok' : 'err');
  } catch {
    showTestResult('Falha de rede ao testar.', 'err');
  } finally {
    btn.disabled = false;
    $('#test-label').textContent = 'Testar conexão';
    btn.querySelector('.test-spinner').classList.add('hidden');
  }
}

function showTestResult(msg, type) {
  const el = $('#test-result');
  el.className = 'test-result ' + type;
  el.textContent = msg;
}

/* --------------------------- Tema --------------------------- */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(LS_THEME, theme);
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyTheme(cur);
}

/* --------------------------- Composer --------------------------- */
function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 180) + 'px';
}

async function handleSubmit(e) {
  e.preventDefault();
  if (!state.settings || !state.settings.hasKey) {
    openSettings();
    return;
  }
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  autoResize(input);

  // edição de mensagem: substitui a mensagem do usuário (e a resposta seguinte)
  if (state.editing) {
    const { convId, idx } = state.editing;
    const conv = state.conversations.find((c) => c.id === convId);
    if (conv) {
      conv.messages.splice(idx, 1);
      if (conv.messages[idx] && conv.messages[idx].role === 'assistant') conv.messages.splice(idx, 1);
      if (conv.messages.length === 0) {
        state.conversations = state.conversations.filter((c) => c.id !== convId);
        if (state.currentId === convId) state.currentId = null;
      } else {
        state.currentId = convId;
      }
      saveConversations();
      renderMessages();
      renderSidebar();
    }
    state.editing = null;
    $('#edit-bar').classList.add('hidden');
  }

  await sendMessage(text);
}

function startEdit(idx) {
  const conv = currentConversation();
  if (!conv || state.generating) return;
  const msg = conv.messages[idx];
  if (!msg || msg.role !== 'user') return;
  state.editing = { convId: conv.id, idx };
  const input = $('#input');
  input.value = msg.content;
  autoResize(input);
  input.focus();
  $('#edit-bar').classList.remove('hidden');
}

function cancelEdit() {
  state.editing = null;
  $('#edit-bar').classList.add('hidden');
  $('#input').focus();
}

/* --------------------------- Voz (ditar e ouvir) --------------------------- */
let recognition = null;
let recording = false;
let voiceBase = '';

function initVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $('#btn-voice');
  if (!SR) { btn.classList.add('hidden'); return; }
  recognition = new SR();
  recognition.lang = 'pt-BR';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.onresult = (e) => {
    let t = '';
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    const input = $('#input');
    input.value = (voiceBase ? voiceBase + ' ' : '') + t;
    autoResize(input);
  };
  recognition.onend = () => setRecording(false);
  recognition.onerror = (e) => {
    setRecording(false);
    if (e.error === 'not-allowed') toast('Permita o acesso ao microfone para ditar.');
  };
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (recording) { recognition.stop(); return; }
    const input = $('#input');
    voiceBase = input.value.trim();
    try { recognition.start(); setRecording(true); } catch { setRecording(false); }
  });
}

function setRecording(on) {
  recording = on;
  $('#btn-voice').classList.toggle('recording', on);
}

let speakingIdx = null;
function speakToggle(idx) {
  if (!('speechSynthesis' in window)) return;
  if (speakingIdx === idx && speechSynthesis.speaking) {
    speechSynthesis.cancel();
    speakingIdx = null;
    return;
  }
  const conv = currentConversation();
  const msg = conv && conv.messages[idx];
  if (!msg || !msg.content) return;
  speechSynthesis.cancel();
  const clean = msg.content.replace(/```[\s\S]*?```/g, ' (código) ').replace(/[#*`>|_\[\](){}\-]/g, ' ');
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'pt-BR';
  u.rate = 1;
  u.onend = () => { speakingIdx = null; };
  speakingIdx = idx;
  speechSynthesis.speak(u);
}

/* --------------------------- Seletor de modelo no topo --------------------------- */
function updateModelChip() {
  const s = state.settings;
  if (!s) return;
  const prov = s.providers[s.provider];
  const model = s.model || (prov ? prov.defaultModel : '');
  $('#model-chip-label').textContent = model || 'Escolher modelo';
  $('#model-chip').title = prov ? `${prov.label} — clique para trocar de modelo` : '';
  const dot = $('#model-chip .m-dot');
  dot.classList.toggle('ok', !!s.hasKey);
  dot.classList.toggle('warn', !s.hasKey);
}

function toggleModelPopover() {
  const pop = $('#model-popover');
  if (!pop.classList.contains('hidden')) { pop.classList.add('hidden'); return; }
  const s = state.settings;
  if (!s) return;
  const prov = s.providers[s.provider];
  const items = (prov ? prov.models : []).map((m) =>
    `<button class="pop-item ${m === (s.model || (prov && prov.defaultModel)) ? 'sel' : ''}" data-model="${m}">${m}</button>`).join('');
  pop.innerHTML = items + '<button class="pop-item pop-config" data-config="1">⚙️ Abrir configurações…</button>';
  pop.classList.remove('hidden');
}

function registerSW() {
  const okProto = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && okProto) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

/* --------------------------- Copy --------------------------- */
async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      const old = btn.innerHTML;
      btn.innerHTML = 'Copiado ✓';
      btn.style.color = 'var(--accent)';
      setTimeout(() => { btn.innerHTML = old; btn.style.color = ''; }, 1600);
    } else {
      toast('Copiado para a área de transferência.');
    }
  } catch {
    toast('Não foi possível copiar.');
  }
}

/* --------------------------- Sidebar mobile --------------------------- */
function openSidebar() {
  $('#sidebar').classList.add('open');
  $('#sidebar-backdrop').classList.add('show');
}
function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sidebar-backdrop').classList.remove('show');
}

/* --------------------------- Menu de contexto --------------------------- */
let ctxTarget = null;
function showCtxMenu(x, y, convId) {
  ctxTarget = convId;
  const menu = $('#ctx-menu');
  menu.innerHTML = `
    <button data-act="rename">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/></svg>
      Renomear
    </button>
    <button data-act="delete" class="danger">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
      Excluir
    </button>`;
  menu.classList.remove('hidden');
  const mw = 190, mh = 90;
  menu.style.left = Math.min(x, window.innerWidth - mw - 8) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - mh - 8) + 'px';
}

/* --------------------------- Eventos --------------------------- */
function bindEvents() {
  // sidebar
  $('#btn-new-chat').addEventListener('click', newConversation);
  $('#conversation-list').addEventListener('click', (e) => {
    const item = e.target.closest('.conv-item');
    const renameBtn = e.target.closest('.conv-rename');
    const delBtn = e.target.closest('.conv-delete');
    if (renameBtn) return renameConversation(renameBtn.dataset.id);
    if (delBtn) return deleteConversation(delBtn.dataset.id);
    if (item) selectConversation(item.dataset.id);
  });
  $('#conversation-list').addEventListener('contextmenu', (e) => {
    const item = e.target.closest('.conv-item');
    if (!item) return;
    e.preventDefault();
    showCtxMenu(e.clientX, e.clientY, item.dataset.id);
  });

  // ctx menu
  $('#ctx-menu').addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (!act || !ctxTarget) return;
    if (act === 'rename') renameConversation(ctxTarget);
    if (act === 'delete') deleteConversation(ctxTarget);
    ctxTarget = null;
    $('#ctx-menu').classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#ctx-menu')) $('#ctx-menu').classList.add('hidden');
  });
  window.addEventListener('blur', () => $('#ctx-menu').classList.add('hidden'));

  // composer
  $('#composer').addEventListener('submit', handleSubmit);
  $('#input').addEventListener('input', (e) => autoResize(e.target));
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !state.generating) {
      e.preventDefault();
      $('#composer').requestSubmit();
    }
  });

  // botão enviar/parar
  $('#btn-send').addEventListener('click', (e) => {
    if (state.generating) {
      e.preventDefault();
      stopGeneration();
    }
  });

  // ações das mensagens (delegação)
  $('#messages').addEventListener('click', (e) => {
    const copyBtn = e.target.closest('.action-copy');
    if (copyBtn) {
      const conv = currentConversation();
      const idx = +copyBtn.closest('.msg-row').dataset.idx;
      const text = conv.messages[idx]?.content || '';
      return copyText(text);
    }
    const regenBtn = e.target.closest('.action-regenerate');
    if (regenBtn) return regenerate();
    const codeCopy = e.target.closest('.btn-copy-code');
    if (codeCopy) {
      const id = codeCopy.dataset.code;
      // busca o texto no DOM (mais simples que manter o array global)
      const pre = codeCopy.closest('.code-block')?.querySelector('pre');
      return copyText(pre ? pre.textContent : '', codeCopy);
    }
  });

  // ações v2: editar, ouvir, chips de sugestão
  $('#messages').addEventListener('click', (e) => {
    const editBtn = e.target.closest('.action-edit');
    if (editBtn) return startEdit(+editBtn.closest('.msg-row').dataset.idx);
    const speakBtn = e.target.closest('.action-speak');
    if (speakBtn) return speakToggle(+speakBtn.closest('.msg-row').dataset.idx);
    const chip = e.target.closest('.chip-send');
    if (chip && !state.generating) {
      const t = chip.dataset.send;
      if (t) sendMessage(t);
    }
  });

  // seletor de modelo no topo
  $('#model-chip').addEventListener('click', toggleModelPopover);
  $('#model-popover').addEventListener('click', async (e) => {
    const item = e.target.closest('.pop-item');
    if (!item) return;
    $('#model-popover').classList.add('hidden');
    if (item.dataset.config) { openSettings(); return; }
    const model = item.dataset.model;
    if (!model) return;
    try {
      await saveSettings({ model });
      state.settings.model = model;
      updateModelChip();
      toast('Modelo alterado: ' + model);
    } catch {
      toast('Erro ao trocar de modelo.', 3000);
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#model-chip') && !e.target.closest('#model-popover')) {
      $('#model-popover').classList.add('hidden');
    }
  });

  // barra de edição
  $('#btn-cancel-edit').addEventListener('click', cancelEdit);

  // header
  $('#btn-theme').addEventListener('click', toggleTheme);
  $('#btn-menu').addEventListener('click', openSidebar);
  $('#sidebar-backdrop').addEventListener('click', closeSidebar);

  // settings
  $('#btn-settings').addEventListener('click', openSettings);
  $('#composer-warning-action').addEventListener('click', openSettings);
  $('#btn-close-settings').addEventListener('click', closeSettings);
  $('#btn-cancel-settings').addEventListener('click', closeSettings);
  $('#settings-modal').addEventListener('click', (e) => {
    if (e.target === $('#settings-modal')) closeSettings();
  });
  $('#btn-save-settings').addEventListener('click', handleSaveSettings);
  $('#btn-test').addEventListener('click', handleTestConnection);
  $('#provider-select').addEventListener('change', () => {
    updateModelDatalist();
    updateKeyLink();
    $('#custom-url-field').classList.toggle('hidden', $('#provider-select').value !== 'custom');
  });
  $('#btn-toggle-key').addEventListener('click', () => {
    const inp = $('#apikey-input');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  // prompts de exemplo
  $('#example-prompts').addEventListener('click', (e) => {
    const card = e.target.closest('.prompt-card');
    if (card) {
      $('#input').value = card.dataset.prompt;
      $('#input').focus();
    }
  });

  // tecla Esc fecha modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSettings();
      $('#ctx-menu').classList.add('hidden');
    }
  });
}

/* --------------------------- Init --------------------------- */
(async function init() {
  loadConversations();
  applyTheme(localStorage.getItem(LS_THEME) || 'dark');
  bindEvents();
  try {
    await fetchSettings();
  } catch {
    toast('Não foi possível conectar ao servidor.', 4000);
  }
  $('#model-chip').classList.remove('hidden');
  updateModelChip();
  initVoice();
  registerSW();
  setComposerState();
  renderSidebar();
  renderMessages();
  const saved = localStorage.getItem(LS_CONVERSATIONS);
  if (saved && state.conversations.length > 0 && !state.currentId) {
    state.currentId = state.conversations[0].id;
    renderMessages();
  }
})();
