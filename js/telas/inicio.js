// Início: quem deve a quem, saldo das contas e do VR, resumo do mês, o
// mês a mês, categorias e o que falta pagar e receber.

import { R, esc, moeda, ICONE, dataCurta, nomeMes, mesCurto, maiuscula } from '../formato.js';
import { linhaMesVisao, barraVR, classeTabela, notaAntesDoPonto, textoDaMedia, nomeDoOrcamento, barraOrcamento, barraDupla, graficoDoAno } from './comum.js';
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

// Quanto há nas contas correntes e no VR. No mês atual mostra hoje (o mesmo da
// tela Contas) e o saldo previsto para o fim do mês, com a conta da linha do
// tempo: sem o que ainda falta gastar dos orçamentos e, na visão Eu, com o que
// um deve ao outro acertado. Num mês futuro mostra o previsto para o fim dele;
// num passado, o que havia no fim dele. O VR só entra no mês atual, porque não
// acumula.
function linhaSaldo(nome, rotulo, hoje, fim, forte) {
  const peso = forte ? 700 : 500;
  return `<button class="lin" data-acao="ir" data-rota="contas">
    <p class="nome" style="font-weight:${peso}">${esc(nome)}</p><p class="lbl sub">${esc(rotulo)}</p>
    <p class="num direita hoje${hoje < 0 ? ' negativo' : ''}" style="font-weight:${peso}">${moeda(hoje)}</p>
    <p class="num direita fim${fim < 0 ? ' negativo' : ' cinza'}" style="font-weight:${peso}">${moeda(fim)}</p></button>`;
}

// Embaixo do saldo previsto, o que ele conta além do dinheiro das contas.
function notaDaPrevisao(app, mes, contas, previsto) {
  if (previsto === null) return '';
  let soContas = 0;
  contas.forEach(c => { soContas += R.saldoNoFimDoMes(app.ctx, c.nome, mes) || 0; });
  let orcamentos = 0, guardar = 0;
  for (let m = app.hoje.slice(0, 7); m <= mes; m = R.somaMesesAoMes(m, 1)) {
    orcamentos += R.saidaDosOrcamentos(app.ctx, m, app.quemVe);
    guardar += R.faltaGuardar(app.ctx, m, app.quemVe);
  }
  const acerto = app.quemVe ? previsto - soContas + orcamentos + guardar : 0;
  const tira = [], partes = [];
  if (orcamentos) tira.push(app.quemVe ? 'a sua parte do que falta gastar dos orçamentos' : 'o que falta gastar dos orçamentos');
  if (guardar) tira.push(`<span class="sem-quebra">${moeda(guardar)}</span> que ${app.quemVe ? 'você ainda vai' : 'vocês ainda vão'} guardar`);
  if (acerto) partes.push('conta o que um deve ao outro como acertado');
  if (tira.length) partes.push('já tira ' + tira.join(' e '));
  if (!partes.length) return '';
  const quando = mes === app.hoje.slice(0, 7) ? 'O fim do mês ' : 'O previsto ';
  return `<p class="lbl nota-previsao">${quando}${partes.join(' e ')}.</p>`;
}

