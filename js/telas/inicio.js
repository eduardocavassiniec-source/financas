// Início: no alto, com quanto o mês fecha e o saldo de cada mês. Embaixo, quem deve a
// quem, os avisos, o que falta pagar e receber, os gastos por categoria, o que entrou e
// saiu e o VR.

import { R, esc, moeda, ICONE, dataBR, dataCurta, maiuscula } from '../formato.js';
import { linhaMesVisao, notaAntesDoPonto, barraDupla, comArtigo, naoVem, textoNaoVem } from './comum.js';
import { mesAMes, deslizar } from '../meses.js';
import { blocoVR, comerVR } from '../vr.js';
import { vezDoItem } from '../repeticao.js';
import * as Acoes from '../acoes.js';
import * as Avisos from '../avisos.js';
import * as Conferencia from '../conferencia.js';
import * as Dados from '../dados.js';
import * as DoMes from './recorrentes-do-mes.js';

const soNome = mes => R.nomeDoMes(mes).split(' de ')[0];

/* --------------------------------------------------- com quanto o mês fecha */

// Quanto vocês devem fechar o mês (ou fecharam), com a conta da linha do tempo:
// no mês atual e nos próximos, já sem o que falta gastar dos orçamentos e do previsto
// pela média, e sem o que falta guardar.
// Embaixo, só no mês atual, o que há hoje nas contas; nos outros, a diferença
// para o mês anterior. O VR não entra, porque não acumula.
function saldoDoMes(app) {
  const ctx = app.ctx, mesHoje = app.hoje.slice(0, 7), eu = !!app.quemVe, passado = app.mes < mesHoje;
  const correntes = ctx.listaContas.filter(c => c.ativa && !c.ehVR && !c.ehReserva && (!eu || c.dono === app.quemVe));
  const total = R.saldoPrevisto(ctx, app.mes, app.quemVe);
  if (total === null) {
    return `<div class="resumo"><p class="rotulo">${correntes.length ? esc(maiuscula(soNome(app.mes))) + ' foi antes do app' : 'Sem conta corrente cadastrada'}</p>
      <p class="sub">${correntes.length ? 'O saldo aparece a partir do ponto de partida' : 'Cadastre em Mais, Contas e cartões'}</p></div>`;
  }
  const rotulo = (eu ? (passado ? 'Você fechou ' : 'Você deve fechar ') : (passado ? 'Vocês fecharam ' : 'Vocês devem fechar ')) + soNome(app.mes) + ' com';
  let sub;
  if (app.mes === mesHoje) {
    const hoje = correntes.reduce((s, c) => s + R.saldoDaConta(ctx, c.nome, app.hoje), 0);
    sub = 'Hoje há ' + moeda(hoje) + (eu ? (correntes.length > 1 ? ' nas suas contas' : ' na sua conta') : correntes.length > 1 ? ' nas contas' : ' na conta');
  } else {
    const anterior = R.somaMesesAoMes(app.mes, -1), antes = R.saldoPrevisto(ctx, anterior, app.quemVe), dif = total - antes;
    sub = antes === null ? 'Foi o primeiro mês no app' : !dif ? 'O mesmo que em ' + soNome(anterior) : moeda(Math.abs(dif)) + (dif < 0 ? ' a menos' : ' a mais') + ' que em ' + soNome(anterior);
  }
  const valor = moeda(total);
  return `<div class="resumo"><p class="rotulo">${esc(rotulo)}</p><p class="numero${valor.length > 12 ? ' longo' : ''}${total < 0 ? ' negativo' : ''}">${valor}</p><p class="sub">${esc(sub)}</p></div>`;
}

/* -------------------------------------------------------- quem deve a quem */

export function textoDivida(app, total) {
  if (!total) return { rotulo: 'Ninguém deve nada a ninguém', valor: 0 };
  const geoDeve = total > 0;
  if (app.pessoa === 'Eduardo') return { rotulo: geoDeve ? 'A Geovana deve a você' : 'Você deve à Geovana', valor: Math.abs(total) };
  return { rotulo: geoDeve ? 'Você deve ao Eduardo' : 'O Eduardo deve a você', valor: Math.abs(total) };
}

