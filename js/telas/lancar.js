// Novo lançamento e edição. Abre direto no valor, com teclado de números.

import { R, esc, moeda, mesCurto, nomeMes, dataBR, dataCurta, rotuloData, centavosDeDigitos, lerNumero, ICONE, iconeDaCategoria } from '../formato.js';
import { campoValor, textoDeCentavos } from '../valor.js';
import { tresDeQuem, opcoesSelect, listaDeContas, complementoDaConta } from './comum.js';
import { semMovimento } from '../meses.js';
import { linha, itemPorCodigo, lancadoNoMes, oQueApagarFaz, ehParcela } from '../acoes.js';
import { opsDeMudanca, lancadosDesde, dataNoPeriodo } from '../mudar-recorrencia.js';
import { camposDoFim, resumoDoFim, fimDoForm, erroDoFim, mostrarAte, mudarAte, mudarVezes, lerVezes } from '../repeticao.js';
import { fracaoDasPartes } from '../divisao.js';
import { recorrenciaDoForm, comecoDaConta, podeEntrarSozinha, entraSozinha, mesesDesde, lancadosAMao } from '../repetir-lancamento.js';
import { podeMexer, acharGasto, acharPlano, noPlano, paraMarcar, dicaDoMarcado, opsDeMarcar } from '../planos.js';
import * as Dados from '../dados.js';

export const formulario = true;

const TIPOS_NOVO = [['despesa', 'Despesa'], ['receita', 'Receita'], ['transferência', 'Transferir'], ['acerto', 'Acerto']];

function formVazio(app) {
  return {
    modo: 'novo', tipo: 'despesa', valorCent: 0, negativo: false, nome: '', data: app.hoje, categoria: '', conta: '', destino: '',
    parcelas: 1, fat1: '', deQuem: 'Casal', divisao: { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 },
    repete: false, estimado: false, ate: '', vezes: 0, fim: '', automatica: false, obs: '', plano: '', tocado: {}, erro: ''
  };
}

// Abre o formulário vazio, ou já preenchido (estorno, transferência, acerto, compra de um plano).
export function novo(app, opcoes) {
  const f = formVazio(app);
  if (opcoes.tipo) f.tipo = opcoes.tipo;
  if (opcoes.conta) f.conta = opcoes.conta;
  if (opcoes.destino) f.destino = opcoes.destino;
  if (opcoes.valorCent) f.valorCent = opcoes.valorCent;
  if (opcoes.estornoDe) {
    const it = itemPorCodigo(app, opcoes.estornoDe);
    Object.assign(f, {
      tipo: 'despesa', negativo: true, valorCent: Math.abs(it._c), nome: it.nome, categoria: it.categoria, conta: it.conta,
      deQuem: it.deQuem, obs: 'estorno', estorno: true, plano: it.plano || '',
      divisao: divisaoDasLinhas(app, [it])
    });
  }
  if (opcoes.plano) preencherDoPlano(app, f, opcoes.plano);
  if (f.tipo === 'acerto') preencherAcerto(app, f);
  if (f.tipo === 'transferência' && !f.conta) f.conta = primeiraConta(app, opcoes.dono || app.pessoa);
  if (!f.conta && f.tipo !== 'acerto') f.conta = primeiraConta(app, app.pessoa, f.tipo === 'despesa');
  app.form = f;
  app.ir('lancar');
  focarValor();
}

/* A tela Conferir lança com o mesmo formulário, já preenchido com o que veio do banco: mostra só
   o que interessa numa folha e, se a pessoa quiser mudar mais coisas, abre ele inteiro. */
export function preenchido(app, s) {
  const f = Object.assign(formVazio(app), {
    tipo: s.tipo, valorCent: s.valorCent, negativo: s.negativo, nome: s.nome, data: s.data, conta: s.conta, destino: s.destino, categoria: s.categoria,
    parcelas: s.parcelas, fat1: s.fatura, deQuem: s.deQuem || 'Casal', obs: s.obs, destinoTocado: !!s.destino, tocado: { conta: true, deQuem: 'nome' }
  });
  if (s.fracE !== null) f.divisao = { modo: 'pct', pct: Math.round(s.fracE * 10000) / 100, parteECent: 0, frac: s.fracE };
  // O que voltou: no cartão é estorno; na conta, dinheiro recebido de volta.
  if (s.negativo) f[(contaObj(app, s.conta) || {}).ehCartao ? 'estorno' : 'volta'] = true;
  return f;
}
export function abrir(app, f) { app.form = f; app.ir('lancar'); }
export function oQueFalta(app, f) { return validar(app, f); }
export function opsDoForm(app, f) { return montarOps(app, f); }

// Muda de uma vez o que pede refazer as parcelas: o número delas, o valor, a data ou a fatura.
export function opsDeRefazer(app, { codigo, modo, parcelas, valorCent, data, fatura }) {
  const f = formDeEditar(app, codigo, modo);
  return f ? montarOps(app, Object.assign(f, { parcelas, valorCent, data, fat1: fatura })) : [];
}

function primeiraConta(app, dono, aceitaCartao) {
  const l = listaDeContas(app, (c, ehCartao) => c.dono === dono && (aceitaCartao || !ehCartao) && !c.ehVR);
  return l.length ? l[0].valor : '';
}

// O que o gasto do plano já sabe: categoria, conta e de quem.
function preencherDoPlano(app, f, codigo) {
  const p = acharGasto(app.ctx, codigo);
  f.plano = codigo;
  if (!p) return;
  Object.assign(f, { tipo: p._entra ? 'receita' : 'despesa', categoria: p.categoria, conta: p.conta, deQuem: p.deQuem });
  if (p.deQuem === 'Casal') f.divisao = { modo: 'pct', pct: Math.round(p._fracE * 10000) / 100, parteECent: 0 };
  f.tocado = { categoria: true, conta: !!p.conta, deQuem: true, divisao: true };
}

function preencherAcerto(app, f) {
  const d = R.divida(app.ctx).total;
  const devedor = d >= 0 ? 'Geovana' : 'Eduardo';
  f.conta = primeiraConta(app, devedor);
  f.destino = primeiraConta(app, devedor === 'Geovana' ? 'Eduardo' : 'Geovana');
  if (!f.valorCent) f.valorCent = Math.abs(d);
  f._sugerido = f.valorCent === Math.abs(d) ? f.valorCent : 0;
  f.nome = 'Acerto (Pix)';
}

// A divisão que está gravada, numa linha ou nas parcelas de uma compra. As partes exatas
// vão junto: enquanto ninguém mudar o valor nem a divisão, são elas que ficam.
function divisaoDasLinhas(app, linhas) {
  const l = linhas[0], c = contaObj(app, l.conta), soma = linhas.reduce((s, x) => ({ e: s.e + x._e, v: s.v + x._e + x._g }), { e: 0, v: 0 });
  if (l.deQuem !== 'Casal' || !soma.v) return { modo: 'padrao', pct: 50, parteECent: 0 };
  const frac = fracaoDasPartes(linhas.map(x => ({ v: Math.abs(x._e + x._g), e: Math.abs(x._e) })), app.ctx.config.divisaoPadrao, c && c.dono);
  return { modo: 'pct', pct: Math.round(frac * 10000) / 100, parteECent: 0, frac, exata: { valorCent: Math.abs(soma.v), e: Math.abs(soma.e) } };
}

// Editar um lançamento que já existe: só ele ("linha") ou a compra inteira.
export function editar(app, codigo, modo) {
  const f = formDeEditar(app, codigo, modo);
  if (!f) return;
  app.form = f;
  app.ir('editar/' + codigo);
}

function formDeEditar(app, codigo, modo) {
  const it = itemPorCodigo(app, codigo);
  if (!it) return null;
  const f = formVazio(app);
  const valor = R.ehNumero(it.valor) ? R.cent(it.valor) : 0;
  Object.assign(f, {
    modo, codigo, original: it, tipo: R.TIPOS.indexOf(it.tipo) >= 0 ? it.tipo : 'despesa', valorCent: Math.abs(valor), negativo: valor < 0,
    nome: it.nome, data: R.ehData(it.data) ? it.data : app.hoje, categoria: it.categoria, conta: it.conta, destino: it.destino,
    deQuem: it.deQuem || 'Casal', obs: it.obs, recorrencia: it.recorrencia, compra: it.compra, plano: planoDaLinha(app, it),
    divisao: it._e !== undefined ? divisaoDasLinhas(app, [it]) : { modo: 'padrao', pct: 50, parteECent: 0 }
  });
  f.planoAntes = f.plano;
  // Linha com problema: se as partes não fecham com o valor, a divisão volta ao padrão e a pessoa ajusta.
  if (it.motivos && (it.tipo === 'despesa' || it.tipo === 'receita')) {
    const fecha = R.ehNumero(it.parteE) && R.ehNumero(it.parteG) && R.cent(it.parteE) + R.cent(it.parteG) === valor;
    f.divisao = fecha ? divisaoDasLinhas(app, [{ conta: it.conta, deQuem: it.deQuem, _e: R.cent(it.parteE), _g: R.cent(it.parteG) }]) : { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 };
    if (['Casal', 'Eduardo', 'Geovana'].indexOf(f.deQuem) < 0) f.deQuem = 'Casal';
  }
  if (modo === 'compra') {
    const parcelas = app.ctx.todas.filter(l => l.compra === it.compra).sort((a, b) => (a.data < b.data ? -1 : 1));
    f.parcelas = parcelas.length;
    f.valorCent = parcelas.reduce((s, l) => s + R.cent(l.valor), 0);
    f.data = parcelas[0].data;
    f.parcelasOriginais = parcelas;
    // A compra que o banco começou a cobrar em outra fatura continua nela.
    if (it._ehCartao && R.ehMes(parcelas[0].fatura) && parcelas[0].fatura !== R.faturaDaData(app.ctx.cartoes[it.conta], f.data)) f.fat1 = parcelas[0].fatura;
    f.divisao = divisaoDasLinhas(app, parcelas.map(l => ({ conta: l.conta, deQuem: it.deQuem, _e: R.cent(l.parteE), _g: R.cent(l.valor) - R.cent(l.parteE) })));
    f.antes = fotoDaCompra(f);
  }
  return f;
}

