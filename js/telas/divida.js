// Quem deve a quem: o que formou o saldo, lançamento a lançamento, e o acerto.

import { R, esc, moeda, dataCurta, dataBR, ICONE } from '../formato.js';
import { topoVolta, bolaDoItem, comSinal, parDePessoas } from './comum.js';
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
  const valor = (v, data) => `<span class="fim"><span class="num valor${v > 0 ? ' entrou' : ''}">${comSinal(v)}</span>${data ? `<span class="lbl num">${dataCurta(data)}</span>` : ''}</span>`;
  const linhas = itens.map(x => `<button class="item" data-acao="abrir-item" data-codigo="${esc(x.item.codigo)}">${bolaDoItem(x.item)}
      <span class="meio"><span class="nome">${esc(x.item.nome)}${x.item.parcela ? `<span class="tag">${esc(x.item.parcela)}</span>` : ''}</span><span class="lbl">${esc(explicacao(app, x.item))}</span></span>
      ${valor(x.delta * sinal, x.item.data)}</button>`).join('');
  const outroQueDeve = app.pessoa === 'Eduardo' ? 'ela deve a você' : 'ele deve a você';
  const noCeu = `<section class="divida" aria-label="Quem deve a quem">${parDePessoas(devedor)}<div class="meio"><p class="rotulo">${esc(t.rotulo)}</p><p class="valor num">${moeda(t.valor)}</p>
      <p class="nota">${d.ponto ? 'soma desde ' + dataBR(d.ponto) : 'soma desde o ponto de partida'}</p></div></section>`;
  return `<div class="tela sem-barra">
    ${topoVolta('Quem deve a quem', 'inicio', '', noCeu)}
    ${d.total ? `<button class="botao" data-acao="acertar">${devedor === app.pessoa ? 'Registrar o seu Pix' : 'Registrar o Pix ' + (devedor === 'Geovana' ? 'da Geovana' : 'do Eduardo')}</button>` : ''}
    <section class="cartao justo" aria-label="O que formou o saldo"><h2>O que formou o saldo</h2>
      <p class="lbl">o sinal de mais aumenta o que ${outroQueDeve}</p>
      <div class="lista">${linhas}</div>
      ${d.itens.length > itens.length ? `<button class="botao-texto" data-acao="mais-itens">Mostrar mais</button>` : ''}
      <div class="item"><span class="bola" aria-hidden="true">${ICONE.bandeira}</span><span class="meio"><span class="nome">Ponto de partida</span><span class="lbl">o que já se devia na troca</span></span>${valor(d.inicial * sinal, d.ponto)}</div>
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
