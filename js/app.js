// Começo do app: estado da tela, rotas, desenho e cliques.

import { ligarCamposDeValor } from './valor.js';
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
import * as Categoria from './telas/categoria.js';
import * as Planos from './telas/planos.js';
import * as Plano from './telas/plano.js';
import * as PlanoForm from './telas/plano-form.js';
import * as LinhaDoTempo from './telas/linha-do-tempo.js';
import * as MesAberto from './telas/mes-aberto.js';
import * as Tetos from './telas/tetos.js';
import * as Conferir from './telas/conferir.js';
import * as Acoes from './acoes.js';
import * as Avisos from './avisos.js';
import { semMovimento } from './meses.js';

const TELAS = {
  inicio: Inicio, lancamentos: Lancamentos, contas: Contas, mais: Mais, divida: Divida,
  lancar: Lancar, editar: Lancar, recorrencias: Recorrencias, recorrencia: Recorrencias,
  categorias: Cadastros, cadastro: Cadastros, conta: Cadastros, cartao: Cadastros,
  configuracoes: Cadastros, problemas: Cadastros, ponto: Ponto, entrada: Entrada, categoria: Categoria,
  planos: Planos, 'plano-novo': Planos, 'ver-os-meses': Planos, plano: Plano, 'plano-criar': PlanoForm, 'plano-editar': PlanoForm, opcao: PlanoForm, gasto: PlanoForm,
  'linha-do-tempo': LinhaDoTempo, mes: MesAberto, tetos: Tetos, 'tetos-mudar': Tetos, conferir: Conferir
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

  // Virada do dia com o app aberto. Quem olhava o mês de hoje passa para o mês
  // novo; quem tinha ido a outro mês continua nele.
  atualizarDia() {
    const hoje = hojeSP();
    if (hoje === this.hoje) return false;
    const mesAntes = this.hoje.slice(0, 7), mesAgora = hoje.slice(0, 7);
    if (this.mes === mesAntes && mesAgora !== mesAntes) this.mes = mesAgora;
    this.hoje = hoje;
    this._sujo = true;
    return true;
  },
  get ctx() {
    this.atualizarDia();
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
  // Como a próxima tela entra: da direita (abrir), da esquerda (voltar) ou suave (abas).
  _entrada: '',
  ir(rota, opcoes = {}) {
    const hash = '#/' + rota;
    if (location.hash === hash) { this.render(true); return; }
    const aba = ABAS_DE_BAIXO.includes(rota) && ABAS_DE_BAIXO.includes(this.rota);
    this._entrada = aba || opcoes.trocar ? 'entra-suave' : 'entra-direita';
    if (opcoes.trocar) history.replaceState(null, '', hash);
    else { history.pushState(null, '', hash); this._profundidade++; }
    this.aoMudarRota(opcoes.manterRolagem);
  },
  voltar(padrao = 'inicio') {
    if (this._profundidade > 0) history.back();
    else this.ir(padrao, { trocar: true });
  },
  // Volta uma tela e põe outra no lugar dela: depois de criar, o Voltar não passa de novo pela
  // pergunta nem pelo formulário.
  _noLugar: '',
  voltarPara(rota) {
    if (this._profundidade < 1) { this.ir(rota, { trocar: true }); return; }
    this._noLugar = rota;
    history.back();
  },
  // Depois de apagar, volta até uma tela que não seja do que foi apagado.
  _apagado: null,
  sairDe(codigo, padrao) {
    this._apagado = { codigo: encodeURIComponent(codigo), padrao };
    this.voltar(padrao);
  },
  aoMudarRota(manterRolagem) {
    const partes = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    // Atalho do ícone no Android: abre direto num lançamento novo, com o Início por baixo.
    if (partes[0] === 'novo') {
      history.replaceState(null, '', '#/inicio');
      this.rota = 'inicio'; this.partes = [];
      this.render(true);
      if (Dados.preferencia('chave')) Lancar.novo(this, {});
      return;
    }
    // Toque num aviso do celular: abre por cima da tela em que a pessoa estava ou, com o
    // app fechado, do Início.
    if (Avisos.ehDeAviso(partes[0])) {
      history.replaceState(null, '', '#/' + [this.rota, ...this.partes].map(encodeURIComponent).join('/'));
      if (!this.tela) this.render(true);
      Avisos.abrir(this, partes);
      return;
    }
    // Os endereços de antes dos planos continuam levando ao lugar certo.
    if (partes[0] === 'planejados' || partes[0] === 'planejado') partes[0] = partes[1] && partes[1] !== 'novo' ? 'plano' : 'planos';
    this.rota = TELAS[partes[0]] ? partes[0] : 'inicio';
    this.partes = partes.slice(1);
    this.largarRascunhos();
    this.fecharFolha();
    this.render(true);
    if (!manterRolagem) window.scrollTo(0, 0);
  },

  // Saiu do formulário sem salvar: o que foi digitado vai embora. Na volta, ele abre
  // com o que está gravado, e não regrava um valor velho por cima do novo.
  largarRascunhos() {
    if (this.rota !== 'conta' && this.rota !== 'cartao') this.formCad = null;
    if (this.rota !== 'configuracoes') this.formCfg = null;
    if (TELAS[this.rota] !== PlanoForm) this.formPlano = null;
    if (this.rota !== 'recorrencia') this.formRec = null;
    if (this.rota !== 'tetos-mudar') this.formTetos = null;
    if (this.rota !== 'ponto' && this.formPonto) this.formPonto.c = {};
  },

  render(trocouDeTela) {
    const raiz = document.getElementById('app');
    if (!this.pessoa) this.pessoa = Dados.preferencia('pessoa');
    const precisaEntrar = !this.pessoa || !Dados.preferencia('chave') || Dados.situacao.tipo === 'chave';
    const rota = precisaEntrar ? 'entrada' : this.rota;
    const tela = TELAS[rota];
    const ehForm = tela.formulario === true || (tela.ehFormulario && tela.ehFormulario(this));
    if (!trocouDeTela && ehForm && this.tela === tela) return;
    // Quem está no meio de uma busca não perde o teclado: só a lista é refeita.
    if (!trocouDeTela && this.tela === tela && tela.digitando && tela.digitando(raiz)) { tela.repintar(this); return; }
    this.tela = tela;
    let html;
    try {
      html = tela.render(this);
    } catch (e) {
      console.error(e);
      Dados.registrarErro('tela ' + rota, e);
      html = `<div class="tela"><div class="faixa-erro">Algo deu errado ao montar esta tela: ${esc(e.message)}</div><button class="botao" data-acao="ir" data-rota="inicio">Voltar ao Início</button></div>`;
    }
    const barra = !precisaEntrar && ABAS_DE_BAIXO.includes(rota) ? barraDeBaixo(rota) : '';
    const y = window.scrollY;
    raiz.innerHTML = html + barra;
    if (!trocouDeTela) window.scrollTo(0, y);
    // Só anima quando a tela muda de verdade, nunca num redesenho. Na troca de mês
    // o alto fica no lugar e só o que está embaixo desliza.
    const nova = trocouDeTela ? raiz.firstElementChild : raiz.querySelector('.papel');
    if (this._entrada && nova) { nova.classList.add(this._entrada); nova.addEventListener('animationend', () => nova.classList.remove('entra-direita', 'entra-esquerda', 'entra-suave'), { once: true }); }
    this._entrada = '';
    if (tela.aoMontar) tela.aoMontar(this, raiz);
  },

  // Redesenha a tela atual depois de um toque, sem pular para o topo.
  redesenhar() {
    clearTimeout(this._depois);
    // Quem sai de um campo tocando num botão muda o campo no meio do toque. Trocar a tela
    // ali faria o toque se perder, então a troca espera o dedo soltar.
    if (this._apertando) {
      const { tela, form } = this;
      this._aoSoltar = () => { this._aoSoltar = null; clearTimeout(this._depois); this._apertando = false; if (this.tela === tela && this.form === form) this.redesenhar(); };
      this._depois = setTimeout(this._aoSoltar, 700);
      return;
    }
    this._aoSoltar = null;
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

  // O Salvar fica onde a tela seguinte tem a barra de baixo: por um instante, um segundo
  // toque no mesmo lugar não vale.
  _surdo: 0,
  ignorarToques(ms = 350) { clearTimeout(this._surdo); this._surdo = setTimeout(() => { this._surdo = 0; }, ms); },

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

  // Apaga lançamentos (e recorrências) com a chance de voltar atrás por alguns segundos.
  apagarComDesfazer(linhas, recorrencias = [], recado = '') {
    const g = this.grupo();
    // A linha como está na tela, com a mudança que ainda não saiu do celular.
    const bruta = (aba, l) => Object.assign({}, l._bruta || Dados.linhaDoServidor(aba, l.codigo) || l);
    const tudo = recorrencias.map(r => ['recorrencias', r]).concat(linhas.map(l => ['lancamentos', l]));
    const copias = tudo.map(([aba, l]) => [aba, bruta(aba, l)]);
    Dados.gravar(tudo.map(([aba, l]) => ({ aba, tipo: 'apagar', chave: l.codigo, base: l._bruta, fp: (l._bruta && l._bruta._fp) || '', grupo: g })));
    const um = tudo.length === 1;
    this.recado(recado || (recorrencias.length ? 'Recorrência apagada' : um ? 'Apagado' : linhas.length + ' lançamentos apagados'), 6000, {
      rotulo: 'Desfazer',
      fazer: () => {
        const gv = this.grupo();
        Dados.gravar(copias.map(([aba, c]) => Dados.op.inserir(aba, c, gv)));
        this.recado(um || recorrencias.length ? 'Voltou' : 'Voltaram');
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
    arrastarParaFechar(this, fundo);
    if (aoMontar) aoMontar(fundo);
    return fundo;
  },
  // Fecha com a folha descendo. Uma folha nova pode abrir na hora, sem esperar.
  fecharFolha(animar = true) {
    if (!this.folhaAberta) return;
    const el = this.folhaAberta.el;
    this.folhaAberta = null;
    document.body.style.overflow = '';
    if (!animar || semMovimento()) { el.remove(); return; }
    el.classList.add('saindo');
    el.style.pointerEvents = 'none';
    setTimeout(() => el.remove(), 210);
  },

  // A linha de situação só aparece quando há o que avisar: sem conexão, erro ou
  // mudança esperando. Atualizando, quem mostra é o círculo no topo.
  linhaSituacao() {
    return `<div class="situacao-lugar">${textoSituacao()}</div>`;
  },

  // Atualização pedida pela pessoa (puxar a tela, botões de Mais): círculo
  // girando no topo e a tela meio transparente até terminar.
  async atualizarPeloUsuario(fazer = () => Dados.sincronizar()) {
    if (this._atualizando) return;
    this._atualizando = true;
    const el = circuloDoTopo();
    el.style.transition = 'transform .2s, opacity .2s';
    el.style.opacity = '1';
    el.style.transform = 'translateY(52px)';
    el.classList.add('girando');
    document.body.classList.add('atualizando-tela');
    esconderMiniCirculo();
    const t0 = Date.now();
    try { await fazer(); } catch (e) { /* a situação mostra o problema */ }
    await espera(Math.max(0, 450 - (Date.now() - t0)));
    document.body.classList.remove('atualizando-tela');
    el.classList.remove('girando');
    el.classList.add(Dados.situacao.tipo === 'ok' ? 'feito' : 'falhou');
    await espera(500);
    el.style.opacity = '0';
    el.style.transform = 'translateY(-56px)';
    await espera(220);
    el.remove();
    this._atualizando = false;
  }
};

function espera(ms) { return new Promise(ok => setTimeout(ok, ms)); }

function textoSituacao() {
  const s = Dados.situacao, pend = Dados.quantasPendentes();
  if (s.tipo === 'sem-conexao') {
    return `<p class="situacao atencao">Sem conexão com a planilha. Mostrando a cópia do celular${pend ? ', com ' + pend + (pend === 1 ? ' mudança esperando' : ' mudanças esperando') + ' para salvar' : ''}.</p>`;
  }
  if (s.tipo === 'erro') return `<p class="situacao atencao">${esc(s.texto)}</p>`;
  if (pend && s.tipo !== 'sincronizando') return `<p class="situacao atencao">${pend === 1 ? '1 mudança esperando' : pend + ' mudanças esperando'} para salvar.</p>`;
  return '';
}

/* ----------------------------------------------- círculos de atualizando */

const SVG_CIRCULO = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <circle class="arco" cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  <path class="marca ok" d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="marca falha" d="M12 7.5v5.5M12 16.5v.01" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
</svg>`;

function circuloDoTopo() {
  let el = document.querySelector('.puxador');
  if (!el) {
    el = document.createElement('div');
    el.className = 'puxador';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Atualizando');
    el.innerHTML = SVG_CIRCULO;
    document.body.appendChild(el);
  }
  return el;
}

// Atualização automática: só um círculo pequeno no topo, sem apagar a tela.
// Aparece depois de um instante, para não piscar quando a resposta é rápida.
let miniTempo = null;
function mostrarMiniCirculo() {
  if (miniTempo || document.querySelector('.mini-carregando') || app._atualizando || document.body.classList.contains('atualizando-tela')) return;
  miniTempo = setTimeout(() => {
    miniTempo = null;
    if (Dados.situacao.tipo !== 'sincronizando' || app._atualizando) return;
    const el = document.createElement('div');
    el.className = 'mini-carregando';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Atualizando');
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="56.5" stroke-dashoffset="16"/></svg>';
    document.body.appendChild(el);
  }, 350);
}
function esconderMiniCirculo() {
  clearTimeout(miniTempo); miniTempo = null;
  const el = document.querySelector('.mini-carregando');
  if (el) el.remove();
}

/* -------------------------------------------- folha que fecha arrastando */

function arrastarParaFechar(app, fundo) {
  const folha = fundo.querySelector('.folha');
  let y0 = null, dy = 0, t0 = 0;
  folha.addEventListener('touchstart', ev => {
    // Só arrasta a folha inteira quando ela está no topo da própria rolagem.
    if (folha.scrollTop > 0 || ev.target.closest('input, select, textarea')) { y0 = null; return; }
    y0 = ev.touches[0].clientY; dy = 0; t0 = Date.now();
    folha.style.transition = 'none';
  }, { passive: true });
  folha.addEventListener('touchmove', ev => {
    if (y0 === null) return;
    dy = ev.touches[0].clientY - y0;
    if (dy <= 0) { folha.style.transform = ''; return; }
    if (ev.cancelable) ev.preventDefault();
    folha.style.transform = `translateY(${dy}px)`;
    fundo.style.background = `rgba(0, 0, 0, ${Math.max(0, 0.4 - dy / 900)})`;
  }, { passive: false });
  folha.addEventListener('touchend', () => {
    if (y0 === null) return;
    const rapido = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.6;
    y0 = null;
    if (dy > 110 || rapido) {
      folha.style.transition = 'transform .18s ease-in';
      folha.style.transform = 'translateY(100%)';
      fundo.style.transition = 'opacity .18s'; fundo.style.opacity = '0';
      if (app.folhaAberta && app.folhaAberta.el === fundo) { app.folhaAberta = null; document.body.style.overflow = ''; }
      setTimeout(() => fundo.remove(), 190);
    } else {
      folha.style.transition = 'transform .2s cubic-bezier(.2, .8, .2, 1)';
      folha.style.transform = '';
      fundo.style.background = '';
    }
  });
}

/* ------------------------------------------------------------- boas-vindas */

// Boas-vindas da Geovana: uma vez em cada celular, no Início, sem interromper nada.
export function talvezBoasVindas(app) {
  if (app.pessoa !== 'Geovana' || Dados.preferencia('boasVindas:Geovana') || app.folhaAberta || app.rota !== 'inicio') return;
  setTimeout(() => { if (!app.folhaAberta && app.rota === 'inicio' && !Dados.preferencia('boasVindas:Geovana')) boasVindas(app); }, 400);
}

// A última palavra da frase não fica sozinha na linha de baixo (nem o emoji do fim).
function semPalavraSozinha(texto) {
  return texto.replace(/ (\S+)$/, '\u00A0$1');
}

export function boasVindas(app) {
  const frase = String(app.ctx.config.boasVindasGeovana || '').trim();
  const ela = app.pessoa === 'Geovana';
  app.abrirFolha({
    html: `<div class="boas-vindas">
      <h2>${ela ? 'Bem-vinda, Geovana' : 'Bem-vindo, Eduardo'}</h2>
      ${ela && frase ? `<div class="frase"><p>${esc(semPalavraSozinha(frase))}</p><p class="lbl">do Eduardo</p></div>` : ''}
      <p>No Início, cada barra é o saldo de um mês. Toque numa para abrir aquele mês.</p>
      <p>Logo embaixo fica quem deve a quem. Quando chega um acerto para você, aparece um aviso para tocar em Recebi.</p>
      <p>O botão + lança um gasto em poucos toques, e pelo nome o app lembra a categoria e a conta.</p>
      <p>O que um lança aparece no celular do outro, e puxar a tela para baixo atualiza na hora.</p>
      <button class="botao" data-acao="comecar">Começar</button>
    </div>`,
    acoes: { comecar: () => app.fecharFolha() }
  });
  Dados.guardarPreferencia('boasVindas:' + app.pessoa, '1');
}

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
  // Tocar na barra de um mês, ou no aviso de um mês, vai direto para ele.
  'ver-mes'(app, alvo) {
    app.mes = alvo.dataset.mes;
    app.render(false);
  },
  atualizar(app) { app.atualizarPeloUsuario(); },
  'abrir-item'(app, alvo) { Acoes.folhaDoItem(app, alvo.dataset.codigo); },
  confirmar(app, alvo) {
    const it = Acoes.itemPorCodigo(app, alvo.dataset.codigo);
    if (it) Acoes.confirmar(app, it);
  }
};

function cliqueGeral(ev) {
  const alvo = ev.target.closest('[data-acao]');
  if (!alvo || alvo.closest('.fundo-folha') || app._surdo) return;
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
  const LIMITE = 80;
  let inicio = null, inicioX = 0, decidiu = false, distancia = 0, el = null;
  window.addEventListener('touchstart', ev => {
    if (window.scrollY > 0 || app.folhaAberta || app._atualizando || !ABAS_DE_BAIXO.includes(app.rota)) { inicio = null; return; }
    inicio = ev.touches[0].clientY;
    inicioX = ev.touches[0].clientX;
    decidiu = false;
    distancia = 0;
  }, { passive: true });
  window.addEventListener('touchmove', ev => {
    if (inicio === null) return;
    distancia = ev.touches[0].clientY - inicio;
    // Dedo indo para o lado é troca de mês ou filtro, e não atualização.
    const lado = Math.abs(ev.touches[0].clientX - inicioX);
    if (!decidiu && (lado >= 10 || Math.abs(distancia) >= 10)) {
      decidiu = true;
      if (lado > Math.abs(distancia)) { inicio = null; distancia = 0; if (el) { el.remove(); el = null; } return; }
    }
    if (distancia <= 4) { if (el) { el.style.opacity = '0'; } return; }
    // O círculo desce com o dedo, o arco cresce e gira até completar a volta.
    const p = Math.min(1, distancia / LIMITE);
    el = circuloDoTopo();
    el.style.transition = 'none';
    el.style.opacity = String(Math.min(1, p * 1.4));
    el.style.transform = `translateY(${Math.min(distancia * 0.55, 60) - 4}px) rotate(${Math.round(p * 300)}deg)`;
    el.querySelector('.arco').style.strokeDashoffset = String(56.5 * (1 - 0.75 * p));
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (inicio === null) return;
    inicio = null;
    if (!el) return;
    const circulo = el;
    el = null;
    if (distancia >= LIMITE) {
      circulo.querySelector('.arco').style.strokeDashoffset = '';
      circulo.style.transform = circulo.style.transform.replace(/rotate\([^)]*\)/, '');
      app.atualizarPeloUsuario();
    } else {
      circulo.style.transition = 'transform .2s, opacity .2s';
      circulo.style.opacity = '0';
      circulo.style.transform = 'translateY(-56px)';
      setTimeout(() => { if (!app._atualizando) circulo.remove(); }, 220);
    }
  });
}

/* ------------------------------------------------ mudança que não entrou */

const DE_QUE = {
  lancamentos: 'do lançamento', recorrencias: 'da recorrência', contas: 'da conta', cartoes: 'do cartão', categorias: 'da categoria',
  orcamentos: 'do orçamento', planejados: 'do gasto do plano', planos: 'do plano', configuracoes: 'das configurações', conferencia: 'da conferência'
};

// Diz o que não foi gravado e por quê, sem supor que foi a outra pessoa: a linha
// também muda por uma correção à mão na planilha ou pelo próprio script.
function textoDoConflito(conflitos) {
  const mudancas = new Set(conflitos.map(c => c.grupo)).size;
  if (mudancas > 1) return mudancas + ' mudanças não entraram, porque as linhas já estavam diferentes na planilha. O app mostra como elas ficaram lá.';
  const c = conflitos[0], oque = 'A mudança ' + (DE_QUE[c.aba] || 'dessa linha') + ' não entrou';
  if (c.motivo === 'sumiu') return oque + ', porque a linha não está mais na planilha. Confira e refaça se precisar.';
  if (c.motivo === 'nome em uso') return oque + ', porque esse nome já está em uso na planilha.';
  return oque + ', porque a linha já estava diferente na planilha. O app mostra como ela ficou lá, refaça se ainda precisar.';
}

/* ---------------------------------------------- deslizar para trocar o mês */

const TELAS_DO_MES = ['inicio', 'lancamentos', 'recorrencias'];

// Pedaço da tela que já rola para os lados (os filtros), ou campo de digitar:
// ali o dedo é dele, e não da troca de mês.
function rolaParaOsLados(el) {
  for (let e = el; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) return true;
    if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  }
  return false;
}

// Dedo para a esquerda: mês seguinte. Para a direita: mês anterior. O gesto que
// começa na borda fica com o celular, que o usa para voltar.
function deslizarMeses() {
  const BORDA = 28, LIMITE = 64;
  let x0 = null, y0 = 0, dx = 0, t0 = 0, valendo = false, tela = null;
  const soltar = () => {
    if (tela) {
      const t = tela;
      t.style.transition = 'transform .18s ease-out, opacity .18s';
      t.style.transform = ''; t.style.opacity = '';
      setTimeout(() => { t.style.transition = ''; }, 200);
    }
    x0 = null; valendo = false; tela = null;
  };
  window.addEventListener('touchstart', ev => {
    if (valendo) soltar();
    x0 = null;
    if (ev.touches.length !== 1 || app.folhaAberta || app._atualizando || !TELAS_DO_MES.includes(app.rota) || app.partes[0] === 'todas' || app.tela !== TELAS[app.rota]) return;
    const x = ev.touches[0].clientX;
    if (x < BORDA || x > window.innerWidth - BORDA || rolaParaOsLados(ev.target)) return;
    x0 = x; y0 = ev.touches[0].clientY; dx = 0; t0 = Date.now(); valendo = false;
  }, { passive: true });
  window.addEventListener('touchmove', ev => {
    if (x0 === null) return;
    if (ev.touches.length !== 1) { soltar(); return; }
    dx = ev.touches[0].clientX - x0;
    const dy = ev.touches[0].clientY - y0;
    if (!valendo) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      // Na dúvida, é rolagem: só vale o gesto bem deitado.
      if (Math.abs(dx) < Math.abs(dy) * 1.5) { x0 = null; return; }
      valendo = true;
      tela = semMovimento() ? null : document.querySelector('#app .papel');
      if (tela) tela.style.transition = 'none';
    }
    if (ev.cancelable) ev.preventDefault();
    if (tela) {
      tela.style.transform = `translateX(${Math.round(dx * 0.35)}px)`;
      tela.style.opacity = String(Math.max(0.55, 1 - Math.abs(dx) / 500));
    }
  }, { passive: false });
  window.addEventListener('touchend', () => {
    if (x0 === null) return;
    const rapido = Math.abs(dx) > 36 && Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.5;
    if (!valendo || !(Math.abs(dx) >= LIMITE || rapido)) { soltar(); return; }
    const passo = dx < 0 ? 1 : -1;
    x0 = null; valendo = false; tela = null;
    app._entrada = passo > 0 ? 'entra-direita' : 'entra-esquerda';
    app.mes = R.somaMesesAoMes(app.mes, passo);
    app.render(false);
  });
  window.addEventListener('touchcancel', soltar);
}

/* ---------------------------------------------------------------- início */

// O sw.js pede para abrir o que o aviso mostra, com o app já aberto.
function ouvirAvisos() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', ev => {
    if (!ev.data || ev.data.tipo !== 'abrir') return;
    const rota = String(ev.data.endereco).split('#/')[1] || 'inicio', partes = rota.split('/').map(decodeURIComponent);
    if (Avisos.ehDeAviso(partes[0])) { Avisos.abrir(app, partes); return; }
    // O que o aviso conta acabou de chegar à planilha, e a cópia do celular pode ser de antes.
    Dados.sincronizar();
    app.ir(rota);
  });
}
const rotaDoEndereco = () => location.hash.replace(/^#\/?/, '').split('/')[0];
const enderecoDeAviso = () => Avisos.ehDeAviso(rotaDoEndereco());

async function comecar() {
  ouvirAvisos();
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
      document.body.dataset.sincronia = Dados.situacao.tipo;
      if (Dados.situacao.tipo === 'chave') { app.render(true); return; }
      if (Dados.situacao.tipo === 'sincronizando') mostrarMiniCirculo(); else esconderMiniCirculo();
      const el = document.querySelector('.situacao-lugar');
      if (el) el.innerHTML = textoSituacao();
      if (Dados.situacao.tipo === 'ok') { talvezBoasVindas(app); setTimeout(() => Avisos.conferir(app), 3000); }
    }
    if (ev.tipo === 'conflitos') {
      app.recado(textoDoConflito(ev.conflitos), 7000);
    }
  });
  ligarCamposDeValor();
  document.addEventListener('mousedown', ev => { app._apertando = ev.target.tagName !== 'SELECT'; }, true);
  document.addEventListener('mouseup', () => { app._apertando = false; if (app._aoSoltar) setTimeout(() => app._aoSoltar && app._aoSoltar(), 0); }, true);
  document.addEventListener('click', cliqueGeral);
  document.addEventListener('input', digitacaoGeral);
  document.addEventListener('change', digitacaoGeral);
  window.addEventListener('popstate', () => {
    if (!enderecoDeAviso()) { app._profundidade = Math.max(0, app._profundidade - 1); app._entrada = 'entra-esquerda'; }
    const { _noLugar, _apagado } = app, aindaNele = _apagado && location.hash.includes(_apagado.codigo);
    if (aindaNele && app._profundidade) { history.back(); return; }
    app._noLugar = '';
    app._apagado = null;
    if (_noLugar || aindaNele) app.ir(_noLugar || _apagado.padrao, { trocar: true }); else app.aoMudarRota();
  });
  // Os iPhones mais novos abrem o aviso sozinhos, trocando o endereço do app aberto. Se o
  // popstate já levou para a tela certa, não há mais nada a fazer.
  window.addEventListener('hashchange', () => { if (enderecoDeAviso() || rotaDoEndereco() !== app.rota) app.aoMudarRota(); });
  window.addEventListener('online', () => Dados.sincronizar());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (app.atualizarDia() && !app.folhaAberta) app.render(false);
    app._sujo = true;
    Dados.sincronizar();
  });
  setInterval(() => { if (!document.hidden) Dados.sincronizar(); }, 90000);
  puxarParaAtualizar();
  deslizarMeses();

  if (!location.hash) history.replaceState(null, '', '#/inicio');
  app.aoMudarRota();
  if (Dados.preferencia('chave')) Dados.esperarSincronia();
}

comecar();
