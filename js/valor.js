// Campos de dinheiro: a pessoa digita a partir dos centavos (2 0 1 2 1 vira
// 201,21), o cursor fica sempre no fim e, num campo já preenchido, o primeiro
// número digitado troca o valor todo. Vale para todo input com "data-valor":
// data-valor="" mostra "201,21" e fica vazio no zero; data-valor="R$" mostra
// "R$ 201,21" e nunca fica vazio. O texto do campo já sai formatado, por isso
// quem lê com lerNumero não precisa saber de nada disto.
// O sinal vem do botão "negativo", quando o campo tem um, ou de data-negativo
// (o estorno, que é negativo sempre). Nunca do texto: ao digitar por cima do
// valor marcado, o "-" some junto com ele.

import { esc, lerNumero, R } from './formato.js';

const MAX_DIGITOS = 11;

export function textoDeCentavos(cent) {
  const s = String(Math.abs(cent)).padStart(3, '0');
  return (cent < 0 ? '-' : '') + s.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, '.') + ',' + s.slice(-2);
}

// Número (em reais) para o campo: 1234.5 vira "1.234,50"; vazio continua vazio.
export function paraCampo(numero) { return R.ehNumero(numero) ? textoDeCentavos(R.cent(numero)) : ''; }

// O input pronto. "atributos" é HTML (data-campo, aria-label); "negativo" põe o
// botão que troca o sinal, porque o teclado de números não tem o menos; "cifra"
// mostra o R$ dentro do campo.
export function campoValor({ classe = 'entrada num', valor = '', atributos = '', negativo = false, cifra = false }) {
  const antes = cifra ? 'R$ ' : '', texto = valor && cifra && !/^-?R\$/.test(valor) ? antes + valor : valor;
  const campo = `<input class="${classe}" type="text" inputmode="numeric" autocomplete="off" data-valor="${cifra ? 'R$' : ''}" ${atributos} value="${esc(texto)}" placeholder="${antes}0,00">`;
  if (!negativo) return campo;
  // O input vem antes no HTML: dentro de um label, o toque no rótulo vai para o
  // primeiro controle, e tem de ser o campo. Na tela, o botão fica à esquerda.
  return `<span class="com-sinal">${campo}<button type="button" class="pilula" data-sinal aria-pressed="${String(valor).startsWith('-')}">negativo</button></span>`;
}

function escrever(el, cent, negativo, apagando) {
  const comR$ = el.dataset.valor === 'R$';
  const sinal = negativo && cent ? '-' : '';
  el.value = comR$ ? sinal + 'R$ ' + textoDeCentavos(cent) : (!cent && apagando ? '' : sinal + textoDeCentavos(cent));
  soltar(el);
}

const botaoDoSinal = el => (el.parentElement ? el.parentElement.querySelector('[data-sinal]') : null);

function ehNegativo(el) {
  const botao = botaoDoSinal(el);
  return botao ? botao.getAttribute('aria-pressed') === 'true' : el.dataset.negativo !== undefined;
}

function centavos(texto) {
  const d = String(texto || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_DIGITOS);
  return d ? parseInt(d, 10) : 0;
}

function cursorNoFim(el) {
  const n = el.value.length;
  if (document.activeElement === el && (el.selectionStart !== n || el.selectionEnd !== n)) el.setSelectionRange(n, n);
}

// Marca o campo inteiro. No iPhone, o toque ainda põe o cursor dele logo depois:
// por isso a marca vale por um instante e, se o cursor aparecer, ela volta.
const INSTANTE = 400;
function marcar(el, quando) {
  el._marcadoEm = quando;
  if (el.value) el.setSelectionRange(0, el.value.length);
}

function marcarValor(el, quando) {
  el._trocar = centavos(el.value) > 0;
  if (el._trocar) marcar(el, quando); else soltar(el);
}

// Tira a marca e põe o cursor no fim.
function soltar(el) {
  el._trocar = false;
  el._marcadoEm = undefined;
  cursorNoFim(el);
}

const ehValor = el => el instanceof HTMLInputElement && el.dataset.valor !== undefined;
// Porcentagem, dia e número de parcelas: número comum, que só abre marcado.
const ehNumeroComum = el => el instanceof HTMLInputElement && el.dataset.valor === undefined && (el.inputMode === 'decimal' || el.inputMode === 'numeric');