// O gasto do plano que este lançamento é. O confirmado antes de existirem os planos só tem a
// ligação do outro lado.
function planoDaLinha(app, it) {
  const p = !it.plano && app.ctx.planejados.find(x => x.lancamento && (x.lancamento === it.codigo || x.lancamento === it.compra));
  return p ? p.codigo : it.plano || '';
}

// O que, mudado na compra inteira, obriga a refazer as parcelas. O resto (nome,
// categoria, de quem, observação) muda em cada uma, sem mexer no que já foi corrigido nela.
function fotoDaCompra(f) {
  return { parcelas: [f.valorCent, f.negativo, f.data, f.parcelas, f.conta, f.fat1].join('|'), divisao: [f.deQuem, JSON.stringify(f.divisao)].join('|') };
}

// Mudar uma ocorrência de recorrência: só este mês ou daqui em diante. Daqui em
// diante quem muda é a regra, então o formulário mostra o que está nela, e não o
// que foi corrigido só neste mês.
export function ocorrencia(app, it, modo) {
  const rec = app.ctx.recsPorCodigo[it.recorrencia];
  const f = formVazio(app);
  const de = modo === 'adiante' ? rec : it;
  const valor = modo === 'adiante' ? R.valorEstimado(app.ctx, rec) : R.cent(it.valor);
  Object.assign(f, {
    modo, original: it, rec, dataOcorrencia: it.data, tipo: de.tipo, valorCent: Math.abs(valor), valorDaRegra: Math.abs(valor), nome: de.nome,
    data: modo === 'adiante' ? dataNoPeriodo(rec, it.data) : it.data, categoria: de.categoria, conta: de.conta, deQuem: de.deQuem, obs: de.obs || '', recorrencia: rec.codigo,
    estimado: rec.valorE === 'estimado', codigo: it.virtual ? '' : it.codigo,
    divisao: rec.deQuem === 'Casal' ? { modo: 'pct', pct: Math.round(rec._fracE * 10000) / 100, parteECent: 0 } : { modo: 'padrao', pct: 50, parteECent: 0 }
  });
  app.form = f;
  app.ir('lancar');
}

function focarValor() {
  const i = document.querySelector('[data-campo="valor"]');
  if (i) i.focus();
}

/* ------------------------------------------------------------- desenho */

function titulo(f) {
  if (f.estorno) return 'Estorno';
  if (f.modo === 'novo') return 'Novo lançamento';
  if (f.modo === 'compra') return 'Compra inteira';
  if (f.modo === 'mes') return 'Mudar só este mês';
  if (f.modo === 'adiante') return 'Mudar daqui em diante';
  return 'Editar lançamento';
}

function contaObj(app, nome) { return app.ctx.contas[nome] || app.ctx.cartoes[nome] || null; }

// Receita costuma ser de uma pessoa só (salário, VR): enquanto ninguém mexer no
// "de quem", ela fica com o dono da conta. Dividida pelo casal, quem recebeu
// passaria a dever metade ao outro.
function deQuemDaReceita(app, f) {
  const mudouAgora = f.modo === 'novo' || (f.modo === 'linha' && f.original.tipo !== 'receita');
  if (!mudouAgora || f.tipo !== 'receita' || f.tocado.deQuem) return;
  const c = contaObj(app, f.conta);
  f.deQuem = c ? c.dono : app.pessoa;
}

function dicaParcelas(app, f) {
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || !R.ehData(f.data)) return '';
  if (f.parcelas > 1) return `${moeda(Math.floor(f.valorCent / f.parcelas))} cada`;
  // Ao editar, a compra à vista mostra a fatura no campo dela.
  return f.fat1 || (f.modo === 'linha' && podeParcelar(app, f)) ? '' : `na fatura de ${mesCurto(faturaDoForm(app, f))}`;
}

// Lançamento sozinho: nem parcela, nem mês de uma recorrência que ainda existe. Só ele
// pode trocar de tipo, virar parcelado ou passar a se repetir.
const sozinho = (app, l) => !ehParcela(app, l) && !app.ctx.recsPorCodigo[l.recorrencia];
const podeRepetir = (app, f) => f.parcelas === 1 && !f.negativo && (f.tipo === 'despesa' || f.tipo === 'receita') && (f.modo === 'novo' || (f.modo === 'linha' && sozinho(app, f.original)));
const podeTrocarTipo = (app, f) => f.modo === 'linha' && !f.negativo && (f.tipo === 'despesa' || f.tipo === 'receita') && sozinho(app, f.original);

// A fatura em que o lançamento vai ficar: a que a pessoa escolheu, a que já está gravada
// (enquanto a data e o cartão são os mesmos) ou a que a data indica.
function faturaDoForm(app, f) {
  const c = contaObj(app, f.conta), o = f.original;
  if (!c || !c.ehCartao || !R.ehData(f.data)) return '';
  if (f.fat1) return f.fat1;
  // Ajuste é de uma fatura escolhida: mudar a data dele não o leva para outra.
  if (f.modo === 'linha' && R.ehMes(o.fatura) && o.conta === f.conta && (o.data === f.data || o.tipo === 'ajuste')) return o.fatura;
  return R.faturaDaData(c, f.data);
}

// Parcelas só em despesa de cartão: na compra nova, na compra inteira e na compra
// à vista que já existe, que pode virar parcelada.
function podeParcelar(app, f) {
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || f.tipo !== 'despesa' || f.repete || f.negativo) return false;
  if (f.modo === 'linha') return sozinho(app, f.original);
  return f.modo === 'novo' || f.modo === 'compra';
}

// Fatura da primeira parcela, ou da compra à vista que já existe: a que a data indica ou,
// quando o banco cobrou em outra, a que a pessoa escolheu (f.fat1).
function campoPrimeiraFatura(app, f) {
  if (f.parcelas < 2 && !f.fat1 && f.modo !== 'linha') return '';
  const calculada = R.faturaDaData(contaObj(app, f.conta), f.data), atual = faturaDoForm(app, f);
  const meses = [-1, 0, 1, 2].map(k => R.somaMesesAoMes(calculada, k));
  if (!meses.includes(atual)) { meses.push(atual); meses.sort(); }
  const opcoes = meses.map(m => ({ valor: m, texto: mesCurto(m) + (m === calculada ? ' (pela data)' : '') }));
  return `<label class="campo"><span class="rot">${f.parcelas > 1 ? 'Primeira fatura' : 'Fatura'}</span><span class="val"><span>${mesCurto(atual)}</span><span class="ajuda">${atual !== calculada ? 'pela data seria ' + mesCurto(calculada) : 'pela data da compra'}</span></span>
    <select class="sobre" data-campo="fat1" aria-label="${f.parcelas > 1 ? 'Primeira fatura' : 'Fatura'}">${opcoesSelect(opcoes, atual)}</select></label>`;
}

// Data ou cartão mudou: a fatura escolhida continua se ainda está perto da calculada.
function conferirPrimeiraFatura(app, f) {
  if (!f.fat1) return;
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || !R.ehData(f.data)) { f.fat1 = ''; return; }
  const calculada = R.faturaDaData(c, f.data);
  if (f.fat1 < R.somaMesesAoMes(calculada, -1) || f.fat1 > R.somaMesesAoMes(calculada, 2)) f.fat1 = '';
  else escolherFatura(app, f, f.fat1);
}

// A escolha só fica marcada quando é diferente da fatura em que ele ficaria sem ela.
function escolherFatura(app, f, mes) {
  f.fat1 = '';
  if (R.ehMes(mes) && faturaDoForm(app, f) !== mes) f.fat1 = mes;
}

// Lançamento com data anterior à da conta não entra no saldo dela.
function avisoDataDaConta(app, f) {
  // Repetição que começou antes do app: o que já passou só entra na contagem.
  const comeco = f.repete ? comecoDaConta(app, f) : '';
  if (comeco && f.data < comeco) return `<div class="faixa-alerta"><p>${comeco === app.ctx.config.ponto ? 'O app' : '<strong>' + esc(f.conta) + '</strong>'} começa em ${R.dataCurta(comeco)}${comeco === app.ctx.config.ponto ? '' : ' no app'}. As vezes de antes disso só entram na contagem, sem virar lançamento.</p></div>`;
  const nomes = [f.conta, f.destino].filter(n => { const c = app.ctx.contas[n]; return c && c.dataSaldo && f.data < c.dataSaldo; });
  if (!nomes.length) return '';
  const c = app.ctx.contas[nomes[0]];
  return `<div class="faixa-alerta"><p><strong>${esc(c.nome)}</strong> começa em ${R.dataCurta(c.dataSaldo)} no app. Com data anterior, este lançamento fica fora do saldo dela.</p></div>`;
}

// Quanto é de cada um, numa frase. Sem valor digitado, só a proporção.
function textoDivisao(app, f) {
  const frac = fracaoE(app, f), p = partesEmCentavos(app, f, f.valorCent, (contaObj(app, f.conta) || {}).dono || 'Eduardo'), quanto = c => (f.valorCent ? ` (${moeda(c)})` : '');
  if (f.divisao.modo === 'valores') return `${moeda(f.divisao.parteECent)} do Eduardo e ${moeda(f.valorCent - f.divisao.parteECent)} da Geovana.`;
  const pct = Math.round(frac * 10000) / 100, numero = n => String(Math.round(n * 100) / 100).replace('.', ',');
  if (pct === 50) return 'Metade para cada' + (f.valorCent ? ': ' + moeda(p.e) : '') + '.';
  return `${numero(pct)}% do Eduardo${quanto(p.e)} e ${numero(100 - pct)}% da Geovana${quanto(p.g)}.`;
}

function fracaoE(app, f) {
  if (f.deQuem === 'Eduardo') return 1;
  if (f.deQuem === 'Geovana') return 0;
  if (f.divisao.modo === 'pct') return f.divisao.frac === undefined ? f.divisao.pct / 100 : f.divisao.frac;
  if (f.divisao.modo === 'valores') return f.valorCent ? f.divisao.parteECent / f.valorCent : 0.5;
  return app.ctx.config.divisaoPadrao / 100;
}

