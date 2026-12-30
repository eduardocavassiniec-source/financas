// Planos: a lista, com as simulações e os que estão valendo; a pergunta que começa um plano
// novo; e os meses com e sem as simulações, para ver em qual deles o dinheiro aperta.

import { R, esc, moeda, dataBR, mesCurto, maiuscula, ICONE } from '../formato.js';
import { topoVolta, seletorVisao, nadaAqui } from './comum.js';
import * as Planos from '../planos.js';
import * as Dados from '../dados.js';

const quantos = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
// "maio" ou, quando passa de um ano, "maio de 2028".
export const nomeDoMes = (app, mes) => (mes < R.somaMesesAoMes(app.hoje.slice(0, 7), 12) ? R.nomeDoMes(mes).split(' de ')[0] : R.nomeDoMes(mes));
// O dinheiro que entra desconta do plano: quando ele é maior, o total leva o sinal.
export const total = v => (v < 0 ? '+ ' : '') + moeda(Math.abs(v));

/* ----------------------------------------------------------------- a lista */

// O que cada plano diz numa linha: o valor, de que é feito e em quanto tempo sai.
function emUmaLinha(app, p) {
  const { ctx } = app;
  if (p.tipo === 'escolher') {
    const contas = p.opcoes.map(o => R.resumoDaOpcao(ctx, p, o)), cabem = contas.filter(c => c.sobra !== null && c.sobra >= 0).length, ligada = p._opcao;
    const noTeto = !contas.length || contas[0].sobra === null ? '' : cabem ? quantos(cabem, 'cabe', 'cabem') + ' no teto' : contas.length === 1 ? 'não cabe no teto' : 'nenhuma cabe no teto';
    return { valor: ligada ? moeda(contas[p.opcoes.indexOf(ligada)].total) : '', de: p._vale && ligada ? ligada.nome : contas.length ? quantos(contas.length, 'opção', 'opções') : 'nenhuma opção ainda', em: p._vale ? 'por mês' : noTeto || (ligada ? 'por mês' : '') };
  }
  if (p.tipo === 'juntar') {
    const c = R.contaDeJuntar(ctx, p), porMes = c.falta && c.meses.length ? c.meses[0].v : 0;
    return { valor: moeda(porMes || c.falta || c.guardado), de: 'até ' + dataBR(p.data), em: porMes ? 'por mês' : c.falta ? 'a data passou' : 'já guardado' };
  }
  const r = R.resumoDoPlano(ctx, p), meses = r.meses.filter(x => x.v), so = p.gastos.length === 1 && p.gastos[0], solto = p.gastos.some(g => g._mesSo) && !p._vale;
  if (!p.gastos.length) return { valor: '', de: 'nenhum gasto ainda', em: '' };
  const quando = r.porMes ? (r.previsto ? 'mais ' + moeda(Math.abs(r.porMes)) : '') + ' por mês' : so && !so._mesSo && so.jeito === R.UMA_VEZ ? 'em ' + dataBR(so.data) : meses.length ? 'em ' + quantos(meses.length, 'mês', 'meses') : '';
  return {
    valor: total(r.previsto || r.porMes), de: solto ? 'se for em ' + nomeDoMes(app, p._mes) : quantos(p.gastos.length, 'gasto', 'gastos'),
    em: Planos.acabou(ctx, p) ? (r.saiu === r.previsto ? 'como previsto' : 'saiu ' + total(r.saiu)) : r.saiu ? (r.saiu < 0 ? 'já entrou ' : 'já saiu ') + moeda(Math.abs(r.saiu)) : quando.trim()
  };
}

const TIPOS = {
  escolher: ['Escolher', 'Escolher entre opções', 'Comparar alternativas e ver qual cabe no orçamento.', 'Ex: apartamento, carro, plano de saúde'],
  juntar: ['Juntar', 'Juntar para uma data', 'Saber quanto guardar por mês para chegar a um valor.', 'Ex: viagem, festa, troca de celular'],
  organizar: ['Organizar', 'Organizar vários gastos', 'Distribuir os custos pelos meses e acompanhar o total.', 'Ex: mudança, reforma, tratamento']
};

