// A paisagem do app: o céu, o sol (a lua, no modo escuro), os morros e a
// casinha. Tudo é SVG e CSS, sem arquivo de imagem, e o que se mexe usa só
// "transform", que o celular desenha sem refazer a tela.
//
// No Início, a linha do morro da frente é o saldo previsto de cada mês, e a
// casinha fica no mês que está na tela.

import { R, esc, moeda, mesCurto, maiuscula } from './formato.js';

export const CASA = `<svg class="casa" viewBox="0 0 46 46" aria-hidden="true"><path fill="var(--telha-2)" d="M31 7h5v11h-5z"/><path fill="var(--parede)" d="M8 21h30v23H8z"/><path fill="var(--parede-2)" d="M27 21h11v23H27z"/><path fill="var(--telha)" d="M23 4 43 22H3z"/><path fill="var(--telha-2)" d="M23 4 43 22H27z"/><path fill="var(--porta)" d="M13 32a4 4 0 0 1 8 0v12h-8z"/><path fill="var(--janela)" d="M29 28h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z"/></svg>`;

// Os morros baixos, no alto das outras telas.
export const MORROS = `<svg class="morros" viewBox="0 0 390 100" preserveAspectRatio="none" aria-hidden="true"><path class="m3" d="M0 36C48 10 92 6 138 24C182 40 216 28 256 12C302 -6 350 6 390 26V100H0Z"/><path class="m2" d="M0 56C52 36 108 50 158 58C214 68 262 42 310 36C342 32 368 40 390 46V100H0Z"/><path class="m1" d="M0 72C60 58 130 76 196 70C262 64 322 48 390 56V100H0Z"/></svg>`;

// O alto de uma tela: o céu com os morros baixos e o que vai em cima deles.
export function ceu(dentro, { classe = '', rotulo = '', casa = false } = {}) {
  return `<section class="ceu${classe ? ' ' + classe : ''}"${rotulo ? ` aria-label="${esc(rotulo)}"` : ''}>${MORROS}${casa ? `<span class="casa-fixa">${CASA}</span>` : ''}${dentro}</section>`;
}

/* ------------------------------------------------- o morro do mês a mês */

// Medidas da faixa do morro, iguais às de .faixa em estilo.css. O maior saldo
// chega em TOPO e o menor (ou o zero) fica em BASE; embaixo dela vão os meses.
const ALTO = 236, TOPO = 46, BASE = 186, COLUNA = 34, CURVA = 0.17;