// "Recebi de volta" e Estornar, com o dinheiro entrando na conta de um: a parte do
// outro vira dívida, a não ser que já tenha sido mandada para ele.
function parteDoOutro(app, f) {
  const c = app.ctx.contas[f.conta];
  if (f.modo !== 'novo' || !f.negativo || f.tipo !== 'despesa' || !c || c.ehVR || c.ehReserva || !f.valorCent) return null;
  const p = partes(app, f, f.valorCent, c.dono), para = c.dono === 'Eduardo' ? 'Geovana' : 'Eduardo';
  const cent = R.cent(para === 'Eduardo' ? p.parteE : p.parteG);
  if (cent <= 0) return null;
  const contas = listaDeContas(app, (x, cartao) => !cartao && x.dono === para && !x.ehVR);
  const destino = contas.some(x => x.valor === f.destino) ? f.destino : contas.length === 1 || !f.destinoTocado ? (contas[0] || {}).valor || '' : '';
  return { cent, de: c.dono, para, contas, destino };
}

function campoParteDoOutro(app, f) {
  const o = parteDoOutro(app, f);
  if (!o) return '';
  const eu = o.de === app.pessoa, quem = o.de === 'Geovana' ? 'a Geovana' : 'o Eduardo';
  const pergunta = eu ? `Já mandou a parte ${o.para === 'Geovana' ? 'da Geovana' : 'do Eduardo'}?` : `${quem[0].toUpperCase() + quem.slice(1)} já mandou a sua parte?`;
  const quanto = `<span class="sem-quebra">${moeda(o.cent)}</span>`;
  // Sem resposta marcada: o Salvar cobra, para a pergunta não passar batida.
  const dica = f.mandou === true ? `o app lança junto o acerto de ${quanto}` : f.mandou === false ? `${eu ? 'você' : quem} fica devendo ${quanto}` : `são ${quanto}`;
  const botao = (v, t) => `<button class="pilula" data-acao="mandou" data-valor="${v}" aria-pressed="${f.mandou === (v === 'sim')}">${t}</button>`;
  return `<div class="parte-do-outro"><div class="campo mandou" data-campo="mandou"><span class="rot"><strong>${pergunta}</strong><span class="lbl">${dica}</span></span>
      <div class="pilulas" role="group" aria-label="${pergunta}">${botao('sim', 'Sim')}${botao('nao', 'Não')}</div></div>
    ${f.mandou ? campoSelect('Entrou em', 'destino', o.destino, opcoesSelect(o.contas, o.destino, 'Escolha'), 'Escolha') : ''}</div>`;
}

function rotuloValor(app, f) {
  if (f.tipo === 'ajuste') return 'Valor do ajuste';
  if (f.tipo === 'pagamento de fatura') return 'Valor pago';
  if (f.volta) return 'Valor que voltou';
  if (f.estorno || f.negativo) return 'Valor do estorno';
  const c = contaObj(app, f.conta);
  if (f.tipo === 'despesa' && c && c.ehCartao && (f.parcelas > 1 || f.modo === 'compra')) return 'Valor total da compra';
  if (f.tipo === 'acerto') return 'Valor do acerto';
  if (f.tipo === 'transferência') return 'Valor da transferência';
  if (f.repete) return 'Valor de cada vez';
  return 'Valor';
}

// A cor do tipo escolhido, a mesma da lista: terracota no que sai, verde no que entra
// (e no que volta) e cinza entre contas.
function cor(f) {
  if (f.tipo === 'despesa') return f.negativo ? 'entra' : 'sai';
  return f.tipo === 'receita' ? 'entra' : 'neutra';
}

// O sinal fica fora do campo, com a cara da lista: − no que sai, + no que entra ou volta.
function sinalDoValor(f) {
  if (f.tipo === 'despesa') return f.negativo ? '+' : '\u2212';
  if (f.negativo) return '\u2212';
  return f.tipo === 'receita' || f.tipo === 'ajuste' ? '+' : '';
}

// O valor que não cabe na letra grande.
const VALOR_LONGO = 12;
function campoDoValor(app, f) {
  const texto = 'R$ ' + textoDeCentavos(f.valorCent), rotulo = rotuloValor(app, f), sinal = sinalDoValor(f);
  // O texto escondido dá a largura do campo, para o sinal ficar encostado no valor.
  return `<div class="valor-grande"><p class="rotulo">${rotulo}</p>
    <label class="quanto${f.valorCent ? '' : ' vazio-valor'}${texto.length > VALOR_LONGO ? ' longo' : ''}">${sinal ? `<span class="sinal" aria-hidden="true">${sinal}</span>` : ''}<span class="medida"><span class="espelho" aria-hidden="true">${texto}</span>
      <input class="mostra num" type="text" inputmode="numeric" autocomplete="off" data-valor="R$" data-campo="valor" value="${texto}" aria-label="${rotulo}${sinal === '+' ? ', entra' : sinal ? ', sai' : ''}"></span></label></div>`;
}

function campoData(f, rotulo = 'Data', travada) {
  if (travada) return `<div class="campo"><span class="rot">${rotulo}</span><span class="val"><span>${esc(rotuloData(f.data, f.hoje))}</span><span class="ajuda">da recorrência</span></span></div>`;
  return `<label class="campo"><span class="rot">${rotulo}</span><span class="val"><span>${esc(rotuloData(f.data, f.hoje))}</span></span>
    <input class="sobre" type="date" data-campo="data" value="${esc(f.data)}" aria-label="${rotulo}"></label>`;
}

function campoSelect(rotulo, campo, valor, opcoes, vazio, ajuda) {
  return `<label class="campo"><span class="rot">${rotulo}</span><span class="val"><span>${esc(valor || vazio)}</span>${ajuda ? `<span class="ajuda">${ajuda}</span>` : ''}</span>
    <select class="sobre" data-campo="${campo}" aria-label="${rotulo}">${opcoes}</select></label>`;
}

const campoObs = f => `<div class="campo"><span class="rot">Observação</span><input class="texto" type="text" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional" autocomplete="off" enterkeyhint="done"></div>`;

const chave = (acao, ligada, rotulo, dica) => `<div class="campo"><span class="rot">${rotulo}${dica ? `<br><span class="lbl">${dica}</span>` : ''}</span><button class="chave-liga" role="switch" data-acao="${acao}" aria-checked="${ligada}" aria-label="${rotulo}"><span></span></button></div>`;