// O gasto que já passou da data: no plano valendo, espera confirmação; na simulação, precisa de
// outra data.
function etiqueta(app, p) {
  const passou = p.tipo === 'organizar' && (p._vale ? R.planosParaConfirmar(app.ctx, '0000-01-01', R.somaDias(app.hoje, -1), it => it._gasto._plano === p).length : p.gastos.some(g => !g._lancado && g.jeito === R.UMA_VEZ && g.data < app.hoje));
  return passou ? `<span class="tag alerta">${p._vale ? 'atrasado' : 'data passou'}</span>` : '';
}

export function linhaDoPlano(app, p) {
  const l = emUmaLinha(app, p);
  return `<button class="pl" data-acao="ir" data-rota="${esc(Planos.rota('plano', p.codigo))}"><span><b>${esc(p.nome)}${etiqueta(app, p)}</b><span class="lbl">${esc(TIPOS[p.tipo][0] + ' · ' + l.de)}</span></span>
    <span class="fim"><span class="num">${l.valor}</span><span class="lbl">${esc(l.em)}</span></span></button>`;
}

const linhaRuim = (app, x) => {
  const rota = Planos.ondeCorrigir(app.ctx, x.aba, x.chave);
  return `<button class="pl" ${rota ? `data-acao="ir" data-rota="${esc(rota)}"` : 'disabled'}><span><b>${esc(x.nome)}<span class="tag erro">problema</span></b><span class="lbl">${esc(x.motivos.join('; '))}</span></span></button>`;
};

function lista(app) {
  const { ctx } = app, { simulacoes, valendo, terminados } = Planos.separar(ctx), ruins = ctx.problemas.filter(x => x.aba === 'planos' || x.aba === 'planejados'), mexe = Planos.podeMexer();
  const grupo = (titulo, sub, linhas, depois = '') => (linhas.length ? `<section class="gp" aria-label="${titulo}"><h3>${titulo}</h3>${sub ? `<p class="lbl">${sub}</p>` : ''}${linhas.join('')}${depois}</section>` : '');
  const linhas = planos => planos.map(p => linhaDoPlano(app, p));
  const h = grupo('Com problema na planilha', 'ficam fora das contas até serem corrigidos', ruins.map(x => linhaRuim(app, x)))
    + grupo('Simulações', 'ainda não entram nas contas', linhas(simulacoes), '<button class="botao-texto ad" data-acao="ir" data-rota="ver-os-meses">Ver os meses com eles</button>')
    + grupo('Valendo', 'entram no saldo previsto e nos avisos', linhas(valendo)) + grupo('Terminados', '', linhas(terminados));
  return `<div class="tela sem-barra plano">${topoVolta('Planos', 'mais')}
    ${mexe ? '' : `<p class="explica">${Planos.SEM_SCRIPT}</p>`}
    ${h || nadaAqui('Nenhum plano ainda.')}
    ${mexe ? '<div class="fecho"><button class="botao" data-acao="ir" data-rota="plano-novo">Novo plano</button></div>' : ''}</div>`;
}

/* -------------------------------------------------------------- plano novo */

function novo() {
  return `<div class="tela sem-barra plano">${topoVolta('Novo plano', 'planos')}
    ${Planos.podeMexer() ? `<h2 class="per">O que vocês querem fazer?</h2>
    ${Object.keys(TIPOS).map(tipo => { const [, nome, para, exemplos] = TIPOS[tipo]; return `<button class="esc" data-acao="ir" data-rota="plano-criar/${tipo}"><span><b>${nome}</b><span class="p">${para}</span><span class="lbl">${exemplos}</span></span>${ICONE.chevron}</button>`; }).join('')}` : `<p class="explica">${Planos.SEM_SCRIPT}</p>`}</div>`;
}

/* ------------------------------------------------------------ ver os meses */