function quemDeve(app) {
  const d = R.divida(app.ctx), t = textoDivida(app, d.total);
  return `<section class="divida" aria-label="Quem deve a quem">
    <div class="meio"><p class="rotulo">${esc(t.rotulo)}</p><p class="valor num">${moeda(t.valor)}</p></div>
    <button class="botao-borda pilula" data-acao="ir" data-rota="divida">${d.total ? 'Acertar' : 'Ver'}</button>
  </section>`;
}

/* ---------------------------------------------------- o acerto que chegou */

// Quem recebeu um Acerto lançado pelo outro vê este aviso, toca em "Recebi" e o
// outro fica sabendo. O Acerto já conta desde que foi lançado: o toque só escreve
// na observação dele quem confirmou e em que dia, sem mexer em valor nem em saldo.
const CONFIRMOU = /(?:Eduardo|Geovana) confirmou em (\d\d\/\d\d)\/\d{4}/;
const DIAS_DO_AVISO = 15;
// De que é o dinheiro: o nome que a pessoa deu ao acerto ou, no que nasceu junto de
// um "Recebi de volta", o gasto que está na observação ("parte da Geovana em Mercado").
const PARTE_EM = /^parte (?:da Geovana|do Eduardo) em (.+?)(?:\. (?:Eduardo|Geovana) confirmou em .*)?$/;
const deQue = l => (!/^acerto/i.test(l.nome) ? l.nome : PARTE_EM.test(l.obs) ? PARTE_EM.exec(l.obs)[1] : '');

function acertosRecentes(app) {
  const desde = R.somaDias(app.hoje, -DIAS_DO_AVISO);
  return app.ctx.linhas.filter(l => l.tipo === 'acerto' && l._destDono && l._destDono !== l._dono && l.criadoPor === l._dono
    && String(l.criadoEm).slice(0, 10) >= desde && R.statusDoItem(l, app.hoje) === 'efetivado');
}

function acertoQueChegou(app) {
  const recentes = acertosRecentes(app);
  const chegou = recentes.filter(l => l._destDono === app.pessoa && !CONFIRMOU.test(l.obs)).slice(0, 2);
  const soube = recentes.filter(l => l._dono === app.pessoa && CONFIRMOU.test(l.obs) && !Dados.preferencia('soube:' + l.codigo)).slice(0, 2);
  return chegou.map(l => `<section class="novidade chegou" aria-label="Acerto que chegou" data-codigo="${esc(l.codigo)}">
      <div class="meio"><p>${esc(maiuscula(comArtigo(l._dono)))} mandou para você</p><p class="valor num">${moeda(l._c)}</p>
        <p class="lbl">${esc((deQue(l) ? deQue(l) + ', ' : '') + 'na ' + l.destino + (l.data === app.hoje ? ', hoje' : ', em ' + dataCurta(l.data)))}</p></div>
      <button class="botao medio" data-acao="recebi">Recebi</button></section>`).join('')
    + soube.map(l => `<section class="novidade soube" aria-label="Acerto confirmado">
      <div class="meio"><p class="forte">${esc(maiuscula(comArtigo(l._destDono)))} recebeu os <span class="num">${moeda(l._c)}</span></p>
        <p class="lbl">${esc((deQue(l) ? deQue(l) + ', ' : '') + 'confirmado em ' + CONFIRMOU.exec(l.obs)[1])}</p></div>
      <button class="botao-borda pilula" data-acao="soube" data-codigo="${esc(l.codigo)}">Ok</button></section>`).join('');
}

/* ------------------------------------------------------ avisos no celular */

// O convite para ligar, uma vez em cada celular. Depois, fica em Mais, Configurações.
function convite(app) {
  if (!Avisos.convida()) return '';
  const botao = Avisos.ligando() ? '<button class="botao medio" disabled aria-busy="true"><span class="girador" aria-hidden="true"></span><span class="oculto">Ligando</span></button>'
    : '<button class="botao medio" data-acao="ativar-avisos">Ativar avisos</button>';
  return `<section class="novidade" aria-label="Avisos no celular"><div class="meio">
      <p class="forte">Quer um aviso quando ${comArtigo(app.outra)} lançar?</p>
      <p class="lbl">Chega no celular quando o gasto for do casal, for seu ou sair da sua conta ou do seu cartão. De manhã, também lembra das suas contas que vencem no dia.</p>
      <div class="fila">${botao}<button class="botao-borda pilula" data-acao="sem-avisos">Agora não</button></div></div></section>`;
}

