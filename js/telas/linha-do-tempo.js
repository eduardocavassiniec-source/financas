// Próximos 12 meses, na visão do casal ou na de quem está com o celular: a
// cascata do saldo previsto (cada mês começa no saldo do anterior, sobe com o
// que entra e desce com o que sai), a lista mês a mês, que abre o mês no
// Início, e os planejados, que ligam e desligam aqui mesmo, para ver o ano com
// e sem cada um. Tocar num mês mostra em cima o saldo e o que entra e sai nele.

import { R, esc, moeda, mesCurto } from '../formato.js';
import { topoVolta, seletorVisao } from './comum.js';
import * as Dados from '../dados.js';
import * as Planejados from './planejados.js';

const ALTO = 190;

// "entra R$ 15.600,00 · sai R$ 11.800,00", quebrando só entre as duas partes.
function textoEntraSai(x) {
  return `<span class="sem-quebra">entra ${moeda(x.entra)}</span> · <span class="sem-quebra">sai ${moeda(x.sai)}</span>`;
}

// A cascata: em cada coluna, a barra verde sobe do saldo do mês anterior com o
// que entra, a laranja desce com o que sai, e o ponto marca o saldo do fim do
// mês. A linha liga os pontos. Uma escala só, com a linha do zero.
function cascata(lt, escolhido) {
  const valores = [0, lt.hoje];
  lt.meses.forEach(x => valores.push(x.inicio + x.entra, x.saldo));
  const max = Math.max(...valores), min = Math.min(...valores), faixa = max - min || 1;
  const y = v => (max - v) / faixa * ALTO;
  const alto = v => Math.max(v ? 2 : 0, v / faixa * ALTO);
  const pontos = lt.meses.map((x, k) => `${(k + 0.5) * 100},${y(x.saldo).toFixed(1)}`).join(' ');
  const colunas = lt.meses.map(x => {
    const topo = y(x.inicio + x.entra);
    const he = alto(x.entra), hs = alto(x.sai);
    const classe = 'lt-col' + (x.mes === lt.apertado.mes ? ' apertado' : '') + (x.mes === escolhido ? ' escolhido' : '');
    const rotulo = R.nomeDoMes(x.mes) + ': entra ' + moeda(x.entra) + ', sai ' + moeda(x.sai) + ', saldo ' + moeda(x.saldo);
    return `<button class="${classe}" data-acao="lt-mes" data-mes="${esc(x.mes)}" aria-pressed="${x.mes === escolhido}" aria-label="${esc(rotulo)}">
      <span class="lt-area" style="height:${ALTO}px">
        <span class="cas-barra cas-entra" style="top:${(y(x.inicio) - he).toFixed(1)}px;height:${he.toFixed(1)}px"></span>
        <span class="cas-barra cas-sai" style="top:${topo.toFixed(1)}px;height:${hs.toFixed(1)}px"></span>
        <span class="cas-ponto" style="top:${y(x.saldo).toFixed(1)}px"></span>
      </span>
      <span class="lt-rotulo">${esc(mesCurto(x.mes).split('/')[0])}</span></button>`;
  }).join('');
  const descricao = 'Cascata do saldo previsto, de ' + R.nomeDoMes(lt.meses[0].mes) + ' a ' + R.nomeDoMes(lt.meses[11].mes) +
    (lt.negativo ? '; ' + R.nomeDoMes(lt.negativo.mes) + ' fica negativo' : '');
  return `<div class="cas-legenda" aria-hidden="true"><span><span class="cas-chave cas-entra"></span>entra</span><span><span class="cas-chave cas-sai"></span>sai</span><span><span class="cas-chave-linha"></span>saldo</span></div>
    <div class="lt-cascata" role="group" aria-label="${esc(descricao)}">
      <span class="lt-zero" style="top:${y(0).toFixed(1)}px" aria-hidden="true"></span>
      <svg class="cas-linha" viewBox="0 0 1200 ${ALTO}" preserveAspectRatio="none" style="height:${ALTO}px" aria-hidden="true"><polyline points="${pontos}" vector-effect="non-scaling-stroke"/></svg>
      ${colunas}
    </div>`;
}