export const SIMULACAO = '<p class="sim"><span class="tag verde">simulação</span> ainda não entra nas contas</p>';
export const chave = (acao, codigo, ligada, nome) => `<button class="chave-liga" role="switch" data-acao="${acao}" data-codigo="${esc(codigo)}" aria-checked="${ligada}" aria-label="${esc(nome)}"><span></span></button>`;

// O que está desligado na comparação fica guardado neste celular. Plano novo já nasce ligado.
const DESLIGADOS = 'planosForaDosMeses';
const desligados = () => String(Dados.preferencia(DESLIGADOS) || '').split(',').filter(Boolean);

// "aluguel de R$ 1.700,00", "R$ 900,00" (o gasto que tem o nome da própria opção) ou, com mais
// de dois, "aluguel de R$ 1.700,00 e mais R$ 320,00".
export function gastosDaOpcao(o) {
  const itens = o.gastos.filter(g => !g.troca), um = g => (g.nome === o.nome ? '' : Planos.noMeio(g.nome) + ' de ') + moeda(g._c);
  if (!itens.length) return Planos.ehCasa(o._pai) ? 'sem aluguel' : 'sem gasto novo';
  return itens.length < 3 ? itens.map(um).join(' e ') : um(itens[0]) + ' e mais ' + moeda(itens.slice(1).reduce((s, g) => s + g._c, 0));
}

function paraComparar(app, p) {
  if (p.tipo === 'escolher') return p._opcao ? { nome: p._opcao.nome, sub: gastosDaOpcao(p._opcao) + (p._opcao.gastos.some(g => !g.troca) ? ' por mês' : '') } : { nome: p.nome, sub: 'nenhuma opção ligada', parado: true };
  const l = emUmaLinha(app, p);
  if (p.tipo === 'juntar') return { nome: p.nome, sub: l.valor + (l.em === 'por mês' ? ' por mês' : ', ' + l.em), parado: l.em !== 'por mês' };
  return { nome: p.nome, sub: l.valor + (/^se for/.test(l.de) ? ', em ' + nomeDoMes(app, p._mes) : (/^por mês/.test(l.em) ? ' ' : ', ') + l.em), parado: !p.gastos.length };
}

const ALTO = 130;
function pares(app, meses, escolhido) {
  const valores = meses.flatMap(x => [x.sem, x.com]), max = Math.max(0, ...valores), min = Math.min(0, ...valores), faixa = max - min || 1, zero = max / faixa * ALTO;
  const barra = (qual, v) => { const alto = Math.max(v ? 2 : 0, Math.abs(v) / faixa * ALTO); return `<i class="${qual}${v < 0 ? ' neg' : ''}" style="top:${(v < 0 ? zero : zero - alto).toFixed(1)}px;height:${alto.toFixed(1)}px"></i>`; };
  return `<div class="pares-rola"><div class="pares${meses.length > 13 ? ' larga' : meses.length > 8 ? ' juntas' : ''}" role="group" aria-label="Saldo de cada mês, com e sem os planos">${meses.map((x, k) => {
    const [mes, ano] = mesCurto(x.mes).split('/');
    return `<button class="pr2${x === escolhido ? ' on' : ''}" data-acao="mes-dos-planos" data-mes="${x.mes}" aria-pressed="${x === escolhido}" aria-label="${esc(`${R.nomeDoMes(x.mes)}: ${moeda(x.com)} com os ligados, ${moeda(x.sem)} sem os planos`)}">
      <span class="cx" style="height:${ALTO}px"><span class="zero" style="top:${zero.toFixed(1)}px"></span>${barra('sem', x.sem)}${barra('com', x.com)}</span><span>${mes}</span>${k && x.mes.slice(5) === '01' ? `<small>${ano}</small>` : ''}</button>`;
  }).join('')}</div></div>`;
}

