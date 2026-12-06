// Começo do app: estado da tela, rotas, desenho e cliques.

import * as Dados from './dados.js';
import { VERSAO } from './config.js';
import { R, esc, ICONE, hojeSP, horaSP } from './formato.js';
import * as Inicio from './telas/inicio.js';
import * as Lancamentos from './telas/lancamentos.js';
import * as Contas from './telas/contas.js';
import * as Mais from './telas/mais.js';
import * as Divida from './telas/divida.js';
import * as Lancar from './telas/lancar.js';
import * as Recorrencias from './telas/recorrencias.js';
import * as Cadastros from './telas/cadastros.js';
import * as Ponto from './telas/ponto.js';
import * as Entrada from './telas/entrada.js';
import * as Acoes from './acoes.js';

const TELAS = {
  inicio: Inicio, lancamentos: Lancamentos, contas: Contas, mais: Mais, divida: Divida,
  lancar: Lancar, editar: Lancar, recorrencias: Recorrencias, recorrencia: Recorrencias,
  categorias: Cadastros, cadastro: Cadastros, conta: Cadastros, cartao: Cadastros,
  configuracoes: Cadastros, problemas: Cadastros, ponto: Ponto, entrada: Entrada
};
const ABAS_DE_BAIXO = ['inicio', 'lancamentos', 'contas', 'mais'];

