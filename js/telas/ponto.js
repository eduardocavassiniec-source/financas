// Ponto de partida: o passo a passo que roda uma vez, no dia da troca do Balance.
// Tudo isso também pode ser feito direto na planilha.

import { R, esc, moeda, dataBR, mesCurto, lerNumero } from '../formato.js';
import { campoValor, paraCampo } from '../valor.js';
import { topoVolta, opcoesSelect } from './comum.js';
import { oferecerDataDasContas } from './cadastros.js';
import * as Dados from '../dados.js';
import { linha } from '../acoes.js';

export function ehFormulario() { return true; }

const ETAPAS = ['Data da troca', 'Contas e saldos', 'Cartões', 'Parceladas em andamento', 'Recorrências', 'Faturas em aberto', 'Quem devia a quem', 'Pronto'];

function estado(app) {
  if (!app.formPonto) app.formPonto = { etapa: 0, c: {}, erro: '', marcadas: {} };
  return app.formPonto;
}

function ponto(app) { return app.ctx.config.ponto; }

function cabeca(app, p) {
  return `${topoVolta('Ponto de partida', 'mais')}
    <div class="etapas" aria-hidden="true">${ETAPAS.map((_, i) => `<span class="${i <= p.etapa ? 'feita' : ''}"></span>`).join('')}</div>
    <p class="lbl">Passo ${p.etapa + 1} de ${ETAPAS.length}</p><h1 style="font-size:20px">${ETAPAS[p.etapa]}</h1>
    ${p.erro ? `<p class="erro-texto">${esc(p.erro)}</p>` : ''}`;
}

function entrada(p, campo, rot, extra = '') {
  return `<label class="campo-coluna"><span class="lbl">${rot}</span><input class="entrada" data-campo="${campo}" value="${esc(p.c[campo] || '')}" ${extra}></label>`;
}

function entradaValor(p, campo, rotulo, negativo) {
  return `<label class="campo-coluna"><span class="lbl">${esc(rotulo)}</span>${campoValor({ atributos: `data-campo="${campo}"`, valor: p.c[campo] || '', negativo })}</label>`;
}

function pilulas(p, campo, opcoes) {
  return `<div class="pilulas" style="justify-content:flex-start">${opcoes.map(([v, t]) => `<button class="pilula" data-acao="escolha" data-campo="${campo}" data-valor="${esc(v)}" aria-pressed="${p.c[campo] === v}">${esc(t)}</button>`).join('')}</div>`;
}

/* -------------------------------------------------------------- etapas */

function etapaData(app, p) {
  if (!p.c.data) p.c.data = ponto(app) || app.hoje;
  return `<p class="explica">Escolham um dia para trocar o Balance pelo app. Os saldos que vocês vão digitar são os do começo desse dia, e o que aconteceu antes da troca não se lança: já está nos saldos, nas faturas e na dívida de partida.</p>
    <div class="form branco"><label class="campo"><span class="rot">Dia da troca</span><span class="val"><span>${dataBR(p.c.data)}</span></span><input class="sobre" type="date" data-campo="data" value="${esc(p.c.data)}"></label></div>
    ${ponto(app) ? `<p class="lbl">Ponto de partida gravado: ${dataBR(ponto(app))}.</p>` : ''}`;
}

function etapaContas(app, p) {
  const contas = app.ctx.listaContas;
  if (!p.c.tipo) p.c.tipo = 'conta corrente';
  if (!p.c.dono) p.c.dono = app.pessoa;
  return `<p class="explica">Cada conta de vocês, com o saldo do começo do dia da troca. Dinheiro em espécie vira uma conta chamada Carteira. O VR de cada um também entra aqui, com o que sobra nele. A reserva de emergência e os investimentos são contas do tipo Reserva.</p>
    <div class="lista">${contas.map(c => `<div class="item"><span class="meio"><span class="nome">${esc(c.nome)}</span><span class="lbl">${esc(c.tipo)} · ${esc(c.dono)} · desde ${dataBR(c.dataSaldo)}</span></span><span class="num forte">${moeda(c.saldoInicial)}</span></div>`).join('') || '<p class="vazio" style="padding:12px 14px">Nenhuma conta ainda.</p>'}</div>
    <div class="cartao"><h2>Adicionar conta</h2>
      ${entrada(p, 'nome', 'Nome, por exemplo Inter Eduardo', 'autocomplete="off"')}
      ${pilulas(p, 'tipo', [['conta corrente', 'Conta corrente'], ['VR', 'VR'], ['Reserva', 'Reserva']])}
      ${pilulas(p, 'dono', R.PESSOAS.map(x => [x, x]))}
      ${entradaValor(p, 'saldo', 'Saldo no começo do dia da troca', true)}
      <button class="botao medio" data-acao="add-conta">Adicionar</button></div>`;
}