// As categorias em desenho, numa fileira que desliza. As que vocês mais lançam vêm
// antes: recorrência entra sozinha e não conta, e compra parcelada conta uma vez.
function campoCategoria(app, f) {
  const usos = {};
  app.ctx.todas.forEach(l => { if (l.tipo === f.tipo && !l.recorrencia && !(l.compra && !/^1\//.test(l.parcela))) usos[l.categoria] = (usos[l.categoria] || 0) + 1; });
  const cats = app.ctx.listaCategorias.filter(x => x.tipo === f.tipo && (x.ativa || x.nome === f.categoria)).map(x => x.nome).sort((a, b) => (usos[b] || 0) - (usos[a] || 0));
  const rotulo = f.volta ? 'Categoria do gasto' : 'Categoria';
  return `<div class="campo-cheio" data-campo="categoria"><p class="rot">${rotulo}</p>
    <div class="fileira" role="group" aria-label="${rotulo}">${cats.map(nome => `<button class="cat-op" data-acao="categoria" data-nome="${esc(nome)}" aria-pressed="${nome === f.categoria}"><span class="bola" aria-hidden="true">${iconeDaCategoria(nome, f.tipo)}</span><span>${esc(nome)}</span></button>`).join('')}
      <button class="cat-op nova" data-acao="nova-categoria"><span class="bola" aria-hidden="true">${ICONE.mais}</span><span>Nova</span></button></div></div>`;
}

// Em "É de um plano?" não entra o que se repete, nem uma parcela sozinha: a marca é da compra.
const podeMarcar = (app, f) => podeMexer() && !f.repete && (f.modo === 'novo' || f.modo === 'compra' || (f.modo === 'linha' && !f.original.recorrencia && !ehParcela(app, f.original)));
const planosDoForm = (app, f) => (podeMarcar(app, f) ? paraMarcar(app, f, f.plano) : []);
function planoDoForm(app, f) {
  // A marca de um plano que não existe mais fica como está.
  if (!podeMarcar(app, f) || (f.plano && !acharGasto(app.ctx, f.plano) && !acharPlano(app.ctx, f.plano))) return f.modo === 'mes' || f.modo === 'adiante' || f.repete ? '' : (f.original || {}).plano || '';
  return planosDoForm(app, f).some(o => o.valor === f.plano) ? f.plano : '';
}

function dicaDoPlano(app, f) {
  const o = f.original, ls = f.modo === 'compra' ? f.parcelasOriginais : o ? [o] : [];
  const jaEra = f.plano && f.plano === f.planoAntes ? ls.reduce((s, l) => s + Math.abs(R.cent(l.valor)) * (f.negativo ? -1 : 1), 0) : 0;
  return dicaDoMarcado(app, f.plano, f.negativo ? -f.valorCent : f.valorCent, jaEra);
}

// Só aparece com um plano valendo que tenha onde marcar.
function campoPlano(app, f) {
  const lista = planosDoForm(app, f);
  if (!lista.length) return '';
  const atual = planoDoForm(app, f), p = acharGasto(app.ctx, atual), juntar = acharPlano(app.ctx, atual);
  return campoSelect('É de um plano?', 'plano', p ? noPlano(p) : juntar ? juntar.nome : '', opcoesSelect(lista, atual, 'Não'), 'Não', atual ? `<span data-dica="plano">${esc(dicaDoPlano(app, f))}</span>` : '');
}

// Quem fica com o gasto (ou com a receita) e, no do casal, quanto é de cada um.
function campoDeQuem(app, f) {
  const dica = f.deQuem === 'Casal' ? textoDivisao(app, f) : f.deQuem === app.pessoa ? 'Fica só com você.' : `Fica só com ${app.outra === 'Geovana' ? 'a Geovana' : 'o Eduardo'}.`;
  return `<div class="campo-cheio"><p class="rot">De quem</p>
    ${tresDeQuem(app, f.deQuem)}
    <div class="divisao"><p data-dica="divisao">${esc(dica)}</p>${f.deQuem === 'Casal' ? '<button class="botao-texto" data-acao="divisao">Mudar divisão</button>' : ''}</div></div>`;
}

function campoParcelas(app, f) {
  return `<div class="campo"><span class="rot">Parcelas<br><span class="lbl" data-dica="parcelas">${dicaParcelas(app, f)}</span></span>
    <div class="passo"><button data-acao="parcelas" data-delta="-1" aria-label="Menos uma parcela">${ICONE.menos}</button><span class="num">${f.parcelas}x</span><button data-acao="parcelas" data-delta="1" aria-label="Mais uma parcela">${ICONE.mais}</button></div></div>${campoPrimeiraFatura(app, f)}`;
}

// O que explica a mudança que está sendo feita, antes dos campos.
function explicacoes(app, f, mostraParcelas) {
  let h = '';
  if (f.original && f.original.motivos) h += `<div class="faixa-erro"><span>Na planilha: ${esc(f.original.motivos.join('; '))}.</span></div>`;
  if (f.modo === 'adiante') {
    const n = lancadosDesde(app.ctx, f.rec, f.dataOcorrencia);
    h += `<p class="explica">Vale a partir de ${esc(dataCurta(f.data))}, e o que foi lançado antes fica como está.${n ? (n === 1 ? ' O mês já lançado daí em diante muda junto.' : ' Os ' + n + ' meses já lançados daí em diante mudam junto.') : ''}${n && f.estimado && f.rec.valorE === 'estimado' ? ' Só o valor pago em cada um continua o mesmo.' : ''}</p>`;
  }
  if (f.modo === 'compra') h += `<p class="explica">Nome, categoria, de quem e observação mudam nas ${f.parcelasOriginais.length} parcelas. Se mudar o valor, a data, a conta ou o número de parcelas, o app refaz todas.</p>`;
  if (f.modo === 'linha' && mostraParcelas && f.parcelas > 1) h += `<p class="explica">Ao salvar, esta compra à vista vira ${f.parcelas} parcelas, contadas da data da compra. O valor é o total.</p>`;
  if (f.erro && !f.erroCampo) h += `<p class="erro-texto">${esc(f.erro)}</p>`;
  return h;
}

// Despesa, receita e o que voltou.
function camposDoGasto(app, f, c, mostraParcelas) {
  const contas = listaDeContas(app, (x, cartao) => f.tipo === 'despesa' || !cartao);
  if (f.conta && !contas.some(x => x.valor === f.conta)) contas.push({ valor: f.conta, texto: f.conta });
  // A fatura aparece uma vez só: embaixo das parcelas, quando elas aparecem.
  const ajuda = [esc(complementoDaConta(c)), c && c.ehCartao && !mostraParcelas && f.parcelas === 1 && !app.ctx.recsPorCodigo[f.recorrencia] ? dicaParcelas(app, f) : ''].filter(Boolean).join('<br>');
  const data = campoData(f, f.repete ? 'Primeira vez' : 'Data', f.modo === 'mes' || f.modo === 'adiante') + avisoDataDaConta(app, f);
  const parte = `<div data-parte style="display:contents">${campoParteDoOutro(app, f)}</div>`;
  return `<div class="campo"><span class="rot">Nome</span><input class="texto" type="text" data-campo="nome" value="${esc(f.nome)}" placeholder="${f.volta ? 'o que tinha sido pago' : 'estabelecimento ou gasto'}" autocomplete="off" enterkeyhint="done"></div>
    <div class="sugestoes" data-sugestoes></div>
    ${campoCategoria(app, f)}
    ${campoSelect(f.volta ? 'Voltou para' : f.tipo === 'receita' ? 'Entra em' : 'Conta ou cartão', 'conta', f.conta, opcoesSelect(contas, f.conta, 'Escolha'), 'Escolha', ajuda)}
    ${mostraParcelas ? campoParcelas(app, f) : ''}
    ${campoPlano(app, f)}
    ${f.negativo && f.modo === 'novo' ? campoDeQuem(app, f) + parte + data : data + campoDeQuem(app, f) + parte}
    ${podeRepetir(app, f) ? chave('repete', f.repete, 'Repete todo mês', mesesDesde(app, f)) : ''}
    ${f.repete ? camposDoFim(app, f, f.data, 'mensal', f.valorCent) : ''}
    ${f.repete || f.modo === 'adiante' ? chave('estimado', f.estimado, 'O valor varia', 'usa a média do que foi pago') : ''}
    ${f.repete && podeEntrarSozinha(app, f) ? chave('automatica', entraSozinha(app, f), 'Entra sozinha na data', 'para débito automático, sem confirmar') : ''}
    ${campoObs(f)}
    ${f.volta ? '<p class="nota-form">Diminui o gasto da categoria e não conta como receita. Se o gasto foi do casal, o app divide a devolução entre vocês.</p>' : ''}`;
}

// Ajuste e pagamento de fatura: valor, data e observação. No pagamento, também a conta de
// onde o dinheiro saiu, entre as do dono do cartão.
function camposDoAcertoDeConta(app, f) {
  const ajuste = f.tipo === 'ajuste', { dono } = contaObj(app, f.destino) || {};
  const contas = ajuste ? [] : listaDeContas(app, (c, cartao) => !cartao && !c.ehVR && c.dono === dono);
  if (!ajuste && f.conta && !contas.some(x => x.valor === f.conta)) contas.push({ valor: f.conta, texto: f.conta });
  return `${ajuste ? `<div class="campo"><span class="rot">Conta ou cartão</span><span class="val"><span>${esc(f.conta)}</span></span></div>` : campoSelect('Sai da conta', 'conta', f.conta, opcoesSelect(contas, f.conta, 'Escolha'), 'Escolha')}
    ${ajuste ? '' : `<div class="campo"><span class="rot">Fatura</span><span class="val"><span>${esc(f.destino)}, ${R.ehMes(f.original.fatura) ? mesCurto(f.original.fatura) : '?'}</span></span></div>`}
    ${campoData(f)}${ajuste ? '' : avisoDataDaConta(app, f)}${campoObs(f)}
    <p class="nota-form">${ajuste ? 'O ajuste corrige a diferença para o banco e não conta como gasto. Valor negativo diminui o saldo ou a fatura.' : 'O pagamento abate a fatura e não conta como gasto de novo.'}</p>
    ${ajuste ? `<button class="botao-texto" data-acao="sinal">${f.negativo ? 'Trocar para positivo' : 'Trocar para negativo'}</button>` : ''}`;
}

// Transferência e acerto: de uma conta para outra.
function camposDaTroca(app, f, c) {
  const ehAcerto = f.tipo === 'acerto', dono = c ? c.dono : null, d = contaObj(app, f.destino);
  const origem = listaDeContas(app, (x, cartao) => !cartao, !ehAcerto);
  const destinos = listaDeContas(app, (x, cartao) => !cartao && x.nome !== f.conta && (!dono || (ehAcerto ? x.dono !== dono : x.dono === dono)), !ehAcerto);
  const de = dono || (d ? (d.dono === 'Geovana' ? 'Eduardo' : 'Geovana') : app.pessoa);
  return `${ehAcerto ? `<p class="de-para">${de === 'Geovana' ? 'Da Geovana para o Eduardo' : 'Do Eduardo para a Geovana'}</p>` : ''}
    ${campoSelect(ehAcerto ? 'Sai de' : 'De', 'conta', f.conta, opcoesSelect(origem, f.conta, 'Escolha'), 'Escolha')}
    ${campoSelect(ehAcerto ? 'Entra em' : 'Para', 'destino', f.destino, opcoesSelect(destinos, f.destino, 'Escolha'), 'Escolha')}
    ${ehAcerto ? '' : campoPlano(app, f)}
    ${campoData(f)}${avisoDataDaConta(app, f)}${campoObs(f)}
    <p class="nota-form">${ehAcerto ? 'O acerto abate o que um deve ao outro e não conta como gasto.' : 'Transferência entre contas da mesma pessoa não conta como gasto nem como receita. Entre vocês dois, use o acerto.'}</p>`;
}

export function render(app) {
  const f = app.form;
  if (!f) { setTimeout(() => app.ir('inicio', { trocar: true })); return '<div class="tela"></div>'; }
  f.hoje = app.hoje;
  const c = contaObj(app, f.conta), mostraParcelas = podeParcelar(app, f), escolheTipo = f.modo === 'novo' && !f.estorno, trocaTipo = podeTrocarTipo(app, f);
  // Ao editar, só despesa e receita: transferência e acerto têm outros campos.
  const tipos = escolheTipo || trocaTipo ? `<div class="tipos${trocaTipo ? ' dois' : ''}" role="group" aria-label="Tipo">${TIPOS_NOVO.slice(0, trocaTipo ? 2 : 4).map(([v, t]) => `<button data-acao="tipo" data-valor="${v}" aria-pressed="${(f.volta ? 'receita' : f.tipo) === v}">${t}</button>`).join('')}</div>` : '';
  const origem = escolheTipo && (f.tipo === 'receita' || f.volta) ? `<div class="pilulas que-dinheiro" role="group" aria-label="Que dinheiro é este">
      <button class="pilula" data-acao="volta" data-valor="" aria-pressed="${!f.volta}">Dinheiro novo</button><button class="pilula" data-acao="volta" data-valor="1" aria-pressed="${!!f.volta}">Recebi de volta</button></div>` : '';
  const campos = f.tipo === 'despesa' || f.tipo === 'receita' ? camposDoGasto(app, f, c, mostraParcelas)
    : f.tipo === 'ajuste' || f.tipo === 'pagamento de fatura' ? camposDoAcertoDeConta(app, f) : camposDaTroca(app, f, c);
  return `<div class="tela com-topo cor-${cor(f)}"><section class="topo" aria-label="Tipo e valor">
      <div class="barra-topo"><button class="icone-botao" data-acao="fechar" aria-label="Fechar">${ICONE.fechar}</button><h1>${titulo(f)}</h1></div>
      ${tipos}${campoDoValor(app, f)}</section>
    <div class="papel lancando">${origem}${explicacoes(app, f, mostraParcelas)}${campos}
      ${f.modo === 'linha' || f.modo === 'compra' ? `<button class="botao-texto perigo" data-acao="apagar">${f.modo === 'compra' ? 'Apagar a compra inteira' : (oQueApagarFaz(app, f.original) || {}).rotulo || 'Apagar este lançamento'}</button>` : ''}</div>
  </div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar">Salvar</button></div></div>`;
}

export function aoMontar(app, raiz) {
  atualizarSugestoes(app, raiz);
  mostrarCategoria(app, raiz);
  marcarErro(app, raiz);
}

// A tela é refeita a cada toque: a fileira volta para onde estava, ou vai até a
// categoria que acabou de ser escolhida (pelo nome sugerido, por exemplo).
function mostrarCategoria(app, raiz) {
  const f = app.form, fileira = raiz.querySelector('.fileira');
  if (!f || !fileira) return;
  const escolhida = fileira.querySelector('[aria-pressed="true"]');
  if (escolhida && f._fileiraDe !== f.categoria) fileira.scrollLeft = escolhida.offsetLeft - (fileira.clientWidth - escolhida.offsetWidth) / 2;
  else fileira.scrollLeft = f._fileira || 0;
  f._fileiraDe = f.categoria;
  f._fileira = fileira.scrollLeft;
  fileira.addEventListener('scroll', () => { f._fileira = fileira.scrollLeft; }, { passive: true });
}

// Aviso de campo faltando: aparece em vermelho no próprio campo.
function marcarErro(app, raiz) {
  const f = app.form;
  if (!f || !f.erro || !f.erroCampo) return;
  const campo = raiz.querySelector(`[data-campo="${f.erroCampo}"]`);
  const caixa = campo && (campo.closest('.valor-grande') || campo.closest('.campo, .campo-cheio'));
  if (!caixa) return;
  const aviso = document.createElement('p');
  aviso.className = 'erro-campo';
  aviso.setAttribute('role', 'alert');
  aviso.textContent = f.erro;
  if (caixa.classList.contains('valor-grande') || caixa.classList.contains('ate-quando')) caixa.appendChild(aviso);
  else { caixa.classList.add('erro'); caixa.insertAdjacentElement('afterend', aviso); }
}

// Ao tocar em Salvar, o campo que falta vem para o meio da tela.
function irAteOErro() {
  const aviso = document.querySelector('.erro-campo'), behavior = semMovimento() ? 'auto' : 'smooth';
  if (aviso) aviso.scrollIntoView({ block: 'center', behavior });
  else window.scrollTo({ top: 0, behavior });
}

function limparErro(app, campo) {
  const f = app.form;
  if (!f || !f.erroCampo || f.erroCampo !== campo) return;
  f.erro = ''; f.erroCampo = '';
  document.querySelectorAll('.erro-campo').forEach(e => e.remove());
  document.querySelectorAll('.campo.erro, .campo-cheio.erro').forEach(e => e.classList.remove('erro'));
}

// A transferência que completa o que se guarda no mês ganha um recado só dela.
// "antes" é o que faltava para cada um.
function jaGuardou(app, mes, antes) {
  const { ctx } = app, { guarda } = ctx.config, nome = R.nomeDoMes(mes).split(' ')[0];
  const quem = R.PESSOAS.filter((p, k) => antes[k] > 0 && !R.faltaGuardar(ctx, mes, p));
  if (!quem.length) return '';
  const pct = String(guarda[quem[0]]).replace('.', ',') + '% de ' + nome;
  if (guarda.Eduardo === guarda.Geovana && !R.faltaGuardar(ctx, mes)) return 'Os dois já guardaram os ' + pct;
  return quem[0] === app.pessoa ? 'Você já guardou os seus ' + pct : (quem[0] === 'Geovana' ? 'A ' : 'O ') + quem[0] + ' já guardou os ' + pct;
}

/* ----------------------------------------------------------- digitação */

// Só nomes já usados em despesa ou receita: ajuste, acerto, transferência e
// pagamento de fatura não servem de sugestão num lançamento novo.
function nomesParaSugerir(ctx) {
  const usados = new Set(ctx.todas.filter(l => l.tipo === 'despesa' || l.tipo === 'receita').map(l => l.nome));
  return R.nomesSugeridos(ctx).filter(n => usados.has(n.nome));
}

function atualizarSugestoes(app, raiz) {
  const caixa = raiz.querySelector('[data-sugestoes]');
  if (caixa && app.form) caixa.innerHTML = sugestoesDeNome(app, app.form);
}

export function sugestoesDeNome(app, f) {
  const termo = (f.nome || '').trim().toLowerCase();
  if (!termo || f._escolheuNome === f.nome) return '';
  const todos = nomesParaSugerir(app.ctx);
  const comeca = todos.filter(n => n.nome.toLowerCase().startsWith(termo));
  const contem = todos.filter(n => !n.nome.toLowerCase().startsWith(termo) && n.nome.toLowerCase().includes(termo));
  const lista = comeca.concat(contem).filter(n => n.nome !== f.nome).slice(0, 5);
  return lista.map(n => {
    const u = R.ultimoUso(app.ctx, n.nome, app.pessoa);
    return `<button data-acao="sugestao" data-nome="${esc(n.nome)}"><span>${esc(n.nome)}</span><span class="lbl">${u && f.modo === 'novo' ? esc(u.categoria + ' · ' + u.conta) : ''}</span></button>`;
  }).join('');
}

export function preencherPeloNome(app, nome, f = app.form) {
  const u = R.ultimoUso(app.ctx, nome, app.pessoa);
  f.nome = u ? u.nome : nome;
  f._escolheuNome = f.nome;
  // Num lançamento que já existe, trocar o nome troca só o nome.
  if (!u || f.modo !== 'novo') return;
  if (u.tipo === f.tipo) {
    // O que a pessoa já escolheu nesta tela fica; o nome preenche o resto.
    if (app.ctx.categorias[u.categoria] && !f.tocado.categoria) f.categoria = u.categoria;
    if (!f.volta && !f.tocado.conta && contaObj(app, u.conta) && (f.tipo === 'despesa' || !contaObj(app, u.conta).ehCartao)) f.conta = u.conta;
    const escolheu = f.tocado.deQuem === true;
    if (!escolheu) f.deQuem = u.deQuem || f.deQuem;
    // O "de quem" da última vez com esse nome vale como escolha da pessoa.
    if (u.deQuem && !escolheu) f.tocado.deQuem = 'nome';
    if (f.deQuem === 'Casal' && u.deQuem === 'Casal' && !f.tocado.divisao) {
      const { pct } = divisaoDasLinhas(app, [u.linha]);
      f.divisao = pct === app.ctx.config.divisaoPadrao ? { modo: 'padrao', pct, parteECent: 0 } : { modo: 'pct', pct, parteECent: 0 };
    }
  }
}

export function aoDigitar(app, alvo, ev) {
  const f = app.form;
  if (!f) return;
  const campo = alvo.dataset.campo;
  const raiz = document.getElementById('app');
  limparErro(app, campo);
  if (campo === 'valor') {
    const antes = f.valorCent;
    f.valorCent = centavosDeDigitos(alvo.value);
    const quanto = alvo.closest('.quanto');
    quanto.classList.toggle('vazio-valor', !f.valorCent);
    quanto.classList.toggle('longo', alvo.value.length > VALOR_LONGO);
    quanto.querySelector('.espelho').textContent = alvo.value;
    // Ao sair do campo o valor já é este: refazer a tela agora perderia o toque num botão.
    if (f.valorCent === antes) return;
    const dp = raiz.querySelector('[data-dica="parcelas"]');
    if (dp) dp.innerHTML = dicaParcelas(app, f);
    const dd = raiz.querySelector('[data-dica="divisao"]');
    if (dd && f.deQuem === 'Casal') dd.textContent = textoDivisao(app, f);
    const dpl = raiz.querySelector('[data-dica="plano"]');
    if (dpl) dpl.textContent = dicaDoPlano(app, f);
    refazerResumo(app, raiz);
    const parte = raiz.querySelector('[data-parte]');
    if (parte) parte.innerHTML = campoParteDoOutro(app, f);
    return;
  }
  if (campo === 'vezes') { lerVezes(f, alvo.value); refazerResumo(app, raiz); return; }
  if (campo === 'nome') {
    f.nome = alvo.value;
    if (ev.type === 'change') {
      const existe = nomesParaSugerir(app.ctx).find(n => n.nome.toLowerCase() === f.nome.trim().toLowerCase());
      if (existe && f._escolheuNome !== existe.nome && f.modo === 'novo') { preencherPeloNome(app, existe.nome); app.redesenhar(); }
      return;
    }
    atualizarSugestoes(app, raiz);
    return;
  }
  if (campo === 'obs') { f.obs = alvo.value; return; }
  // Seletores e data só valem quando a escolha termina, para não fechar o seletor no meio.
  if (ev.type !== 'change') return;
  if (campo === 'data') { if (R.ehData(alvo.value)) f.data = alvo.value; conferirPrimeiraFatura(app, f); app.redesenhar(); return; }
  if (campo === 'fim') { f.fim = R.ehData(alvo.value) ? alvo.value : ''; app.redesenhar(); return; }
  if (campo === 'fat1') { escolherFatura(app, f, alvo.value); app.redesenhar(); return; }
  if (campo === 'conta') {
    const antes = contaObj(app, f.conta);
    f.conta = alvo.value; f.tocado.conta = true;
    const c = contaObj(app, f.conta);
    if (!c || !c.ehCartao) f.parcelas = 1;
    conferirPrimeiraFatura(app, f);
    if (f.tipo === 'acerto' || f.tipo === 'transferência') {
      const d = contaObj(app, f.destino);
      // Acerto saindo da conta do outro: o sentido se inverte, e a conta que pagava recebe.
      if (d && c && (f.tipo === 'acerto' ? d.dono === c.dono : d.dono !== c.dono)) f.destino = f.tipo === 'acerto' && antes && antes.dono !== c.dono ? antes.nome : '';
    }
    deQuemDaReceita(app, f);
    app.redesenhar(); return;
  }
  if (campo === 'destino') { f.destino = alvo.value; f.destinoTocado = true; app.redesenhar(); return; }
  if (campo === 'plano') { f.plano = alvo.value; app.redesenhar(); }
}

function refazerResumo(app, raiz) {
  const f = app.form, dica = raiz.querySelector('[data-dica="fim"]');
  if (dica) dica.innerHTML = resumoDoFim(app, f, f.data, 'mensal', f.valorCent);
}

function novaCategoria(app) {
  const f = app.form;
  app.abrirFolha({
    manter: true,
    html: `<h2>Nova categoria de ${esc(f.tipo)}</h2>
      <p class="explica">As categorias valem para os dois. Prefira poucas, e use o nome para o detalhe.</p>
      <input class="entrada" data-folha="nome" placeholder="Nome da categoria" autocomplete="off">
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="criar">Criar</button>`,
    aoMontar: el => el.querySelector('[data-folha="nome"]').focus(),
    acoes: {
      criar: (alvo, ev, el) => {
        const nome = el.querySelector('[data-folha="nome"]').value.trim();
        if (!nome) return;
        if (app.ctx.categorias[nome]) { el.querySelector('[data-folha="erro"]').textContent = 'Essa categoria já existe.'; return; }
        if (/^outros?$/i.test(nome)) { el.querySelector('[data-folha="erro"]').textContent = 'Combinado de vocês: sem categoria "Outros". Escolha um nome que diga o que é.'; return; }
        app.salvar([{ aba: 'categorias', tipo: 'inserir', chave: nome, grupo: app.grupo(), dados: { nome, tipo: f.tipo, ativa: 'sim' } }]);
        app._sujo = true;
        f.categoria = nome;
        f.tocado.categoria = true;
        app.fecharFolha();
        app.redesenhar();
      }
    }
  });
}

// Despesa que era receita, ou o contrário, num lançamento que já existe. O que estava em
// cada tipo fica guardado: quem toca no outro e volta encontra tudo como deixou.
const DO_TIPO = ['conta', 'categoria', 'deQuem', 'parcelas', 'fat1', 'repete', 'plano'];
function trocarTipo(app, f, tipo) {
  if (f.tipo === tipo) return;
  f._doTipo = Object.assign({}, f._doTipo, { [f.tipo]: Object.fromEntries(DO_TIPO.map(k => [k, f[k]])) });
  f.tipo = tipo; f.erro = ''; f.erroCampo = '';
  if (f._doTipo[tipo]) { Object.assign(f, f._doTipo[tipo]); return; }
  Object.assign(f, { parcelas: 1, fat1: '', repete: false, plano: '' });
  if ((app.ctx.categorias[f.categoria] || {}).tipo !== tipo) f.categoria = '';
  const c = contaObj(app, f.conta);
  if (tipo === 'receita' && (!c || c.ehCartao)) f.conta = primeiraConta(app, c ? c.dono : app.pessoa);
  deQuemDaReceita(app, f);
}

// O mesmo gasto já lançado à mão nos meses seguintes: a pessoa diz se eles entram na
// recorrência, para nenhum mês ficar em dobro.
function perguntarSeFazemParte(app, f, achados) {
  const n = achados.length;
  app.abrirFolha({
    manter: true,
    html: `<div><h2>${n === 1 ? 'Este também faz parte?' : 'Estes também fazem parte?'}</h2>
      <p class="explica">${esc(f.nome.trim())} já está ${n === 1 ? 'em outro mês' : 'em outros ' + n + ' meses'}, sem ser recorrente:</p></div>
      ${achados.map(l => `<div class="linha"><span>${esc(dataBR(l.data))}<br><span class="lbl">${esc(l.conta)}</span></span><span class="num">${moeda(l._c)}</span></div>`).join('')}
      <p class="lbl">Fazendo parte, nada muda ${n === 1 ? 'nele' : 'neles'}. Se não, a recorrência entra também ${n === 1 ? 'nesse mês' : 'nesses meses'}.</p>
      <div class="pilha"><button class="botao medio" data-acao="sim">${n === 1 ? 'Sim, faz parte' : 'Sim, fazem parte'}</button><button class="botao-borda" data-acao="nao">Não, ${f.tipo === 'receita' ? (n === 1 ? 'é outra entrada' : 'são outras entradas') : n === 1 ? 'é outro gasto' : 'são outros gastos'}</button></div>`,
    acoes: {
      sim: () => { app.fecharFolha(); f.juntar = achados.map(l => l.codigo); acoes.salvar(app); },
      nao: () => { app.fecharFolha(); f.juntar = []; acoes.salvar(app); }
    }
  });
}

/* --------------------------------------------------------------- toques */

export const acoes = {
  fechar(app) { app.form = null; app.voltar(); },
  tipo(app, alvo) {
    const f = app.form, eraGasto = f.tipo === 'despesa' || f.tipo === 'receita';
    if (f.modo === 'linha') { trocarTipo(app, f, alvo.dataset.valor); app.redesenhar(); return; }
    // Quem passa pelo Transferir ou pelo Acerto e volta encontra o nome e a conta que
    // tinha deixado, e não os do acerto. O valor que o app sugeriu fica só nele.
    if (eraGasto) f._gasto = { nome: f.nome, conta: f.conta };
    if (f.tipo === 'acerto' && f.valorCent === f._sugerido) f.valorCent = 0;
    f.tipo = alvo.dataset.valor;
    f.volta = false; f.negativo = false;
    f.erro = ''; f.erroCampo = '';
    f.repete = false; f.plano = '';
    f.parcelas = 1; f.fat1 = '';
    if (f.tipo === 'acerto') preencherAcerto(app, f);
    else if (f.tipo === 'transferência') { f.nome = ''; f.conta = primeiraConta(app, app.pessoa); f.destino = ''; }
    else {
      if (!eraGasto) Object.assign(f, f._gasto || { nome: '', conta: '' });
      const c = contaObj(app, f.conta);
      if (!c || c.ehReserva || (f.tipo === 'receita' && c.ehCartao)) f.conta = primeiraConta(app, app.pessoa, f.tipo === 'despesa');
      const cat = app.ctx.categorias[f.categoria];
      if (cat && cat.tipo !== f.tipo) f.categoria = '';
      if (f.tipo === 'despesa' && !f.tocado.deQuem) f.deQuem = 'Casal';
      deQuemDaReceita(app, f);
    }
    app.redesenhar();
    focarValor();
  },
  // "Recebi de volta": grava como o Estornar, uma despesa negativa na categoria.
  volta(app, alvo) {
    const f = app.form;
    f.volta = !!alvo.dataset.valor;
    f.negativo = f.volta;
    f.tipo = f.volta ? 'despesa' : 'receita';
    f.erro = ''; f.erroCampo = '';
    const cat = app.ctx.categorias[f.categoria];
    if (cat && cat.tipo !== f.tipo) f.categoria = '';
    const c = contaObj(app, f.conta);
    if (!c || c.ehCartao) f.conta = primeiraConta(app, app.pessoa);
    if (f.volta && !f.tocado.deQuem) f.deQuem = 'Casal';
    deQuemDaReceita(app, f);
    app.redesenhar();
    focarValor();
  },
  parcelas(app, alvo) {
    const f = app.form;
    f.parcelas = Math.max(1, Math.min(48, f.parcelas + (+alvo.dataset.delta)));
    if (f.parcelas > 1) f.repete = false;
    else if (f.modo === 'novo') f.fat1 = '';
    app.redesenhar();
  },
  // Só o desenho escolhido muda: a tela não precisa ser refeita.
  categoria(app, alvo) {
    const f = app.form;
    f.categoria = alvo.dataset.nome;
    f._fileiraDe = f.categoria;
    f.tocado.categoria = true;
    limparErro(app, 'categoria');
    alvo.parentElement.querySelectorAll('[data-acao="categoria"]').forEach(b => b.setAttribute('aria-pressed', String(b === alvo)));
  },
  'nova-categoria'(app) { novaCategoria(app); },
  dequem(app, alvo) { app.form.deQuem = alvo.dataset.valor; app.form.tocado.deQuem = true; app.redesenhar(); },
  repete(app) { app.form.repete = !app.form.repete; app.redesenhar(); if (app.form.repete) mostrarAte(); },
  ate(app, alvo) { limparErro(app, 'vezes'); limparErro(app, 'fim'); mudarAte(app.form, alvo.dataset.valor, app.form.data); app.redesenhar(); mostrarAte(); },
  vezes(app, alvo) { limparErro(app, 'vezes'); mudarVezes(app.form, +alvo.dataset.delta, app.form.data); app.redesenhar(); },
  automatica(app) { const f = app.form; f.automatica = !entraSozinha(app, f); f.tocado.automatica = true; app.redesenhar(); },
  estimado(app) { app.form.estimado = !app.form.estimado; app.redesenhar(); },
  sinal(app) { app.form.negativo = !app.form.negativo; app.redesenhar(); },
  sugestao(app, alvo) {
    preencherPeloNome(app, alvo.dataset.nome);
    app.redesenhar();
  },
  divisao(app) { folhaDivisao(app); },
  mandou(app, alvo) { limparErro(app, 'mandou'); app.form.mandou = alvo.dataset.valor === 'sim'; app.redesenhar(); },
  apagar(app) {
    const f = app.form;
    if (!f) return;
    const linhas = f.modo === 'compra' ? f.parcelasOriginais : [f.original], mes = f.modo === 'compra' ? null : oQueApagarFaz(app, f.original);
    app.form = null;
    app.voltar();
    app.apagarComDesfazer(linhas, [], mes && mes.recado);
  },
  salvar(app) {
    const f = app.form;
    // Toque duplo no Salvar: o segundo não faz nada.
    if (!f) return;
    const erro = validar(app, f);
    if (erro) {
      f.erro = erro.texto; f.erroCampo = erro.campo;
      app.redesenhar();
      irAteOErro();
      return;
    }
    const achados = f.juntar === undefined ? lancadosAMao(app, f) : [];
    if (achados.length) { perguntarSeFazemParte(app, f, achados); return; }
    const ops = montarOps(app, f), n = f.mudadas || 0;
    if (f.comOBanco) ops.push(...f.comOBanco(ops));
    const mes = f.data.slice(0, 7), antes = f.tipo === 'transferência' && R.PESSOAS.map(p => R.faltaGuardar(app.ctx, mes, p));
    const recado = f.modo === 'novo' ? (parteDoOutro(app, f) && f.mandou ? 'Lançado, com o acerto' : 'Lançado') : f.modo === 'linha' && f.repete ? 'Salvo, e agora repete todo mês' : n > 1 ? 'Salvo, e ' + n + ' lançamentos mudaram junto' : 'Salvo';
    app.form = null;
    app.salvar(ops);
    const guardou = antes ? jaGuardou(app, mes, antes) : '';
    if (guardou) app.recado(guardou, 4500); else if (ops.length) app.recado(recado);
    app.ignorarToques();
    app.voltar();
  }
};

function folhaDivisao(app) {
  const f = app.form;
  const pct = f.divisao.modo === 'pct' ? f.divisao.pct : app.ctx.config.divisaoPadrao;
  const parteE = f.divisao.modo === 'valores' || f.divisao.exata ? partesEmCentavos(app, f, f.valorCent, (contaObj(app, f.conta) || {}).dono).e : Math.round(f.valorCent * pct / 100);
  app.abrirFolha({
    manter: true,
    html: `<h2>Divisão entre os dois</h2>
      <div class="parte"><p class="lbl">Eduardo / Geovana</p>
        <div class="atalhos" role="group" aria-label="Atalhos de divisão">${[70, 60, 50, 40, 30].map(e => {
          const marcado = f.divisao.modo !== 'valores' && Number(pct) === e;
          return `<button data-acao="atalho" data-pct="${e}" aria-pressed="${marcado}" aria-label="${e}% Eduardo, ${100 - e}% Geovana">${e}/${100 - e}</button>`;
        }).join('')}</div>
        <div class="atalhos-legenda" aria-hidden="true"><span>mais Eduardo</span><span>metade</span><span>mais Geovana</span></div></div>
      <button class="opcao" data-acao="padrao"><span>Padrão do casal<br><span class="lbl">${app.ctx.config.divisaoPadrao}% do Eduardo</span></span></button>
      <div class="campo-coluna"><span class="lbl">Outro percentual para o Eduardo</span>
        <div class="botoes"><input class="entrada num" inputmode="decimal" data-folha="pct" value="${String(pct).replace('.', ',')}"><button class="botao-borda" data-acao="usar-pct">Usar</button></div></div>
      <div class="campo-coluna"><span class="lbl">Valor exato do Eduardo (o resto é da Geovana)</span>
        <div class="botoes">${campoValor({ atributos: 'data-folha="valorE"', valor: textoDeCentavos(parteE) })}<button class="botao-borda" data-acao="usar-valor">Usar</button></div></div>
      <p class="erro-texto" data-folha="erro"></p>`,
    acoes: {
      padrao: () => { f.tocado.divisao = true; f.divisao = { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 }; app.fecharFolha(); app.redesenhar(); },
      atalho: alvo => {
        const e = Number(alvo.dataset.pct);
        f.tocado.divisao = true; f.divisao = e === Number(app.ctx.config.divisaoPadrao) ? { modo: 'padrao', pct: e, parteECent: 0 } : { modo: 'pct', pct: e, parteECent: 0 };
        app.fecharFolha(); app.redesenhar();
      },
      'usar-pct': (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="pct"]').value);
        if (n === null || n < 0 || n > 100) { el.querySelector('[data-folha="erro"]').textContent = 'Use um número de 0 a 100.'; return; }
        f.tocado.divisao = true; f.divisao = { modo: 'pct', pct: n, parteECent: 0 };
        app.fecharFolha(); app.redesenhar();
      },
      'usar-valor': (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valorE"]').value);
        if (n === null || R.cent(n) < 0 || R.cent(n) > f.valorCent) { el.querySelector('[data-folha="erro"]').textContent = 'O valor do Eduardo precisa ficar entre zero e o total.'; return; }
        f.tocado.divisao = true; f.divisao = { modo: 'valores', pct: 0, parteECent: R.cent(n) };
        app.fecharFolha(); app.redesenhar();
      }
    }
  });
}

/* ------------------------------------------------------------- gravação */

// Devolve o aviso e o campo onde ele aparece ('' quando está tudo certo).
function validar(app, f) {
  const aviso = (campo, texto) => ({ campo, texto });
  if (!f.valorCent) return aviso('valor', 'Digite o valor.');
  const c = contaObj(app, f.conta);
  if (f.tipo === 'despesa' || f.tipo === 'receita') {
    if (f.deQuem === 'Casal' && f.divisao.modo === 'valores' && f.divisao.parteECent > f.valorCent) return aviso('valor', 'A parte do Eduardo é de ' + moeda(f.divisao.parteECent) + ', mais que o valor. Mude a divisão.');
    if (!f.nome.trim()) return aviso('nome', 'Falta o nome: o estabelecimento ou o tipo de gasto.');
    if (!f.categoria || !app.ctx.categorias[f.categoria]) return aviso('categoria', 'Escolha a categoria.');
    if (!c) return aviso('conta', 'Escolha a conta ou o cartão.');
    if (f.tipo === 'receita' && c.ehCartao) return aviso('conta', 'Receita entra numa conta, não num cartão.');
    if (!R.ehData(f.data)) return aviso('data', 'Escolha a data.');
    // O mês de uma recorrência fica no mês dela, como ao confirmar: em outro mês, o
    // de origem voltaria a ficar pendente.
    const rec = f.modo === 'linha' && f.original.recorrencia ? app.ctx.recsPorCodigo[f.original.recorrencia] : null;
    if (rec && R.ehData(f.original.data) && R.periodo(rec, f.data) !== R.periodo(rec, f.original.data)) {
      return aviso('data', 'Escolha uma data em ' + (rec.frequencia === 'anual' ? f.original.data.slice(0, 4) : nomeMes(R.mesDe(f.original.data)).toLowerCase()) + ', que é quando esta recorrência cai.');
    }
    // O gasto de todo mês de um plano, também.
    const doPlano = f.modo === 'linha' && f.plano && f.plano === f.planoAntes ? acharGasto(app.ctx, f.plano) : null;
    if (doPlano && doPlano.jeito === R.TODO_MES && R.ehData(f.original.data) && R.mesDe(f.data) !== R.mesDe(f.original.data)) {
      return aviso('data', 'Escolha uma data em ' + nomeMes(R.mesDe(f.original.data)).toLowerCase() + ', que é o mês desta vez.');
    }
    const semFim = f.repete && erroDoFim(f, f.data);
    if (semFim) return semFim;
    const outro = parteDoOutro(app, f);
    if (outro && f.mandou === undefined) return aviso('mandou', 'Toque em Sim ou em Não.');
    if (outro && f.mandou && !outro.destino) return aviso('destino', 'Escolha em qual conta ' + (outro.para === 'Geovana' ? 'da Geovana' : 'do Eduardo') + ' entrou.');
    return '';
  }
  if (f.tipo === 'ajuste') return c ? '' : aviso('', 'A conta deste ajuste não existe mais.');
  const d = contaObj(app, f.destino);
  if (f.tipo === 'pagamento de fatura') return c && d ? '' : aviso('', 'A conta ou o cartão deste pagamento não existe mais.');
  if (!c) return aviso('conta', f.tipo === 'acerto' ? 'Escolha de que conta sai.' : 'Escolha a conta de onde sai.');
  if (!d) return aviso('destino', f.tipo === 'acerto' ? 'Escolha em qual conta entra.' : 'Escolha a conta para onde vai.');
  if (c.ehCartao || d.ehCartao) return aviso('conta', 'Use contas, não cartões.');
  if (f.tipo === 'transferência' && c.dono !== d.dono) return aviso('destino', 'Transferência é entre contas da mesma pessoa. Entre vocês dois, use o acerto.');
  if (f.tipo === 'acerto' && c.dono === d.dono) return aviso('destino', 'O acerto é de uma pessoa para a outra.');
  return '';
}

// O valor exato que a pessoa digitou, as partes que já estavam gravadas ou a conta do percentual.
function partesEmCentavos(app, f, valorCent, pagador) {
  const { modo, parteECent, exata } = f.divisao, igual = Math.abs(valorCent) === (exata || {}).valorCent;
  if (f.deQuem === 'Casal' && ((modo === 'valores' && Math.abs(valorCent) === f.valorCent) || igual)) {
    const e = (modo === 'valores' ? parteECent : exata.e) * (valorCent < 0 ? -1 : 1);
    return { e, g: valorCent - e };
  }
  return R.dividir(valorCent, fracaoE(app, f), pagador);
}
function partes(app, f, valorCent, pagador) {
  const p = partesEmCentavos(app, f, valorCent, pagador);
  return { parteE: R.real(p.e), parteG: R.real(p.g) };
}

function pctDaRecorrencia(app, f) {
  if (f.deQuem !== 'Casal') return '';
  return Math.round(fracaoE(app, f) * 10000) / 100;
}

function op(tipo, aba, dados, grupo, extra) {
  const chave = aba === 'lancamentos' || aba === 'recorrencias' ? dados.codigo : dados.nome;
  return Object.assign({ aba, tipo, chave, dados, grupo }, extra || {});
}

function montarOps(app, f) {
  const ctx = app.ctx, g = app.grupo();
  const c = contaObj(app, f.conta), ehCartao = !!(c && c.ehCartao);
  const valorCent = f.negativo ? -f.valorCent : f.valorCent;
  const dm = f.tipo === 'despesa' || f.tipo === 'receita';
  const pagador = c ? c.dono : app.pessoa;
  const base = {
    tipo: f.tipo, nome: f.nome.trim() || (f.tipo === 'acerto' ? 'Acerto (Pix)' : f.tipo === 'transferência' ? 'Transferência' : ''),
    categoria: dm ? f.categoria : '', conta: f.conta, destino: dm ? '' : f.destino, deQuem: dm ? f.deQuem : '', plano: planoDoForm(app, f), obs: f.obs.trim()
  };
  // O gasto do plano guarda o código do que foi lançado, ou o da compra. Estorno não conta.
  const marcar = lancamento => (podeMarcar(app, f) && !f.negativo ? opsDeMarcar(ctx, { de: f.planoAntes, para: base.plano, lancamento, g }) : []);
  const situacaoPelaData = (data) => (!ehCartao && data > app.hoje ? 'previsto' : 'efetivado');

  if (f.modo === 'novo') {
    if (f.repete && dm) {
      const rec = recorrenciaDoForm(app, f, base, pctDaRecorrencia(app, f)), ops = [];
      if (f.data <= app.hoje && f.data >= comecoDaConta(app, f)) {
        const l = linha(Object.assign({}, base, partes(app, f, valorCent, pagador), {
          codigo: R.novoCodigo('L'), data: f.data, valor: R.real(valorCent), situacao: 'efetivado', recorrencia: rec.codigo,
          fatura: faturaDoForm(app, f)
        }));
        if (ehCartao || rec.automatica === 'sim') rec.lancadaAte = f.data;
        ops.push(op('inserir', 'lancamentos', l, g));
      }
      ops.unshift(op('inserir', 'recorrencias', rec, g));
      return ops;
    }
    if (ehCartao && f.tipo === 'despesa' && f.parcelas > 1) {
      const compra = R.novoCodigo('C');
      return R.gerarParcelas({ data: f.data, valor: R.real(valorCent), n: f.parcelas, cartao: c, fracE: fracaoE(app, f), pagador, fatura1: f.fat1 })
        .map(p => op('inserir', 'lancamentos', linha(Object.assign({}, base, {
          codigo: R.novoCodigo('L'), data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG, fatura: p.fatura,
          parcela: p.parcela, compra, situacao: 'efetivado'
        })), g)).concat(marcar(compra));
    }
    const l = linha(Object.assign({}, base, dm ? partes(app, f, valorCent, pagador) : {}, {
      codigo: R.novoCodigo('L'), data: f.data, valor: R.real(valorCent), situacao: situacaoPelaData(f.data), fatura: faturaDoForm(app, f)
    }));
    // Dinheiro que voltou para um e a parte do outro já foi mandada: o acerto vai junto.
    const outro = f.mandou && parteDoOutro(app, f);
    const acerto = outro && linha({
      codigo: R.novoCodigo('L'), data: f.data, tipo: 'acerto', nome: 'Acerto (Pix)', valor: R.real(outro.cent), conta: f.conta, destino: outro.destino,
      situacao: l.situacao, obs: 'parte ' + (outro.para === 'Geovana' ? 'da Geovana' : 'do Eduardo') + ' em ' + base.nome
    });
    return [op('inserir', 'lancamentos', l, g)].concat(acerto ? [op('inserir', 'lancamentos', acerto, g)] : [], marcar(l.codigo));
  }

  // Compra à vista que virou parcelada: a linha dela passa a ser a primeira parcela,
  // com o mesmo código, e as outras entram junto. Apagar e lançar de novo soltaria
  // o gasto do plano que ela é.
  if (f.modo === 'linha' && f.parcelas > 1 && podeParcelar(app, f)) {
    const o = f.original, compra = R.novoCodigo('C');
    const ops = R.gerarParcelas({ data: f.data, valor: R.real(valorCent), n: f.parcelas, cartao: c, fracE: fracaoE(app, f), pagador, fatura1: faturaDoForm(app, f) }).map((p, k) => {
      const dados = linha(Object.assign({}, k ? {} : o._bruta || o, base, {
        recorrencia: '',
        codigo: k ? R.novoCodigo('L') : o.codigo, data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG,
        fatura: p.fatura, parcela: p.parcela, compra, situacao: 'efetivado'
      }));
      return k ? op('inserir', 'lancamentos', dados, g) : op('alterar', 'lancamentos', dados, g, sobre(o));
    });
    return ops.concat(marcar(compra));
  }

  if (f.modo === 'linha') {
    const o = f.original;
    // Data levada para a frente, na conta: volta a ser previsto, como num lançamento novo.
    const foiParaFrente = (f.data !== o.data || o._ehCartao) && f.data > app.hoje;
    const l = linha(Object.assign({}, o._bruta || o, base, dm ? partes(app, f, valorCent, pagador) : { parteE: '', parteG: '' }, {
      data: f.data, valor: R.real(valorCent),
      fatura: ehCartao ? faturaDoForm(app, f) : (o.tipo === 'pagamento de fatura' ? o.fatura : ''),
      situacao: ehCartao ? 'efetivado' : (!foiParaFrente && R.SITUACOES.indexOf(o.situacao) >= 0 ? o.situacao : situacaoPelaData(f.data))
    }));
    if (o.tipo === 'pagamento de fatura' || o.tipo === 'ajuste') { l.tipo = o.tipo; l.destino = o.destino; l.categoria = ''; l.deQuem = ''; l.parteE = ''; l.parteG = ''; }
    // Compra que voltou a 1x numa versão antiga ficou com o código de compra: ele sai.
    if (o.compra && !ehParcela(app, o)) l.compra = '';
    const muda = [op('alterar', 'lancamentos', l, g, sobre(o))].concat(marcar(o.codigo));
    if (!f.repete || !podeRepetir(app, f)) return muda;
    // Passou a se repetir: este lançamento é o primeiro mês, com o mesmo código, e os que
    // já tinham sido lançados à mão nos meses seguintes entram na recorrência como estão.
    const rec = recorrenciaDoForm(app, f, base, pctDaRecorrencia(app, f));
    l.recorrencia = rec.codigo;
    if (ehCartao || rec.automatica === 'sim') { rec.lancadaAte = f.data; l.situacao = 'efetivado'; }
    return [op('inserir', 'recorrencias', rec, g)].concat(muda, ctx.linhas.filter(x => (f.juntar || []).includes(x.codigo))
      .map(x => op('alterar', 'lancamentos', linha(Object.assign({}, x._bruta, { recorrencia: rec.codigo })), g, sobre(x))));
  }

  if (f.modo === 'compra') {
    const agora = fotoDaCompra(f), parcelas = f.parcelasOriginais;
    if (agora.parcelas === f.antes.parcelas) {
      const frac = fracaoE(app, f);
      return parcelas.map(l => {
        const p = agora.divisao === f.antes.divisao ? null : R.dividir(R.cent(l.valor), frac, pagador);
        return op('alterar', 'lancamentos', linha(Object.assign({}, l._bruta, { nome: base.nome, categoria: base.categoria, plano: base.plano },
          base.obs === f.original.obs ? {} : { obs: base.obs }, p ? { deQuem: f.deQuem, parteE: R.real(p.e), parteG: R.real(p.g) } : {})), g, sobre(l));
      }).concat(marcar(f.compra));
    }
    const ops = parcelas.map(l => op('apagar', 'lancamentos', { codigo: l.codigo }, g, sobre(l)));
    // De volta a 1x, deixa de ser parcelada: sem o código de compra e sem os botões de parcela.
    const compra = f.parcelas > 1 ? f.compra : '';
    R.gerarParcelas({ data: f.data, valor: R.real(valorCent), n: f.parcelas, cartao: ehCartao ? c : null, fracE: fracaoE(app, f), pagador, fatura1: f.fat1 })
      .forEach(p => ops.push(op('inserir', 'lancamentos', linha(Object.assign({}, base, {
        codigo: R.novoCodigo('L'), data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG,
        fatura: ehCartao ? p.fatura : '', parcela: p.parcela, compra, situacao: ehCartao ? 'efetivado' : situacaoPelaData(p.data)
      })), g)));
    return ops.concat(marcar(compra || ops[ops.length - 1].chave));
  }

  const rec = f.rec;
  if (f.modo === 'mes') {
    const dados = linha(Object.assign({}, base, partes(app, f, valorCent, pagador), {
      codigo: f.codigo || R.novoCodigo('L'), data: f.dataOcorrencia, valor: R.real(valorCent), recorrencia: rec.codigo,
      // A que entra sozinha continua sem pedir confirmação, mesmo mudada só neste mês.
      situacao: ehCartao || rec._auto || f.dataOcorrencia <= app.hoje ? 'efetivado' : 'previsto', fatura: ehCartao ? R.faturaDaData(c, f.dataOcorrencia) : ''
    }));
    if (f.codigo) return [op('alterar', 'lancamentos', dados, g, sobre(f.original))];
    // O script ou o outro celular lançou este mês com a tela aberta: a mudança vale nele.
    const feito = lancadoNoMes(app, f.original);
    if (feito) return [op('alterar', 'lancamentos', Object.assign(dados, { codigo: feito.codigo, recorrencia: feito.recorrencia, situacao: ehCartao ? 'efetivado' : feito.situacao }), g, sobre(feito))];
    return [op('inserir', 'lancamentos', dados, g)];
  }

  // Daqui em diante: a regra atual termina na véspera, uma nova começa no mês em que
  // a pessoa tocou, e os meses já lançados daí em diante mudam junto.
  const velha = rec._bruta, mudouDivisao = Math.abs(fracaoE(app, f) - rec._fracE) > 0.00001 || f.deQuem !== rec.deQuem;
  const nova = Object.assign({}, velha, {
    nome: base.nome, tipo: f.tipo, categoria: f.categoria, conta: f.conta, deQuem: f.deQuem, pctE: mudouDivisao ? pctDaRecorrencia(app, f) : velha.pctE,
    // Valor que ninguém mudou continua o da regra, e a média do que varia segue inteira.
    valor: f.valorCent === f.valorDaRegra ? velha.valor : R.real(f.valorCent), valorE: f.estimado ? 'estimado' : 'fixo', obs: base.obs
  });
  const r = opsDeMudanca(ctx, { rec: ctx.recsPorCodigo[rec.codigo] || rec, velha, nova, desde: f.dataOcorrencia, tocada: f.codigo, grupo: g });
  f.mudadas = r.mudadas;
  return r.ops;
}

// A linha como a tela a mostrou, para a gravação saber o que a pessoa mudou.
function sobre(l) { return { base: l._bruta || null, fp: (l._bruta && l._bruta._fp) || '' }; }
