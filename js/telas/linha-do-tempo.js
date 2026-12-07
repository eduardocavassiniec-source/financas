// Próximos 12 meses: o saldo previsto no fim de cada mês, do atual em diante,
// na visão do casal ou na de quem está com o celular. Tocar numa barra mostra o
// mês em cima; a lista mês a mês abre o mês no Início; os planejados ligam e
// desligam aqui mesmo, para ver o ano com e sem cada um.

import { R, esc, moeda, mesCurto } from '../formato.js';
import { topoVolta, seletorVisao, graficoDoAno } from './comum.js';
import * as Dados from '../dados.js';
import * as Planejados from './planejados.js';

function cartaoGrafico(app, lt) {
  const escolhido = lt.meses.find(x => x.mes === app.ltMes) || lt.meses[lt.meses.length - 1];
  const nota = 'Entram recorrências, parcelas, faturas, planejados ligados e o que falta gastar dos orçamentos, sem a parte que costuma sair do VR.' +
    (app.quemVe ? ' Na visão Eu, o que um deve ao outro entra como acertado e cada gasto conta pela sua parte.' : '');
  return `<section class="cartao" aria-label="Saldo previsto">
    <div class="linha lt-cab">
      <div><p class="lbl">Saldo de hoje, sem o VR</p><p class="num lt-valor${lt.hoje < 0 ? ' negativo' : ''}">${moeda(lt.hoje)}</p></div>
      <div class="direita"><p class="lbl">fim de ${esc(mesCurto(escolhido.mes))}</p><p class="num lt-valor-2${escolhido.saldo < 0 ? ' negativo' : ''}">${moeda(escolhido.saldo)}</p></div>
    </div>
    ${graficoDoAno(lt, { alto: 170, tocar: true, escolhido: escolhido.mes })}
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
  const linhas = lt.meses.map(x => `<button class="lin-mes" data-acao="abrir-mes" data-mes="${esc(x.mes)}">
      <span>${esc(mesCurto(x.mes))}${x.mes === lt.apertado.mes ? '<span class="tag alerta">mais apertado</span>' : ''}</span>
      <span class="num${x.saldo < 0 ? ' negativo' : ''}">${moeda(x.saldo)}</span></button>`).join('');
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