export function ligarCamposDeValor() {
  // Primeiro toque: marca tudo. Segundo toque: cursor no fim, para corrigir só
  // os últimos números. O campo que a tela abre sozinha ainda não foi tocado, e
  // o primeiro toque nele também marca tudo.
  document.addEventListener('focusin', ev => {
    const el = ev.target;
    el._tocado = el._jaAberto = false;
    if (ehValor(el)) marcarValor(el, ev.timeStamp);
    else if (ehNumeroComum(el)) marcar(el, ev.timeStamp);
  });
  document.addEventListener('pointerdown', ev => {
    const el = ev.target;
    if (ehValor(el) || ehNumeroComum(el)) el._jaAberto = document.activeElement === el && !!el._tocado;
  });
  document.addEventListener('click', ev => {
    const el = ev.target;
    if (ehValor(el)) {
      if (el._jaAberto) soltar(el); else marcarValor(el, ev.timeStamp);
      el._tocado = true;
      return;
    }
    if (ehNumeroComum(el)) {
      if (!el._jaAberto) marcar(el, ev.timeStamp);
      el._tocado = true;
      return;
    }
    const botao = el.closest && el.closest('[data-sinal]');
    if (!botao) return;
    const campo = botao.parentElement.querySelector('[data-valor]');
    const c = centavos(campo.value), negativo = botao.getAttribute('aria-pressed') !== 'true';
    botao.setAttribute('aria-pressed', String(negativo));
    if (c) escrever(campo, c, negativo, false);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.focus();
    soltar(campo);
    campo._tocado = true;
  });
  document.addEventListener('selectionchange', ev => {
    const el = document.activeElement;
    if (!el || !(ehValor(el) || ehNumeroComum(el))) return;
    const n = el.value.length, tudo = n > 0 && el.selectionStart === 0 && el.selectionEnd === n;
    if (!tudo && el._marcadoEm !== undefined && ev.timeStamp - el._marcadoEm < INSTANTE) { marcar(el, el._marcadoEm); return; }
    if (!ehValor(el)) return;
    el._trocar = tudo;
    if (!tudo) cursorNoFim(el);
  });
  // O número novo entra sempre no fim e o apagar tira sempre o último, onde quer
  // que o cursor esteja: a conta é sobre o valor de antes, e não sobre o texto.
  document.addEventListener('beforeinput', ev => {
    const el = ev.target;
    if (el._marcadoEm !== undefined) el._marcadoEm = undefined;
    if (!ehValor(el)) return;
    el._antes = centavos(el.value);
    if (el.value && el.selectionStart === 0 && el.selectionEnd === el.value.length) el._trocar = true;
  }, true);
  // Antes de todo mundo (fase de captura): quem escuta "input" já lê formatado.
  document.addEventListener('input', ev => {
    const el = ev.target;
    if (!ehValor(el) || !ev.inputType) return;
    const apagando = ev.inputType.startsWith('delete'), digitou = ev.data !== null && ev.data !== undefined;
    let cent;
    if (el._trocar) cent = apagando ? 0 : centavos(digitou ? ev.data : el.value);
    else if (el._antes !== undefined && ev.inputType === 'insertText' && digitou) cent = centavos((el._antes || '') + ev.data);
    else if (el._antes !== undefined && ev.inputType === 'deleteContentBackward') cent = Math.floor(el._antes / 10);
    else cent = centavos(el.value);
    delete el._antes;
    escrever(el, cent, ehNegativo(el), apagando);
    el._tocado = true;
  }, true);
  document.addEventListener('paste', ev => {
    const el = ev.target;
    if (!ehValor(el)) return;
    ev.preventDefault();
    const n = lerNumero((ev.clipboardData || window.clipboardData).getData('text'));
    if (n === null) return;
    const botao = botaoDoSinal(el);
    if (botao) botao.setAttribute('aria-pressed', String(n < 0));
    escrever(el, Math.min(Math.abs(R.cent(n)), 10 ** MAX_DIGITOS - 1), ehNegativo(el), false);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