function etapaCartoes(app, p) {
  const cartoes = app.ctx.listaCartoes;
  if (!p.c.dono) p.c.dono = app.pessoa;
  const contas = app.ctx.listaContas.filter(c => c.dono === p.c.dono && !c.ehVR && !c.ehReserva).map(c => c.nome);
  return `<p class="explica">Os dias de fechamento e vencimento estão no app de cada banco. Eles decidem em que fatura cai cada compra.</p>
    <div class="lista">${cartoes.map(c => `<div class="item"><span class="meio"><span class="nome">${esc(c.nome)}</span><span class="lbl">${esc(c.dono)} · fecha ${c.fechamento}, vence ${c.vencimento} · paga pela ${esc(c.contaPaga || '?')}</span></span><span class="num">${moeda(c.limite)}</span></div>`).join('') || '<p class="vazio" style="padding:12px 14px">Nenhum cartão ainda.</p>'}</div>
    <div class="cartao"><h2>Adicionar cartão</h2>
      ${entrada(p, 'nome', 'Nome, por exemplo Nubank Eduardo', 'autocomplete="off"')}
      ${pilulas(p, 'dono', R.PESSOAS.map(x => [x, x]))}
      ${entradaValor(p, 'limite', 'Limite')}
      <div class="botoes">${entrada(p, 'fechamento', 'Dia de fechamento', 'inputmode="numeric"')}${entrada(p, 'vencimento', 'Dia de vencimento', 'inputmode="numeric"')}</div>
      <label class="campo-coluna"><span class="lbl">Conta que costuma pagar a fatura</span><select class="entrada" data-campo="contaPaga">${opcoesSelect(contas, p.c.contaPaga, 'Escolha')}</select></label>
      <button class="botao medio" data-acao="add-cartao">Adicionar</button></div>`;
}

function etapaParceladas(app, p) {
  const ctx = app.ctx;
  const compras = {};
  ctx.todas.filter(l => l.compra).forEach(l => { (compras[l.compra] = compras[l.compra] || []).push(l); });
  const lista = Object.keys(compras).map(k => {
    const ls = compras[k].sort((a, b) => (a.data < b.data ? -1 : 1));
    const antes = ls.filter(l => l.data < (ponto(app) || '0')).length;
    return `<div class="item"><span class="meio"><span class="nome">${esc(ls[0].nome)}</span><span class="lbl">${esc(ls[0].conta)} · ${ls.length}x desde ${dataBR(ls[0].data)}${antes ? ', ' + antes + ' antes da troca' : ''}</span></span><span class="num">${moeda(ls.reduce((s, l) => s + R.cent(l.valor), 0))}</span></div>`;
  }).join('');
  const cartoes = ctx.listaCartoes.map(c => c.nome);
  const cats = ctx.listaCategorias.filter(c => c.tipo === 'despesa' && c.ativa).map(c => c.nome);
  if (!p.c.deQuem) p.c.deQuem = 'Casal';
  if (!p.c.dataCompra) p.c.dataCompra = '';
  // O banco às vezes começa a cobrar numa fatura diferente da que a data indica.
  const cartao = ctx.cartoes[p.c.cartao], calculada = cartao && R.ehData(p.c.dataCompra) ? R.faturaDaData(cartao, p.c.dataCompra) : '';
  const fat1 = primeiraFatura(calculada, p);
  const faturas = calculada ? [-1, 0, 1, 2].map(k => R.somaMesesAoMes(calculada, k)).map(m => ({ valor: m, texto: mesCurto(m) + (m === calculada ? ' (pela data)' : '') })) : [];
  return `<p class="explica">Compras parceladas que ainda têm parcelas por vir, com a data original da compra e o valor total. As parcelas de antes da troca ficam registradas sem mexer em saldo, fatura nem dívida.</p>
    <div class="lista">${lista || '<p class="vazio" style="padding:12px 14px">Nenhuma parcelada ainda.</p>'}</div>
    <div class="cartao"><h2>Adicionar parcelada</h2>
      ${entrada(p, 'nome', 'Nome, por exemplo Magazine Luiza', 'autocomplete="off"')}
      <label class="campo-coluna"><span class="lbl">Categoria</span><select class="entrada" data-campo="categoria">${opcoesSelect(cats, p.c.categoria, 'Escolha')}</select></label>
      <label class="campo-coluna"><span class="lbl">Cartão</span><select class="entrada" data-campo="cartao">${opcoesSelect(cartoes, p.c.cartao, 'Escolha')}</select></label>
      <label class="campo-coluna"><span class="lbl">Data da compra</span><input class="entrada" type="date" data-campo="dataCompra" value="${esc(p.c.dataCompra)}"></label>
      ${calculada ? `<label class="campo-coluna"><span class="lbl">Fatura da primeira parcela, como no banco</span><select class="entrada" data-campo="fat1">${opcoesSelect(faturas, fat1)}</select></label>` : ''}
      <div class="botoes">${entradaValor(p, 'total', 'Valor total')}${entrada(p, 'n', 'Parcelas', 'inputmode="numeric" placeholder="10"')}</div>
      <span class="lbl">De quem</span>${pilulas(p, 'deQuem', [['Casal', 'Casal'], ['Eduardo', 'Eduardo'], ['Geovana', 'Geovana']])}
      ${p.c.deQuem === 'Casal' ? entrada(p, 'pct', '% do Eduardo (vazio é o padrão)', 'inputmode="decimal"') : ''}
      <button class="botao medio" data-acao="add-parcelada">Adicionar</button></div>`;
}

