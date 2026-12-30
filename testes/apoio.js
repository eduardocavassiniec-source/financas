// Apoio aos testes: monta abas de exemplo parecidas com as do casal.
const R = require('../js/regras.js');

function abasBase(ponto, dividaInicial) {
  return {
    config: { divisaoPadrao: 50, ponto: ponto || '2026-12-01', dividaInicial: dividaInicial || 0 },
    categorias: [
      ['Moradia', 'despesa'], ['Alimentação', 'despesa'], ['Transporte', 'despesa'], ['Saúde', 'despesa'],
      ['Lazer', 'despesa'], ['Compras', 'despesa'], ['Assinaturas', 'despesa'], ['Salário', 'receita'], ['VR', 'receita']
    ].map(([nome, tipo]) => ({ nome, tipo, ativa: 'sim' })),
    contas: [
      { nome: 'Inter Eduardo', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 5000, dataSaldo: ponto || '2026-12-01', ativa: 'sim' },
      { nome: 'Nubank Geovana', tipo: 'conta corrente', dono: 'Geovana', saldoInicial: 3000, dataSaldo: ponto || '2026-12-01', ativa: 'sim' },
      { nome: 'VR Eduardo', tipo: 'VR', dono: 'Eduardo', saldoInicial: 150, dataSaldo: ponto || '2026-12-01', ativa: 'sim' },
      { nome: 'VR Geovana', tipo: 'VR', dono: 'Geovana', saldoInicial: 200, dataSaldo: ponto || '2026-12-01', ativa: 'sim' }
    ],
    cartoes: [
      { nome: 'Nubank Eduardo', dono: 'Eduardo', limite: 12000, fechamento: 28, vencimento: 5, contaPaga: 'Inter Eduardo', ativo: 'sim' },
      { nome: 'C6 Geovana', dono: 'Geovana', limite: 6000, fechamento: 5, vencimento: 12, contaPaga: 'Nubank Geovana', ativo: 'sim' }
    ],
    recorrencias: [],
    lancamentos: [],
    orcamentos: [],
    planejados: [],
    planos: []
  };
}

function dono(abas, nome) {
  const c = abas.contas.find(x => x.nome === nome) || abas.cartoes.find(x => x.nome === nome);
  return c ? c.dono : 'Eduardo';
}

function cartao(abas, nome) {
  const c = abas.cartoes.find(x => x.nome === nome);
  return c ? { fechamento: c.fechamento, vencimento: c.vencimento } : null;
}

// Cria um lançamento com o que a planilha teria: código, partes e fatura.
function lanc(abas, o) {
  const l = Object.assign({
    codigo: R.novoCodigo('L'), tipo: 'despesa', nome: 'Teste', categoria: 'Compras', destino: '', fatura: '',
    deQuem: 'Casal', situacao: 'efetivado', parcela: '', compra: '', recorrencia: '', obs: '',
    criadoPor: 'Eduardo', criadoEm: '2026-12-01T10:00:00'
  }, o);
  if (l.tipo !== 'despesa' && l.tipo !== 'receita') {
    if (!('categoria' in o)) l.categoria = '';
    if (!('deQuem' in o)) l.deQuem = '';
  }
  if ((l.tipo === 'despesa' || l.tipo === 'receita') && (l.parteE === undefined || l.parteG === undefined)) {
    const p = R.partesPadrao(l.valor, l.deQuem, abas.config.divisaoPadrao, dono(abas, l.conta));
    l.parteE = p.parteE; l.parteG = p.parteG;
  }
  if (l.parteE === undefined) { l.parteE = ''; l.parteG = ''; }
  const c = cartao(abas, l.conta);
  if (c && !l.fatura) l.fatura = R.faturaDaData(c, l.data);
  abas.lancamentos.push(l);
  return l;
}

// Compra parcelada no cartão: uma linha por parcela, como o app grava.
function parcelada(abas, o) {
  const c = cartao(abas, o.conta);
  const pagador = dono(abas, o.conta);
  const frac = o.fracE !== undefined ? o.fracE : R.fracaoPadrao(o.deQuem || 'Casal', abas.config.divisaoPadrao);
  const compra = R.novoCodigo('C');
  return R.gerarParcelas({ data: o.data, valor: o.valor, n: o.n, cartao: c, fracE: frac, pagador }).map(p => lanc(abas, {
    data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG, fatura: p.fatura, parcela: p.parcela, compra,
    nome: o.nome || 'Compra', categoria: o.categoria || 'Compras', conta: o.conta, deQuem: o.deQuem || 'Casal'
  }));
}

function rec(abas, o) {
  const r = Object.assign({
    codigo: R.novoCodigo('R'), tipo: 'despesa', categoria: 'Moradia', deQuem: 'Casal', pctE: 50, frequencia: 'mensal',
    fim: '', valorE: 'fixo', anterior: '', lancadaAte: '', obs: ''
  }, o);
  abas.recorrencias.push(r);
  return r;
}

// Orçamento de uma categoria e de um dono, com o limite e os meses em que vale.
function orc(abas, o) {
  const x = Object.assign({ codigo: R.novoCodigo('O'), categoria: 'Alimentação', dono: 'Casal', limite: 1000, desde: '2026-12', ate: '' }, o);
  x._linha = abas.orcamentos.length + 2;
  abas.orcamentos.push(x);
  return x;
}

// Gasto planejado: nasce desligado, como no app.
function plan(abas, o) {
  const x = Object.assign({ codigo: R.novoCodigo('P'), nome: 'Planejado', categoria: 'Compras', valor: 1000, data: '2026-12-20',
    conta: 'Inter Eduardo', parcelas: 1, deQuem: 'Casal', pctE: '', obs: '', ligado: 'não', lancamento: '' }, o);
  x._linha = abas.planejados.length + 2;
  abas.planejados.push(x);
  return x;
}

// Plano: nasce como simulação, como no app. A opção é um plano do tipo "opção", com o código
// do plano de escolher em "plano".
function plano(abas, o) {
  const x = Object.assign({ codigo: R.novoCodigo('N'), nome: 'Plano', tipo: 'organizar', plano: '', situacao: o.tipo === 'opção' ? '' : 'simulação', mes: '', categoria: '',
    opcao: '', valor: '', data: '', guardado: '', deQuem: 'Casal', pctE: '', obs: '' }, o);
  x._linha = abas.planos.length + 2;
  abas.planos.push(x);
  return x;
}

// Gasto de um plano: sem conta e sem data, até alguém escolher.
function gasto(abas, dono, o) {
  return plan(abas, Object.assign({ nome: 'Gasto', data: '', conta: '', parcelas: '', plano: dono.codigo, jeito: 'uma vez', sentido: 'sai', meses: 0, troca: '', encerrada: '' }, o));
}

const ctx = (abas, hoje) => R.criarContexto(abas, hoje);
const reais = c => Math.round(c) / 100;

module.exports = { R, abasBase, lanc, parcelada, rec, orc, plan, plano, gasto, ctx, reais, dono };
