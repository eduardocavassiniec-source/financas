// Início: quem deve a quem, saldo das contas e do VR, resumo do mês,
// categorias e o que falta pagar e receber.

import { R, esc, moeda, ICONE, dataCurta, nomeMes, mesCurto } from '../formato.js';
import { seletorVisao, navegacaoMes, barraVR } from './comum.js';
import * as Acoes from '../acoes.js';

export function textoDivida(app, total) {
  if (!total) return { rotulo: 'Ninguém deve nada a ninguém', valor: 0 };
  const geoDeve = total > 0;
  if (app.pessoa === 'Eduardo') return { rotulo: geoDeve ? 'A Geovana deve a você' : 'Você deve à Geovana', valor: Math.abs(total) };
  return { rotulo: geoDeve ? 'Você deve ao Eduardo' : 'O Eduardo deve a você', valor: Math.abs(total) };
}

function cartaoDivida(app) {
  const d = R.divida(app.ctx);
  const t = textoDivida(app, d.total);
  return `<section class="divida" aria-label="Quem deve a quem">
    <div><p class="rotulo">${esc(t.rotulo)}</p><p class="valor num">${moeda(t.valor)}</p></div>
    <button class="botao-claro" data-acao="ir" data-rota="divida">${d.total ? 'Acertar' : 'Ver'}</button>
  </section>`;
}

function faixaProblemas(app) {
  const n = app.ctx.problemas.length;
  if (!n) return '';
  return `<button class="faixa-erro" data-acao="ir" data-rota="problemas"><span><strong>${n === 1 ? '1 linha da planilha' : n + ' linhas da planilha'} com problema</strong>, fora das contas até a correção.</span><span>Ver</span></button>`;
}

// Quanto há nas contas correntes e no VR. No mês atual mostra hoje e o fim do
// mês, com os mesmos números da tela Contas. Num mês futuro mostra o previsto
// para o fim dele; num passado, o que havia no fim dele. O VR só entra no mês
// atual, porque não acumula.
function linhaSaldo(nome, rotulo, hoje, fim, forte) {
  const peso = forte ? 700 : 500;
  return `<button class="lin" data-acao="ir" data-rota="contas">
    <div><p style="font-weight:${peso}">${esc(nome)}</p><p class="lbl">${esc(rotulo)}</p></div>
    <p class="num direita" style="font-weight:${peso}">${moeda(hoje)}</p>
    <p class="num direita" style="font-weight:${peso};color:var(--texto-2)">${moeda(fim)}</p></button>`;
}

function cartaoSaldo(app) {
  const ctx = app.ctx, mesHoje = app.hoje.slice(0, 7);
  const minhas = ctx.listaContas.filter(c => c.ativa && (!app.quemVe || c.dono === app.quemVe));
  const correntes = minhas.filter(c => !c.ehVR), vrs = minhas.filter(c => c.ehVR);
  // Uma conta: o nome dela embaixo. Várias: a soma, com o detalhe na tela Contas.
  const detalhe = (n, nome) => (n === 1 ? nome : 'soma de ' + n + ' contas');
  if (app.mes === mesHoje) {
    if (!minhas.length) return '';
    let h = '';
    if (correntes.length) {
      let hoje = 0, fim = 0;
      correntes.forEach(c => { hoje += R.saldoDaConta(ctx, c.nome, app.hoje); fim += R.saldoFimDoMes(ctx, c.nome); });
      h += linhaSaldo('Conta corrente', detalhe(correntes.length, correntes[0].nome), hoje, fim, true);
    }
    const cab = correntes.length
      ? `<div class="cab"><h2>Saldo</h2><p class="lbl direita">hoje</p><p class="lbl direita">fim do mês</p></div>`
      : `<div class="cab"><h2>Saldo</h2></div>`;
    return `<section class="cartao justo tabela-contas" aria-label="Saldo">${cab}${h}
      ${vrs.map(c => barraVR(app, c, 'data-acao="ir" data-rota="contas"')).join('')}</section>`;
  }
  let total = 0, n = 0, nome = '';
  correntes.forEach(c => {
    const v = R.saldoNoFimDoMes(ctx, c.nome, app.mes);
    if (v === null) return;
    total += v; n++; nome = c.nome;
  });
  if (!n) return '';
  const futuro = app.mes > mesHoje;
  return `<section class="cartao" aria-label="Saldo">
    <div class="linha"><h2>Saldo</h2><p class="lbl">${futuro ? 'previsto para o fim de ' : 'no fim de '}${esc(mesCurto(app.mes))}</p></div>
    <button class="linha" data-acao="ir" data-rota="contas" style="border:0;background:transparent;padding:0;text-align:left;width:100%">
      <div><p style="font-weight:700">Conta corrente</p><p class="lbl">${esc(detalhe(n, nome))}</p></div>
      <p class="num forte${total < 0 ? ' negativo' : ''}">${moeda(total)}</p></button>
  </section>`;
}