// A fatura escolhida vale enquanto estiver perto da que a data da compra indica.
function primeiraFatura(calculada, p) {
  const f = p.c.fat1;
  return calculada && R.ehMes(f) && f >= R.somaMesesAoMes(calculada, -1) && f <= R.somaMesesAoMes(calculada, 2) ? f : calculada;
}

function etapaRecorrencias(app) {
  const recs = app.ctx.recs;
  return `<p class="explica">Aluguel, contas da casa, assinaturas, salários e o crédito do VR. Na conta, cada mês fica previsto até alguém confirmar; no cartão, entra sozinho na data.</p>
    <div class="lista">${recs.map(r => `<div class="item"><span class="meio"><span class="nome">${esc(r.nome)}</span><span class="lbl">${esc(r.conta)} · dia ${+r.inicio.slice(8, 10)}${r.frequencia === 'anual' ? ', anual' : ''}</span></span><span class="num">${moeda(R.cent(r.valor))}</span></div>`).join('') || '<p class="vazio" style="padding:12px 14px">Nenhuma recorrência ainda.</p>'}</div>
    <button class="botao-borda" data-acao="nova-rec">Adicionar recorrência</button>`;
}

// Faturas ainda não pagas no dia da troca: a fechada que vence depois e a aberta.
function faturasDaTroca(app, c) {
  const d = ponto(app);
  const aberta = R.faturaDaData(c, d);
  const anterior = R.somaMesesAoMes(aberta, -1);
  const res = [];
  if (R.vencimentoDaFatura(c, anterior) >= d) res.push({ mes: anterior, fechada: true });
  res.push({ mes: aberta, fechada: false });
  return res;
}

function ajusteExistente(app, cartao, mes) {
  return app.ctx.linhas.find(l => l.tipo === 'ajuste' && l.conta === cartao && l.fatura === mes && l.nome === 'Ajuste do ponto de partida');
}

