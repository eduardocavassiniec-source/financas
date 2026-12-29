// Guarda a cópia da planilha no celular, conversa com o script e avisa a tela.

import * as S from './sincronia.js';
import { ENDERECO_DO_SCRIPT, VERSAO } from './config.js';

const BANCO = 'financas-casal';
const LOJA = 'estado';
const PREFIXO = 'financas:';

let estado = S.estadoVazio();
let cacheVista = null;
let emAndamento = null;
let deNovo = false;
// A primeira conversa depois de abrir o app sempre compara tudo; as seguintes
// podem usar o caminho rápido do script, que só responde "nada mudou".
let comparouTudo = false;
const ouvintes = [];

export const situacao = { tipo: 'nova', texto: '', quando: null };

export function ouvir(f) { ouvintes.push(f); }
function avisar(evento) { ouvintes.forEach(f => { try { f(evento); } catch (e) { console.error(e); } }); }

/* -------------------------------------------- preferências do celular */

export function preferencia(k) { try { return localStorage.getItem(PREFIXO + k); } catch (e) { return null; } }
export function guardarPreferencia(k, v) {
  try { if (v === null || v === undefined) localStorage.removeItem(PREFIXO + k); else localStorage.setItem(PREFIXO + k, v); } catch (e) { /* sem espaço */ }
}
// Nos testes locais (localhost) vale o endereço passado na página; nos celulares, o do código.
export function endereco() {
  const local = typeof location !== 'undefined' && location.hostname === 'localhost';
  if (local && preferencia('endereco')) return preferencia('endereco');
  return ENDERECO_DO_SCRIPT || preferencia('endereco') || '';
}

/* ------------------------------------------------ banco do navegador */

function abrirBanco() {
  return new Promise((ok, falha) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}

async function noBanco(modo, fazer) {
  const db = await abrirBanco();
  return new Promise((ok, falha) => {
    const tx = db.transaction(LOJA, modo);
    const r = fazer(tx.objectStore(LOJA));
    tx.oncomplete = () => { ok(r && r.result); db.close(); };
    tx.onerror = () => { falha(tx.error); db.close(); };
  });
}

export async function carregar() {
  try {
    const salvo = await noBanco('readonly', s => s.get('estado'));
    // A cópia pode ter sido guardada por uma versão anterior, sem as abas novas.
    if (salvo && salvo.servidor) estado = S.completarEstado(salvo);
  } catch (e) { console.warn('Sem banco no navegador, seguindo só na memória.', e); }
  estado.pendentes.forEach(o => { delete o.enviando; });
  cacheVista = null;
}

let gravando = Promise.resolve();
function salvar() {
  gravando = gravando.then(() => noBanco('readwrite', s => s.put(estado, 'estado'))).catch(e => console.warn('Não salvou a cópia.', e));
  return gravando;
}

/* ------------------------------------------------------------ leitura */

export function vista() {
  if (!cacheVista) cacheVista = S.vista(estado);
  return cacheVista;
}
export function temCopia() { return Object.keys(estado.servidor.categorias).length > 0; }
export function quantasPendentes() { return estado.pendentes.length; }
export function naFila(aba, chave) { return estado.pendentes.some(o => o.aba === aba && o.chave === chave); }
export function linhaDoServidor(aba, chave) { return estado.servidor[aba][chave]; }
// O script da planilha já tem a aba? Script antigo não tem a de orçamentos.
export function scriptConhece(aba) { return S.scriptConhece(estado, aba); }
export function estadoAtual() { return estado; }

/* ------------------------------------------------------------ gravação */

// Mostra na hora e salva por trás.
export function gravar(ops) {
  S.atualizarBase(estado, ops);
  S.adicionar(estado, ops);
  cacheVista = null;
  salvar();
  avisar({ tipo: 'dados' });
  sincronizar();
}

export const op = {
  inserir: (aba, dados, grupo) => S.opInserir(aba, dados, grupo),
  alterar: (aba, chave, dados, grupo, base) => S.opAlterar(estado, aba, chave, dados, grupo, base),
  apagar: (aba, chave, grupo, base) => S.opApagar(estado, aba, chave, grupo, base),
  renomear: (aba, de, para, grupo) => S.opRenomear(estado, aba, de, para, grupo)
};

/* -------------------------------------------------- conversa com o script */

function erro(tipo, mensagem) { const e = new Error(mensagem || tipo); e.tipo = tipo; return e; }

async function chamar(corpo, chave, quem) {
  const url = endereco();
  if (!url) throw erro('config', 'O endereço do script ainda não foi colocado no app.');
  const ctrl = new AbortController();
  const tempo = setTimeout(() => ctrl.abort(), 30000);
  let r;
  try {
    r = await fetch(url, {
      method: 'POST', redirect: 'follow', cache: 'no-store', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ chave: chave || preferencia('chave'), quem: quem || preferencia('pessoa') }, corpo))
    });
  } catch (e) {
    throw erro('rede', 'Sem conexão com a planilha.');
  } finally {
    clearTimeout(tempo);
  }
  if (!r.ok) throw erro('rede', 'A planilha não respondeu (código ' + r.status + ').');
  let resp;
  try { resp = await r.json(); } catch (e) { throw erro('rede', 'Resposta estranha da planilha.'); }
  if (!resp.ok) {
    if (resp.erro === 'chave' || resp.erro === 'bloqueado') throw erro('chave', resp.mensagem);
    if (resp.erro === 'ocupado') throw erro('rede', resp.mensagem);
    throw erro('servidor', resp.mensagem || 'Erro na planilha.');
  }
  guardarChaveDosAvisos(resp.avisos);
  return resp;
}

