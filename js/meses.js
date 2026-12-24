// O saldo de cada mês em barras, no alto do Início. O mês da tela fica em destaque, e
// tocar noutro abre aquele mês.

import { R, esc, moeda, mesCurto, maiuscula, ICONE } from './formato.js';

export function semMovimento() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

// A altura das barras, igual à de .mes-col em estilo.css, e a da menor delas: um saldo
// perto de zero ainda aparece.
const ALTO = 84, MENOR = 3;

// Os meses da linha do tempo, um ano para trás no máximo, para a faixa não ficar cada
// vez mais comprida. Quem abre um mês mais antigo, ou um depois do último gasto lançado,
// leva a faixa até ele.
function mesesDaFaixa(app) {
  const lt = R.linhaDoTempo(app.ctx, app.quemVe);
  if (!lt) return null;
  const hoje = app.hoje.slice(0, 7), umAno = R.somaMesesAoMes(hoje, -11), desde = app.mes < umAno ? app.mes : umAno;
  const meses = lt.meses.filter(x => x.mes >= desde);
  if (!meses.length) return null;
  for (let m = R.somaMesesAoMes(meses[meses.length - 1].mes, 1); m <= app.mes && meses.length < 48; m = R.somaMesesAoMes(m, 1)) {
    meses.push({ mes: m, saldo: R.saldoPrevisto(app.ctx, m, app.quemVe) || 0, passado: false });
  }
  return meses;
}

export function mesAMes(app) {
  const meses = mesesDaFaixa(app);
  if (!meses) return '';
  const n = meses.length, i = Math.max(0, meses.findIndex(x => x.mes === app.mes)), saldos = meses.map(x => x.saldo);
  const max = Math.max(0, ...saldos), min = Math.min(0, ...saldos), alcance = max - min, zero = alcance ? max / alcance * ALTO : ALTO;
  const coluna = (x, k) => {
    const alto = Math.max(MENOR, alcance ? Math.abs(x.saldo) / alcance * ALTO : 0), topo = x.saldo < 0 ? zero : zero - alto;
    return `<button class="mes-col${x.saldo < 0 ? ' neg' : ''}" data-acao="ver-mes" data-mes="${esc(x.mes)}" aria-pressed="${x.mes === app.mes}" aria-label="${esc(maiuscula(R.nomeDoMes(x.mes)) + (x.passado ? ': ' : ', previsto: ') + moeda(x.saldo))}">
      <i style="top:${topo.toFixed(1)}px;height:${alto.toFixed(1)}px"></i><span>${esc(mesCurto(x.mes).split('/')[0])}</span>${x.mes.slice(5) === '01' && k ? `<small>${esc(x.mes.slice(0, 4))}</small>` : ''}</button>`;
  };
  return `<div class="saldos">
      <button class="abre" data-acao="ir" data-rota="linha-do-tempo">Mês a mês<span class="chevron">${ICONE.chevron}</span></button>
      <div class="faixa" data-chave="${esc(meses[0].mes)}|${n}" style="--n:${n};--i:${i};--zero:${zero.toFixed(1)}px" role="group" aria-label="Saldo de cada mês">${meses.map(coluna).join('')}</div>
    </div>`;
}

// Quando os meses não cabem na tela, a faixa desliza até o mês que foi aberto, em vez de
// pular para outro lugar.
let antes = null;
export function deslizar(raiz) {
  const faixa = raiz.querySelector('.faixa'), de = antes;
  antes = faixa && { chave: faixa.dataset.chave, x: faixa.offsetLeft };
  if (!de || !antes || de.chave !== antes.chave || de.x === antes.x || !faixa.animate || semMovimento()) return;
  faixa.animate([{ transform: `translateX(${de.x - antes.x}px)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}
