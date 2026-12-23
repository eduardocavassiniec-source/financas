// Contas e cartões: saldos de hoje e do fim do mês, limites e faturas.

import { R, esc, moeda, ICONE, mesCurto, dataCurta } from '../formato.js';
import { tituloComVisao, barraVR, classeTabela, complementoDaConta } from './comum.js';
import * as Acoes from '../acoes.js';
import * as Lancar from './lancar.js';

function linhaConta(app, c, hoje, fim, rotulo, forte) {
  return `<button class="lin" data-acao="ver-conta" data-nome="${esc(c.nome)}">
    <p class="nome" style="font-weight:${forte ? 700 : 500}">${esc(c.nome)}</p><p class="lbl sub">${esc(rotulo)}</p>
    <p class="num direita hoje${hoje < 0 ? ' negativo' : ''}" style="font-weight:${forte ? 700 : 500}">${moeda(hoje)}</p>
    <p class="num direita fim${fim < 0 ? ' negativo' : ' cinza'}" style="font-weight:${forte ? 700 : 500}">${moeda(fim)}</p></button>`;
}

function contas(app) {
  const ctx = app.ctx;
  const lista = ctx.listaContas.filter(c => c.ativa && (!app.quemVe || c.dono === app.quemVe));
  // A reserva fica fora daqui: dela, só aparece a transferência nos Lançamentos.
  const correntes = lista.filter(c => !c.ehVR && !c.ehReserva), vrs = lista.filter(c => c.ehVR);
  if (!correntes.length && !vrs.length) return `<section class="cartao"><h2>Contas</h2><p class="vazio">Nenhuma conta corrente ou VR. Cadastre em Mais, Contas e cartões.</p></section>`;
  let totHoje = 0, totFim = 0, h = '';
  const valores = [];
  correntes.forEach(c => {
    const hoje = R.saldoDaConta(ctx, c.nome, app.hoje), fim = R.saldoFimDoMes(ctx, c.nome);
    totHoje += hoje; totFim += fim;
    valores.push(hoje, fim);
    // Toda linha desta tabela é conta corrente; só a carteira ganha o dono embaixo.
    h += linhaConta(app, c, hoje, fim, complementoDaConta(c));
  });
  if (correntes.length > 1) {
    h += `<div class="lin" style="cursor:default"><p class="nome" style="font-weight:700">Total</p><p class="lbl sub"></p>
      <p class="num direita hoje${totHoje < 0 ? ' negativo' : ''}" style="font-weight:700">${moeda(totHoje)}</p><p class="num direita fim${totFim < 0 ? ' negativo' : ''}" style="font-weight:700">${moeda(totFim)}</p></div>`;
    valores.push(totHoje, totFim);
  }
  h += vrs.map(c => barraVR(app, c, `data-acao="ver-conta" data-nome="${esc(c.nome)}"`)).join('');
  return `<section class="cartao justo ${classeTabela(valores)}" aria-label="Contas">
    <div class="cab"><h2>Contas</h2><p class="lbl direita">${correntes.length ? 'hoje' : ''}</p><p class="lbl direita">${correntes.length ? 'fim do mês' : ''}</p></div>
    ${h}
    <div class="botoes" style="padding-top:8px"><button class="botao-borda" data-acao="transferir">Transferir</button><button class="botao-borda" data-acao="ajustar-saldo">Ajustar saldo</button></div>
  </section>`;
}

function estadoTexto(f, hoje) {
  if (f.estado === 'aberta') return { t: 'aberta, fecha ' + R.quando(hoje, f.fechamento), alerta: R.difDias(hoje, f.fechamento) <= 3 };
  if (f.estado === 'paga') return { t: 'paga', alerta: false };
  if (f.vencida) return { t: 'fechada, venceu em ' + dataCurta(f.vencimento), alerta: true };
  return { t: 'fechada, vence ' + R.quando(hoje, f.vencimento), alerta: R.difDias(hoje, f.vencimento) <= 3 };
}