/* ------------------------------------------------------ o mês que fechou */

// Nos primeiros dias do mês, com quanto o anterior fechou no azul e o que foi guardado
// nele. O Ok tira daqui, em cada celular. Com conta dele esperando confirmação, o mês
// ainda não fechou.
const ATE_O_DIA = 10;
function mesQueFechou(app) {
  const ctx = app.ctx, mesHoje = app.hoje.slice(0, 7), mes = R.somaMesesAoMes(mesHoje, -1);
  if (app.mes !== mesHoje || +app.hoje.slice(8, 10) > ATE_O_DIA || !ctx.config.ponto || mes < ctx.config.ponto.slice(0, 7)) return '';
  if (Dados.preferencia('fechou:' + mes) || R.pendentes(ctx, mes + '-01', R.ultimoDiaDoMes(mes)).some(it => !it.auto)) return '';
  const saldo = R.saldoPrevisto(ctx, mes, null), guardaram = R.entraESai(ctx, mes, null).guarda;
  return saldo > 0 ? `<section class="novidade fechou" aria-label="O mês que fechou">
      <div class="meio"><p class="forte">${esc(maiuscula(soNome(mes)))} fechou com <span class="num">${moeda(saldo)}</span> nas contas</p>${guardaram ? `<p class="lbl">Vocês guardaram ${moeda(guardaram)}</p>` : ''}</div>
      <button class="botao-borda pilula" data-acao="fechou" data-mes="${esc(mes)}">Ok</button></section>` : '';
}

/* ---------------------------------------------------------------- avisos */

function faixaProblemas(app) {
  const n = app.ctx.problemas.length;
  if (!n) return '';
  return `<button class="faixa-erro" data-acao="ir" data-rota="problemas"><span><strong>${n === 1 ? '1 linha da planilha' : n + ' linhas da planilha'} com problema</strong>, fora das contas até a correção.</span><span class="forte">Ver</span></button>`;
}

const linhaAviso = (texto, alvo) => (alvo
  ? `<button class="aviso" ${alvo}>${ICONE.alerta}<span>${texto}</span><span class="chevron">${ICONE.chevron}</span></button>`
  : `<div class="aviso">${ICONE.alerta}<span>${texto}</span></div>`);
const valor = cent => `<span class="num">${moeda(cent)}</span>`;

// O que pede atenção no mês atual e não está logo embaixo, em Falta pagar. Os de
// data vêm antes. Passando de três, os outros abrem com um toque.
const AVISOS_A_VISTA = 3;
function avisos(app, r, naLista) {
  const mesHoje = app.hoje.slice(0, 7), linhas = [];
  if (app.mes !== mesHoje) return '';
  linhas.push(...Conferencia.avisos(app).map(t => linhaAviso(esc(t), 'data-acao="ir" data-rota="conferir"')), ...DoMes.avisosDeDobro(app));
  R.avisos(app.ctx, app.quemVe).filter(a => !naLista.has(a.item ? a.item.codigo : a.plano ? '~g~' + a.plano : a.cartao + '|' + a.mes)).forEach(a => {
    // Aviso de fatura leva até o cartão dele, já na fatura do aviso.
    linhas.push(linhaAviso(`${esc(a.destaque)} ${esc(a.texto)}: ${valor(a.valor)}`, a.item ? `data-acao="abrir-item" data-codigo="${esc(a.item.codigo)}"`
      : a.plano ? `data-acao="ir" data-rota="plano/${esc(encodeURIComponent(a.plano))}"`
      : a.cartao ? `data-acao="ver-cartao" data-cartao="${esc(a.cartao)}" data-mes="${esc(a.mes)}"` : 'data-acao="ir" data-rota="contas"'));
  });
  // O primeiro mês da previsão que termina negativo, na visão da tela.
  const lt = R.linhaDoTempo(app.ctx, app.quemVe);
  if (lt && lt.negativo) linhas.push(linhaAviso(`${esc(maiuscula(soNome(lt.negativo.mes)))} deve terminar negativo: ${valor(lt.negativo.saldo)}`, `data-acao="ver-mes" data-mes="${esc(lt.negativo.mes)}"`));
  const u = usoDasReceitas(r);
  if (u.nivel === 'passou') linhas.push(linhaAviso(`Os gastos do mês passam do que entra em ${valor(u.gastos - u.receitas)}`));
  if (u.nivel === 'perto') linhas.push(linhaAviso(`Os gastos já chegam a ${u.pct}% do que entra, sobram ${valor(u.receitas - u.gastos)}`));
  // Orçamento avisa por celular: os dos dois e os de quem está com ele, nas duas visões.
  R.avisosDeOrcamento(app.ctx, app.mes, app.pessoa).forEach(s => {
    const qual = s.dono === 'Casal' ? 'do orçamento' : 'do seu orçamento';
    linhas.push(linhaAviso(s.nivel === 'passou' ? `${esc(s.categoria)} passou ${qual} em ${valor(s.passou)}` : `${esc(s.categoria)} já usou ${s.pct}% ${qual}`, `data-acao="categoria" data-nome="${esc(s.categoria)}"`));
  });
  if (!linhas.length) return '';
  const tudo = app._avisosTudo || linhas.length <= AVISOS_A_VISTA + 1, resto = linhas.length - AVISOS_A_VISTA;
  return `<section class="avisos" aria-label="Avisos">${(tudo ? linhas : linhas.slice(0, AVISOS_A_VISTA)).join('')}
    ${tudo ? '' : `<button class="aviso" data-acao="mais-avisos"><span>Ver os outros ${resto} avisos</span><span class="chevron">${ICONE.baixo}</span></button>`}</section>`;
}