function cartaoSaldo(app) {
  const ctx = app.ctx, mesHoje = app.hoje.slice(0, 7);
  const minhas = ctx.listaContas.filter(c => c.ativa && (!app.quemVe || c.dono === app.quemVe));
  const correntes = minhas.filter(c => !c.ehVR && !c.ehReserva), vrs = minhas.filter(c => c.ehVR);
  // Uma conta: o nome dela embaixo. Várias: a soma, com o detalhe na tela Contas.
  const detalhe = (n, nome) => (n === 1 ? nome : n + ' contas');
  if (app.mes === mesHoje) {
    if (!correntes.length && !vrs.length) return '';
    let h = '', valores = [];
    if (correntes.length) {
      let hoje = 0, fim = 0;
      correntes.forEach(c => { hoje += R.saldoDaConta(ctx, c.nome, app.hoje); fim += R.saldoFimDoMes(ctx, c.nome); });
      const previsto = R.saldoPrevisto(ctx, mesHoje, app.quemVe);
      if (previsto !== null) fim = previsto;
      h += linhaSaldo('Conta corrente', detalhe(correntes.length, correntes[0].nome), hoje, fim, true);
      h += notaDaPrevisao(app, mesHoje, correntes, previsto);
      valores = [hoje, fim];
    }
    const cab = correntes.length
      ? `<div class="cab"><h2>Saldo</h2><p class="lbl direita">hoje</p><p class="lbl direita">fim do mês</p></div>`
      : `<div class="cab"><h2>Saldo</h2></div>`;
    return `<section class="cartao justo ${classeTabela(valores)}" aria-label="Saldo">${cab}${h}
      ${vrs.map(c => barraVR(app, c, 'data-acao="ir" data-rota="contas"')).join('')}</section>`;
  }
  let n = 0, nome = '';
  correntes.forEach(c => {
    if (R.saldoNoFimDoMes(ctx, c.nome, app.mes) === null) return;
    n++; nome = c.nome;
  });
  if (!n) return '';
  const futuro = app.mes > mesHoje;
  // No futuro, a mesma conta da linha do tempo; no passado, o que as contas tinham.
  const total = R.saldoPrevisto(ctx, app.mes, app.quemVe);
  return `<section class="cartao" aria-label="Saldo">
    <div class="linha"><h2>Saldo</h2><p class="lbl">${futuro ? 'previsto para o fim de ' : 'no fim de '}${esc(mesCurto(app.mes))}</p></div>
    <button class="linha" data-acao="ir" data-rota="contas" style="border:0;background:transparent;padding:0;text-align:left;width:100%">
      <div><p style="font-weight:700">Conta corrente</p><p class="lbl">${esc(detalhe(n, nome))}</p></div>
      <p class="num forte${total < 0 ? ' negativo' : ''}">${moeda(total)}</p></button>
    ${futuro ? notaDaPrevisao(app, app.mes, correntes, total) : ''}
  </section>`;
}

// Quanto das receitas do mês os gastos (efetivado mais previsto) já ocupam.
// A partir de 90% está perto: sobra pouco. Acima de 100% passou.
const PERTO_DAS_RECEITAS = 0.9;

function usoDasReceitas(r) {
  const ef = Math.max(0, r.gastos.efetivado), pr = Math.max(0, r.gastos.previsto);
  const gastos = ef + pr, receitas = Math.max(0, r.receitas.total);
  if (!receitas) return { ef, pr, gastos, receitas, nivel: 'sem', pct: null };
  const fracao = gastos / receitas;
  const nivel = gastos > receitas ? 'passou' : fracao >= PERTO_DAS_RECEITAS ? 'perto' : 'ok';
  // Arredonda para baixo até 100% e para cima depois: nunca mostra 90% sem o
  // aviso, nem 100% quando já passou.
  const pct = nivel === 'passou' ? Math.ceil(fracao * 100) : Math.floor(fracao * 100);
  return { ef, pr, gastos, receitas, nivel, pct };
}

// Aviso de orçamento: "Alimentação dos dois chegou a 84% do orçamento" ou
// "Seu orçamento de Lazer estourou", com o gasto e o limite.
function textoAvisoOrcamento(app, s) {
  const valores = `<span class="num">${moeda(s.total)}</span> de <span class="num">${moeda(s.limite)}</span>`;
  const cat = esc(s.categoria);
  if (s.dono === 'Casal') {
    return s.nivel === 'passou' ? `<strong>${cat} dos dois</strong> estourou o orçamento: ${valores}`
      : `<strong>${cat} dos dois</strong> chegou a ${s.pct}% do orçamento: ${valores}`;
  }
  return s.nivel === 'passou' ? `<strong>Seu orçamento de ${cat}</strong> estourou: ${valores}`
    : `<strong>Seu orçamento de ${cat}</strong> chegou a ${s.pct}%: ${valores}`;
}

// Num mês que já passou, o único aviso é o da fatura que venceu nele sem pagamento.
function avisosDoPassado(app) {
  const lista = faturasDaTela(app).filter(f => f.vencida);
  if (!lista.length) return '';
  return `<section class="avisos" aria-label="Avisos">${lista.map(f => `<button class="aviso" data-acao="ver-cartao" data-cartao="${esc(f.cartao.nome)}" data-mes="${esc(f.mes)}">${ICONE.alerta}<span><strong>Fatura ${esc(f.cartao.nome)}</strong> venceu em ${dataCurta(f.vencimento)} e não foi paga: <span class="num">${moeda(f.restante)}</span></span></button>`).join('')}</section>`;
}

