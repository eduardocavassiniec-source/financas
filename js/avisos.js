// Avisos no celular: ligar, desligar e abrir o que o aviso mostra. Quem escreve e manda é o
// script da planilha (script/avisos.js). Quem põe na tela do celular é o sw.js ou, nos
// iPhones mais novos, o próprio iPhone.

import { R, esc, moeda, dataCurta } from './formato.js';
import { itemLista } from './telas/comum.js';
import { acharPlano, acharGasto } from './planos.js';
import * as Acoes from './acoes.js';
import * as Dados from './dados.js';

/* --------------------------------------------------------- como estão aqui */

const recebe = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

//   sem-script   o script da planilha ainda não manda avisos
//   sem-suporte  o celular não recebe, do jeito que o app está aberto
//   bloqueado    o celular não deixa o app mostrar notificação
//   ligado ou desligado
export function situacao() {
  if (!Dados.preferencia('chaveAvisos')) return 'sem-script';
  if (!recebe()) return 'sem-suporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  return Dados.preferencia('avisos') === 'sim' && Notification.permission === 'granted' ? 'ligado' : 'desligado';
}

// O que falta para dar para ligar. O iPhone só recebe pelo ícone da tela de início.
export function porQueNao() {
  if (situacao() === 'bloqueado') return 'o celular está bloqueando, libere as notificações do Finanças nos ajustes dele';
  if (navigator.standalone === false) return 'para ligar, abra o app pelo ícone na tela de início';
  return navigator.standalone ? 'precisa do iOS 16.4 ou mais novo' : 'este navegador não recebe avisos, abra o app pelo Chrome';
}

// O convite do Início aparece até a pessoa responder, uma vez em cada celular. Isto roda a cada
// desenho do Início, e perguntar a permissão ao celular é o que custa: só enquanto não respondeu.
export const convida = () => !Dados.preferencia('avisos') && situacao() === 'desligado';

/* -------------------------------------------------------- ligar e desligar */

let mudando = false;
export const ligando = () => mudando;
// O desligar que ainda está a caminho: ligar logo em seguida espera ele acabar.
let desligou = Promise.resolve();

function letrasEmBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}

function noMaximo(ms, promessa, mensagem) {
  return Promise.race([promessa, new Promise((ok, falha) => setTimeout(() => falha(new Error(mensagem)), ms))]);
}

// O endereço deste celular no servidor de avisos do Google ou da Apple. O que foi feito com
// outra chave do script não serve mais.
async function inscrever() {
  const reg = await noMaximo(10000, navigator.serviceWorker.ready, 'O app ainda está se instalando neste celular. Tente de novo daqui a pouco.');
  const chave = letrasEmBytes(Dados.preferencia('chaveAvisos'));
  let ins = await reg.pushManager.getSubscription();
  const usada = ins && ins.options && ins.options.applicationServerKey;
  if (usada && String(new Uint8Array(usada)) !== String(chave)) { await ins.unsubscribe(); ins = null; }
  return { app: reg.scope, ins: ins || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }) };
}

function identificacao() {
  const id = Dados.preferencia('aparelho') || R.novoCodigo('A');
  Dados.guardarPreferencia('aparelho', id);
  return id;
}

const assinatura = (app, ins) => [app.hoje, app.pessoa, Dados.preferencia('chaveAvisos'), ins.endpoint].join('|');

async function registrar(app, fazer, inscricao) {
  const { app: endereco, ins } = inscricao, { p256dh, auth } = ins.toJSON().keys;
  const r = await Dados.pedirAvisos(fazer, { id: identificacao(), endereco: ins.endpoint, chave: p256dh, segredo: auth, app: endereco });
  Dados.guardarPreferencia('avisos', 'sim');
  Dados.guardarPreferencia('avisosConferidos', assinatura(app, ins));
  return r;
}

