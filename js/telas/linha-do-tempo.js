// Mês a mês, na visão do casal ou na de quem está com o celular: o saldo de hoje
// no alto, a cascata do saldo previsto (cada mês começa no saldo do anterior, sobe
// com o que entra e desce com o que sai), a lista mês a mês, que abre o mês em
// detalhe, e os planejados, que ligam e desligam aqui mesmo, para ver o ano com e
// sem cada um. Tocar num mês mostra em cima do gráfico o saldo e o que entra e sai.
// O período escolhido no alto vale para o gráfico e para a lista.

import { R, esc, moeda, mesCurto } from '../formato.js';
import { topoVolta, seletorVisao, emLista, opcoesSelect } from './comum.js';
import { textoDeCentavos } from '../valor.js';
import * as Dados from '../dados.js';
import * as Planejados from './planejados.js';

const ALTO = 190;

const chave = (tipo, nome) => `<span><span class="cas-chave cas-${tipo}"></span>${nome}</span>`;

// O que entra, o que sai e o que é guardado no mês, cada um com a cor da sua barra.
function entraSaiGuarda(x, valor = moeda) {
  const parte = (tipo, v) => `<span class="esg">${chave(tipo, tipo)}<span class="num">${valor(v)}</span></span>`;
  return parte('entra', x.entra) + parte('sai', x.sai) + (x.guarda ? parte('guarda', x.guarda) : '');
}

// O ano aparece embaixo do primeiro mês e de cada janeiro.
function rotuloDoMes(x, k) {
  const [mes, ano] = mesCurto(x.mes).split('/');
  return `<span class="lt-rotulo">${esc(mes)}${k === 0 || x.mes.slice(5) === '01' ? `<span class="lt-ano">${esc(ano)}</span>` : ''}</span>`;
}

// A cascata: em cada coluna, a barra verde sobe de onde o mês começa com o que
// entra, a laranja desce com o que sai, a azul com o que é guardado, e o ponto
// marca o saldo do fim do mês. A linha liga os pontos: cheia no que já
// aconteceu, tracejada na previsão. Uma escala só, com a linha do zero.
function cascata(lt, escolhido) {
  const valores = [0];
  lt.meses.forEach(x => valores.push(x.inicio, x.inicio + x.entra, x.saldo));
  const max = Math.max(...valores), min = Math.min(...valores), faixa = max - min || 1;
  const y = v => (max - v) / faixa * ALTO;
  const alto = v => Math.max(v ? 2 : 0, v / faixa * ALTO);
  const n = lt.meses.length, nPassado = lt.meses.filter(x => x.passado).length;
  const ponto = k => `${(k + 0.5) * 100},${y(lt.meses[k].saldo).toFixed(1)}`;
  const trecho = (de, ate) => { const p = []; for (let k = de; k <= ate; k++) p.push(ponto(k)); return p.join(' '); };
  const linhaReal = nPassado > 1 ? `<polyline points="${trecho(0, nPassado - 1)}" vector-effect="non-scaling-stroke"/>` : '';
  const linhaPrevista = `<polyline class="prevista" points="${trecho(Math.max(0, nPassado - 1), n - 1)}" vector-effect="non-scaling-stroke"/>`;
  const colunas = lt.meses.map((x, k) => {
    const topo = y(x.inicio + x.entra);
    const he = alto(x.entra), hs = alto(x.sai), hg = alto(x.guarda);
    const classe = 'lt-col' + (x.passado ? ' passado' : '') + (x.mes === lt.apertado.mes ? ' apertado' : '') + (x.mes === escolhido ? ' escolhido' : '');
    const rotulo = R.nomeDoMes(x.mes) + (x.passado ? ', já aconteceu' : ', previsto') + ': entra ' + moeda(x.entra) + ', sai ' + moeda(x.sai) + (x.guarda ? ', guarda ' + moeda(x.guarda) : '') + ', saldo ' + moeda(x.saldo);
    return `<button class="${classe}" data-acao="lt-mes" data-mes="${esc(x.mes)}" aria-pressed="${x.mes === escolhido}" aria-label="${esc(rotulo)}">
      <span class="lt-area" style="height:${ALTO}px">
        <span class="cas-barra cas-entra" style="top:${(y(x.inicio) - he).toFixed(1)}px;height:${he.toFixed(1)}px"></span>
        <span class="cas-barra cas-sai${x.guarda ? ' com-guarda' : ''}" style="top:${topo.toFixed(1)}px;height:${hs.toFixed(1)}px"></span>
        ${x.guarda ? `<span class="cas-barra cas-guarda" style="top:${(topo + hs).toFixed(1)}px;height:${hg.toFixed(1)}px"></span>` : ''}
        <span class="cas-ponto" style="top:${y(x.saldo).toFixed(1)}px"></span>
      </span>
      ${rotuloDoMes(x, k)}</button>`;
  }).join('');
  const descricao = 'Cascata do saldo, de ' + R.nomeDoMes(lt.meses[0].mes) + ' a ' + R.nomeDoMes(lt.meses[n - 1].mes) +
    (lt.negativo ? '; ' + R.nomeDoMes(lt.negativo.mes) + ' fica negativo' : '');
  return `<div class="lt-rola"><div class="lt-cascata${n > 15 ? ' larga' : n > 13 ? ' justa' : ''}" style="--n:${n}" role="group" aria-label="${esc(descricao)}">
      ${nPassado ? `<span class="lt-passado" style="width:${(nPassado / n * 100).toFixed(3)}%" aria-hidden="true"></span>` : ''}
      <span class="lt-zero" style="top:${y(0).toFixed(1)}px" aria-hidden="true"></span>
      <svg class="cas-linha" viewBox="0 0 ${n * 100} ${ALTO}" preserveAspectRatio="none" style="height:${ALTO}px" aria-hidden="true">${linhaReal}${linhaPrevista}</svg>
      ${colunas}
    </div></div>
    <div class="cas-legenda" aria-hidden="true"><span><span class="cas-chave-linha"></span>saldo</span><span><span class="cas-chave-linha prevista"></span>previsto</span></div>`;
}