function etapaFaturas(app, p) {
  if (!ponto(app)) return '<p class="explica">Volte ao primeiro passo e grave o dia da troca.</p>';
  const ctx = app.ctx;
  const blocos = ctx.listaCartoes.filter(c => c.ativo).map(c => faturasDaTroca(app, c).map(({ mes, fechada }) => {
    const f = R.faturaDoCartao(ctx, c.nome, mes);
    const aj = ajusteExistente(app, c.nome, mes);
    const parcelas = f.itens.filter(it => !it.virtual && it !== aj && it.tipo === 'despesa');
    const chave = c.nome + '|' + mes;
    const marc = p.marcadas[chave] = p.marcadas[chave] || {};
    const itens = parcelas.map(it => {
      if (marc[it.codigo] === undefined) marc[it.codigo] = true;
      return `<label class="linha" style="gap:8px;padding:6px 0"><span><input type="checkbox" data-marca="${esc(chave)}" data-codigo="${esc(it.codigo)}" ${marc[it.codigo] ? 'checked' : ''}> ${esc(it.nome)} ${esc(it.parcela)}</span><span class="num">${moeda(it._c)}</span></label>`;
    }).join('');
    return `<div class="cartao">
      <div><h2>${esc(c.nome)}, fatura de ${mesCurto(mes)}</h2><p class="lbl">${fechada ? 'fechada, vence ' + dataBR(f.vencimento) : 'aberta, fecha ' + dataBR(f.fechamento)}</p></div>
      ${aj ? `<p class="lbl">Ajuste gravado: ${moeda(aj._c)}. Total no app: ${moeda(f.total)}.</p>` : ''}
      ${itens ? `<p class="lbl">O app já soma nesta fatura estas parcelas. Desmarque a que o banco ainda não mostra:</p>${itens}` : ''}
      <label class="campo-coluna" style="padding:0"><span class="lbl">Total que o banco mostra${fechada ? ' (deixe vazio se já foi paga)' : ' hoje'}</span>
        ${campoValor({ atributos: `data-campo="${esc('fat|' + chave)}"`, valor: p.c['fat|' + chave] || '', negativo: true })}</label>
      <button class="botao-borda" data-acao="ajustar" data-chave="${esc(chave)}">${aj ? 'Refazer o ajuste' : 'Gravar o ajuste'}</button></div>`;
  }).join('')).join('');
  return `<p class="explica">Cada fatura ainda não paga no dia da troca recebe um ajuste para chegar ao total do banco. O ajuste entra na fatura e no limite, mas não conta como gasto de nenhuma categoria e não mexe em quem deve a quem: essas compras já foram contadas no Balance.</p>${blocos || '<p class="vazio">Nenhum cartão cadastrado.</p>'}`;
}

function etapaDivida(app, p) {
  const cfg = app.ctx.config;
  if (!p.c.quemDeve) p.c.quemDeve = cfg.dividaInicial < 0 ? 'Eduardo' : 'Geovana';
  if (p.c.divida === undefined) p.c.divida = cfg.dividaInicial ? paraCampo(Math.abs(cfg.dividaInicial)) : '';
  return `<p class="explica">O número que o Balance mostra no dia da troca: quem deve a quem, e quanto.</p>
    <div class="cartao"><span class="lbl">Quem devia</span>${pilulas(p, 'quemDeve', [['Geovana', 'A Geovana devia ao Eduardo'], ['Eduardo', 'O Eduardo devia à Geovana']])}
      ${entradaValor(p, 'divida', 'Quanto')}
      <button class="botao medio" data-acao="gravar-divida">Gravar</button></div>`;
}

function etapaPronto(app) {
  const ctx = app.ctx, d = R.divida(ctx);
  return `<p class="explica">Confiram os números do app com os bancos antes de largar o Balance. Se algo não bater, dá para corrigir aqui ou direto na planilha.</p>
    <div class="cartao justo">
      <div class="linha"><span>Contas</span><span class="num">${ctx.listaContas.length}</span></div>
      <div class="linha"><span>Cartões</span><span class="num">${ctx.listaCartoes.length}</span></div>
      <div class="linha"><span>Recorrências</span><span class="num">${ctx.recs.length}</span></div>
      <div class="linha"><span>Dívida de partida</span><span class="num">${moeda(Math.abs(d.inicial))}${d.inicial > 0 ? ', a Geovana devia' : d.inicial < 0 ? ', o Eduardo devia' : ''}</span></div>
    </div>
    <button class="botao" data-acao="fim">Ir para o Início</button>`;
}

const CORPOS = [etapaData, etapaContas, etapaCartoes, etapaParceladas, etapaRecorrencias, etapaFaturas, etapaDivida, etapaPronto];

export function render(app) {
  const p = estado(app);
  const corpo = CORPOS[p.etapa](app, p);
  const nav = p.etapa < ETAPAS.length - 1
    ? `<div class="rodape-fixo"><div class="botoes">${p.etapa ? '<button class="botao-borda" data-acao="anterior">Voltar</button>' : ''}<button class="botao medio" data-acao="proxima">${p.etapa === 0 ? 'Gravar e seguir' : 'Seguir'}</button></div></div>`
    : '';
  return `<div class="tela sem-barra">${cabeca(app, p)}${corpo}</div>${nav}`;
}

export function aoDigitar(app, alvo, ev) {
  const p = estado(app);
  if (alvo.dataset.marca) return;
  const campo = alvo.dataset.campo;
  p.c[campo] = alvo.value;
  if ((alvo.tagName === 'SELECT' || alvo.type === 'date') && ev.type === 'change') app.redesenhar();
}