// Faturas a pagar no mês da tela, na visão da tela.
function faturasDaTela(app) {
  return R.faturasAPagar(app.ctx, app.mes).filter(f => !app.quemVe || f.cartao.dono === app.quemVe);
}

function avisos(app, r) {
  const mesHoje = app.hoje.slice(0, 7);
  if (app.mes < mesHoje) return avisosDoPassado(app);
  if (app.mes !== mesHoje) return '';
  const lista = R.avisos(app.ctx, app.quemVe);
  // Orçamento avisa por celular: os dos dois e os de quem está com ele, nas duas visões.
  const orcamentos = R.avisosDeOrcamento(app.ctx, app.mes, app.pessoa);
  const u = usoDasReceitas(r), mes = esc(nomeMes(app.mes).split(' ')[0].toLowerCase());
  const doMes = u.nivel === 'passou'
    ? `<div class="aviso">${ICONE.alerta}<span><strong>Gastos de ${mes}</strong> passam das receitas em <span class="num">${moeda(u.gastos - u.receitas)}</span></span></div>`
    : u.nivel === 'perto'
    ? `<div class="aviso">${ICONE.alerta}<span><strong>Gastos de ${mes}</strong> já chegam a ${u.pct}% das receitas, sobram <span class="num">${moeda(u.receitas - u.gastos)}</span></span></div>`
    : '';
  // O primeiro mês da previsão que termina negativo, na visão da tela.
  const lt = R.linhaDoTempo(app.ctx, app.quemVe);
  const negativo = lt && lt.negativo
    ? `<button class="aviso" data-acao="ir" data-rota="linha-do-tempo">${ICONE.alerta}<span><strong>${esc(maiuscula(R.nomeDoMes(lt.negativo.mes)))}</strong> termina com saldo previsto negativo: <span class="num">${moeda(lt.negativo.saldo)}</span></span></button>` : '';
  if (!lista.length && !doMes && !orcamentos.length && !negativo) return '';
  const deOrcamento = orcamentos.map(s => `<button class="aviso" data-acao="categoria" data-nome="${esc(s.categoria)}">${ICONE.alerta}<span>${textoAvisoOrcamento(app, s)}</span></button>`).join('');
  return `<section class="avisos" aria-label="Avisos">${doMes}${lista.map(a => {
    // Aviso de fatura leva até o cartão dele, já na fatura do aviso.
    const alvo = a.item ? `data-acao="abrir-item" data-codigo="${esc(a.item.codigo)}"`
      : a.cartao ? `data-acao="ver-cartao" data-cartao="${esc(a.cartao)}" data-mes="${esc(a.mes)}"` : `data-acao="ir" data-rota="contas"`;
    return `<button class="aviso" ${alvo}>${ICONE.alerta}<span><strong>${esc(a.destaque)}</strong> ${esc(a.texto)}: <span class="num">${moeda(a.valor)}</span></span></button>`;
  }).join('')}${deOrcamento}${negativo}</section>`;
}

// Embaixo das receitas: quanto ainda é previsto e quanto é crédito do VR.
function notaReceitas(r) {
  const partes = [];
  if (r.receitas.previsto) partes.push(moeda(r.receitas.previsto) + ' ainda previsto');
  if (r.creditosVR.total) partes.push('inclui ' + moeda(r.creditosVR.total) + ' de VR');
  return partes.length ? `<p class="lbl" style="margin-top:-8px">${partes.join(', ')}</p>` : '';
}