function avisos(app) {
  const lista = R.avisos(app.ctx, app.quemVe);
  if (!lista.length) return '';
  return `<section class="avisos" aria-label="Avisos">${lista.map(a => {
    const alvo = a.item ? `data-acao="abrir-item" data-codigo="${esc(a.item.codigo)}"` : `data-acao="ir" data-rota="contas"`;
    return `<button class="aviso" ${alvo}>${ICONE.alerta}<span><strong>${esc(a.destaque)}</strong> ${esc(a.texto)}: <span class="num">${moeda(a.valor)}</span></span></button>`;
  }).join('')}</section>`;
}

function barra(ef, pr, maximo) {
  const total = Math.max(maximo, 1);
  const pe = Math.max(0, ef) / total * 100, pp = Math.max(0, pr) / total * 100;
  return `<span class="barra-dupla"><span class="ef" style="width:${pe.toFixed(1)}%"></span><span class="pr" style="width:${pp.toFixed(1)}%"></span></span>`;
}

// Embaixo das receitas: quanto ainda é previsto e quanto é crédito do VR.
function notaReceitas(r) {
  const partes = [];
  if (r.receitas.previsto) partes.push(moeda(r.receitas.previsto) + ' ainda previsto');
  if (r.creditosVR.total) partes.push('inclui ' + moeda(r.creditosVR.total) + ' de VR');
  return partes.length ? `<p class="lbl" style="margin-top:-8px">${partes.join(', ')}</p>` : '';
}

function resumo(app, r) {
  const g = r.gastos;
  return `<section class="cartao" aria-label="Resumo do mês">
    <h2>Resumo do mês</h2>
    <div class="linha"><p>Receitas</p><p class="num forte">${moeda(r.receitas.total)}</p></div>
    ${notaReceitas(r)}
    <div style="display:flex;flex-direction:column;gap:6px">
      <div class="linha"><p>Gastos</p><p class="num forte">${moeda(g.total)}</p></div>
      ${barra(g.efetivado, g.previsto, g.total)}
      <div class="linha"><p class="lbl">efetivado ${moeda(g.efetivado)}</p><p class="lbl">previsto ${moeda(g.previsto)}</p></div>
    </div>
  </section>`;
}

function categorias(app, r) {
  if (!r.categorias.length) return `<section class="cartao"><h2>Gastos por categoria</h2><p class="vazio">Nenhum gasto neste mês ainda.</p></section>`;
  const maximo = r.categorias[0].total;
  return `<section class="cartao" aria-label="Gastos por categoria">
    <div class="linha"><h2>Gastos por categoria</h2><p class="lbl">toque para ver por nome</p></div>
    <div style="display:flex;flex-direction:column;gap:2px">${r.categorias.map(c => `
      <button class="cat" data-acao="categoria" data-nome="${esc(c.nome)}"><span>${esc(c.nome)}</span>${barra(c.efetivado, c.previsto, maximo)}<span class="num" style="text-align:right">${moeda(c.total)}</span></button>`).join('')}
    </div></section>`;
}

