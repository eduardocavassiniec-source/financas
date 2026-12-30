// Uma planilha falsa, com o mínimo do Google Sheets e do Apps Script que o
// script usa, para rodar o Codigo.gs aqui e conferir o comportamento.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { abrir, lerCartao } = require('./abre-aviso.js');

const FUSO_MS = 3 * 3600 * 1000;
const p2 = n => String(n).padStart(2, '0');

function formatDate(d, tz, pat) {
  const t = new Date(d.getTime() - FUSO_MS);
  const Y = t.getUTCFullYear(), M = t.getUTCMonth() + 1, D = t.getUTCDate();
  switch (pat) {
    case 'yyyy-MM-dd': return `${Y}-${p2(M)}-${p2(D)}`;
    case 'yyyy-MM': return `${Y}-${p2(M)}`;
    case "yyyy-MM-dd'T'HH:mm:ss": return `${Y}-${p2(M)}-${p2(D)}T${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}:${p2(t.getUTCSeconds())}`;
    case 'd/M': return `${D}/${M}`;
    case 'dd/MM/yyyy': return `${p2(D)}/${p2(M)}/${Y}`;
    case 'dd/MM/yyyy HH:mm:ss': return `${p2(D)}/${p2(M)}/${Y} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}:${p2(t.getUTCSeconds())}`;
  }
  throw new Error('formato não suportado na planilha falsa: ' + pat);
}

function parseDate(s, tz, pat) {
  if (pat === 'yyyy-MM-dd') {
    const [Y, M, D] = s.split('-').map(Number);
    return new Date(Date.UTC(Y, M - 1, D) + FUSO_MS);
  }
  if (pat === "yyyy-MM-dd'T'HH:mm:ss") {
    const [d, h] = s.split('T');
    const [Y, M, D] = d.split('-').map(Number);
    const [hh, mm, ss] = h.split(':').map(Number);
    return new Date(Date.UTC(Y, M - 1, D, hh, mm, ss) + FUSO_MS);
  }
  throw new Error('formato não suportado na planilha falsa: ' + pat);
}

const clonar = v => (v instanceof Date ? new Date(v.getTime()) : v);
const temValor = v => v !== '' && v !== null && v !== undefined;