export const app = {
  versao: VERSAO,
  pessoa: Dados.preferencia('pessoa'),
  visao: Dados.preferencia('visao') || 'casal',
  hoje: hojeSP(),
  mes: hojeSP().slice(0, 7),
  rota: 'inicio',
  partes: [],
  filtros: {},
  faturaMes: {},
  form: null,
  tela: null,
  _ctx: null,
  _sujo: true,

  get ctx() {
    const hoje = hojeSP();
    if (hoje !== this.hoje) { this.hoje = hoje; this._sujo = true; }
    if (this._sujo || !this._ctx) {
      this._ctx = R.criarContexto(Dados.vista(), this.hoje);
      this._sujo = false;
    }
    return this._ctx;
  },
  get outra() { return this.pessoa === 'Eduardo' ? 'Geovana' : 'Eduardo'; },
  // Pessoa da visão: null na visão do casal.
  get quemVe() { return this.visao === 'eu' ? this.pessoa : null; },
  get visaoRegras() { return this.visao === 'eu' ? this.pessoa : 'casal'; },

  _profundidade: 0,
  ir(rota, opcoes = {}) {
    const hash = '#/' + rota;
    if (location.hash === hash) { this.render(true); return; }
    if (opcoes.trocar) history.replaceState(null, '', hash);
    else { history.pushState(null, '', hash); this._profundidade++; }
    this.aoMudarRota(opcoes.manterRolagem);
  },
  voltar(padrao = 'inicio') {
    if (this._profundidade > 0) history.back();
    else this.ir(padrao, { trocar: true });
  },
  aoMudarRota(manterRolagem) {
    const partes = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    this.rota = TELAS[partes[0]] ? partes[0] : 'inicio';
    this.partes = partes.slice(1);
    this.fecharFolha();
    this.render(true);
    if (!manterRolagem) window.scrollTo(0, 0);
  },

  render(trocouDeTela) {
    const raiz = document.getElementById('app');
    if (!this.pessoa) this.pessoa = Dados.preferencia('pessoa');
    const precisaEntrar = !this.pessoa || !Dados.preferencia('chave') || Dados.situacao.tipo === 'chave';
    const rota = precisaEntrar ? 'entrada' : this.rota;
    const tela = TELAS[rota];
    const ehForm = tela.formulario === true || (tela.ehFormulario && tela.ehFormulario(this));
    if (!trocouDeTela && ehForm && this.tela === tela) return;
    this.tela = tela;
    let html;
    try {
      html = tela.render(this);
    } catch (e) {
      console.error(e);
      html = `<div class="tela"><div class="faixa-erro">Algo deu errado ao montar esta tela: ${esc(e.message)}</div><button class="botao" data-acao="ir" data-rota="inicio">Voltar ao Início</button></div>`;
    }
    const barra = !precisaEntrar && ABAS_DE_BAIXO.includes(rota) ? barraDeBaixo(rota) : '';
    document.body.classList.toggle('branco', rota === 'lancar' || rota === 'editar' || rota === 'entrada');
    const y = window.scrollY;
    raiz.innerHTML = html + barra;
    if (!trocouDeTela) window.scrollTo(0, y);
    if (tela.aoMontar) tela.aoMontar(this, raiz);
  },

  // Redesenha a tela atual depois de um toque, sem pular para o topo.
  redesenhar() {
    const y = window.scrollY;
    this.render(true);
    window.scrollTo(0, y);
  },

  // Dados mudaram: refaz as contas e a tela, sem atrapalhar quem está digitando.
  dadosMudaram() {
    this._sujo = true;
    if (this.folhaAberta && this.folhaAberta.manter) return;
    this.render(false);
  },

  salvar(ops, recado) {
    if (!ops.length) return;
    Dados.gravar(ops);
    if (recado) this.recado(recado);
  },
  grupo() { return R.novoCodigo('G'); },

  // Recado rápido embaixo da tela. Com "acao", ganha um botão (como Desfazer).
  recado(texto, ms = 2600, acao = null) {
    let el = document.querySelector('.recado');
    if (!el) { el = document.createElement('div'); el.className = 'recado'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = texto;
    el.appendChild(span);
    if (acao) {
      const b = document.createElement('button');
      b.className = 'recado-acao';
      b.type = 'button';
      b.textContent = acao.rotulo;
      b.addEventListener('click', ev => { ev.stopPropagation(); clearTimeout(this._recado); el.remove(); acao.fazer(); });
      el.appendChild(b);
    }
    clearTimeout(this._recado);
    this._recado = setTimeout(() => el.remove(), ms);
  },

  // Apaga lançamentos com a chance de voltar atrás por alguns segundos.
  apagarComDesfazer(linhas) {
    const g = this.grupo();
    const copias = linhas.map(l => Dados.linhaDoServidor('lancamentos', l.codigo) || l._bruta || l).map(b => Object.assign({}, b));
    Dados.gravar(linhas.map(l => ({ aba: 'lancamentos', tipo: 'apagar', chave: l.codigo, fp: (l._bruta && l._bruta._fp) || '', grupo: g })));
    this.recado(linhas.length === 1 ? 'Apagado' : linhas.length + ' lançamentos apagados', 6000, {
      rotulo: 'Desfazer',
      fazer: () => {
        const gv = this.grupo();
        Dados.gravar(copias.map(c => Dados.op.inserir('lancamentos', c, gv)));
        this.recado(linhas.length === 1 ? 'Voltou' : 'Voltaram');
      }
    });
  },

  // Folha que sobe de baixo, com suas próprias ações.
  abrirFolha({ html, acoes = {}, aoMontar, manter = false }) {
    this.fecharFolha();
    const fundo = document.createElement('div');
    fundo.className = 'fundo-folha';
    fundo.innerHTML = `<div class="folha" role="dialog" aria-modal="true"><div class="alca"></div>${html}</div>`;
    fundo.addEventListener('click', ev => {
      if (ev.target === fundo) { this.fecharFolha(); return; }
      const alvo = ev.target.closest('[data-acao]');
      if (!alvo || !fundo.contains(alvo)) return;
      const nome = alvo.dataset.acao;
      if (nome === 'fechar-folha') { this.fecharFolha(); return; }
      if (acoes[nome]) acoes[nome](alvo, ev, fundo);
      else if (ACOES_GERAIS[nome]) ACOES_GERAIS[nome](this, alvo, ev);
    });
    document.body.appendChild(fundo);
    document.body.style.overflow = 'hidden';
    this.folhaAberta = { el: fundo, manter };
    if (aoMontar) aoMontar(fundo);
    return fundo;
  },
  fecharFolha() {
    if (this.folhaAberta) { this.folhaAberta.el.remove(); this.folhaAberta = null; document.body.style.overflow = ''; }
  },

  linhaSituacao() {
    const s = Dados.situacao, pend = Dados.quantasPendentes();
    if (s.tipo === 'sincronizando') return '<p class="situacao">Atualizando…</p>';
    if (s.tipo === 'sem-conexao') {
      return `<p class="situacao atencao">Sem conexão com a planilha. Mostrando a cópia do celular${pend ? ', com ' + pend + (pend === 1 ? ' mudança esperando' : ' mudanças esperando') + ' para salvar' : ''}.</p>`;
    }
    if (s.tipo === 'erro') return `<p class="situacao atencao">${esc(s.texto)}</p>`;
    if (pend) return `<p class="situacao atencao">${pend === 1 ? '1 mudança esperando' : pend + ' mudanças esperando'} para salvar.</p>`;
    if (s.quando) return `<p class="situacao">Atualizado às ${horaSP(s.quando)}. Puxe a tela para atualizar.</p>`;
    return '<p class="situacao"></p>';
  }
};

function barraDeBaixo(atual) {
  const aba = (rota, nome, icone) => `<button class="aba" data-acao="ir" data-rota="${rota}" ${atual === rota ? 'aria-current="page"' : ''}>${icone}<span>${nome}</span></button>`;
  return `<nav class="barra" aria-label="Navegação principal"><div>
    ${aba('inicio', 'Início', ICONE.inicio)}
    ${aba('lancamentos', 'Lançamentos', ICONE.lista)}
    <button class="mais" data-acao="lancar" aria-label="Novo lançamento">${ICONE.mais}</button>
    ${aba('contas', 'Contas', ICONE.cartao)}
    ${aba('mais', 'Mais', ICONE.pontos)}
  </div></nav>`;
}

// Ações que servem a qualquer tela.
const ACOES_GERAIS = {
  ir(app, alvo) { app.ir(alvo.dataset.rota); },
  voltar(app, alvo) { app.voltar(alvo.dataset.padrao || 'inicio'); },
  lancar(app) { Lancar.novo(app, {}); },
  visao(app, alvo) {
    app.visao = alvo.dataset.valor;
    Dados.guardarPreferencia('visao', app.visao);
    app.render(false);
  },
  mes(app, alvo) {
    app.mes = R.somaMesesAoMes(app.mes, +alvo.dataset.delta);
    app.render(false);
  },
  atualizar(app) { Dados.sincronizar(); app.recado('Atualizando…'); },
  'abrir-item'(app, alvo) { Acoes.folhaDoItem(app, alvo.dataset.codigo); },
  confirmar(app, alvo) {
    const it = Acoes.itemPorCodigo(app, alvo.dataset.codigo);
    if (it) Acoes.confirmar(app, it);
  }
};

function cliqueGeral(ev) {
  const alvo = ev.target.closest('[data-acao]');
  if (!alvo || alvo.closest('.fundo-folha')) return;
  const nome = alvo.dataset.acao;
  const tela = app.tela;
  if (tela && tela.acoes && tela.acoes[nome]) { tela.acoes[nome](app, alvo, ev); return; }
  if (ACOES_GERAIS[nome]) ACOES_GERAIS[nome](app, alvo, ev);
}

function digitacaoGeral(ev) {
  const alvo = ev.target.closest('[data-campo]');
  if (!alvo || alvo.closest('.fundo-folha')) return;
  const tela = app.tela;
  if (tela && tela.aoDigitar) tela.aoDigitar(app, alvo, ev);
}

/* ------------------------------------------------- puxar para atualizar */

function puxarParaAtualizar() {
  let inicio = null, distancia = 0, aviso = null;
  window.addEventListener('touchstart', ev => {
    if (window.scrollY > 0 || app.folhaAberta || !ABAS_DE_BAIXO.includes(app.rota)) { inicio = null; return; }
    inicio = ev.touches[0].clientY;
    distancia = 0;
  }, { passive: true });
  window.addEventListener('touchmove', ev => {
    if (inicio === null) return;
    distancia = ev.touches[0].clientY - inicio;
    if (distancia <= 0) return;
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.className = 'puxar';
      document.getElementById('app').prepend(aviso);
    }
    aviso.style.height = Math.min(70, distancia / 2) + 'px';
    aviso.textContent = distancia > 110 ? 'Solte para atualizar' : 'Puxe para atualizar';
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (aviso) { aviso.remove(); aviso = null; }
    if (inicio !== null && distancia > 110) Dados.sincronizar();
    inicio = null;
  });
}