function cartaoGrafico(app, lt) {
  const escolhido = lt.meses.find(x => x.mes === app.ltMes) || lt.meses[lt.meses.length - 1];
  const guardam = !lt.meses.some(x => x.guarda) ? '' : app.quemVe ? ' e com o que você guarda' : ' e com o que vocês guardam';
  const nomes = [...new Set(lt.meses.filter(x => !x.passado).flatMap(x => R.gastosPelaMedia(app.ctx, x.mes, app.quemVe).filter(p => p.doSaldo).map(p => p.nome)))];
  const nota = 'Cada mês começa no saldo do anterior, sobe com o que entra e desce com o que sai' + guardam + '. O gráfico vai até o último gasto já lançado que não é recorrência. A compra no cartão conta no mês em que a fatura é paga, por isso os números não batem com os de Entrou e saiu, no Início.' +
    (nomes.length ? ` Do mês atual em diante, o que sai já conta ${nomes.length === 1 ? 'o ' : ''}${emLista(nomes)} ${nomes.length > 1 ? 'previstos' : 'previsto'} pela média, menos o que costuma ser pago com VR.` : '') +
    (app.quemVe ? ' Na visão Eu, do mês atual em diante, o que um deve ao outro entra como acertado.' : '');
  return `<section class="cartao" aria-label="Saldo mês a mês">
    <div class="lt-cab"><p class="lbl">fim de ${esc(mesCurto(escolhido.mes))}${escolhido.passado ? '' : ', previsto'}</p><p class="num lt-valor${escolhido.saldo < 0 ? ' negativo' : ''}">${moeda(escolhido.saldo)}</p>
      <div class="lt-esg">${entraSaiGuarda(escolhido)}</div></div>
    ${cascata(lt, escolhido.mes)}
    <details class="como-ler"><summary>Como ler este gráfico</summary><p>${esc(nota)}</p></details>
  </section>`;
}