class Faixa {
  constructor(aba, r, c, nr, nc) { Object.assign(this, { aba, r, c, nr, nc }); }
  getRow() { return this.r; }
  getColumn() { return this.c; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  getSheet() { return this.aba; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(clonar(this.aba.celula(this.r + i, this.c + j)));
      out.push(row);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) {
    if (v.length !== this.nr || v.some(r => r.length !== this.nc)) throw new Error('Tamanho dos dados não bate com a faixa');
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.aba.definir(this.r + i, this.c + j, v[i][j]);
    return this;
  }
  setValue(v) { this.aba.definir(this.r, this.c, v); return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.aba.definir(this.r + i, this.c + j, ''); return this; }
  setDataValidation(v) { this.aba.validacoes.push({ c: this.c, v }); return this; }
  getBackgrounds() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.aba.cor(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  setBackground(c) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.aba.pintar(this.r + i, this.c + j, c); return this; }
  setBackgrounds(m) {
    this.aba.pinturas = (this.aba.pinturas || 0) + 1;
    if (m.length !== this.nr || m.some(r => r.length !== this.nc)) throw new Error('Tamanho das cores não bate com a faixa');
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.aba.pintar(this.r + i, this.c + j, m[i][j]);
    return this;
  }
}
['setNumberFormat', 'setFontWeight', 'setFontColor', 'setWrap'].forEach(m => { Faixa.prototype[m] = function () { return this; }; });

class Aba {
  constructor(nome) { this.nome = nome; this.dados = []; this.cores = []; this.maxRows = 1000; this.maxCols = 26; this.validacoes = []; this.regras = []; }
  getName() { return this.nome; }
  cor(r, c) { const row = this.cores[r - 1]; return row && row[c - 1] ? row[c - 1] : '#ffffff'; }
  pintar(r, c, v) {
    while (this.cores.length < r) this.cores.push([]);
    const row = this.cores[r - 1];
    while (row.length < c) row.push('#ffffff');
    row[c - 1] = v === null || v === undefined ? '#ffffff' : String(v).toLowerCase();
  }
  celula(r, c) { const row = this.dados[r - 1]; return row && row[c - 1] !== undefined ? row[c - 1] : ''; }
  definir(r, c, v) {
    if (r > this.maxRows || c > this.maxCols) throw new Error(`Fora da aba ${this.nome}: ${r},${c}`);
    while (this.dados.length < r) this.dados.push([]);
    const row = this.dados[r - 1];
    while (row.length < c) row.push('');
    if (typeof v === 'string' && v.startsWith("'")) v = v.slice(1);
    row[c - 1] = clonar(v);
  }
  getLastRow() {
    for (let i = this.dados.length; i >= 1; i--) if (this.dados[i - 1].some(temValor)) return i;
    return 0;
  }
  getLastColumn() {
    let m = 0;
    this.dados.forEach(row => { for (let j = row.length; j >= 1; j--) if (temValor(row[j - 1])) { m = Math.max(m, j); break; } });
    return m;
  }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  getRange(r, c, nr, nc) { return new Faixa(this, r, c, nr || 1, nc || 1); }
  getDataRange() { Aba.leituras++; return new Faixa(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  insertRowsAfter(r, n) {
    this.dados.splice(r, 0, ...Array.from({ length: Math.max(0, Math.min(n, this.dados.length - r)) }, () => []));
    // Como no Google, a linha nova copia a formatação da linha de cima.
    const modelo = (this.cores[r - 1] || []).slice();
    if (this.cores.length > r) this.cores.splice(r, 0, ...Array.from({ length: n }, () => modelo.slice()));
    this.maxRows += n;
  }
  insertColumnsAfter(c, n) { this.maxCols += n; }
  deleteRow(r) { this.dados.splice(r - 1, 1); this.cores.splice(r - 1, 1); this.maxRows--; }
  deleteRows(r, n) { for (let i = 0; i < n; i++) this.deleteRow(r); }
  appendRow(valores) { const r = this.getLastRow() + 1; valores.forEach((v, j) => this.definir(r, j + 1, v)); return this; }
  setFrozenRows() {}
  setColumnWidth() {}
  hideSheet() { this.escondida = true; }
  getConditionalFormatRules() { return this.regras; }
  setConditionalFormatRules(r) { this.regras = r; }
  // Atalhos dos testes
  linha(r) { return (this.dados[r - 1] || []).slice(); }
  cabecalho() { return this.linha(1); }
}

// Quantas vezes alguma aba foi lida inteira: o caminho rápido não lê nenhuma.
Aba.leituras = 0;

class Planilha {
  constructor() { this.abas = [new Aba('Página1')]; }
  getSheetByName(n) { return this.abas.find(a => a.nome === n) || null; }
  insertSheet(n, i) { const a = new Aba(n); this.abas.splice(i === undefined ? this.abas.length : i, 0, a); return a; }
  getSheets() { return this.abas.slice(); }
  deleteSheet(a) { this.abas = this.abas.filter(x => x !== a); }
  setSpreadsheetTimeZone() {}
  setSpreadsheetLocale() {}
  toast() {}
}

function criarAmbiente(opcoes = {}) {
  const planilha = new Planilha();
  const props = {}, cache = {}, gatilhos = [];
  const respostasUI = opcoes.respostasUI || [];
  const ui = {
    ButtonSet: { OK_CANCEL: 'OK_CANCEL', YES_NO: 'YES_NO', OK: 'OK' },
    Button: { OK: 'OK', YES: 'YES', NO: 'NO', CANCEL: 'CANCEL' },
    alertas: [],
    createMenu() { const m = { addItem: () => m, addSeparator: () => m, addToUi: () => m }; return m; },
    prompt() { const t = respostasUI.shift() || ''; return { getSelectedButton: () => 'OK', getResponseText: () => t }; },
    alert(...a) { ui.alertas.push(a); return 'YES'; }
  };
  const construtor = () => {
    const b = { criterio: null };
    b.requireValueInList = l => { b.criterio = l; return b; };
    b.setAllowInvalid = () => b;
    b.whenFormulaSatisfied = f => { b.formula = f; return b; };
    b.setBackground = c => { b.cor = c; return b; };
    b.setRanges = () => b;
    b.build = () => ({ lista: b.criterio, getBooleanCondition: () => ({ getCriteriaValues: () => [b.formula], getBackground: () => b.cor || null }) });
    return b;
  };
  // O relógio do teste, em milissegundos: só anda quando o teste manda.
  let agoraMs = parseDate(opcoes.agora || '2026-12-04T10:00:00', '', "yyyy-MM-dd'T'HH:mm:ss").getTime();
  const gatilho = f => {
    const g = { f, getHandlerFunction: () => f };
    const c = { forSpreadsheet: () => c, onEdit: () => c, onChange: () => c, timeBased: () => c, everyDays: () => c, atHour: h => { g.hora = h; return c; }, inTimezone: () => c,
      after: ms => { g.em = agoraMs + ms; return c; },
      create: () => {
        if (gatilhos.length >= 20) throw new Error('This script has too many triggers.');
        gatilhos.push(g); return g;
      } };
    return c;
  };
  // A internet do Apps Script: anota cada envio e abre o aviso como o celular abriria.
  const rede = { autorizada: opcoes.autorizada !== false, celulares: {}, avisos: [], pedidos: [], responder: null };
  const UrlFetchApp = {
    fetch(url, o = {}) {
      rede.pedidos.push({ url, o });
      if (!rede.autorizada) throw new Error('You do not have permission to call UrlFetchApp.fetch. Required permissions: https://www.googleapis.com/auth/script.external_request');
      const resposta = (codigo, texto) => ({ getResponseCode: () => codigo, getContentText: () => texto || '' });
      const cel = rede.celulares[url], fixa = rede.responder && rede.responder(url, o);
      if (fixa) { if (fixa instanceof Error) throw fixa; return resposta(fixa.codigo, fixa.texto); }
      if (!cel) return resposta(404, 'Not Found');
      // As regras dos servidores de verdade: bytes com sinal, cabeçalhos da norma e assinatura certa.
      if (!Array.isArray(o.payload) || o.payload.some(b => !Number.isInteger(b) || b < -128 || b > 127)) throw new Error('payload tem de ser lista de bytes com sinal');
      const h = o.headers || {};
      if (o.method !== 'post' || !o.muteHttpExceptions || o.contentType !== 'application/octet-stream' || h['Content-Encoding'] !== 'aes128gcm' || !/^\d+$/.test(h.TTL) || h.Urgency !== 'high' || (h.Topic !== undefined && !/^[\w-]{1,32}$/.test(h.Topic))) return resposta(400, 'cabeçalho fora da norma');
      const quem = lerCartao(h.Authorization);
      if (quem.corpo.aud !== new URL(url).origin || quem.corpo.exp * 1000 <= agoraMs || quem.corpo.exp * 1000 > agoraMs + 86400000) return resposta(403, 'cartão que não vale');
      const m = JSON.parse(abrir(cel, o.payload.map(b => b & 255)));
      rede.avisos.push({ quando: agoraMs, para: cel.nome || url, titulo: m.notification.title, texto: m.notification.body, abre: m.notification.navigate, ttl: +h.TTL, topico: h.Topic || '', bruto: m, contato: quem.corpo.sub, chave: quem.chave });
      return resposta(201);
    }
  };
  const ambiente = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => planilha, flush() {}, getUi: () => ui,
      newDataValidation: construtor, newConditionalFormatRule: construtor
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), getProperties: () => Object.assign({}, props), setProperty: (k, v) => {
      if (Buffer.byteLength(String(v)) > 9216) throw new Error('Argument too large: value');
      props[k] = String(v);
    }, deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    Utilities: {
      formatDate, parseDate, sleep() {}, getUuid: () => crypto.randomUUID(),
      newBlob(bytes) {
        if (!Array.from(bytes).every(b => Number.isInteger(b) && b >= -128 && b <= 127)) throw new Error('newBlob quer lista de bytes com sinal');
        return { getBytes: () => Array.from(bytes) };
      }
    },
    UrlFetchApp,
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; }, getContent() { return s; } }), MimeType: { JSON: 'application/json' } },
    ScriptApp: { AuthMode: { FULL: 'FULL' }, requireAllScopes(modo) { if (modo !== 'FULL' || !rede.autorizada) throw new Error('Faltou marcar: https://www.googleapis.com/auth/script.external_request'); },
      getProjectTriggers: () => gatilhos.slice(), deleteTrigger: g => { gatilhos.splice(gatilhos.indexOf(g), 1); }, newTrigger: gatilho }
  };
  let contexto;
  // Colar outro texto no Apps Script: a planilha, a chave e os gatilhos continuam os mesmos.
  function colarScript(caminho) {
    contexto = vm.createContext(Object.assign({}, ambiente));
    vm.runInContext(fs.readFileSync(caminho || path.join(__dirname, '../script/Codigo.gs'), 'utf8'), contexto, { filename: 'Codigo.gs' });
    contexto.agoraReal = () => new Date(agoraMs);
  }
  colarScript(opcoes.codigo);
  return {
    planilha, props, cache, gatilhos, ui, rede, respostasUI, colarScript,
    get contexto() { return contexto; },
    definirAgora(a) { agoraMs = parseDate(a, '', "yyyy-MM-dd'T'HH:mm:ss").getTime(); },
    // Deixa o tempo passar, em segundos, rodando na hora certa os gatilhos marcados.
    passar(segundos) {
      const fim = agoraMs + segundos * 1000;
      for (let n = 0; n < 200; n++) {
        const g = gatilhos.filter(x => x.em && !x.rodou && x.em <= fim).sort((a, b) => a.em - b.em)[0];
        if (!g) break;
        agoraMs = Math.max(agoraMs, g.em);
        // Como no Google: o gatilho que já rodou continua na lista até alguém apagar.
        g.rodou = true;
        contexto[g.f]();
      }
      agoraMs = fim;
    },
    aba(nome) { return planilha.getSheetByName(nome); },
    // Chama o app da web como o celular faria.
    pedir(corpo) { return JSON.parse(contexto.doPost({ postData: { contents: JSON.stringify(corpo) } }).getContent()); },
    // Edita células à mão e dispara o gatilho de edição, como o Google faria.
    editar(nomeAba, linha, coluna, valores, comGatilho = true) {
      const a = planilha.getSheetByName(nomeAba);
      const antigo = valores.length === 1 && valores[0].length === 1 ? a.celula(linha, coluna) : undefined;
      a.getRange(linha, coluna, valores.length, valores[0].length).setValues(valores);
      if (comGatilho) {
        const ev = { range: a.getRange(linha, coluna, valores.length, valores[0].length) };
        if (antigo !== undefined) { ev.oldValue = antigo; ev.value = valores[0][0]; }
        contexto.aoEditar(ev);
      }
    }
  };
}

module.exports = { criarAmbiente, formatDate, parseDate };