// Os meses da linha do tempo, um ano para trás no máximo, para o morro não
// ficar cada vez mais comprido. Quem abre um mês mais antigo, ou um depois do
// último gasto lançado, leva a paisagem até ele.
function mesesDaPaisagem(app) {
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

// O trecho da curva entre dois meses: onde começa, os dois pontos de controle e
// onde termina. A curva passa pelo saldo de cada mês.
function trecho(p, k) {
  const a = p[Math.max(0, k - 1)], b = p[k], c = p[k + 1], d = p[Math.min(p.length - 1, k + 2)];
  return [b, [b[0] + (c[0] - a[0]) * CURVA, b[1] + (c[1] - a[1]) * CURVA], [c[0] - (d[0] - b[0]) * CURVA, c[1] - (d[1] - b[1]) * CURVA], c];
}

function caminho(p, de, ate) {
  let t = `M${p[de][0]} ${p[de][1].toFixed(1)}`;
  for (let k = de; k < ate; k++) t += 'C' + trecho(p, k).slice(1).map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
  return t;
}

// O desenho que está na tela, para a casinha andar do mês antigo ao novo.
let desenho = null, anterior = null;

export function paisagem(app) {
  const meses = mesesDaPaisagem(app), hoje = app.hoje.slice(0, 7);
  const momento = app.mes === hoje ? 'atual' : app.mes < hoje ? 'passado' : 'futuro';
  let h = `<svg class="estrelas" viewBox="0 0 390 300" aria-hidden="true"><path d="M70 196h0M196 18h0M318 150h0M330 98h0M368 160h0M22 214h0M312 206h0M188 226h0M118 244h0M262 40h0M40 128h0"/></svg>
    <span class="astro ${momento}" aria-hidden="true"><svg viewBox="0 0 84 84"><circle cx="30" cy="28" r="8"/><circle cx="56" cy="46" r="11"/><circle cx="32" cy="60" r="5"/></svg></span>
    <svg class="longe" viewBox="0 0 390 256" preserveAspectRatio="none" aria-hidden="true"><path class="m3" d="M0 118C40 84 78 70 118 92C150 110 176 128 214 104C256 78 300 58 340 82C362 95 378 100 390 98V256H0Z"/><path class="m2" d="M0 150C46 126 96 140 142 152C196 166 238 132 286 128C330 124 362 140 390 134V256H0Z"/></svg>`;
  if (!meses) { desenho = null; return h + `<div class="faixa" style="--n:1;--i:0"><svg class="morro" viewBox="0 0 100 ${ALTO}" preserveAspectRatio="none" aria-hidden="true"><path class="m1" d="M-50 150C0 110 50 96 150 140V${ALTO}H-50Z"/></svg></div>`; }

  const n = meses.length, i = meses.findIndex(x => x.mes === app.mes), nHoje = Math.max(0, meses.findIndex(x => x.mes >= hoje));
  const saldos = meses.map(x => x.saldo), max = Math.max(0, ...saldos), min = Math.min(0, ...saldos), alcance = max - min || 1;
  const y = s => BASE - (BASE - TOPO) * (s - min) / alcance, zero = y(0);
  const p = saldos.map((s, k) => [50 + k * 100, y(s)]);
  const pontas = [[-50, Math.min(p[0][1] + 16, 196)], ...p, [n * 100 + 50, Math.min(p[n - 1][1] + 12, 196)]];
  // Mês negativo: o morro afunda, a água sobe até o zero e a casinha fica nela.
  const chao = saldos.map(s => Math.min(y(s), zero));
  desenho = { chave: meses[0].mes + '|' + n + '|' + app.visao, n, i, momento, chao, pontas, zero };
  h += `<div class="faixa" style="--n:${n};--i:${i < 0 ? 0 : i}">
    <svg class="morro" viewBox="0 0 ${n * 100} ${ALTO}" preserveAspectRatio="none" aria-hidden="true">${min < 0 ? `<path class="agua" d="M-50 ${zero.toFixed(1)}H${n * 100 + 50}V${ALTO}H-50Z"/>` : ''}
      <path class="m1" d="${caminho(pontas, 0, n + 1)}V${ALTO}H-50Z"/>
      ${nHoje ? `<path class="trilha" d="${caminho(pontas, 1, 1 + nHoje)}"/>` : ''}${nHoje < n - 1 ? `<path class="trilha prevista" d="${caminho(pontas, 1 + nHoje, n)}"/>` : ''}</svg>
    ${i < 0 ? '' : `<span class="casa-lugar${saldos[i] < 0 ? ' boia' : ''}" style="top:${chao[i].toFixed(1)}px" aria-hidden="true">${CASA}</span>`}
    <div class="meses" role="group" aria-label="Mês a mês">${meses.map((x, k) => {
      const curto = mesCurto(x.mes).split('/');
      return `<button class="mes-col${x.passado ? ' passado' : ''}${x.saldo < 0 ? ' neg' : ''}" data-acao="ver-mes" data-mes="${esc(x.mes)}" aria-pressed="${k === i}" aria-label="${esc(maiuscula(R.nomeDoMes(x.mes)) + (x.passado ? ': ' : ', previsto: ') + moeda(x.saldo))}"><span>${esc(curto[0])}</span>${x.mes.slice(5) === '01' && k ? `<small>${esc(x.mes.slice(0, 4))}</small>` : ''}</button>`;
    }).join('')}</div>
  </div>`;
  return h;
}

/* -------------------------------------------------- a casinha que anda */

export function semMovimento() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

// Onde está cada coisa, em pixels da faixa: a largura de um mês e quanto a
// faixa desliza para o mês aberto ficar à vista (as contas de .faixa).
function medidas(d, largura) {
  const col = Math.max(COLUNA, largura / d.n), i = Math.max(0, d.i);
  return { col, desliza: Math.min(0, Math.max(largura - d.n * col, largura / 2 - (i + 0.5) * col)) };
}

// Onde a casinha fica na faixa. Na ponta, ela não sai da tela.
const xDaCasa = (d, i, col) => Math.min(d.n * col - 24, Math.max(24, (i + 0.5) * col));

// Altura do morro no caminho entre dois meses, para a casinha subir e descer
// por cima dele em vez de atravessar.
function alturaNoTrecho(d, k, t) {
  const [a, b, c, e] = trecho(d.pontas, k), u = 1 - t;
  return Math.min(d.zero, u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * e[1]);
}

const LUGAR_DO_ASTRO = { atual: [0.76, 0], passado: [0.9, 42], futuro: [0.14, 14] };

// Chamada depois que o Início entra na tela. Na primeira vez, o sol nasce. Nas
// outras, a casinha anda até o mês aberto e o sol muda de lugar com ela.
export function andar(raiz) {
  const faixa = raiz.querySelector('.faixa'), de = anterior, para = desenho;
  anterior = para;
  if (!faixa || !para || !faixa.animate || semMovimento()) return;
  const astro = raiz.querySelector('.astro'), casa = raiz.querySelector('.casa-lugar');
  if (!de) {
    if (astro) astro.animate([{ transform: 'translateY(120px)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2,.8,.3,1)' });
    return;
  }
  const mudouMes = de.i !== para.i || de.chave !== para.chave;
  if (!mudouMes && de.chao[de.i] === para.chao[para.i]) return;
  const largura = faixa.parentNode.clientWidth, a = medidas(de, largura), b = medidas(para, largura);
  const passos = Math.abs(para.i - de.i), mesmo = de.chave === para.chave && de.i >= 0 && para.i >= 0;
  const tempo = { duration: Math.min(1100, 520 + 80 * passos), easing: 'cubic-bezier(.35,.1,.25,1)' };
  if (mesmo && a.desliza !== b.desliza) faixa.animate([{ transform: `translateX(${(a.desliza - b.desliza).toFixed(1)}px)` }, { transform: 'none' }], tempo);
  if (casa && de.i >= 0) casa.animate(mesmo && passos ? caminhada(de, para, b.col) : [
    { transform: `translate(${(a.desliza + xDaCasa(de, de.i, a.col) - b.desliza - xDaCasa(para, para.i, b.col)).toFixed(1)}px, ${(de.chao[de.i] - para.chao[para.i]).toFixed(1)}px)` }, { transform: 'none' }], tempo);
  if (astro && de.momento !== para.momento) {
    const x = LUGAR_DO_ASTRO[de.momento], z = LUGAR_DO_ASTRO[para.momento];
    astro.animate([{ transform: `translate(${((x[0] - z[0]) * largura).toFixed(1)}px, ${x[1] - z[1]}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.3,.8,.3,1)' });
  }
}

// Dois pulinhos no lugar, quando chega uma boa notícia.
export function pularCasa() {
  const casa = document.querySelector('.casa-lugar');
  if (!casa || !casa.animate || semMovimento()) return;
  casa.animate([{ transform: 'none' }, { transform: 'translateY(-16px) rotate(-5deg)' }, { transform: 'none' }, { transform: 'translateY(-9px) rotate(4deg)' }, { transform: 'none' }], { duration: 620, delay: 380, easing: 'ease-out' });
}

// Os quadros da caminhada: a casinha segue a linha do morro, inclina um pouco
// na subida e na descida e dá dois pulinhos por mês.
function caminhada(de, para, col) {
  const rumo = para.i > de.i ? 1 : -1, meses = Math.abs(para.i - de.i), porMes = meses > 6 ? 4 : 8;
  const fimX = xDaCasa(para, para.i, col), fimY = para.chao[para.i], quadros = [];
  let antesY = de.chao[de.i];
  for (let q = 0; q <= meses * porMes; q++) {
    const andado = q / porMes, onde = de.i + rumo * andado, k = Math.min(para.n - 1, Math.floor(onde)), t = onde - k;
    // Os meses começam no segundo ponto da curva, porque o primeiro fica fora da tela.
    const y = t ? alturaNoTrecho(para, k + 1, t) : para.chao[k];
    const pulo = q % (porMes / 2) ? 5 : 0, giro = q && q < meses * porMes ? Math.max(-9, Math.min(9, (y - antesY) * rumo * 1.1)) : 0;
    quadros.push({ transform: `translate(${(xDaCasa(para, onde, col) - fimX).toFixed(1)}px, ${(y - pulo - fimY).toFixed(1)}px) rotate(${giro.toFixed(1)}deg)` });
    antesY = y;
  }
  return quadros;
}