export function aoMontar(app, raiz) {
  raiz.querySelectorAll('[data-marca]').forEach(cx => cx.addEventListener('change', () => {
    const p = estado(app);
    p.marcadas[cx.dataset.marca][cx.dataset.codigo] = cx.checked;
  }));
}

/* --------------------------------------------------------------- toques */

function falha(app, texto) { const p = estado(app); p.erro = texto; app.redesenhar(); window.scrollTo(0, 0); }

function limpar(p, campos) { p.erro = ''; campos.forEach(k => { delete p.c[k]; }); }

export const acoes = {
  escolha(app, alvo) { estado(app).c[alvo.dataset.campo] = alvo.dataset.valor; app.redesenhar(); },
  anterior(app) { const p = estado(app); p.etapa = Math.max(0, p.etapa - 1); p.erro = ''; app.redesenhar(); window.scrollTo(0, 0); },
  proxima(app) {
    const p = estado(app), pontoAntes = ponto(app);
    if (p.etapa === 0) {
      if (!R.ehData(p.c.data)) return falha(app, 'Escolha o dia da troca.');
      const linhas = Dados.vista().configuracoes;
      const l = linhas.find(x => String(x.chave).trim().toLowerCase() === 'data do ponto de partida');
      if (l && l.valor !== p.c.data) app.salvar([Dados.op.alterar('configuracoes', l.chave, Object.assign({}, l, { valor: p.c.data }), app.grupo())]);
      else if (!l) app.salvar([Dados.op.inserir('configuracoes', { chave: 'data do ponto de partida', valor: p.c.data, explicacao: R.CONFIGS[1].explicacao }, app.grupo())]);
      app._sujo = true;
    }
    p.etapa = Math.min(ETAPAS.length - 1, p.etapa + 1);
    p.erro = '';
    app.redesenhar();
    window.scrollTo(0, 0);
    if (p.etapa === 1 && ponto(app) !== pontoAntes) oferecerDataDasContas(app);
  },
  'add-conta'(app) {
    const p = estado(app), nome = (p.c.nome || '').trim(), saldo = lerNumero(p.c.saldo || (p.c.tipo === 'Reserva' ? '0' : ''));
    if (!nome) return falha(app, 'Falta o nome da conta.');
    if (app.ctx.contas[nome] || app.ctx.cartoes[nome]) return falha(app, 'Já existe uma conta ou um cartão com esse nome.');
    if (saldo === null) return falha(app, 'Digite o saldo, mesmo que seja 0,00.');
    app.salvar([Dados.op.inserir('contas', { nome, tipo: p.c.tipo, dono: p.c.dono, saldoInicial: saldo, dataSaldo: ponto(app) || p.c.data || app.hoje, ativa: 'sim' }, app.grupo())], 'Conta adicionada');
    limpar(p, ['nome', 'saldo']);
    app._sujo = true;
    app.redesenhar();
  },
  'add-cartao'(app) {
    const p = estado(app), nome = (p.c.nome || '').trim(), limite = lerNumero(p.c.limite);
    const fe = parseInt(p.c.fechamento, 10), ve = parseInt(p.c.vencimento, 10);
    if (!nome) return falha(app, 'Falta o nome do cartão.');
    if (app.ctx.contas[nome] || app.ctx.cartoes[nome]) return falha(app, 'Já existe uma conta ou um cartão com esse nome.');
    if (limite === null) return falha(app, 'Digite o limite.');
    if (!(fe >= 1 && fe <= 31) || !(ve >= 1 && ve <= 31) || fe === ve) return falha(app, 'Confira os dias de fechamento e vencimento no app do banco.');
    if (!p.c.contaPaga) return falha(app, 'Escolha a conta que costuma pagar a fatura.');
    app.salvar([Dados.op.inserir('cartoes', { nome, dono: p.c.dono, limite, fechamento: fe, vencimento: ve, contaPaga: p.c.contaPaga, ativo: 'sim' }, app.grupo())], 'Cartão adicionado');
    limpar(p, ['nome', 'limite', 'fechamento', 'vencimento', 'contaPaga']);
    app._sujo = true;
    app.redesenhar();
  },
  'add-parcelada'(app) {
    const p = estado(app), ctx = app.ctx;
    const nome = (p.c.nome || '').trim(), total = lerNumero(p.c.total), n = parseInt(p.c.n, 10);
    const c = ctx.cartoes[p.c.cartao];
    if (!nome) return falha(app, 'Falta o nome.');
    if (!ctx.categorias[p.c.categoria]) return falha(app, 'Escolha a categoria.');
    if (!c) return falha(app, 'Escolha o cartão.');
    if (!R.ehData(p.c.dataCompra)) return falha(app, 'Escolha a data original da compra.');
    if (total === null || total <= 0) return falha(app, 'Digite o valor total da compra.');
    if (!(n >= 2 && n <= 48)) return falha(app, 'Parcelas de 2 a 48.');
    const pct = lerNumero(p.c.pct);
    const frac = p.c.deQuem === 'Casal' ? (pct === null ? ctx.config.divisaoPadrao : pct) / 100 : R.fracaoPadrao(p.c.deQuem);
    const compra = R.novoCodigo('C'), g = app.grupo();
    const ops = R.gerarParcelas({ data: p.c.dataCompra, valor: total, n, cartao: c, fracE: frac, pagador: c.dono, fatura1: primeiraFatura(R.faturaDaData(c, p.c.dataCompra), p) }).map(x => {
      const dados = linha({ codigo: R.novoCodigo('L'), data: x.data, tipo: 'despesa', nome, categoria: p.c.categoria, valor: x.valor, conta: c.nome,
        fatura: x.fatura, deQuem: p.c.deQuem, parteE: x.parteE, parteG: x.parteG, situacao: 'efetivado', parcela: x.parcela, compra, obs: 'compra anterior ao app' });
      return Dados.op.inserir('lancamentos', dados, g);
    });
    app.salvar(ops, n + ' parcelas lançadas');
    limpar(p, ['nome', 'total', 'n', 'dataCompra', 'fat1', 'pct']);
    app._sujo = true;
    app.redesenhar();
  },
  'nova-rec'(app) { app.formRec = null; app.ir('recorrencia/nova'); },
  ajustar(app, alvo) {
    const p = estado(app), ctx = app.ctx;
    const [cartao, mes] = alvo.dataset.chave.split('|');
    const valor = lerNumero(p.c['fat|' + alvo.dataset.chave]);
    if (valor === null) return falha(app, 'Digite o total que o banco mostra nessa fatura.');
    const f = R.faturaDoCartao(ctx, cartao, mes);
    const aj = ajusteExistente(app, cartao, mes);
    const marc = p.marcadas[alvo.dataset.chave] || {};
    const jaNoBanco = f.itens.filter(it => !it.virtual && it !== aj && it.tipo === 'despesa' && marc[it.codigo] !== false).reduce((s, it) => s + it._c, 0);
    const dif = R.cent(valor) - jaNoBanco;
    const g = app.grupo(), ops = [];
    if (aj) ops.push(Dados.op.apagar('lancamentos', aj.codigo, g));
    if (dif) {
      ops.push(Dados.op.inserir('lancamentos', linha({ codigo: R.novoCodigo('L'), data: ponto(app), tipo: 'ajuste', nome: 'Ajuste do ponto de partida',
        valor: R.real(dif), conta: cartao, fatura: mes, situacao: 'efetivado', obs: 'Banco mostrava ' + moeda(R.cent(valor)) }), g));
    }
    app.salvar(ops, 'Ajuste de ' + moeda(dif) + ' na fatura de ' + mesCurto(mes));
    p.erro = '';
    app._sujo = true;
    app.redesenhar();
  },
  'gravar-divida'(app) {
    const p = estado(app), v = lerNumero(p.c.divida || '0');
    if (v === null || v < 0) return falha(app, 'Digite quanto se devia, por exemplo 626,25.');
    const linhas = Dados.vista().configuracoes;
    const l = linhas.find(x => String(x.chave).trim().toLowerCase() === 'dívida no ponto de partida');
    const valor = p.c.quemDeve === 'Eduardo' ? -v : v;
    if (l) app.salvar([Dados.op.alterar('configuracoes', l.chave, Object.assign({}, l, { valor }), app.grupo())], 'Dívida de partida gravada');
    else app.salvar([Dados.op.inserir('configuracoes', { chave: 'dívida no ponto de partida', valor, explicacao: R.CONFIGS[2].explicacao }, app.grupo())], 'Dívida de partida gravada');
    app._sujo = true;
    p.etapa++;
    app.redesenhar();
  },
  fim(app) { app.formPonto = null; app.ir('inicio', { trocar: true }); }
};
