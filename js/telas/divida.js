// Quem deve a quem: o que formou o saldo, lançamento a lançamento, e o acerto.

import { R, esc, moeda, moedaComSinal, dataCurta, dataBR } from '../formato.js';
import { topoVolta } from './comum.js';
import { textoDivida } from './inicio.js';
import * as Lancar from './lancar.js';

function explicacao(app, it) {
  const eu = app.pessoa;
  if (it.tipo === 'acerto') return (it._dono === eu ? 'você' : (it._dono === 'Geovana' ? 'a Geovana' : 'o Eduardo')) + ' pagou o acerto';
  const sujeito = it._dono === eu ? 'você' : (it._dono === 'Geovana' ? 'ela' : 'ele');
  const parteDoOutro = it._dono === 'Eduardo' ? it._g : it._e;
  const quanto = it.deQuem === 'Casal' ? (parteDoOutro * 2 === it._c ? 'metade é ' : moeda(Math.abs(parteDoOutro)) + ' é ') : 'é ';
  const deQuem = it._dono === eu ? (eu === 'Eduardo' ? 'dela' : 'dele') : 'sua';
  return sujeito + (it.tipo === 'receita' ? ' recebeu, ' : ' pagou, ') + quanto + deQuem;
}

export function render(app) {
  const d = R.divida(app.ctx);
  const t = textoDivida(app, d.total);
  // O sinal de mais aumenta o que o outro deve a quem está vendo.
  const sinal = app.pessoa === 'Eduardo' ? 1 : -1;
  const devedor = d.total > 0 ? 'Geovana' : 'Eduardo';
  const itens = d.itens.slice(0, app._divMostrar || 60);
  const linhas = itens.map(x => `<button class="item" data-acao="abrir-item" data-codigo="${esc(x.item.codigo)}" style="display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:10px;padding:10px 0;border-left:0;border-right:0">
      <span class="lbl num">${dataCurta(x.item.data)}</span>
      <span class="meio"><span class="nome">${esc(x.item.nome)}${x.item.parcela ? ' ' + esc(x.item.parcela) : ''}</span><span class="lbl">${esc(explicacao(app, x.item))}</span></span>
      <span class="num forte" style="color:${x.delta * sinal > 0 ? 'var(--verde-texto)' : 'var(--texto)'}">${moedaComSinal(x.delta * sinal)}</span></button>`).join('');
  const outroQueDeve = app.pessoa === 'Eduardo' ? 'ela deve a você' : 'ele deve a você';
  return `<div class="tela sem-barra">
    ${topoVolta('Quem deve a quem')}
    <section class="divida" aria-label="Quem deve a quem"><div><p class="rotulo">${esc(t.rotulo)}</p><p class="valor num">${moeda(t.valor)}</p>
      <p class="nota">somando tudo desde o ponto de partida${d.ponto ? ', em ' + dataBR(d.ponto) : ''}</p></div></section>
    ${d.total ? `<button class="botao" data-acao="acertar">${devedor === app.pessoa ? 'Registrar o seu Pix' : 'Registrar o Pix ' + (devedor === 'Geovana' ? 'da Geovana' : 'do Eduardo')}, ${moeda(Math.abs(d.total))}</button>` : ''}
    <section class="cartao justo" aria-label="O que formou o saldo"><h2>O que formou o saldo</h2>
      <p class="lbl">o sinal de mais aumenta o que ${outroQueDeve}</p>
      <div class="lista" style="border-radius:0">${linhas}</div>
      ${d.itens.length > itens.length ? `<button class="botao-texto" data-acao="mais-itens">Mostrar mais</button>` : ''}
      <div style="display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0">
        <p class="lbl num">${d.ponto ? dataCurta(d.ponto) : ''}</p><div><p style="font-weight:500">Ponto de partida</p><p class="lbl">o que já se devia na troca</p></div>
        <p class="num forte">${moedaComSinal(d.inicial * sinal)}</p></div>
    </section>
  </div>`;
}

export const acoes = {
  acertar(app) {
    const d = R.divida(app.ctx);
    Lancar.novo(app, { tipo: 'acerto', valorCent: Math.abs(d.total) });
  },
  'mais-itens'(app) { app._divMostrar = (app._divMostrar || 60) + 120; app.render(false); }
};