function cartao(app, c) {
  const ctx = app.ctx;
  const mes = app.faturaMes[c.nome] || R.faturaEmDestaque(ctx, c.nome);
  const f = R.faturaDoCartao(ctx, c.nome, mes);
  const lim = R.limiteDisponivel(ctx, c.nome);
  const usado = c.limite ? Math.min(100, Math.max(0, lim.usado / c.limite * 100)) : 0;
  const est = estadoTexto(f, app.hoje);
  const aberta = R.faturaDaData(c, app.hoje);
  const proximas = [1, 2, 3].map(k => R.somaMesesAoMes(mes, k));
  const conta = c.contaPaga || 'a conta de costume';
  return `<section class="cartao" aria-label="${esc(c.nome)}">
    <div><h2>${esc(c.nome)}</h2><p class="lbl">${esc(complementoDaConta(c) ? complementoDaConta(c) + ' · ' : '')}fecha dia ${c.fechamento}, vence dia ${c.vencimento}</p></div>
    <div style="display:flex;flex-direction:column;gap:6px">
      <div class="linha"><p class="lbl">Limite disponível</p><p class="num" style="font-size:14px"><strong>${moeda(lim.disponivel)}</strong> de ${moeda(c.limite)}</p></div>
      <div class="limite"><div style="width:${(100 - usado).toFixed(1)}%"></div></div>
    </div>
    <div class="fatura-caixa">
      <div class="linha">
        <button class="icone-botao" data-acao="fatura-mes" data-cartao="${esc(c.nome)}" data-mes="${R.somaMesesAoMes(mes, -1)}" aria-label="Fatura anterior">${ICONE.voltar}</button>
        <div style="display:flex;flex-direction:column;align-items:center;gap:2px">
          <p class="forte">Fatura de ${mesCurto(mes)}</p>
          <span class="tag${est.alerta ? ' alerta' : ''}" style="margin-left:0">${esc(est.t)}</span>
        </div>
        <button class="icone-botao" data-acao="fatura-mes" data-cartao="${esc(c.nome)}" data-mes="${R.somaMesesAoMes(mes, 1)}" aria-label="Próxima fatura">${ICONE.avancar}</button>
      </div>
      <button class="fatura-total num" data-acao="ver-fatura" data-cartao="${esc(c.nome)}" data-mes="${mes}" style="border:0;background:transparent">${moeda(f.total)}</button>
      ${f.pago && f.estado !== 'paga' ? `<p class="lbl" style="text-align:center">${moeda(f.pago)} já pago, falta ${moeda(f.restante)}</p>` : ''}
      ${f.estado === 'fechada' && f.restante > 0 ? `<div style="display:flex;flex-direction:column;gap:4px">
        <button class="botao medio" data-acao="pagar" data-cartao="${esc(c.nome)}" data-mes="${mes}">Pagar fatura</button>
        <p class="lbl" style="text-align:center">sai da ${esc(conta)}, como de costume</p></div>` : ''}
      <div class="botoes"><button class="botao-texto" data-acao="ver-fatura" data-cartao="${esc(c.nome)}" data-mes="${mes}">Ver lançamentos</button>
        <button class="botao-texto" data-acao="ajustar-fatura" data-cartao="${esc(c.nome)}" data-mes="${mes}">Ajustar ao banco</button></div>
    </div>
    <div><p class="lbl forte" style="padding-bottom:2px">Próximas faturas, com tudo o que está previsto</p>
      ${proximas.map(m => {
        const pf = R.faturaDoCartao(ctx, c.nome, m);
        return `<button class="linha" data-acao="ver-fatura" data-cartao="${esc(c.nome)}" data-mes="${m}" style="padding:6px 0;width:100%;border:0;background:transparent"><p class="lbl">${mesCurto(m)}${m === aberta ? ', aberta' : ''}</p><p class="num" style="font-size:14px">${moeda(pf.total)}</p></button>`;
      }).join('')}
    </div>
  </section>`;
}

export function render(app) {
  const ctx = app.ctx;
  const cartoes = ctx.listaCartoes.filter(c => c.ativo && (!app.quemVe || c.dono === app.quemVe));
  return `<div class="tela">
    <header class="cabeca">${tituloComVisao(app, 'Contas e cartões')}</header>
    ${app.linhaSituacao()}
    ${contas(app)}
    ${cartoes.length ? `<h2 style="padding:6px 4px 0">Cartões</h2>${cartoes.map(c => cartao(app, c)).join('')}` : ''}
  </div>`;
}

// Vindo de um aviso de fatura: a tela abre já no cartão do aviso.
export function aoMontar(app, raiz) {
  const nome = app.rolarAteCartao;
  if (!nome) return;
  app.rolarAteCartao = null;
  const alvo = Array.from(raiz.querySelectorAll('section.cartao[aria-label]')).find(s => s.getAttribute('aria-label') === nome);
  if (alvo) window.scrollTo(0, Math.max(0, alvo.getBoundingClientRect().top + window.scrollY - 12));
  else window.scrollTo(0, 0);
}

export const acoes = {
  'ver-conta'(app, alvo) { app.filtros = { conta: alvo.dataset.nome }; app.ir('lancamentos'); },
  transferir(app) { Lancar.novo(app, { tipo: 'transferência' }); },
  'ajustar-saldo'(app) { Acoes.ajustarSaldo(app); },
  'fatura-mes'(app, alvo) { app.faturaMes[alvo.dataset.cartao] = alvo.dataset.mes; app.render(false); },
  'ver-fatura'(app, alvo) { Acoes.itensDaFatura(app, alvo.dataset.cartao, alvo.dataset.mes); },
  pagar(app, alvo) { Acoes.pagarFatura(app, alvo.dataset.cartao, alvo.dataset.mes); },
  'ajustar-fatura'(app, alvo) { Acoes.ajustarFatura(app, alvo.dataset.cartao, alvo.dataset.mes); }
};