function verOsMeses(app) {
  const { simulacoes, valendo } = Planos.separar(app.ctx), linhas = simulacoes.map(p => Object.assign({ p }, paraComparar(app, p))), fora = desligados();
  const ligados = linhas.filter(l => !l.parado && !fora.includes(l.p.codigo)).map(l => l.p.codigo), c = simulacoes.length ? R.compararMeses(app.ctx, ligados, app.quemVe) : null;
  const topo = dentro => topoVolta('Ver os meses', 'planos', seletorVisao(app, true), dentro);
  if (!c) return `<div class="tela sem-barra plano">${topo('')}${nadaAqui(simulacoes.length ? `Para comparar os meses, falta uma conta corrente${app.quemVe ? ' sua' : ''}, em Mais, Contas e cartões.` : 'Nenhuma simulação para comparar.')}</div>`;
  const escolhido = c.meses.find(x => x.mes === app.mesDosPlanos) || c.apertado, nome = nomeDoMes(app, escolhido.mes), resto = app.quemVe ? null : escolhido === c.apertado ? c.comResto : R.fechaComOResto(c.ctx, escolhido.mes);
  const semEles = !ligados.length ? 'nenhum plano ligado' : escolhido.sem === escolhido.com ? 'o mesmo sem os planos' : 'sem os planos, seriam ' + moeda(escolhido.sem);
  return `<div class="tela sem-barra plano">${topo(`<section class="resumo"><p class="rotulo">${escolhido === c.apertado ? 'Mês mais apertado, ' + esc(nome) : esc(maiuscula(nome))}</p><p class="numero medio${escolhido.com < 0 ? ' negativo' : ''}">${moeda(escolhido.com)}</p><p class="sub">${esc(semEles)}</p></section>`)}
    ${SIMULACAO}
    ${pares(app, c.meses, escolhido)}
    <p class="lg lbl"><span><i class="sem"></i>sem os planos</span><span><i class="com"></i>com os ligados</span></p>
    ${resto === null ? '' : `<div class="hl2"><span>Se gastarem o teto do Resto inteiro, ${esc(nome)} fecha com</span><b class="num${resto < 0 ? ' negativo' : ''}">${moeda(resto)}</b></div>`}
    <section class="gp" aria-label="Ligue para comparar"><h3>Ligue para comparar</h3>${valendo.length ? '<p class="lbl">os planos que já estão valendo contam nas duas barras</p>' : ''}
    ${linhas.map(l => `<div class="op"><div class="op-l"><span><b>${esc(l.nome)}</b><span class="lbl">${esc(l.sub)}</span></span>${l.parado ? '' : chave('comparar', l.p.codigo, ligados.includes(l.p.codigo), l.nome)}</div></div>`).join('')}</section></div>`;
}

/* ---------------------------------------------------------------- as telas */

export function render(app) {
  if (app.rota === 'plano-novo') return novo();
  return app.rota === 'ver-os-meses' ? verOsMeses(app) : lista(app);
}

// Com muitos meses, as barras deslizam para o lado, e ficam onde estavam ao ligar um plano.
export function aoMontar(app, raiz) {
  const rola = raiz.querySelector('.pares-rola');
  if (!rola) return;
  rola.scrollLeft = app._paresRolagem || 0;
  rola.addEventListener('scroll', () => { app._paresRolagem = rola.scrollLeft; }, { passive: true });
}

export const acoes = {
  comparar(app, alvo) {
    const codigo = alvo.dataset.codigo, fora = desligados(), vivos = fora.filter(c => c !== codigo && Planos.acharPlano(app.ctx, c));
    Dados.guardarPreferencia(DESLIGADOS, (fora.includes(codigo) ? vivos : vivos.concat(codigo)).join(','));
    app.mesDosPlanos = '';
    app.redesenhar();
  },
  // Tocar num mês mostra os valores dele no alto; tocar de novo volta para o mais apertado.
  'mes-dos-planos'(app, alvo) { app.mesDosPlanos = app.mesDosPlanos === alvo.dataset.mes ? '' : alvo.dataset.mes; app.redesenhar(); }
};