/* ------------------------------------------------- falta pagar e receber */

const PERTO = 3;
const vezDe = (app, it) => { const v = vezDoItem(app.ctx, it); return v ? v.n + '/' + v.total : ''; };

// "vence amanhã", "venceu 10/12" ou, no gasto de um plano, "para daqui a 2 dias". Longe do
// dia, a folhinha já basta.
function prazo(app, { data, verbo, mesSo }) {
  const d = R.difDias(app.hoje, data);
  if (d < 0) return `<span class="perto-texto">${verbo === 'vence' ? 'venceu ' : 'era para '}${mesSo ? esc(soNome(R.mesDe(data))) : dataCurta(data)}</span>`;
  if (mesSo) return d <= PERTO ? '<span class="perto-texto">para este mês</span>' : '';
  const quando = R.quando(app.hoje, data);
  return d <= PERTO ? `<span class="perto-texto">${verbo} ${verbo === 'para' ? quando.replace(/^em /, 'daqui a ') : quando}</span>` : '';
}

function linhaFalta(app, x) {
  const atrasado = x.data < app.hoje;
  return `<div class="falta${x.recebe ? ' entra' : ''}"><button class="meio" ${x.abrir}>
      <span class="dia${atrasado ? ' atrasado' : ''}"><small>${x.data.slice(0, 7) === app.mes ? (x.mesSo ? 'até' : 'dia') : esc(R.mesCurto(x.data.slice(0, 7)).split('/')[0])}</small><strong>${+x.data.slice(8)}</strong></span>
      <span class="texto"><span class="nome">${esc(x.nome)}${x.tag ? `<span class="tag">${esc(x.tag)}</span>` : ''}</span>
        <span class="lbl quanto">${x.zero ? '' : `<span class="num">${moeda(x.valor)}</span>`}${prazo(app, x)}${x.notas.map(n => `<span>${esc(n)}</span>`).join('')}${x.onde ? `<span class="onde">${esc(x.onde)}</span>` : ''}</span></span></button>
    ${x.botao ? `<button class="botao-borda pilula" ${x.fazer} aria-label="${esc(x.botao + ': ' + x.nome)}">${x.botao}</button>` : ''}</div>`;
}

// O que falta guardar no mês para um plano de juntar. Cada um guarda a parte dele.
function linhaDeGuardar(app, it) {
  return { recebe: false, data: it.data, mesSo: true, nome: it.nome, valor: app.quemVe === 'Eduardo' ? it._e : app.quemVe ? it._g : it._c, verbo: 'para', chave: it.codigo, tag: 'plano', notas: [], onde: 'para guardar',
    abrir: `data-acao="ir" data-rota="plano/${esc(encodeURIComponent(it.juntar))}"`, fazer: `data-acao="confirmar" data-codigo="${esc(it.codigo)}"`, botao: app.mes > app.hoje.slice(0, 7) ? '' : 'Guardei' };
}