// Gastos contra as receitas do mês. O cheio já saiu, o claro está previsto e o
// cinza é a parte das receitas que ainda não tem gasto previsto. Quando os gastos
// passam das receitas, o que passa fica vermelho, depois de um traço onde elas acabam.
function barraDoMes(r) {
  const { ef, pr, gastos, receitas, nivel } = usoDasReceitas(r);
  const escala = Math.max(gastos, receitas, 1);
  const pct = v => (v / escala * 100).toFixed(2) + '%';
  const passa = receitas && gastos > receitas ? gastos - receitas : 0;
  const rotulo = 'Gastos: ' + moeda(ef) + ' efetivado e ' + moeda(pr) + ' previsto' + (receitas ? ', de ' + moeda(receitas) + ' de receitas' : '');
  const terceira = !receitas ? '<p>sem receitas<br>neste mês</p>'
    : passa ? `<p class="passa-texto"><span class="ponto passa"></span>a mais<br><span class="num">${moeda(passa)}</span></p>`
    : `<p class="${nivel === 'perto' ? 'perto-texto' : ''}"><span class="ponto livre"></span>livre<br><span class="num">${moeda(receitas - gastos)}</span></p>`;
  return `<span class="barra-mes" role="img" aria-label="${esc(rotulo)}">
      <span class="ef" style="width:${pct(ef)}"></span><span class="pr" style="width:${pct(pr)}"></span>
      ${passa ? `<span class="passa" style="left:${pct(receitas)}"></span><span class="marca" style="left:${pct(receitas)}"></span>` : ''}
    </span>
    <div class="legenda-mes">
      <p><span class="ponto ef"></span>efetivado<br><span class="num">${moeda(ef)}</span></p>
      <p><span class="ponto pr"></span>previsto<br><span class="num">${moeda(pr)}</span></p>
      ${terceira}
    </div>`;
}

function pctDasReceitas(r) {
  const u = usoDasReceitas(r);
  return u.pct === null ? '' : ` <span class="pct-receitas ${u.nivel}">${u.pct}% das receitas</span>`;
}

function resumo(app, r) {
  return `<section class="cartao" aria-label="Resumo do mês">
    <h2>Resumo do mês</h2>
    <div class="linha"><p>Receitas</p><p class="num forte">${moeda(r.receitas.total)}</p></div>
    ${notaReceitas(r)}
    <div style="display:flex;flex-direction:column;gap:8px">
      <div class="linha"><p>Gastos${pctDasReceitas(r)}</p><p class="num forte">${moeda(r.gastos.total)}</p></div>
      ${barraDoMes(r)}
    </div>
  </section>`;
}

// Mês a mês, logo depois do Resumo e só no mês atual: as barras do saldo, do
// ponto de partida até o último gasto lançado, e o mês mais apertado da
// previsão. Tocar abre a linha do tempo.
function mesAMes(app) {
  if (app.mes !== app.hoje.slice(0, 7)) return '';
  const lt = R.linhaDoTempo(app.ctx, app.quemVe);
  if (!lt) return '';
  const a = lt.apertado;
  const plan = lt.planejados === 1 ? ', contando 1 planejado ligado' : lt.planejados > 1 ? ', contando ' + lt.planejados + ' planejados ligados' : '';
  return `<button class="cartao quadro-ano" data-acao="ir" data-rota="linha-do-tempo" aria-label="Mês a mês, abrir a linha do tempo">
    <span class="linha"><h2>Mês a mês</h2><span class="seta">${ICONE.avancar}</span></span>
    ${graficoDoAno(lt, { alto: 72 })}
    <span class="quadro-ano-texto">Mês mais apertado: <strong>${esc(R.nomeDoMes(a.mes))}, <span class="num sem-quebra${a.saldo < 0 ? ' negativo' : ''}">${moeda(a.saldo)}</span></strong>${esc(plan)}</span>
  </button>`;
}

// Legenda das barras: só o que aparece nelas neste mês (num mês passado, sem
// nada previsto, fica só o efetivado; num futuro, só o previsto).
function legendaCategorias(r) {
  const partes = [];
  if (r.categorias.some(c => c.efetivado > 0)) partes.push('<span><span class="ponto ef"></span>efetivado</span>');
  if (r.categorias.some(c => c.previsto > 0)) partes.push('<span><span class="ponto pr"></span>previsto</span>');
  return partes.length ? `<p class="legenda-cat">${partes.join('')}</p>` : '';
}