export async function ligar(app) {
  if (mudando) return;
  // A pergunta do celular tem de sair do toque, antes de qualquer espera.
  const pergunta = Notification.requestPermission();
  let recado;
  mudando = true;
  app.redesenhar();
  try {
    const resposta = await pergunta;
    await desligou;
    if (resposta === 'granted') {
      const r = await registrar(app, 'ligar', await inscrever());
      recado = r.chegou ? 'Avisos ligados. O primeiro está chegando.' : 'Avisos ligados, mas o primeiro não saiu. O motivo está na aba registro da planilha.';
    } else {
      recado = resposta === 'denied' ? 'O celular bloqueou os avisos. Dá para liberar nos ajustes dele, em Notificações.' : 'Sem a sua permissão, o celular não mostra os avisos.';
    }
  } catch (e) {
    Dados.registrarErro('ligar os avisos', e);
    recado = 'Não deu para ligar agora. ' + e.message;
  }
  mudando = false;
  app.redesenhar();
  app.recado(recado, 5000);
}

// Vale mesmo sem internet: o celular larga o endereço, e o script descobre no envio seguinte.
export function desligar() {
  const noScript = Dados.pedirAvisos('desligar', { id: identificacao() }), aqui = async () => {
    const reg = await navigator.serviceWorker.getRegistration(), ins = reg && await reg.pushManager.getSubscription();
    if (ins) await ins.unsubscribe();
  };
  Dados.guardarPreferencia('avisos', 'nao');
  Dados.guardarPreferencia('avisosConferidos', null);
  desligou = Promise.allSettled([noScript, aqui()]);
}

// Uma vez por dia, e quando o celular troca de pessoa ou de endereço: o script tem de saber
// para onde mandar. Sem mudança, não conversa com ninguém.
let conferido = '';
export async function conferir(app) {
  const vez = app.hoje + '|' + app.pessoa;
  if (conferido === vez || mudando || situacao() !== 'ligado') return;
  conferido = vez;
  try {
    const inscricao = await inscrever();
    if (Dados.preferencia('avisosConferidos') !== assinatura(app, inscricao.ins)) await registrar(app, 'conferir', inscricao);
  } catch (e) { Dados.registrarErro('conferir os avisos', e); }
}

/* --------------------------------------------------- o toque na notificação */

// As telas que só existem num aviso: "aviso/L123.L456/lancou" e "pagar/...". Elas abrem por
// cima da tela em que a pessoa estava. As outras são telas comuns do app.
export const ehDeAviso = rota => rota === 'aviso' || rota === 'pagar';

// O aviso sai dois minutos depois do último lançamento: a cópia mais nova que isso já tem
// o que ele conta. A mais velha pode ter o valor antigo, e aí a planilha vem antes.
const COPIA_NOVA = 100000;

export async function abrir(app, [tela, codigo, resto]) {
  const { quando } = Dados.situacao, codigos = String(codigo || '').split('.').filter(Boolean);
  const nova = quando && Date.now() - quando < COPIA_NOVA && (tela === 'pagar' || codigos.every(c => Acoes.itemPorCodigo(app, c)));
  if (!nova) {
    await new Promise(ok => {
      const buscar = () => Dados.esperarSincronia().then(ok);
      if (app._atualizando) buscar(); else app.atualizarPeloUsuario(buscar);
    });
  }
  if (!Dados.preferencia('chave') || Dados.situacao.tipo === 'chave') return;
  if (tela === 'pagar') abrirConta(app, codigo, resto); else abrirLancamentos(app, codigos, resto);
}

const falta = (app, texto) => app.recado(Dados.situacao.tipo === 'sem-conexao' ? 'Sem conexão com a planilha. Tente de novo daqui a pouco.' : texto, 5000);

/* ------------------------------------------------- o que a outra pessoa fez */

const FEZ = {
  lancou: n => 'lançou ' + n + ' gastos', pagou: n => 'pagou ' + n + ' contas', confirmou: n => 'confirmou ' + n + ' pagamentos',
  mudou: n => 'mudou ' + n + ' lançamentos', fez: n => 'fez ' + n + ' lançamentos', mexeu: () => 'mexeu nestes lançamentos'
};
const COM_A_PARTE = ['lancou', 'pagou', 'confirmou'];

// O lançamento como o aviso fala dele: a compra parcelada vem inteira, com o número de vezes.
function lancamento(app, codigo) {
  const l = Acoes.itemPorCodigo(app, codigo);
  if (!l || !l.compra || l.motivos) return l;
  const parcelas = app.ctx.linhas.filter(x => x.compra === l.compra), soma = k => parcelas.reduce((s, x) => s + x[k], 0);
  return parcelas.length < 2 ? l : Object.assign({}, l, { valor: R.real(soma('_c')), _c: soma('_c'), _e: soma('_e'), _g: soma('_g'), parcela: parcelas.length + 'x' });
}