/* ---------------------------------------------------------------- início */

async function comecar() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    let recarregou = false;
    const tinhaControle = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!tinhaControle || recarregou) return;
      recarregou = true;
      location.reload();
    });
  }
  // Endereço de teste, só quando o app ainda não tem um definido no código.
  const params = new URLSearchParams(location.search);
  if (params.get('script') && (location.hostname === 'localhost' || !Dados.endereco())) Dados.guardarPreferencia('endereco', params.get('script'));

  // Erro na tela vai para a aba "registro" da planilha, para descobrir depois.
  window.addEventListener('error', ev => Dados.registrarErro('tela', ev.error || ev.message));
  window.addEventListener('unhandledrejection', ev => Dados.registrarErro('tela', ev.reason));

  await Dados.carregar();
  Dados.ouvir(ev => {
    if (ev.tipo === 'dados') app.dadosMudaram();
    if (ev.tipo === 'situacao') {
      if (Dados.situacao.tipo === 'chave') { app.render(true); return; }
      const el = document.querySelector('.situacao');
      if (el) el.outerHTML = app.linhaSituacao();
    }
    if (ev.tipo === 'conflitos') {
      const n = ev.conflitos.length;
      app.recado(n === 1
        ? 'Alguém mudou esse lançamento antes de você salvar. O app mostra a versão que ficou na planilha; refaça a sua mudança se precisar.'
        : n + ' mudanças não entraram porque as linhas tinham mudado antes. O app mostra a versão que ficou na planilha.', 7000);
    }
  });
  document.addEventListener('click', cliqueGeral);
  document.addEventListener('input', digitacaoGeral);
  document.addEventListener('change', digitacaoGeral);
  window.addEventListener('popstate', () => { app._profundidade = Math.max(0, app._profundidade - 1); app.aoMudarRota(); });
  window.addEventListener('online', () => Dados.sincronizar());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { app._sujo = true; Dados.sincronizar(); } });
  setInterval(() => { if (!document.hidden) Dados.sincronizar(); }, 90000);
  puxarParaAtualizar();

  if (!location.hash) history.replaceState(null, '', '#/inicio');
  app.aoMudarRota();
  if (Dados.preferencia('chave')) Dados.sincronizar();
}

comecar();