// Faixa do orçamento embaixo da categoria: "orçamento dos dois: R$ 1.680,00 de
// R$ 2.000,00, 84%". Amarela a partir de 80%, vermelha quando passa.
function faixaOrcamento(app, s) {
  return `<span class="orc-caixa ${s.nivel}">
    <span class="orc-topo"><span>${esc(nomeDoOrcamento(app, s.dono))}, <strong>${s.pct}%</strong></span><span class="num"><strong>${moeda(s.total)}</strong> de ${moeda(s.limite)}</span></span>
    ${barraOrcamento(s)}</span>`;
}

function categorias(app, r) {
  const ctx = app.ctx;
  // Na visão Casal, os orçamentos dos dois; na visão Eu, os dos dois e os seus.
  const porCategoria = {};
  R.orcamentosDoMes(ctx, app.mes).filter(s => s.dono === 'Casal' || (app.quemVe && s.dono === app.quemVe))
    .forEach(s => { (porCategoria[s.categoria] = porCategoria[s.categoria] || []).push(s); });
  // Categoria com orçamento aparece mesmo sem gasto no mês, com a faixa zerada
  // (menos a arquivada, que só aparece se teve gasto).
  const lista = r.categorias.slice();
  Object.keys(porCategoria).forEach(nome => {
    const cat = ctx.categorias[nome];
    if (cat && cat.ativa && !lista.some(c => c.nome === nome)) lista.push({ nome, efetivado: 0, previsto: 0, total: 0 });
  });
  if (!lista.length) return `<section class="cartao"><h2>Gastos por categoria</h2><p class="vazio">Nenhum gasto neste mês ainda.</p></section>`;
  const maximo = Math.max(1, ...lista.map(c => c.total));
  const medias = R.mediasDoMes(ctx, app.mes, app.visaoRegras);
  return `<section class="cartao" aria-label="Gastos por categoria">
    <div style="display:flex;flex-direction:column;gap:4px">
      <div class="linha"><h2>Gastos por categoria</h2><p class="lbl dica-larga">toque para ver por nome</p></div>
      ${legendaCategorias(r)}
    </div>
    <div style="display:flex;flex-direction:column;gap:2px">${lista.map(c => `
      <button class="cat-bloco" data-acao="categoria" data-nome="${esc(c.nome)}">
        <span class="cat"><span>${esc(c.nome)}</span>${barraDupla(c.efetivado, c.previsto, maximo)}<span class="num" style="text-align:right">${moeda(c.total)}</span></span>
        ${medias ? `<span class="cat-media">${esc(textoDaMedia(c.total, medias[c.nome] || 0))}</span>` : ''}
        ${(porCategoria[c.nome] || []).map(s => faixaOrcamento(app, s)).join('')}
      </button>`).join('')}
    </div></section>`;
}

function falta(app) {
  const lista = R.faltaPagarReceber(app.ctx, app.mes).filter(it => !app.quemVe || it._dono === app.quemVe);
  const itens = lista.map(it => {
    const atrasado = it.data < app.hoje;
    const quando = it.planejado ? 'planejado para ' + dataCurta(it.data)
      : (it.tipo === 'receita' ? (atrasado ? 'era para ' : 'recebe ') : (atrasado ? 'venceu ' : 'vence ')) + dataCurta(it.data);
    // O valor é o que sai ou entra na conta, igual ao aviso e à confirmação. Na
    // visão individual, a parte da pessoa vai embaixo quando é diferente.
    const parte = app.quemVe && (it.tipo === 'despesa' || it.tipo === 'receita') ? (app.quemVe === 'Eduardo' ? it._e : it._g) : null;
    // O valor da parte não se parte em duas linhas.
    const suaParte = parte !== null && parte !== it._c ? `, sua parte <span class="sem-quebra">${moeda(parte)}</span>` : '';
    const tag = atrasado ? '<span class="tag alerta">atrasado</span>' : (it.tipo === 'receita' ? '<span class="tag verde">a receber</span>' : '');
    // A conta vai numa linha própria: diz de quem é cada um quando o nome se repete (dois salários, dois VR).
    const html = `<div class="falta"><button class="meio" data-acao="abrir-item" data-codigo="${esc(it.codigo)}" style="border:0;background:transparent;text-align:left;padding:0">
        <p style="font-weight:500">${esc(it.nome)}</p>
        <p class="lbl">${esc(quando)}${tag}</p>
        <p class="lbl">${esc(it.conta + (it.inteiro ? ', em ' + it.parcelas + 'x' : '') + (it.estimado ? ', estimado' : ''))}${suaParte}</p></button>
      <p class="num forte">${moeda(it._c)}</p>
      <button class="botao-borda pilula" data-acao="confirmar" data-codigo="${esc(it.codigo)}">Confirmar</button></div>`;
    return { data: it.data, html };
  });
  // A fatura entra na lista pelo dia em que vence. Só a fechada tem o Pagar.
  const faturas = faturasDaTela(app).map(f => ({ data: f.vencimento, html: linhaDaFatura(app, f) }));
  const linhas = itens.concat(faturas).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)).map(x => x.html).join('');
  return `<section class="cartao" aria-label="Falta pagar e receber"><h2>Falta pagar e receber</h2>
    ${linhas ? `<div style="display:flex;flex-direction:column;gap:14px">${linhas}</div>` : '<p class="vazio">Nada esperando confirmação nem pagamento neste mês.</p>'}</section>`;
}