function falta(app) {
  const lista = R.faltaPagarReceber(app.ctx, app.mes).filter(it => !app.quemVe || it._dono === app.quemVe);
  const linhas = lista.map(it => {
    const atrasado = it.data < app.hoje;
    const quando = (it.tipo === 'receita' ? (atrasado ? 'era para ' : 'recebe ') : (atrasado ? 'venceu ' : 'vence ')) + dataCurta(it.data) + (it.estimado ? ', estimado' : '');
    return `<div class="falta"><button class="meio" data-acao="abrir-item" data-codigo="${esc(it.codigo)}" style="border:0;background:transparent;text-align:left;padding:0">
        <p style="font-weight:500">${esc(it.nome)}${atrasado ? '<span class="tag alerta">atrasado</span>' : ''}${it.tipo === 'receita' ? '<span class="tag verde">a receber</span>' : ''}</p>
        <p class="lbl">${esc(quando)}</p></button>
      <p class="num forte">${moeda(app.quemVe ? (app.quemVe === 'Eduardo' ? it._e : it._g) : it._c)}</p>
      <button class="botao-borda pilula" data-acao="confirmar" data-codigo="${esc(it.codigo)}">Confirmar</button></div>`;
  }).join('');
  return `<section class="cartao" aria-label="Falta pagar e receber"><h2>Falta pagar e receber</h2>
    ${linhas ? `<div style="display:flex;flex-direction:column;gap:14px">${linhas}</div>` : '<p class="vazio">Nada esperando confirmação neste mês.</p>'}</section>`;
}

export function render(app) {
  const r = R.resumoDoMes(app.ctx, app.mes, app.visaoRegras);
  const semCadastro = !app.ctx.listaContas.length && !app.ctx.listaCartoes.length;
  return `<div class="tela">
    <header class="cabeca">${cartaoDivida(app)}${seletorVisao(app)}${navegacaoMes(app)}</header>
    ${app.linhaSituacao()}
    ${semCadastro ? `<button class="faixa-erro" data-acao="ir" data-rota="ponto" style="background:var(--verde-claro);color:var(--verde-escuro)"><span><strong>Falta o ponto de partida.</strong> Cadastre contas, cartões e saldos para começar.</span><span>Abrir</span></button>` : ''}
    ${faixaProblemas(app)}
    ${cartaoSaldo(app)}
    ${avisos(app)}
    ${resumo(app, r)}
    ${categorias(app, r)}
    ${falta(app)}
  </div>`;
}

export const acoes = {
  categoria(app, alvo) {
    const r = R.resumoDoMes(app.ctx, app.mes, app.visaoRegras);
    const c = r.categorias.find(x => x.nome === alvo.dataset.nome);
    if (!c) return;
    app.abrirFolha({
      html: `<div><h2>${esc(c.nome)}</h2><p class="lbl">${esc(nomeMes(app.mes))}, ${app.quemVe ? 'a sua parte' : 'visão do casal'}</p></div>
        <div>${c.nomes.map(n => `<button class="opcao" data-acao="nome" data-nome="${esc(n.nome)}">
          <span>${esc(n.nome)}<br><span class="lbl">${n.itens.length === 1 ? '1 lançamento' : n.itens.length + ' lançamentos'}${n.previsto ? ', ' + moeda(n.previsto) + ' previsto' : ''}</span></span>
          <span class="num forte">${moeda(n.total)}</span></button>`).join('')}</div>
        <div class="linha"><span class="forte">Total</span><span class="num forte">${moeda(c.total)}</span></div>`,
      acoes: {
        nome: el => {
          app.fecharFolha();
          app.filtros = { categoria: c.nome, nome: el.dataset.nome };
          app.ir('lancamentos');
        }
      }
    });
  },
  confirmar(app, alvo) {
    const it = Acoes.itemPorCodigo(app, alvo.dataset.codigo);
    if (it) Acoes.confirmar(app, it);
  }
};
