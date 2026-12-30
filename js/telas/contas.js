// Contas e cartões: quanto há hoje, o saldo de cada conta no fim do mês, o VR, os
// limites e as faturas.

import { R, esc, moeda, ICONE, mesCurto, dataCurta } from '../formato.js';
import { seletorVisao, complementoDaConta, emLista } from './comum.js';
import { blocoVR, comerVR } from '../vr.js';
import * as Acoes from '../acoes.js';
import * as Lancar from './lancar.js';

// Conta corrente de cada um. A reserva fica fora daqui: dela, só aparece a
// transferência nos Lançamentos.
function correntesDaTela(app) {
  return app.ctx.listaContas.filter(c => c.ativa && !c.ehVR && !c.ehReserva && (!app.quemVe || c.dono === app.quemVe));
}

function linhaConta(c, hoje, fim) {
  const comp = complementoDaConta(c);
  return `<button class="conta" data-acao="ver-conta" data-nome="${esc(c.nome)}">
    <span class="nome">${esc(c.nome)}${comp ? `<br><span class="lbl">${esc(comp)}</span>` : ''}</span>
    <span class="fim"><span class="num hoje${hoje < 0 ? ' negativo' : ''}">${moeda(hoje)}</span><br><span class="num lbl${fim < 0 ? ' negativo' : ''}">${moeda(fim)} no fim do mês</span></span></button>`;
}

// O Início mostra outro número para o fim do mês quando ainda falta gastar dos
// orçamentos, dos gastos previstos pela média ou guardar. Aqui a tela diz por quê.
function notaDaPrevisao(app, fim) {
  const mes = app.hoje.slice(0, 7), previsto = R.saldoPrevisto(app.ctx, mes, app.quemVe), eu = !!app.quemVe;
  if (previsto === null || previsto === fim) return '';
  const orcamentos = R.saidaDosOrcamentos(app.ctx, mes, app.quemVe), guardar = R.faltaGuardar(app.ctx, mes, app.quemVe) + R.faltaJuntar(app.ctx, mes, app.quemVe), media = R.saidaPelaMedia(app.ctx, mes, app.quemVe);
  const semConta = R.semContaDoMes(app.ctx, mes).reduce((s, it) => s + R.noSaldo(it, app.quemVe), 0);
  const tira = [], partes = [];
  if (orcamentos) tira.push(eu ? 'a sua parte do que falta gastar dos orçamentos' : 'o que falta gastar dos orçamentos');
  if (media) {
    const nomes = R.gastosPelaMedia(app.ctx, mes, app.quemVe).filter(p => p.doSaldo).map(p => p.nome);
    tira.push(eu ? `a sua parte do gasto com ${esc(emLista(nomes))} previsto pela média` : `<span class="sem-quebra">${moeda(media)}</span> de ${esc(emLista(nomes))}, ${nomes.length > 1 ? 'previstos' : 'previsto'} pela média`);
  }
  if (guardar) tira.push(`<span class="sem-quebra">${moeda(guardar)}</span> que ${eu ? 'você ainda vai' : 'vocês ainda vão'} guardar`);
  if (semConta < 0) tira.push(`<span class="sem-quebra">${moeda(-semConta)}</span> dos planos, que ainda não têm conta escolhida`);
  if (tira.length) partes.push('também tira ' + tira.join(' e '));
  if (semConta > 0) partes.push(`soma <span class="sem-quebra">${moeda(semConta)}</span> que deve entrar pelos planos`);
  if (eu && previsto - fim + orcamentos + media + guardar - semConta) partes.push('conta o que um deve ao outro como acertado');
  return `<p class="lbl">O Início mostra <span class="sem-quebra">${moeda(previsto)}</span> porque ${partes.join(' e ')}.</p>`;
}

function contas(app, correntes, vrs) {
  const ctx = app.ctx;
  if (!correntes.length && !vrs.length) return '<section class="cartao" aria-label="Contas"><p class="vazio">Nenhuma conta corrente ou VR. Cadastre em Mais, Contas e cartões.</p></section>';
  let fim = 0;
  const linhas = correntes.map(c => {
    const f = R.saldoFimDoMes(ctx, c.nome);
    fim += f;
    return linhaConta(c, R.saldoDaConta(ctx, c.nome, app.hoje), f);
  }).join('');
  return `${correntes.length ? `<section class="cartao" aria-label="Contas"><div>${linhas}</div>
      ${correntes.length > 1 ? `<div class="linha total-contas"><span>As ${correntes.length} no fim do mês</span><span class="num${fim < 0 ? ' negativo' : ''}">${moeda(fim)}</span></div>` : ''}${notaDaPrevisao(app, fim)}
      <div class="botoes"><button class="botao-borda" data-acao="transferir">Transferir</button><button class="botao-borda" data-acao="ajustar-saldo">Ajustar saldo</button></div></section>` : ''}
    ${blocoVR(app, vrs, c => `data-acao="ver-conta" data-nome="${esc(c.nome)}"`)}
    ${correntes.length ? '' : '<div class="botoes"><button class="botao-borda" data-acao="transferir">Transferir</button><button class="botao-borda" data-acao="ajustar-saldo">Ajustar saldo</button></div>'}`;
}

