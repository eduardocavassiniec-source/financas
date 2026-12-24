// O mês que fechou no azul: uma tela inteira com o sol nascendo atrás da casinha,
// uma vez por mês em cada celular, nos primeiros dias do mês seguinte.

import { R, esc, moeda, maiuscula } from '../formato.js';
import { CASA } from '../paisagem.js';
import * as Dados from '../dados.js';

const ATE_O_DIA = 10;
const CEU = ['#8FD0EC', '#050C20'];

// O mês passado, se ele fechou no azul e ainda não foi festejado neste celular.
// Com conta dele esperando confirmação, o mês ainda não fechou.
export function mesQueFechou(app) {
  const ctx = app.ctx, mes = R.somaMesesAoMes(app.hoje.slice(0, 7), -1);
  if (+app.hoje.slice(8, 10) > ATE_O_DIA || !ctx.config.ponto || mes < ctx.config.ponto.slice(0, 7)) return null;
  if (Dados.preferencia('fechou:' + mes)) return null;
  if (R.pendentes(ctx, mes + '-01', R.ultimoDiaDoMes(mes)).some(it => !it.auto)) return null;
  const saldo = R.saldoPrevisto(ctx, mes, null);
  return saldo > 0 ? { mes, saldo } : null;
}

// Quanto foi para a reserva no mês, dito só quando foi alguma coisa.
function guardado(app, mes) {
  const { ctx } = app, total = R.entraESai(ctx, mes, null).guarda, { Eduardo: e, Geovana: g } = ctx.config.guarda;
  if (!total) return '';
  if (R.faltaGuardar(ctx, mes) || !e || e !== g) return `Vocês guardaram ${moeda(total)}.`;
  return `Cada um guardou os seus ${String(e).replace('.', ',')}%.<br>Juntos, foram ${moeda(total)}.`;
}

export function abrir(app, { mes, saldo }) {
  const el = document.createElement('div'), nome = maiuscula(R.nomeDoMes(mes).split(' ')[0]);
  el.className = 'fechou';
  el.innerHTML = `<div class="festa" role="dialog" aria-modal="true" aria-labelledby="fechou-titulo">
    <div class="cena" aria-hidden="true">
      <svg class="estrelas" viewBox="0 0 390 420"><path d="M38 60h0M92 22h0M150 84h0M214 34h0M268 98h0M322 48h0M362 120h0M60 150h0M118 206h0M300 180h0M344 236h0M28 246h0M180 140h0"/></svg>
      <span class="astro"></span>
      <svg class="chao" viewBox="0 0 390 844">
        <path class="m3" d="M0 470C50 430 92 424 140 452C190 480 236 470 284 436C326 408 362 420 390 436V844H0Z"/>
        <path class="m2" d="M0 548C60 508 104 516 156 530C214 546 262 520 312 500C346 488 372 494 390 502V844H0Z"/>
        <path class="m1" d="M0 640C54 600 120 560 196 556C270 552 330 588 390 566V844H0Z"/>
        <path class="trilha" d="M-8 692C46 684 104 664 142 630C164 610 180 590 190 568"/>
        <g class="arvores"><path d="M58 612l17-46 17 46zM62 594l13-40 13 40zM322 588l15-42 15 42zM326 572l11-36 11 36z"/></g></svg>
      <svg class="passaros" viewBox="0 0 390 100"><path d="M52 62q9-9 15 1q7-10 16-2M92 96q7-7 11 1q6-8 13-2M312 46q9-9 15 1q7-10 16-2"/></svg>
      <span class="lar">${CASA}</span>
    </div>
    <div class="dizer"><h1 id="fechou-titulo" tabindex="-1">${esc(nome)} fechou no azul</h1><p>${moeda(saldo)} nas contas</p></div>
    <div class="embaixo"><p>${guardado(app, mes)}</p><button class="botao" data-acao="continuar">Continuar</button></div></div>`;
  el.addEventListener('click', ev => { if (ev.target.closest('[data-acao="continuar"]')) app.voltar(); });
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  // Vale como folha aberta: puxar ou deslizar a tela não mexe no que está atrás. E conta
  // como uma tela a mais, para o voltar do celular fechar em vez de sair do app.
  app.folhaAberta = { el, manter: true };
  history.pushState(null, '', location.hash);
  app._profundidade++;
  app.pintarTopo(CEU);
  el.querySelector('h1').focus({ preventScroll: true });
  Dados.guardarPreferencia('fechou:' + mes, '1');
}
