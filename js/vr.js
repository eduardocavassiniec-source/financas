// O VR de cada um, no Início e em Contas. A barra tem o tamanho do que entrou: o verde é
// o que resta, e cada pedaço comido é um gasto, do mais novo, ao lado do verde, para o
// mais antigo. No VR que acumula, entrou também a sobra do mês anterior.

import { R, esc, moeda, dataCurta } from './formato.js';
import { nomeDiz, doDono } from './telas/comum.js';
import { semMovimento } from './meses.js';
import * as Dados from './dados.js';

// De que mês veio a sobra que está no total. Sem sobra, nada.
const daSobra = u => (u.sobra > 0 ? `, com&nbsp;<span class="num">${moeda(u.sobra)}</span>&nbsp;de&nbsp;${R.nomeDoMes(R.somaMesesAoMes(u.desde.slice(0, 7), -1)).split(' de ')[0]}` : '');

const soma = lista => lista.reduce((s, v) => s + v, 0);

// Quanto foi gasto desde a última vez que este celular mostrou a barra. Crédito novo
// recomeça a conta.
function gastoNovo(conta, u) {
  const [desde, usado] = (Dados.preferencia('vr:' + conta) || '').split('|');
  return Math.max(0, desde === u.desde ? u.usado - usado : u.usado);
}

// Um pedaço para cada gasto, enquanto couber: na tela mais estreita a barra tem uns 250
// pontos, e cada pedaço precisa de 6. Os mais antigos que não couberem viram um só.
function pedacos(u, inteira) {
  const resto = u.gastos.length - Math.max(1, Math.floor(u.usado / inteira * 42));
  const gastos = resto > 0 ? [soma(u.gastos.slice(0, resto + 1))].concat(u.gastos.slice(resto + 1)) : u.gastos;
  const pedaco = (cent, classe = '') => (cent > 0 ? `<i${classe} style="flex-grow:${cent}"></i>` : '');
  // O que passou do crédito fica vermelho, no lugar dos últimos gastos.
  let passou = Math.max(0, u.usado - u.total);
  return pedaco(passou, ' class="passou"') + gastos.slice().reverse().map(v => {
    const fora = Math.min(passou, v);
    passou -= fora;
    return pedaco(v - fora);
  }).join('');
}

function barra(conta, u) {
  const inteira = Math.max(u.usado, u.total);
  return `<span class="barra-vr${inteira > 0 ? '' : ' vazia'}" role="img" aria-label="${u.pct}% usado" data-conta="${esc(conta)}" data-marca="${u.desde}|${u.usado}" data-novo="${gastoNovo(conta, u)}">
        ${u.saldo > 0 ? `<span class="resta${u.usado ? ' mordida' : ''}" style="flex-grow:${u.saldo}"></span>` : ''}${u.usado ? `<span class="comido" style="flex-grow:${u.usado}">${pedacos(u, inteira)}</span>` : ''}</span>`;
}

// A data do próximo crédito vai no título quando é a mesma para os dois. "acao" diz o que
// o toque faz (abrir a conta ou ir para a tela Contas).
export function blocoVR(app, contas, acao) {
  if (!contas.length) return '';
  const usos = contas.map(c => ({ c, u: R.usoVR(app.ctx, c.nome) }));
  const datas = usos.map(x => (x.u.proximo ? x.u.proximo.data : '')), juntas = datas[0] && datas.every(d => d === datas[0]);
  return `<section class="cartao" aria-label="VR"><h2>VR${juntas ? ' até ' + dataCurta(datas[0]) : ''}</h2>
    <div class="vrs">${usos.map(({ c, u }) => `<button class="vr-uso" ${acao(c)}>
      <span class="cat-nome"><span>${esc(contas.length > 1 && !nomeDiz(c, c.dono) ? c.nome + ' ' + doDono(c.dono) : c.nome)}</span><strong class="num${u.saldo < 0 ? ' negativo' : ''}">${moeda(u.saldo)}</strong></span>
      ${barra(c.nome, u)}
      <span class="lbl">${u.usado ? `gastou <span class="num">${moeda(u.usado)}</span> de <span class="num">${moeda(u.total)}</span>` : u.total > 0 ? 'nada gasto ainda' : 'nenhum crédito ainda'}${daSobra(u)}${!juntas && u.proximo ? ', até ' + dataCurta(u.proximo.data) : ''}</span></button>`).join('')}</div></section>`;
}

/* ------------------------------------------------------------- a mordida */

// Até onde o verde vai a cada mordida, em % da barra: primeiro o fim do gasto mais antigo
// que este celular ainda não mostrou (ou a barra inteira, sem marca nenhuma), depois o
// começo de cada um, até o mais novo.
function paradas(b, novo) {
  const { left, width } = b.getBoundingClientRect(), pct = x => (x - left) / width * 100, pontos = [];
  for (const i of b.querySelectorAll('i')) {
    const c = i.getBoundingClientRect();
    pontos.unshift(pct(c.left - 2));
    novo -= +i.style.flexGrow;
    if (novo <= 0 && i.nextElementSibling) return [pct(c.right)].concat(pontos);
  }
  return [pct(left + width + 6)].concat(pontos);
}

// Os gastos que este celular ainda não mostrou são comidos na frente de quem olha, um por
// um, quando a barra aparece inteira na tela. Só na primeira vez.
let olhos = [];
export function comerVR(raiz) {
  olhos.forEach(o => o.disconnect());
  olhos = [];
  raiz.querySelectorAll('.barra-vr').forEach(b => {
    const { conta, marca, novo } = b.dataset, mostrou = () => { if (Dados.preferencia('vr:' + conta) !== marca) Dados.guardarPreferencia('vr:' + conta, marca); };
    if (!+novo || semMovimento() || !b.animate || !window.IntersectionObserver) { mostrou(); return; }
    const pontos = paradas(b, +novo), n = pontos.length - 1, em = k => `translateX(${(pontos[k] - 100).toFixed(2)}%)`;
    const verde = document.createElement('b');
    verde.style.transform = em(0);
    b.append(verde);
    const quadros = [];
    for (let k = 0; k < n; k++) quadros.push({ offset: k / n, transform: em(k), easing: 'ease-in' }, { offset: (k + 0.6) / n, transform: em(k + 1) });
    quadros.push({ offset: 1, transform: em(n) });
    const olho = new IntersectionObserver(vistos => {
      if (!vistos.some(v => v.isIntersecting)) return;
      olho.disconnect();
      verde.animate(quadros, { delay: 250, duration: Math.min(170 * n, 1400), fill: 'both' }).onfinish = () => { verde.remove(); mostrou(); };
    }, { threshold: 1, rootMargin: '0px 0px -80px' });
    olho.observe(b);
    olhos.push(olho);
  });
}