// Os planejados que ainda podem pesar nos meses: os ligados que não viraram
// lançamento e os desligados de hoje em diante. Ligar um que passa do último mês
// estica o gráfico até ele.
function cartaoPlanejados(app) {
  const lista = app.ctx.planejados.filter(p => !p._lancado && (p._ligado || p.data >= app.hoje))
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const mexe = Dados.scriptConhece('planejados');
  const linhas = lista.map(p => {
    // Aqui a chave fica do lado do valor: as parcelas vão com o mês, para caber em 360.
    const quando = mesCurto(p.data.slice(0, 7)) + (p._n > 1 ? ', em ' + p._n + 'x' : '');
    const chave = mexe ? `<button class="chave-liga" role="switch" data-acao="ligar" data-codigo="${esc(p.codigo)}" aria-checked="${p._ligado}" aria-label="${esc((p._ligado ? 'Desligar ' : 'Ligar ') + p.nome)}"><span></span></button>` : '';
    return `<div class="lt-plan"><div class="meio"><p class="nome">${esc(p.nome)}</p><p class="lbl">${esc(quando)}</p><p class="lbl">${esc(p.conta)}</p></div>
      <p class="num">${moeda(p._c)}</p>${chave}</div>`;
  }).join('');
  return `<section class="cartao" aria-label="Gastos planejados">
    <div><h2>Gastos planejados</h2><p class="lbl">${lista.length ? 'ligue e desligue para ver os meses com e sem cada um' : 'nenhum gasto planejado daqui para a frente'}</p></div>
    ${linhas ? `<div class="lt-planos">${linhas}</div>` : ''}
    <button class="botao-texto lt-todos" data-acao="ir" data-rota="planejados">${lista.length ? 'Ver todos os planejados' : 'Abrir Planejados'}</button>
  </section>`;
}

function cartaoMeses(app, lt) {
  // Mês e saldo na primeira linha; o que entra e sai embaixo, na largura toda.
  const linhas = lt.meses.map(x => `<button class="lin-mes" data-acao="abrir-mes" data-mes="${esc(x.mes)}">
      <span class="lin-mes-nome">${esc(mesCurto(x.mes))}${x.passado ? '<span class="tag">já aconteceu</span>' : x.mes === lt.apertado.mes ? '<span class="tag alerta">mais apertado</span>' : ''}</span>
      <span class="num${x.saldo < 0 ? ' negativo' : ''}">${moeda(x.saldo)}</span>
      <span class="lin-mes-es">${entraSaiGuarda(x, textoDeCentavos)}</span></button>`).join('');
  return `<section class="cartao justo" aria-label="Saldo de cada mês">
    <div><h2>Saldo de cada mês</h2><p class="lbl">no fim do mês; toque para ver o que ele soma</p></div>
    <div class="lt-meses">${linhas}</div>
  </section>`;
}

// "3 meses" e "6 meses" contam do mês atual em diante. Em "Escolher", a pessoa diz de que
// mês a que mês.
const PERIODOS = [['', 'Tudo'], ['3', '3 meses'], ['6', '6 meses'], ['escolher', 'Escolher']];

// A linha do tempo só com os meses do período. O mais apertado é o menor saldo previsto
// entre eles, se houver mais de um.
function noPeriodo(app, lt) {
  const mesHoje = app.hoje.slice(0, 7), qual = app.ltPeriodo || '', todos = lt.meses.map(x => x.mes), ultimo = todos[todos.length - 1];
  let de = todos[0], ate = ultimo;
  if (qual === 'escolher') { de = todos.includes(app.ltDe) ? app.ltDe : mesHoje; ate = todos.includes(app.ltAte) ? app.ltAte : ultimo; if (ate < de) ate = de; }
  else if (qual) { de = mesHoje; ate = R.somaMesesAoMes(mesHoje, qual - 1); }
  // Na visão de quem só tem conta a partir de um mês mais à frente, o período pode ficar vazio.
  const dentro = lt.meses.filter(x => x.mes >= de && x.mes <= ate), meses = dentro.length ? dentro : lt.meses, previstos = meses.filter(x => !x.passado);
  const apertado = !qual || previstos.length > 1 ? previstos.reduce((a, x) => (!a || x.saldo < a.saldo ? x : a), null) : {}, negativo = previstos.find(x => x.saldo < 0) || null;
  return Object.assign({}, lt, { todos, de: meses[0].mes, ate: meses[meses.length - 1].mes, meses, apertado, negativo });
}