function cartaoGrafico(app, lt) {
  const escolhido = lt.meses.find(x => x.mes === app.ltMes) || lt.meses[lt.meses.length - 1];
  const nota = 'Cada mês começa no saldo do anterior, sobe com o que entra e desce com o que sai: recorrências, parcelas, faturas, planejados ligados e o que falta gastar dos orçamentos, sem a parte que costuma sair do VR. A compra no cartão conta no mês em que a fatura é paga, por isso os números não batem com o Resumo do mês.' +
    (app.quemVe ? ' Na visão Eu, o que um deve ao outro entra como acertado: é entrada para quem recebe e saída para quem paga.' : '');
  return `<section class="cartao" aria-label="Saldo previsto">
    <div class="linha lt-cab">
      <div><p class="lbl">Saldo de hoje, sem o VR</p><p class="num lt-valor${lt.hoje < 0 ? ' negativo' : ''}">${moeda(lt.hoje)}</p></div>
      <div class="direita"><p class="lbl">fim de ${esc(mesCurto(escolhido.mes))}</p><p class="num lt-valor-2${escolhido.saldo < 0 ? ' negativo' : ''}">${moeda(escolhido.saldo)}</p>
        <p class="lbl lt-es">entra <span class="num">${moeda(escolhido.entra)}</span></p><p class="lbl lt-es">sai <span class="num">${moeda(escolhido.sai)}</span></p></div>
    </div>
    ${cascata(lt, escolhido.mes)}
    <p class="lbl">${esc(nota)}</p>
  </section>`;
}

// Os planejados que pesam nestes 12 meses: os ligados que ainda não viraram
// lançamento e os desligados com data daqui até o fim do último mês.
function cartaoPlanejados(app, lt) {
  const ate = R.ultimoDiaDoMes(lt.meses[lt.meses.length - 1].mes);
  const lista = app.ctx.planejados.filter(p => !p._lancado && p.data <= ate && (p._ligado || p.data >= app.hoje))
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
    <div><h2>Gastos planejados</h2><p class="lbl">${lista.length ? 'ligue e desligue para ver o ano com e sem cada um' : 'nenhum planejado para estes meses'}</p></div>
    ${linhas ? `<div class="lt-planos">${linhas}</div>` : ''}
    <button class="botao-texto lt-todos" data-acao="ir" data-rota="planejados">${lista.length ? 'Ver todos os planejados' : 'Abrir Planejados'}</button>
  </section>`;
}

function cartaoMeses(app, lt) {
  // Mês e saldo na primeira linha; o que entra e sai embaixo, na largura toda.
  const linhas = lt.meses.map(x => `<button class="lin-mes" data-acao="abrir-mes" data-mes="${esc(x.mes)}">
      <span class="lin-mes-nome">${esc(mesCurto(x.mes))}${x.mes === lt.apertado.mes ? '<span class="tag alerta">mais apertado</span>' : ''}</span>
      <span class="num${x.saldo < 0 ? ' negativo' : ''}">${moeda(x.saldo)}</span>
      <span class="lbl lin-mes-es">${textoEntraSai(x)}</span></button>`).join('');
  return `<section class="cartao" aria-label="Mês a mês" style="gap:4px">
    <div><h2>Mês a mês</h2><p class="lbl">saldo previsto no fim de cada mês; toque para abrir o mês</p></div>
    <div class="lt-meses">${linhas}</div>
  </section>`;
}

export function render(app) {
  const lt = R.linhaDoTempo(app.ctx, app.quemVe);
  const topo = topoVolta('Próximos 12 meses', 'inicio', seletorVisao(app, true));
  if (!lt) {
    return `<div class="tela sem-barra">${topo}<p class="explica">A linha do tempo precisa de pelo menos uma conta corrente${app.quemVe ? ' sua' : ''}, cadastrada em Mais, Contas e cartões.</p></div>`;
  }
  return `<div class="tela sem-barra">${topo}
    ${cartaoGrafico(app, lt)}
    ${cartaoPlanejados(app, lt)}
    ${cartaoMeses(app, lt)}
  </div>`;
}

export const acoes = {
  // Tocar numa barra mostra o mês em cima; tocar de novo volta para o último.
  'lt-mes'(app, alvo) {
    app.ltMes = app.ltMes === alvo.dataset.mes ? '' : alvo.dataset.mes;
    app.redesenhar();
  },
  'abrir-mes'(app, alvo) {
    app.mes = alvo.dataset.mes;
    app.voltar('inicio');
  },
  ligar(app, alvo) { Planejados.acoes.ligar(app, alvo); }
};