function linhaDaFatura(app, f) {
  const c = f.cartao, dados = `data-cartao="${esc(c.nome)}" data-mes="${esc(f.mes)}"`;
  const quando = f.vencida ? 'venceu ' + dataCurta(f.vencimento) + '<span class="tag alerta">não paga</span>'
    : f.estado === 'aberta' ? `vence ${dataCurta(f.vencimento)}<span class="tag">aberta, fecha ${dataCurta(f.fechamento)}</span>` : 'vence ' + dataCurta(f.vencimento);
  return `<div class="falta"><button class="meio" data-acao="ver-fatura" ${dados} style="border:0;background:transparent;text-align:left;padding:0">
      <p style="font-weight:500">Fatura ${esc(c.nome)}</p>
      <p class="lbl">${quando}</p>
      <p class="lbl">${c.contaPaga ? 'sai da ' + esc(c.contaPaga) : 'cartão'}${f.pago ? `, <span class="sem-quebra">${moeda(f.pago)} já pago</span>` : ''}</p></button>
    <p class="num forte">${moeda(f.restante)}</p>
    ${f.estado === 'fechada' ? `<button class="botao-borda pilula" data-acao="pagar-fatura" ${dados}>Pagar</button>` : ''}</div>`;
}

export function render(app) {
  const r = R.resumoDoMes(app.ctx, app.mes, app.visaoRegras);
  const semCadastro = !app.ctx.listaContas.length && !app.ctx.listaCartoes.length;
  return `<div class="tela">
    <header class="cabeca">${cartaoDivida(app)}${linhaMesVisao(app)}</header>
    ${app.linhaSituacao()}
    ${semCadastro ? `<button class="faixa-erro" data-acao="ir" data-rota="ponto" style="background:var(--verde-claro);color:var(--verde-escuro)"><span><strong>Falta o ponto de partida.</strong> Cadastre contas, cartões e saldos para começar.</span><span>Abrir</span></button>` : ''}
    ${faixaProblemas(app)}
    ${notaAntesDoPonto(app)}
    ${cartaoSaldo(app)}
    ${avisos(app, r)}
    ${resumo(app, r)}
    ${mesAMes(app)}
    ${categorias(app, r)}
    ${falta(app)}
  </div>`;
}

export const acoes = {
  // Tocar numa categoria, ou num aviso de orçamento, abre a tela dela.
  categoria(app, alvo) { app.ir('categoria/' + encodeURIComponent(alvo.dataset.nome)); },
  confirmar(app, alvo) {
    const it = Acoes.itemPorCodigo(app, alvo.dataset.codigo);
    if (it) Acoes.confirmar(app, it);
  },
  'ver-fatura'(app, alvo) { Acoes.itensDaFatura(app, alvo.dataset.cartao, alvo.dataset.mes); },
  'pagar-fatura'(app, alvo) { Acoes.pagarFatura(app, alvo.dataset.cartao, alvo.dataset.mes); },
  // Aviso de fatura: abre Contas no cartão do aviso, mostrando a fatura dele.
  'ver-cartao'(app, alvo) {
    app.faturaMes[alvo.dataset.cartao] = alvo.dataset.mes;
    app.rolarAteCartao = alvo.dataset.cartao;
    app.ir('contas', { manterRolagem: true });
  }
};