// "hoje, das 17h22 às 17h26"
function quandoFoi(app, itens) {
  const horas = itens.map(l => String(l.alteradoEm || l.criadoEm || '')).filter(m => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(m)).sort();
  if (!horas.length) return '';
  const fim = horas[horas.length - 1], dia = fim.slice(0, 10), hora = m => +m.slice(11, 13) + 'h' + m.slice(14, 16);
  const comeco = hora(horas.find(m => m.slice(0, 10) === dia)), dias = R.difDias(dia, app.hoje);
  return (dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : 'em ' + dataCurta(dia)) + ', ' + (comeco === hora(fim) ? 'às ' : 'das ' + comeco + ' às ') + hora(fim);
}

function abrirLancamentos(app, codigos, verbo) {
  const itens = codigos.map(c => lancamento(app, c)).filter(Boolean);
  if (!itens.length) { falta(app, codigos.length > 1 ? 'Esses lançamentos não estão mais na planilha.' : 'Esse lançamento não está mais na planilha.'); return; }
  if (itens.length === 1) { Acoes.folhaDoItem(app, itens[0].codigo); return; }
  const parte = COM_A_PARTE.includes(verbo) && itens.every(it => it.tipo === 'despesa') ? itens.reduce((s, it) => s + (app.pessoa === 'Eduardo' ? it._e : it._g), 0) : 0;
  app.abrirFolha({
    html: `<div><h2>${esc(app.outra)} ${(FEZ[verbo] || FEZ.mexeu)(itens.length)}</h2><p class="lbl">${quandoFoi(app, itens)}</p></div>
      <div class="lista">${itens.map(it => itemLista(app, it, { inteiro: true })).join('')}</div>
      ${parte ? `<div class="linha total-folha"><span class="forte">Sua parte</span><span class="num">${moeda(parte)}</span></div>` : ''}`
  });
}

/* ----------------------------------------------------------- conta a pagar */

// "pagar" sozinho mostra o Falta pagar do mês. Com um código, a conta. Com o cartão e o mês,
// a fatura. O que alguém já marcou como pago só diz isso.
function abrirConta(app, codigo, mes) {
  if (!codigo) {
    app.mes = app.hoje.slice(0, 7);
    app.ir('inicio');
    const lista = document.querySelector('.faltam, .tudo-pago');
    if (lista) lista.scrollIntoView({ block: 'start' });
    return;
  }
  if (mes) {
    if (!app.ctx.cartoes[codigo]) falta(app, 'Esse cartão não está mais no app.');
    else if (R.faturaDoCartao(app.ctx, codigo, mes).restante <= 0) app.recado('A fatura ' + codigo + ' já está paga.', 5000);
    else Acoes.pagarFatura(app, codigo, mes);
    return;
  }
  const it = Acoes.itemPorCodigo(app, codigo), feita = jaPaga(app, codigo, it), juntar = codigo.startsWith('~g~') && !it && acharPlano(app.ctx, codigo.slice(3));
  if (juntar) app.recado('O que era para guardar este mês em ' + juntar.nome + ' já foi guardado.', 5000);
  else if (feita) app.recado('A conta ' + feita.nome + ' já foi paga em ' + dataCurta(feita.data) + '.', 5000);
  else if (it) Acoes.confirmar(app, it);
  else falta(app, 'Essa conta não está mais em Falta pagar.');
}

function jaPaga(app, codigo, it) {
  if (codigo.startsWith('~p~')) {
    const [, , gasto, mes] = codigo.split('~'), p = !it || it._gasto._lancado ? acharGasto(app.ctx, gasto) : null;
    return p && (R.lancadosDoGasto(app.ctx, p).find(l => p.jeito !== R.TODO_MES || R.mesDe(l.data) === R.mesDe(mes)) || (p._lancado ? p : null));
  }
  if (codigo.startsWith('~g~')) return null;
  if (codigo.startsWith('~')) return it ? null : Acoes.lancadoNoMes(app, { virtual: true, recorrencia: codigo.split('~')[1], data: codigo.split('~')[2] });
  return it && it.situacao !== 'previsto' ? it : null;
}