// Vem em toda resposta do script que manda avisos ao celular, e vazia enquanto falta
// autorizar. O script antigo não traz nada.
function guardarChaveDosAvisos(chave) {
  if (chave === undefined || chave === (preferencia('chaveAvisos') || '')) return;
  guardarPreferencia('chaveAvisos', chave || null);
  setTimeout(() => avisar({ tipo: 'dados' }), 0);
}

// Liga, confere ou desliga os avisos deste celular no script.
export function pedirAvisos(fazer, aparelho) { return chamar({ acao: 'avisos', fazer, aparelho }); }

// A conversa que já está acontecendo ou, se não há nenhuma, uma nova.
export function esperarSincronia() { return emAndamento || sincronizar(); }

export function sincronizar() {
  if (emAndamento) { deNovo = true; return emAndamento; }
  if (!preferencia('chave')) return Promise.resolve();
  emAndamento = (async () => {
    situacao.tipo = 'sincronizando';
    avisar({ tipo: 'situacao' });
    try {
      let gravou = false;
      while (estado.pendentes.some(o => !o.enviando)) {
        const lote = S.loteParaEnviar(estado);
        let resp;
        try {
          resp = await chamar({ acao: 'gravar', ops: lote, grupos: S.somasConhecidas(estado) });
        } catch (e) {
          S.devolverLote(estado);
          throw e;
        }
        const conflitos = S.concluirEnvio(estado, resp);
        cacheVista = null;
        gravou = true;
        // A resposta de uma gravação já compara tudo com o que o celular tem.
        comparouTudo = true;
        await salvar();
        avisar({ tipo: 'dados' });
        if (conflitos.length) avisar({ tipo: 'conflitos', conflitos });
      }
      if (!gravou) {
        const rapido = comparouTudo && estado.versaoDados;
        const resp = await chamar({ acao: 'ler', grupos: S.somasConhecidas(estado), versaoDados: rapido ? estado.versaoDados : '' });
        estado.hoje = resp.hoje;
        estado.agora = resp.agora;
        estado.versaoScript = resp.versao;
        if (!resp.semMudanca) {
          S.aplicarDiferenca(estado, resp.abas);
          estado.versaoDados = resp.versaoDados || '';
          cacheVista = null;
          comparouTudo = true;
          await salvar();
          avisar({ tipo: 'dados' });
        }
      }
      situacao.tipo = 'ok';
      situacao.texto = '';
      situacao.quando = new Date();
    } catch (e) {
      situacao.tipo = e.tipo === 'chave' ? 'chave' : (e.tipo === 'rede' ? 'sem-conexao' : 'erro');
      situacao.texto = e.message;
      if (e.tipo === 'config') registrarErro('sincronizar', e);
    } finally {
      emAndamento = null;
      avisar({ tipo: 'situacao' });
      if (deNovo) { deNovo = false; sincronizar(); }
    }
  })();
  return emAndamento;
}

// Primeira abertura: confere a chave e traz a planilha inteira.
export async function entrar(pessoa, chave) {
  const resp = await chamar({ acao: 'ler', grupos: S.somasConhecidas(S.estadoVazio()) }, chave, pessoa);
  estado = S.estadoVazio();
  S.aplicarDiferenca(estado, resp.abas);
  estado.hoje = resp.hoje;
  estado.agora = resp.agora;
  estado.versaoDados = resp.versaoDados || '';
  comparouTudo = true;
  cacheVista = null;
  guardarPreferencia('pessoa', pessoa);
  guardarPreferencia('chave', chave);
  await salvar();
  situacao.tipo = 'ok';
  situacao.quando = new Date();
  avisar({ tipo: 'dados' });
}

export async function sair() {
  ['conferir:' + preferencia('pessoa'), 'chave', 'pessoa', 'avisos'].forEach(k => guardarPreferencia(k, null));
  estado = S.estadoVazio();
  cacheVista = null;
  await salvar();
}

// Esquece a cópia e traz tudo de novo, sem perder o que ainda não foi salvo.
export async function releituraCompleta() {
  const pendentes = estado.pendentes;
  estado = S.estadoVazio();
  estado.pendentes = pendentes;
  comparouTudo = false;
  cacheVista = null;
  await sincronizar();
}

// Manda um erro do celular para a aba "registro" da planilha. No máximo um
// por minuto e nunca o mesmo duas vezes, para não virar enxurrada.
const enviados = new Set();
let ultimoErro = 0;
export function registrarErro(onde, e) {
  try {
    const mensagem = String((e && e.message) || e || '').slice(0, 400);
    const chaveErro = onde + '|' + mensagem;
    if (!preferencia('chave') || enviados.has(chaveErro) || Date.now() - ultimoErro < 60000) return;
    enviados.add(chaveErro);
    ultimoErro = Date.now();
    const detalhe = String((e && e.stack) || '').slice(0, 1200) + ' | versão ' + VERSAO + ' | ' + (navigator.userAgent || '');
    chamar({ acao: 'registrar', onde, mensagem, detalhe }).catch(() => {});
  } catch (x) { /* nada */ }
}