// O que falta no mês da tela, na visão da tela: as contas que esperam confirmação, o que
// ainda vai entrar, os gastos dos planos e as faturas, que entram no dia em que vencem.
function oQueFalta(app) {
  const futuro = app.mes > app.hoje.slice(0, 7);
  const itens = R.faltaPagarReceber(app.ctx, app.mes).filter(it => R.ehDe(it, app.quemVe)).map(it => {
    if (it.juntar) return linhaDeGuardar(app, it);
    const recebe = it.tipo === 'receita', cod = `data-codigo="${esc(it.codigo)}"`;
    // O valor é o que sai ou entra na conta. Na visão Eu, a parte da pessoa vai junto quando é diferente.
    const parte = app.quemVe && (it.tipo === 'despesa' || recebe) ? (app.quemVe === 'Eduardo' ? it._e : it._g) : null;
    // A entrada que não espera ninguém diz por que está sem botão.
    const regra = app.ctx.recsPorCodigo[it.recorrencia], certa = it.situacao === 'previsto' ? '' : naoVem(it) ? textoNaoVem(app, it) : regra && regra._auto ? 'entra sozinha' : 'já confirmada';
    return { recebe, data: it.data, mesSo: it.mesSo, nome: it.nome, valor: it._c, zero: naoVem(it), verbo: it.planejado ? 'para' : recebe ? 'recebe' : 'vence', chave: it.codigo,
      tag: it.planejado ? 'plano' : [vezDe(app, it), it.estimado ? 'estimado' : ''].filter(Boolean).join(' · '), onde: [it.conta, it.inteiro ? 'em ' + it.parcelas + 'x' : ''].filter(Boolean).join(', '),
      notas: [certa, parte !== null && parte !== it._c ? 'sua parte ' + moeda(parte) : ''].filter(Boolean),
      abrir: `data-acao="abrir-item" ${cod}`, fazer: `data-acao="confirmar" ${cod}`, botao: certa ? '' : recebe ? (futuro ? 'Confirmar' : 'Recebi') : futuro ? '' : 'Paguei' };
  });
  const faturas = R.faturasAPagar(app.ctx, app.mes).filter(f => !app.quemVe || f.cartao.dono === app.quemVe).map(f => {
    const dados = `data-cartao="${esc(f.cartao.nome)}" data-mes="${esc(f.mes)}"`;
    return { recebe: false, data: f.vencimento, nome: 'Fatura ' + f.cartao.nome, valor: f.restante, verbo: 'vence', chave: f.cartao.nome + '|' + f.mes,
      tag: '', notas: f.pago ? [moeda(f.pago) + ' já pago'] : f.estado === 'aberta' ? ['fecha ' + dataCurta(f.fechamento)] : [], onde: f.cartao.contaPaga || '',
      abrir: `data-acao="ver-fatura" ${dados}`, fazer: `data-acao="pagar-fatura" ${dados}`, botao: f.estado === 'fechada' ? 'Pagar' : '' };
  });
  return itens.filter(x => x.valor || x.zero).concat(faturas).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

const FALTAS_A_VISTA = 4;
function falta(app, lista) {
  const passado = app.mes < app.hoje.slice(0, 7), futuro = app.mes > app.hoje.slice(0, 7), mes = soNome(app.mes);
  if (!lista.length) {
    return passado || futuro ? '' : `<section class="tudo-pago" aria-label="Falta pagar e receber">${ICONE.conferido}<p><strong>Tudo pago em ${esc(mes)}</strong><br>Nada esperando pagamento nem confirmação.</p></section>`;
  }
  const bloco = (linhas, titulo, qual) => {
    if (!linhas.length) return '';
    // O que está perto de vencer, ou já venceu, aparece sempre.
    const urgentes = linhas.filter(x => R.difDias(app.hoje, x.data) <= PERTO).length;
    const cabem = linhas.length <= FALTAS_A_VISTA + 1 || app['_falta' + qual] === app.mes ? linhas.length : Math.max(FALTAS_A_VISTA, urgentes);
    const resto = linhas.length - cabem;
    // Num mês que ainda vem, ficam à vista as maiores, na ordem do dia.
    const vistas = futuro && resto ? linhas.slice().sort((a, b) => b.valor - a.valor).slice(0, cabem).sort((a, b) => (a.data < b.data ? -1 : 1)) : linhas.slice(0, cabem);
    return `<div class="cartao" data-falta="${qual}"><div class="titulo-lado"><h2>${titulo}</h2><p class="num">${moeda(linhas.reduce((s, x) => s + x.valor, 0))}</p></div>
      <div class="faltas">${vistas.map(x => linhaFalta(app, x)).join('')}</div>
      ${resto ? `<button class="botao-texto ver-mais" data-acao="falta-tudo" data-qual="${qual}">Ver as outras ${resto}</button>` : ''}</div>`;
  };
  const paga = bloco(lista.filter(x => !x.recebe), futuro ? 'Contas de ' + esc(mes) : 'Falta pagar', 'Pagar');
  const recebe = bloco(lista.filter(x => x.recebe), futuro ? 'Entradas de ' + esc(mes) : 'Falta receber', 'Receber');
  // Num mês que ainda vem nada tem pressa, e o que entra vem antes, como em Entrou e saiu.
  return `<section class="cartao faltam" aria-label="Falta pagar e receber">
    ${futuro ? recebe + paga : paga + recebe}</section>`;
}

// Leva para as recorrências do mês, onde se vê também o que já foi confirmado.
function recorrencias(app) {
  const quantas = app.mes <= app.hoje.slice(0, 7) ? DoMes.quantasConfirmadas(app, app.mes, app.quemVe) : '';
  return quantas ? `<button class="leva" data-acao="ir" data-rota="recorrencias"><span>Recorrências de ${esc(soNome(app.mes))}</span><span class="lbl">${quantas}</span><span class="chevron">${ICONE.chevron}</span></button>` : '';
}

/* --------------------------------------------------------- gastos do mês */

// Embaixo da categoria: "83% do orçamento de R$ 1.500,00". O seu orçamento só
// aparece na visão Eu, junto com o dos dois.
function linhaOrcamento(app, s) {
  const seu = s.dono === 'Casal' ? 'do orçamento de ' : 'do seu orçamento de ';
  if (!s.total) return `<span class="orc-linha">${s.dono === 'Casal' ? '' : 'seu '}orçamento de ${moeda(s.limite)}</span>`;
  return `<span class="orc-linha ${s.nivel}">${s.nivel === 'passou' ? `passou ${moeda(s.passou)} ` : s.pct + '% '}${seu}${moeda(s.limite)}</span>`;
}

// Embaixo da categoria prevista pela média, quanto do previsto vem dela, para não
// parecer gasto lançado.
function linhaPelaMedia(app, nome) {
  const p = R.previsaoPelaMedia(app.ctx, nome, app.mes, app.quemVe);
  if (!p || (!p.falta && !p.passou)) return '';
  const texto = p.falta ? (p.lancado || p.fora.length ? moeda(p.falta) + ' ' : '') + 'previsto pela média' : app.quemVe ? 'vocês já passaram da média' : moeda(p.passou) + ' acima da média';
  return `<span class="orc-linha">${esc(texto)}</span>`;
}

function gastosDoMes(app, r) {
  const ctx = app.ctx, porCategoria = {};
  R.orcamentosDoMes(ctx, app.mes).filter(s => s.dono === 'Casal' || (app.quemVe && s.dono === app.quemVe))
    .forEach(s => { (porCategoria[s.categoria] = porCategoria[s.categoria] || []).push(s); });
  // Categoria com orçamento aparece mesmo sem gasto no mês (menos a arquivada,
  // que só aparece se teve gasto).
  const lista = r.categorias.slice();
  Object.keys(porCategoria).forEach(nome => {
    const cat = ctx.categorias[nome];
    if (cat && cat.ativa && !lista.some(c => c.nome === nome)) lista.push({ nome, efetivado: 0, previsto: 0, total: 0 });
  });
  if (!lista.length) return '<section class="cartao" aria-label="Gastos por categoria"><h2>Gastos do mês</h2><p class="vazio">Nenhum gasto neste mês ainda.</p></section>';
  const maximo = Math.max(1, ...lista.map(c => c.total));
  // A legenda só aparece quando as barras têm as duas partes.
  const legenda = lista.some(c => c.efetivado > 0) && lista.some(c => c.previsto > 0)
    ? '<p class="legenda-cat"><span><span class="ponto ef"></span>já saiu</span><span><span class="ponto pr"></span>ainda vai sair</span></p>' : '';
  return `<section class="cartao" aria-label="Gastos por categoria">
    <div><div class="titulo-lado"><h2>Gastos do mês</h2><p class="num">${moeda(r.gastos.total)}</p></div>${legenda}</div>
    <div class="cats">${lista.map(c => `<button class="cat-bloco" data-acao="categoria" data-nome="${esc(c.nome)}">
        <span class="cat-nome"><span>${esc(c.nome)}</span><span class="num">${moeda(c.total)}</span></span>
        ${barraDupla(c.efetivado, c.previsto, maximo)}${linhaPelaMedia(app, c.nome)}${(porCategoria[c.nome] || []).map(s => linhaOrcamento(app, s)).join('')}</button>`).join('')}
    </div></section>`;
}

// Leva para os tetos do mês, dizendo quantos estão dentro. Nos meses antes do primeiro teto,
// não aparece.
function tetos(app) {
  const t = R.tetosDoMes(app.ctx, app.mes), quantos = nivel => t.linhas.filter(l => l.nivel === nivel).length;
  if (!t && app.ctx.config.tetos.some(x => x.desde > app.mes && x.grupos.length)) return '';
  const passou = t && quantos('passou'), perto = t && quantos('perto');
  const como = !t ? 'nenhum ainda' : passou ? `<span class="passa-texto">${passou === 1 ? '1 passou' : passou + ' passaram'}</span>` : perto ? `<span class="perto-texto">${perto} perto do limite</span>` : 'todos dentro';
  return `<button class="leva" data-acao="ir" data-rota="tetos"><span>Tetos de ${esc(soNome(app.mes))}</span><span class="lbl">${como}</span><span class="chevron">${ICONE.chevron}</span></button>`;
}

/* --------------------------------------------------------- entrou e saiu */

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

// Os gastos contra o que entra no mês: o cheio já saiu, o claro está previsto e
// o resto da barra é o que sobra. Quando passam, o que passa fica vermelho.
function entrouESaiu(app, r) {
  const u = usoDasReceitas(r), mesHoje = app.hoje.slice(0, 7), passado = app.mes < mesHoje, futuro = app.mes > mesHoje;
  const escala = Math.max(u.gastos, u.receitas, 1), pct = v => (v / escala * 100).toFixed(2) + '%', passa = u.nivel === 'passou';
  const vaiEntrar = r.receitas.previsto, comVR = r.creditosVR.total;
  const entra = futuro ? 'Deve entrar' : vaiEntrar ? 'Entra no mês' : 'Entrou';
  const lado = !u.receitas ? `<p>${futuro ? 'Deve sair' : 'Saiu'}<strong class="num">${moeda(u.gastos)}</strong></p>`
    : passa ? `<p class="passa-texto">${futuro ? 'Deve faltar' : 'Passou do que entrou'}<strong class="num">${moeda(u.gastos - u.receitas)}</strong></p>`
    : `<p class="${u.nivel === 'perto' ? 'perto-texto' : ''}">${futuro ? 'Deve sobrar' : passado ? 'Sobrou' : 'Sobra, por enquanto'}<strong class="num">${moeda(u.receitas - u.gastos)}</strong></p>`;
  return `<section class="cartao" aria-label="Entrou e saiu">
    <div class="titulo-lado"><h2>Entrou e saiu</h2>${u.pct === null ? '' : `<p class="pct-receitas ${u.nivel === 'passou' ? 'passa-texto' : u.nivel === 'perto' ? 'perto-texto' : ''}">${passado ? 'saiu ' + u.pct + '% do que entrou' : u.pct + '% já tem destino'}</p>`}</div>
    <span class="barra-mes alta" role="img" aria-label="${esc('Gastos: ' + moeda(u.ef) + ' já saiu e ' + moeda(u.pr) + ' previsto' + (u.receitas ? ', de ' + moeda(u.receitas) + ' que entra' : ''))}">
      <span class="ef" style="width:${pct(u.ef)}"></span><span class="pr" style="width:${pct(u.pr)}"></span>
      ${passa ? `<span class="passa" style="left:${pct(u.receitas)}"></span><span class="marca" style="left:${pct(u.receitas)}"></span>` : ''}</span>
    <div class="entrou-saiu"><p>${entra}<strong class="num">${moeda(r.receitas.total)}</strong>
      ${vaiEntrar && !futuro ? `<small>${moeda(vaiEntrar)} ainda não ${passado ? 'foi confirmado' : 'entrou'}</small>` : ''}${comVR ? `<small>com ${moeda(comVR)} de VR</small>` : ''}</p>${lado}</div>
  </section>`;
}

/* ---------------------------------------------------------------- a tela */

export function render(app) {
  const r = R.resumoDoMes(app.ctx, app.mes, app.visaoRegras);
  const semCadastro = !app.ctx.listaContas.length && !app.ctx.listaCartoes.length;
  const lista = oQueFalta(app), vrs = app.mes === app.hoje.slice(0, 7) ? app.ctx.listaContas.filter(c => c.ativa && c.ehVR && (!app.quemVe || c.dono === app.quemVe)) : [];
  return `<div class="tela com-topo">
    <h1 class="oculto">Início</h1>
    <section class="topo" aria-label="Saldo">${linhaMesVisao(app)}${saldoDoMes(app)}${mesAMes(app)}</section>
    <div class="papel">
      ${app.linhaSituacao()}
      ${semCadastro ? '<button class="faixa-erro boa" data-acao="ir" data-rota="ponto"><span><strong>Falta o ponto de partida.</strong> Cadastre contas, cartões e saldos para começar.</span><span class="forte">Abrir</span></button>' : ''}
      ${faixaProblemas(app)}
      ${notaAntesDoPonto(app)}
      ${convite(app)}
      ${acertoQueChegou(app)}
      ${mesQueFechou(app)}
      <div class="junto">${quemDeve(app)}${avisos(app, r, new Set(lista.map(x => x.chave)))}</div>
      <div class="junto">${falta(app, lista)}${recorrencias(app)}</div>
      <div class="junto">${gastosDoMes(app, r)}${tetos(app)}</div>
      ${entrouESaiu(app, r)}
      ${blocoVR(app, vrs, () => 'data-acao="ir" data-rota="contas"')}
    </div>
  </div>`;
}

export function aoMontar(app, raiz) { deslizar(raiz); comerVR(raiz); }

export const acoes = {
  // Tocar numa categoria, ou num aviso de orçamento, abre a tela dela.
  categoria(app, alvo) { app.ir('categoria/' + encodeURIComponent(alvo.dataset.nome)); },
  ...DoMes.acoes,
  recebi(app, alvo) {
    const l = app.ctx.linhas.find(x => x.codigo === alvo.closest('.chegou').dataset.codigo);
    if (!l || CONFIRMOU.test(l.obs)) return;
    const base = l._bruta, nota = `${app.pessoa} confirmou em ${dataBR(app.hoje)}`;
    app.salvar([Dados.op.alterar('lancamentos', l.codigo, Object.assign({}, base, { obs: base.obs ? base.obs + '. ' + nota : nota }), app.grupo(), base)],
      maiuscula(comArtigo(app.outra)) + ' vai ver que você recebeu');
  },
  'ativar-avisos'(app) { Avisos.ligar(app); },
  'sem-avisos'(app) {
    Dados.guardarPreferencia('avisos', 'nao');
    app.render(false);
    app.recado('Se mudar de ideia, está em Mais, Configurações', 4000);
  },
  soube(app, alvo) { Dados.guardarPreferencia('soube:' + alvo.dataset.codigo, '1'); app.render(false); },
  fechou(app, alvo) { Dados.guardarPreferencia('fechou:' + alvo.dataset.mes, '1'); app.render(false); },
  'mais-avisos'(app) { app._avisosTudo = true; app.render(false); },
  'falta-tudo'(app, alvo) { app['_falta' + alvo.dataset.qual] = app.mes; app.render(false); },
  'ver-fatura'(app, alvo) { Acoes.itensDaFatura(app, alvo.dataset.cartao, alvo.dataset.mes); },
  'pagar-fatura'(app, alvo) { Acoes.pagarFatura(app, alvo.dataset.cartao, alvo.dataset.mes); },
  // Aviso de fatura: abre Contas no cartão do aviso, mostrando a fatura dele.
  'ver-cartao'(app, alvo) {
    app.faturaMes[alvo.dataset.cartao] = alvo.dataset.mes;
    app.rolarAteCartao = alvo.dataset.cartao;
    app.ir('contas', { manterRolagem: true });
  }
};