function estadoTexto(f, hoje) {
  if (f.estado === 'aberta') return { t: 'aberta, fecha ' + R.quando(hoje, f.fechamento), classe: R.difDias(hoje, f.fechamento) <= 3 ? ' alerta' : '' };
  if (f.estado === 'paga') return { t: 'paga', classe: ' verde' };
  if (f.vencida) return { t: 'fechada, venceu em ' + dataCurta(f.vencimento), classe: ' alerta' };
  return { t: 'fechada, vence ' + R.quando(hoje, f.vencimento), classe: ' alerta' };
}

// "dezembro", ou "janeiro de 2027" quando não é deste ano.
function mesDaFatura(app, mes) {
  const nome = R.nomeDoMes(mes);
  return mes.slice(0, 4) === app.hoje.slice(0, 4) ? nome.split(' de ')[0] : nome;
}

function cartao(app, c) {
  const ctx = app.ctx, mes = app.faturaMes[c.nome] || R.faturaEmDestaque(ctx, c.nome);
  const f = R.faturaDoCartao(ctx, c.nome, mes), lim = R.limiteDisponivel(ctx, c.nome), est = estadoTexto(f, app.hoje);
  const livre = c.limite ? Math.min(100, Math.max(0, 100 - lim.usado / c.limite * 100)) : 0;
  const aberta = R.faturaDaData(c, app.hoje), comp = complementoDaConta(c);
  const dados = m => `data-cartao="${esc(c.nome)}" data-mes="${m}"`;
  return `<section class="cartao" aria-label="${esc(c.nome)}">
    <div><h2>${esc(c.nome)}</h2><p class="lbl">${esc(comp ? comp + ', ' : '')}fecha dia ${c.fechamento}, vence dia ${c.vencimento}</p></div>
    <div><p class="linha limite-livre"><span>Limite livre</span><span><strong class="num">${moeda(lim.disponivel)}</strong> de <span class="num">${moeda(c.limite)}</span></span></p>
      <div class="limite"><div style="width:${livre.toFixed(1)}%"></div></div></div>
    <div class="fatura"><div class="fatura-nav">
      <button class="icone-botao" data-acao="fatura-mes" ${dados(R.somaMesesAoMes(mes, -1))} aria-label="Fatura anterior">${ICONE.voltar}</button>
      <div><p class="forte">Fatura de ${esc(mesDaFatura(app, mes))}</p><span class="tag${est.classe}">${esc(est.t)}</span></div>
      <button class="icone-botao" data-acao="fatura-mes" ${dados(R.somaMesesAoMes(mes, 1))} aria-label="Próxima fatura">${ICONE.avancar}</button>
    </div>
    <button class="fatura-total num" data-acao="ver-fatura" ${dados(mes)}>${moeda(f.total)}</button>
    ${f.pago && f.estado !== 'paga' ? `<p class="lbl centro">${moeda(f.pago)} já pago, falta ${moeda(f.restante)}</p>` : ''}
    ${f.estado === 'fechada' && f.restante > 0 ? `<div class="pagar"><button class="botao medio" data-acao="pagar" ${dados(mes)}>Pagar fatura</button>
      <p class="lbl centro">sai da ${esc(c.contaPaga || 'conta de costume')}</p></div>` : ''}
    <div class="dois-textos"><button class="botao-texto" data-acao="ver-fatura" ${dados(mes)}>Ver lançamentos</button><button class="botao-texto" data-acao="ajustar-fatura" ${dados(mes)}>Ajustar ao banco</button></div></div>
    <div class="faturas-seguintes" role="group" aria-label="Próximas faturas, com tudo o que está previsto">${[1, 2, 3].map(k => R.somaMesesAoMes(mes, k)).map(m =>
      `<button data-acao="ver-fatura" ${dados(m)}><span class="lbl">${mesCurto(m)}${m === aberta ? ', aberta' : ''}</span><strong>${moeda(R.faturaDoCartao(ctx, c.nome, m).total)}</strong></button>`).join('')}</div>
  </section>`;
}

export function render(app) {
  const ctx = app.ctx, eu = !!app.quemVe, correntes = correntesDaTela(app);
  const vrs = ctx.listaContas.filter(c => c.ativa && c.ehVR && (!eu || c.dono === app.quemVe));
  const cartoes = ctx.listaCartoes.filter(c => c.ativo && (!eu || c.dono === app.quemVe));
  const hoje = correntes.reduce((s, c) => s + R.saldoDaConta(ctx, c.nome, app.hoje), 0), valor = moeda(hoje);
  return `<div class="tela com-topo"><section class="topo" aria-label="Hoje"><div class="linha"><h1>Contas<span class="oculto"> e cartões</span></h1>${seletorVisao(app, true)}</div>
      <div class="resumo">${correntes.length ? `<p class="rotulo">Hoje ${eu ? 'você tem' : 'vocês têm'} ${correntes.length > 1 ? 'nas contas' : 'na conta'}</p><p class="numero medio${valor.length > 12 ? ' longo' : ''}${hoje < 0 ? ' negativo' : ''}">${valor}</p>`
      : '<p class="rotulo">Sem conta corrente cadastrada</p>'}</div></section>
    <div class="papel">
      ${app.linhaSituacao()}
      ${contas(app, correntes, vrs)}
      ${cartoes.map(c => cartao(app, c)).join('')}
    </div>
  </div>`;
}

// Vindo de um aviso de fatura: a tela abre já no cartão do aviso.
export function aoMontar(app, raiz) {
  comerVR(raiz);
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