function periodo(app, lt) {
  const qual = app.ltPeriodo || '', soma = k => lt.meses.reduce((s, x) => s + x[k], 0), um = lt.de === lt.ate;
  const lista = (campo, rotulo, valor) => `<label><span class="lbl">${rotulo}</span><select class="entrada" data-periodo="${campo}">${opcoesSelect(lt.todos.map(m => ({ valor: m, texto: mesCurto(m) })), valor)}</select></label>`;
  return `<section class="cartao" aria-label="Período">
    <div class="periodos" role="group" aria-label="Período">${PERIODOS.map(([v, t]) => `<button class="pilula" data-acao="lt-periodo" data-valor="${v}" aria-pressed="${qual === v}">${t}</button>`).join('')}</div>
    ${qual === 'escolher' ? `<div class="de-ate">${lista('ltDe', 'De', lt.de)}${lista('ltAte', 'Até', lt.ate)}</div>` : ''}
    ${qual ? `<div><p class="lbl">${um ? esc(mesCurto(lt.de)) : `de ${esc(mesCurto(lt.de))} a ${esc(mesCurto(lt.ate))}, somados`}</p><div class="lt-esg">${entraSaiGuarda({ entra: soma('entra'), sai: soma('sai'), guarda: soma('guarda') })}</div></div>` : ''}
  </section>`;
}

export function render(app) {
  const inteira = R.linhaDoTempo(app.ctx, app.quemVe), lt = inteira && noPeriodo(app, inteira);
  const topo = topoVolta('Mês a mês', 'inicio', seletorVisao(app, true), !lt ? '' : `<section class="resumo" aria-label="Saldo de hoje"><p class="rotulo">Saldo de hoje, sem o VR</p><p class="numero medio">${moeda(lt.hoje)}</p></section>`);
  if (!lt) {
    return `<div class="tela sem-barra">${topo}<p class="explica">O mês a mês precisa de pelo menos uma conta corrente${app.quemVe ? ' sua' : ''}, cadastrada em Mais, Contas e cartões.</p></div>`;
  }
  return `<div class="tela sem-barra">${topo}
    ${lt.todos.length > 1 ? periodo(app, lt) : ''}
    ${cartaoGrafico(app, lt)}
    ${cartaoPlanejados(app)}
    ${cartaoMeses(app, lt)}
  </div>`;
}

// Gráfico mais largo que a tela: abre com o mês atual à vista.
export function aoMontar(app, raiz) {
  // Mês final antes do inicial: o outro acompanha o que acabou de ser escolhido.
  raiz.querySelectorAll('[data-periodo]').forEach(s => s.addEventListener('change', () => {
    const [de, ate] = [...raiz.querySelectorAll('[data-periodo]')].map(x => x.value), vira = de > ate;
    app.ltDe = vira ? s.value : de; app.ltAte = vira ? s.value : ate;
    escolheuPeriodo(app);
  }));
  const rola = raiz.querySelector('.lt-rola');
  if (!rola || rola.scrollWidth <= rola.clientWidth) return;
  const col = rola.querySelector(`[data-mes="${app.ltMes || app.hoje.slice(0, 7)}"]`);
  if (app._ltRolagem !== undefined) rola.scrollLeft = app._ltRolagem;
  else if (col) rola.scrollLeft = Math.max(0, col.offsetLeft - 60);
  rola.addEventListener('scroll', () => { app._ltRolagem = rola.scrollLeft; }, { passive: true });
}

// Outros meses na tela: o do alto volta a ser o último, e o gráfico começa do lugar dele.
function escolheuPeriodo(app) { app.ltMes = ''; app._ltRolagem = undefined; app.redesenhar(); }

export const acoes = {
  'lt-periodo'(app, alvo) { app.ltPeriodo = alvo.dataset.valor; escolheuPeriodo(app); },
  // Tocar numa barra mostra o mês em cima; tocar de novo volta para o último.
  'lt-mes'(app, alvo) {
    app.ltMes = app.ltMes === alvo.dataset.mes ? '' : alvo.dataset.mes;
    app.redesenhar();
  },
  'abrir-mes'(app, alvo) {
    app.mes = alvo.dataset.mes;
    app.ir('mes');
  },
  ligar(app, alvo) { Planejados.acoes.ligar(app, alvo); }
};
