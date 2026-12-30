// O que as telas dos planos gravam: "Vamos com esse" e a volta, confirmar um gasto, a marca
// "É de um plano?" ao lançar e o que se guarda para um plano de juntar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
globalThis.Regras = require('../js/regras.js');
const R = globalThis.Regras;
const { abasBase, lanc, parcelada, rec, plan, plano, gasto } = require('./apoio.js');
const Dados = await import('../js/dados.js');
const Planos = await import('../js/planos.js');
const Acoes = await import('../js/acoes.js');
const Lancar = await import('../js/telas/lancar.js');
Dados.estadoAtual().abasDoScript = ['lancamentos', 'recorrencias', 'planejados', 'planos'];

const HOJE = '2026-12-20', VISOES = [null, 'Eduardo', 'Geovana'], CE = 'Inter Eduardo', CG = 'Nubank Geovana', KE = 'Nubank Eduardo';
const meses = (de, ate) => { const r = []; for (let m = de; m <= ate; m = R.somaMesesAoMes(m, 1)) r.push(m); return r; };

function abrir(abas, hoje = HOJE, pessoa = 'Eduardo') {
  let n = 0;
  return { ctx: R.criarContexto(abas, hoje), hoje, pessoa, quemVe: null, rota: '', partes: [], grupo: () => 'g' + (++n), ir(r) { this.foi = r; }, recado(t) { this.disse = t; } };
}
// Grava as mudanças numa cópia. Cada linha só pode mudar uma vez no mesmo grupo: a segunda
// partiria do que estava na tela e apagaria a primeira.
function gravar(abas, ops) {
  const nova = JSON.parse(JSON.stringify(abas)), vistas = new Set();
  ops.forEach(o => {
    const t = nova[o.aba], i = t.findIndex(x => x.codigo === o.chave), quem = o.aba + ' ' + o.chave;
    assert.ok(!vistas.has(quem), quem + ' muda duas vezes');
    vistas.add(quem);
    if (o.tipo === 'inserir') { assert.ok(i < 0, quem + ' já existia'); t.push(Object.assign({}, o.dados, { _linha: t.length + 2 })); return; }
    assert.ok(i >= 0, quem + ' não existe');
    if (o.tipo === 'apagar') t.splice(i, 1); else t[i] = Object.assign({}, o.dados, { _linha: t[i]._linha });
  });
  assert.equal(new Set(ops.map(o => o.grupo)).size, ops.length ? 1 : 0, 'tudo num grupo só');
  return nova;
}
const saldos = (abas, hoje, de, ate) => { const c = R.criarContexto(abas, hoje); assert.deepEqual(c.problemas, []); return meses(de, ate).map(m => VISOES.map(v => R.saldoPrevisto(c, m, v))); };
const porMes = (abas, hoje, de, ate) => { const c = R.criarContexto(abas, hoje); return meses(de, ate).map(m => VISOES.map(v => { const x = R.entraESai(c, m, v); return x.entra - x.sai - x.guarda; })); };

/* ------------------------------------------------ "Vamos com esse", e a volta */

// Moradia com conta fixa, conta que varia e conta no cartão, e um apartamento que muda as três.
function moradia(o = {}) {
  const abas = abasBase('2026-11-01');
  rec(abas, { codigo: 'RSALARIO0', nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: CE, deQuem: 'Eduardo', pctE: '', inicio: '2026-11-05', valor: 9000 });
  rec(abas, { codigo: 'RCONDOMIN', nome: 'Condomínio', conta: CE, inicio: '2026-11-15', valor: 900 });
  rec(abas, { codigo: 'RLUZ00000', nome: 'Luz', conta: CG, inicio: '2026-11-18', valor: 100, valorE: 'estimado' });
  rec(abas, { codigo: 'RINTERNET', nome: 'Internet', conta: KE, inicio: '2026-11-08', valor: 120 });
  const pagar = (codigo, data, valor) => { const r = abas.recorrencias.find(x => x.codigo === codigo); lanc(abas, { data, nome: r.nome, categoria: r.categoria, tipo: r.tipo, conta: r.conta, valor, deQuem: r.deQuem, recorrencia: codigo }); };
  [['RSALARIO0', '2026-11-05', 9000], ['RSALARIO0', '2026-12-05', 9000], ['RCONDOMIN', '2026-11-15', 900], ['RLUZ00000', '2026-11-18', 140], ['RINTERNET', '2026-11-08', 120], ['RINTERNET', '2026-12-08', 120]].concat(o.pagos || []).forEach(x => pagar(...x));
  const p = plano(abas, { nome: 'Apartamento', tipo: 'escolher', categoria: 'Moradia', mes: o.mes || '2027-03' }), op = plano(abas, { nome: 'Apartamento 1', tipo: 'opção', plano: p.codigo });
  p.opcao = op.codigo;
  const g = (nome, valor, troca) => gasto(abas, op, { nome, valor, categoria: 'Moradia', jeito: 'todo mês', troca: troca || '' });
  g('Aluguel', 1700);
  if (o.iptu) g('IPTU', o.iptu);
  Object.keys(o.muda || {}).forEach(c => g(abas.recorrencias.find(r => r.codigo === c).nome, o.muda[c], c));
  return { abas, codigo: p.codigo };
}
function escolher(abas, codigo, hoje = HOJE, o = {}) {
  const app = abrir(abas, hoje), p = Planos.acharPlano(app.ctx, codigo);
  return gravar(abas, Planos.opsDeEscolher(app, p, p._opcao, Object.assign({ mes: p._mes, dia: 10, conta: CE, deQuem: 'Casal' }, o)));
}
function voltar(abas, codigo, hoje = HOJE) { const app = abrir(abas, hoje); return gravar(abas, Planos.opsDeSituacao(app, Planos.acharPlano(app.ctx, codigo), false)); }

test('vamos com esse: o aluguel vira conta de todo mês e as que mudam passam para o valor novo, dali em diante', () => {
  const { abas, codigo } = moradia({ iptu: 80, muda: { RCONDOMIN: 650, RLUZ00000: 200, RINTERNET: 99 } }), feito = escolher(abas, codigo), c = R.criarContexto(feito, HOJE);
  assert.deepEqual(saldos(feito, HOJE, '2026-12', '2027-02'), saldos(abas, HOJE, '2026-12', '2027-02'), 'até o mês anterior, nada muda');
  // A luz de hoje vale a média do que já foi pago: 140.
  assert.deepEqual(porMes(feito, HOJE, '2027-04', '2027-08').map(x => x[0]), porMes(abas, HOJE, '2027-04', '2027-08').map(x => x[0] - 170000 - 8000 + 25000 - 6000 + 2100));
  const p = Planos.acharPlano(c, codigo), contas = p._opcao.gastos.map(g => [g.nome, g.troca ? 'troca' : 'nova', !!g.lancamento]);
  assert.equal(p._vale, true);
  assert.deepEqual(contas, [['Aluguel', 'nova', true], ['IPTU', 'nova', true], ['Condomínio', 'troca', true], ['Luz', 'troca', true], ['Internet', 'troca', true]]);
  const aluguel = c.recsPorCodigo[p._opcao.gastos[0].lancamento];
  assert.deepEqual([aluguel.nome, aluguel.inicio, aluguel.conta, aluguel.deQuem, R.cent(aluguel.valor)], ['Aluguel', '2027-03-10', CE, 'Casal', 170000]);
  // O plano continua dizendo o que soma, agora pelas contas de verdade, e não conta duas vezes.
  assert.equal(R.resumoDaOpcao(c, p, p._opcao).total, 170000 + 8000 + 65000 + 20000 + 9900);
  assert.equal(R.resumoDaOpcao(c, p, p._opcao).total, R.resumoDaOpcao(R.criarContexto(abas, HOJE), Planos.acharPlano(R.criarContexto(abas, HOJE), codigo), Planos.acharPlano(R.criarContexto(abas, HOJE), codigo)._opcao).total);
});

test('depois da escolha, as outras opções continuam comparadas com as contas de antes dela', () => {
  const { abas, codigo } = moradia({ muda: { RCONDOMIN: 650, RLUZ00000: 0, RINTERNET: 99 } }), dois = plano(abas, { nome: 'Apartamento 2', tipo: 'opção', plano: codigo }), tres = plano(abas, { nome: 'Apartamento 3', tipo: 'opção', plano: codigo });
  gasto(abas, dois, { nome: 'Aluguel', valor: 2300, categoria: 'Moradia', jeito: 'todo mês' });
  gasto(abas, tres, { nome: 'Condomínio', valor: 700, categoria: 'Moradia', jeito: 'todo mês', troca: 'RCONDOMIN' });
  const ver = (a, hoje = HOJE) => { const c = R.criarContexto(a, hoje), p = Planos.acharPlano(c, codigo); return p.opcoes.map(o => { const r = R.resumoDaOpcao(c, p, o); return [o.nome, r.total, r.contas.map(x => [x.nome, x.valor, x.hoje, x.rec.codigo])]; }); };
  const antes = ver(abas), feito = escolher(abas, codigo);
  assert.equal(antes[1][1], 230000 + 90000 + 14000 + 12000);
  assert.deepEqual(ver(feito).slice(1), antes.slice(1), 'as outras duas não mudam');
  assert.equal(ver(feito)[0][1], antes[0][1], 'nem o total da escolhida');
  // E a conta que elas mostram é a de antes: o que for mudado nelas continua valendo na volta.
  assert.ok(ver(feito).slice(1).every(x => x[2].every(c => abas.recorrencias.some(r => r.codigo === c[3]))));
  assert.deepEqual(ver(voltar(feito, codigo)), antes);
});

test('a volta para simulação deixa os meses como estavam', () => {
  const casos = {
    'sem mudar conta nenhuma': { },
    'conta fixa': { muda: { RCONDOMIN: 650 } },
    'conta que varia': { muda: { RLUZ00000: 200 } },
    'conta no cartão': { muda: { RINTERNET: 60 } },
    'conta que deixa de existir': { muda: { RCONDOMIN: 0, RLUZ00000: 0 } },
    'todas juntas': { iptu: 80, muda: { RCONDOMIN: 1200, RLUZ00000: 90, RINTERNET: 0 } },
    'a partir deste mês, ainda sem pagar': { mes: '2026-12', muda: { RCONDOMIN: 650, RLUZ00000: 50 } },
    'a partir deste mês, com ele já pago': { mes: '2026-12', pagos: [['RCONDOMIN', '2026-12-15', 900], ['RLUZ00000', '2026-12-18', 133]], muda: { RCONDOMIN: 650, RLUZ00000: 50 } },
    'a partir deste mês, a conta paga acaba': { mes: '2026-12', pagos: [['RCONDOMIN', '2026-12-15', 900]], muda: { RCONDOMIN: 0 } }
  };
  Object.keys(casos).forEach(nome => {
    const { abas, codigo } = moradia(casos[nome]), feito = escolher(abas, codigo), voltou = voltar(feito, codigo);
    assert.notDeepEqual(saldos(feito, HOJE, '2026-12', '2027-12'), saldos(abas, HOJE, '2026-12', '2027-12'), nome);
    assert.deepEqual(saldos(voltou, HOJE, '2026-12', '2027-12'), saldos(abas, HOJE, '2026-12', '2027-12'), nome);
    const c = R.criarContexto(voltou, HOJE), p = Planos.acharPlano(c, codigo);
    assert.deepEqual([p._vale, p._opcao.gastos.every(g => !g.lancamento && !g.obs)], [false, true], nome);
    // E dá para escolher de novo, com o mesmo resultado.
    assert.deepEqual(saldos(escolher(voltou, codigo), HOJE, '2026-12', '2027-12'), saldos(feito, HOJE, '2026-12', '2027-12'), nome + ', de novo');
  });
});

test('a volta depois de meses pagos: o que foi pago fica, e as contas de antes voltam dali em diante', () => {
  const { abas, codigo } = moradia({ mes: '2027-01', muda: { RCONDOMIN: 650, RLUZ00000: 0 } }), hoje = '2027-03-20';
  // Sem o plano, os meses foram pagos com as contas de antes; com ele, com as novas.
  const pagas = (a, o) => { const b = JSON.parse(JSON.stringify(a)); o.forEach(([codigoRec, data, valor]) => { const r = b.recorrencias.find(x => x.codigo === codigoRec); lanc(b, { data, nome: r.nome, categoria: r.categoria, tipo: r.tipo, conta: r.conta, valor, deQuem: r.deQuem, recorrencia: codigoRec }); }); return b; };
  const salarios = ['01', '02', '03'].map(m => ['RSALARIO0', '2027-' + m + '-05', 9000]).concat([['RCONDOMIN', '2026-12-15', 900], ['RLUZ00000', '2026-12-18', 140]]);
  const feito = escolher(abas, codigo), regras = R.criarContexto(feito, HOJE), p = Planos.acharPlano(regras, codigo), novo = nome => p._opcao.gastos.find(g => g.nome === nome).lancamento;
  const vivido = pagas(feito, salarios.concat(['01', '02', '03'].flatMap(m => [[novo('Aluguel'), '2027-' + m + '-10', 1700], [novo('Condomínio'), '2027-' + m + '-15', 650]])));
  const voltou = voltar(vivido, codigo, hoje), semPlano = pagas(abas, salarios.concat(['01', '02', '03'].flatMap(m => [['RCONDOMIN', '2027-' + m + '-15', 900], ['RLUZ00000', '2027-' + m + '-18', 140]])));
  assert.equal(voltou.lancamentos.length, vivido.lancamentos.length, 'nada do que foi pago sai');
  assert.deepEqual(porMes(voltou, hoje, '2027-04', '2027-12'), porMes(semPlano, hoje, '2027-04', '2027-12'), 'de abril em diante, os meses são os de antes');
  const c = R.criarContexto(voltou, hoje);
  assert.equal(c.recsPorCodigo[novo('Aluguel')].fim, '2027-03-19');
  assert.deepEqual(R.faltaPagarReceber(c, '2027-04').map(i => i.nome).sort(), ['Condomínio', 'Luz', 'Salário']);
});

test('a conta que só começa depois do mês escolhido, e a que alguém encerrou por fora, ficam como estão', () => {
  const { abas, codigo } = moradia({ mes: '2027-01' });
  rec(abas, { codigo: 'RSEGURO00', nome: 'Seguro', conta: CE, inicio: '2027-05-10', valor: 70 });
  gasto(abas, abas.planos[1], { nome: 'Seguro', valor: 40, categoria: 'Moradia', jeito: 'todo mês', troca: 'RSEGURO00' });
  const feito = escolher(abas, codigo);
  assert.deepEqual(feito.recorrencias.find(r => r.codigo === 'RSEGURO00').fim, '');
  assert.deepEqual(saldos(voltar(feito, codigo), HOJE, '2026-12', '2027-12'), saldos(abas, HOJE, '2026-12', '2027-12'));
  const outro = moradia({ mes: '2027-01', muda: { RCONDOMIN: 650 } }), pronto = escolher(outro.abas, outro.codigo), nova = pronto.recorrencias.find(r => r.nome === 'Condomínio' && r.codigo !== 'RCONDOMIN');
  lanc(pronto, { data: '2027-01-15', nome: 'Condomínio', categoria: 'Moradia', conta: CE, valor: 650, recorrencia: nova.codigo });
  nova.fim = '2027-02-01';
  const volta = voltar(pronto, outro.codigo, '2027-03-20');
  assert.deepEqual(volta.recorrencias.filter(r => r.nome === 'Condomínio').map(r => r.fim), ['2026-12-31', '2027-02-01'].map((x, k) => (k ? x : volta.recorrencias.find(r => r.codigo === 'RCONDOMIN').fim)), 'a encerrada por alguém continua encerrada');
});

test('sorteio: escolher e voltar, em qualquer mês e com qualquer valor, não muda saldo nenhum', () => {
  let semente = 20261229;
  const sorteio = n => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
  for (let k = 0; k < 60; k++) {
    const muda = {};
    ['RCONDOMIN', 'RLUZ00000', 'RINTERNET'].forEach(c => { if (sorteio(3)) muda[c] = sorteio(4) ? 20 + sorteio(180000) / 100 : 0; });
    const pagos = [sorteio(2) && ['RCONDOMIN', '2026-12-' + (13 + sorteio(5)), sorteio(2) ? 900 : 912.34], sorteio(2) && ['RLUZ00000', '2026-12-18', 80 + sorteio(9000) / 100]].filter(Boolean);
    const o = { mes: R.somaMesesAoMes('2026-12', sorteio(6)), pagos, muda, iptu: sorteio(2) ? 85.55 : 0 }, { abas, codigo } = moradia(o), feito = escolher(abas, codigo, HOJE, { dia: 1 + sorteio(31), conta: [CE, CG, KE][sorteio(3)], deQuem: R.PESSOAS.concat('Casal')[sorteio(3)] });
    assert.deepEqual(saldos(voltar(feito, codigo), HOJE, '2026-12', '2027-12'), saldos(abas, HOJE, '2026-12', '2027-12'), JSON.stringify(o));
  }
});

/* -------------------------------------------------------- confirmar um gasto */

function mudanca(situacao = 'valendo') {
  const abas = abasBase('2026-12-01'), p = plano(abas, { nome: 'Mudança', situacao, mes: '2026-12' });
  return { abas, p, g: (nome, valor, o) => gasto(abas, p, Object.assign({ nome, valor, categoria: 'Compras' }, o)) };
}
function confirmar(abas, codigo, o, hoje = HOJE) {
  const app = abrir(abas, hoje), it = R.itemPlanejado(app.ctx, codigo);
  assert.ok(it, 'o gasto espera confirmação');
  return gravar(abas, Planos.opsDeConfirmar(app, it, Object.assign({ valorCent: it._c, data: hoje }, o)));
}

test('confirmar de uma vez: um lançamento com a conta escolhida na hora, e o gasto guarda o código', () => {
  const { abas, g } = mudanca(), frete = g('Frete', 800, { obs: 'com ajudante', pctE: 70 }), feito = confirmar(abas, '~p~' + frete.codigo + '~1', { valorCent: 78050, conta: CG });
  const l = feito.lancamentos[0], c = R.criarContexto(feito, HOJE);
  assert.deepEqual([l.nome, l.valor, l.conta, l.deQuem, l.parteE, l.parteG, l.plano, l.obs, l.situacao, l.data], ['Frete', 780.5, CG, 'Casal', 546.35, 234.15, frete.codigo, 'com ajudante', 'efetivado', HOJE]);
  assert.equal(feito.planejados[0].lancamento, l.codigo);
  assert.deepEqual([c.planejados[0]._lancado, R.faltaPagarReceber(c, '2026-12').length], [true, 0]);
  assert.equal(R.resumoDoPlano(c, c.planos[0]).saiu, 78050);
});

test('confirmar no cartão em parcelas: uma linha por parcela, todas do gasto, e ele guarda o código da compra', () => {
  const { abas, g } = mudanca(), sofa = g('Sofá', 1000, { conta: KE, parcelas: 3 }), feito = confirmar(abas, '~p~' + sofa.codigo + '~1', { parcelas: 4, valorCent: 100001 });
  assert.deepEqual(feito.lancamentos.map(l => [l.parcela, l.valor, l.plano]), [['1/4', 250.01, sofa.codigo], ['2/4', 250, sofa.codigo], ['3/4', 250, sofa.codigo], ['4/4', 250, sofa.codigo]]);
  assert.equal(new Set(feito.lancamentos.map(l => l.compra)).size, 1);
  assert.equal(feito.planejados[0].lancamento, feito.lancamentos[0].compra);
  const c = R.criarContexto(feito, HOJE);
  assert.equal(R.resumoDoPlano(c, c.planos[0]).saiu, 100001);
});

test('confirmar um de todo mês: o código sai do gasto e do mês, e a conta escolhida vale para os próximos', () => {
  const { abas, p, g } = mudanca(), sessao = g('Natação', 150, { jeito: 'todo mês', parcelas: 3, deQuem: 'Geovana', categoria: 'Lazer' }), cod = R.vezesDoGasto(R.criarContexto(abas, HOJE), R.criarContexto(abas, HOJE).planejados[0], '2026-12-01', '2026-12-31')[0].codigo;
  const feito = confirmar(abas, cod, { conta: CG, data: '2026-12-18' }), l = feito.lancamentos[0];
  assert.deepEqual([l.codigo, l.plano, l.categoria, l.parteG], ['L' + sessao.codigo + '202612', sessao.codigo, 'Lazer', 150]);
  assert.deepEqual([feito.planejados[0].conta, feito.planejados[0].categoria, feito.planejados[0].lancamento], [CG, 'Lazer', '']);
  // Apagado e confirmado de novo, o código precisa ser outro: o de antes já teve uso.
  const c = R.criarContexto(feito, HOJE), vezes = R.vezesDoGasto(c, c.planejados[0], '2026-12-01', '2027-12-31');
  assert.deepEqual(vezes.map(v => v.data.slice(0, 7)), ['2027-01', '2027-02']);
  assert.equal(p.codigo, c.planos[0].codigo);
  const jan = confirmar(feito, vezes[0].codigo, { data: '2027-01-31' }, '2027-02-02');
  assert.deepEqual(jan.lancamentos.map(x => x.codigo), ['L' + sessao.codigo + '202612', 'L' + sessao.codigo + '202701']);
});

test('confirmar o dinheiro que entra todo mês: a categoria escolhida na hora vale para os próximos', () => {
  const { abas, g } = mudanca(), aluga = g('Aluguel da vaga', 200, { sentido: 'entra', categoria: '', jeito: 'todo mês', parcelas: '' }), c = R.criarContexto(abas, HOJE), vez = R.vezesDoGasto(c, c.planejados[0], '2026-12-01', '2026-12-31')[0];
  const feito = confirmar(abas, vez.codigo, { conta: CG, categoria: 'Salário' });
  assert.deepEqual([feito.lancamentos[0].tipo, feito.lancamentos[0].plano, feito.planejados[0].categoria, feito.planejados[0].conta], ['receita', aluga.codigo, 'Salário', CG]);
  assert.deepEqual(R.criarContexto(feito, HOJE).problemas, []);
});

test('confirmar o dinheiro que entra: receita, com a parte de cada um', () => {
  const { abas, g } = mudanca(), venda = g('Venda do sofá', 600, { sentido: 'entra', categoria: '' }), feito = confirmar(abas, '~p~' + venda.codigo + '~1', { conta: CE, categoria: 'Salário' }), l = feito.lancamentos[0];
  assert.deepEqual([l.tipo, l.valor, l.categoria, l.parteE, l.parteG, l.plano], ['receita', 600, 'Salário', 300, 300, venda.codigo]);
  assert.equal(R.resumoDoPlano(R.criarContexto(feito, HOJE), R.criarContexto(feito, HOJE).planos[0]).saiu, -60000);
});

/* ------------------------------------------------- "É de um plano?" ao lançar */

const form = (app, o) => { Lancar.novo(app, {}); return Object.assign(app.form, { valorCent: 10000, nome: 'Loja', categoria: 'Compras', conta: CE, tocado: {} }, o); };
const lancar = (abas, o, hoje) => { const app = abrir(abas, hoje); return gravar(abas, Lancar.opsDoForm(app, form(app, o))); };
const editar = (abas, codigo, modo, o, hoje) => { const app = abrir(abas, hoje); Lancar.editar(app, codigo, modo); return gravar(abas, Lancar.opsDoForm(app, Object.assign(app.form, o))); };
globalThis.document = globalThis.document || { querySelector: () => null, querySelectorAll: () => [] };

test('a lista de "É de um plano?" tem só o que dá para marcar', () => {
  const { abas, p, g } = mudanca(), frete = g('Frete', 800), moveis = g('Móveis', 3000, { jeito: 'verba' }), fechada = g('Tinta', 200, { jeito: 'verba', encerrada: 'sim' }), venda = g('Venda', 600, { sentido: 'entra', categoria: '' }), curso = g('Curso', 100, { jeito: 'todo mês', meses: 1 });
  const sim = plano(abas, { nome: 'Simulado', mes: '2027-01' }), so = plan(abas, { nome: 'Viagem', ligado: 'sim' }), viagem = plano(abas, { nome: 'Festa', tipo: 'juntar', situacao: 'valendo', valor: 1000, data: '2027-10-10', mes: '2027-01' });
  gasto(abas, sim, { nome: 'Nada', valor: 10 });
  abas.contas.push({ nome: 'Reserva E', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' });
  const app = abrir(abas), lista = o => Planos.paraMarcar(app, Object.assign({ tipo: 'despesa', data: HOJE }, o)).map(x => [x.grupo, x.texto]);
  assert.deepEqual(lista({}), [['Mudança', 'Frete'], ['Mudança', 'Móveis'], ['', 'Viagem']]);
  assert.deepEqual(lista({ data: '2027-01-15' }), [['Mudança', 'Frete'], ['Mudança', 'Móveis'], ['Mudança', 'Curso'], ['', 'Viagem']], 'o de todo mês, no mês dele');
  assert.deepEqual(lista({ negativo: true }), [['Mudança', 'Móveis']], 'o que voltou, só para a verba');
  assert.deepEqual(lista({ tipo: 'receita' }), [['Mudança', 'Venda']]);
  assert.deepEqual(lista({ tipo: 'transferência', conta: CE, destino: 'Reserva E' }), [['', 'Festa']]);
  assert.deepEqual(lista({ tipo: 'transferência', conta: 'Reserva E', destino: CE }), [], 'tirar da reserva não é guardar');
  assert.deepEqual(lista({ tipo: 'acerto', conta: CE, destino: CG }), []);
  assert.deepEqual(Planos.paraMarcar(app, { tipo: 'despesa', data: HOJE }, fechada.codigo).map(x => x.texto), ['Frete', 'Móveis', 'Tinta', 'Viagem'], 'a que já estava marcada continua');
  assert.ok([frete, moveis, venda, curso, so, viagem, p].every(x => x.codigo));
});

test('compra de verba: abate dela sem mexer no gasto, e o saldo previsto não conta duas vezes', () => {
  const { abas, g } = mudanca(), moveis = g('Móveis', 3000, { jeito: 'verba', conta: CE }), antes = saldos(abas, HOJE, '2026-12', '2027-01');
  const feito = lancar(abas, { valorCent: 120000, plano: moveis.codigo }), c = R.criarContexto(feito, HOJE);
  assert.deepEqual([feito.lancamentos.length, feito.lancamentos[0].plano, feito.planejados[0].lancamento], [1, moveis.codigo, '']);
  assert.equal(c.planejados[0]._resto, 180000);
  assert.deepEqual(saldos(feito, HOJE, '2026-12', '2027-01'), antes);
  // Editar o valor, tirar do plano e apagar: a verba acompanha.
  const l = feito.lancamentos[0].codigo, resto = a => R.criarContexto(a, HOJE).planejados[0]._resto;
  assert.equal(resto(editar(feito, l, 'linha', { valorCent: 50000 })), 250000);
  assert.equal(resto(editar(feito, l, 'linha', { plano: '' })), 300000);
  assert.equal(resto(Object.assign({}, feito, { lancamentos: [] })), 300000);
  // Virou parcelada no cartão: a compra inteira continua na verba.
  const cartao = editar(feito, l, 'linha', { conta: KE, parcelas: 3 });
  assert.deepEqual([cartao.lancamentos.length, resto(cartao), cartao.lancamentos.every(x => x.plano === moveis.codigo)], [3, 180000, true]);
});

test('compra marcada num gasto de uma vez: ele sai das previsões, e volta quando a marca sai', () => {
  const { abas, g } = mudanca(), frete = g('Frete', 800), sofa = g('Sofá', 900, { conta: KE }), dele = (a, x) => a.planejados.find(y => y.codigo === x.codigo).lancamento;
  const feito = lancar(abas, { valorCent: 75000, plano: frete.codigo }), l = feito.lancamentos[0].codigo;
  assert.equal(dele(feito, frete), l);
  // Trocar de gasto muda os dois; tirar a marca devolve.
  const trocou = editar(feito, l, 'linha', { plano: sofa.codigo });
  assert.deepEqual([dele(trocou, frete), dele(trocou, sofa), trocou.lancamentos[0].plano], ['', l, sofa.codigo]);
  const tirou = editar(feito, l, 'linha', { plano: '' });
  assert.deepEqual([dele(tirou, frete), tirou.lancamentos[0].plano], ['', '']);
  // Só mudar o valor não mexe no gasto.
  assert.deepEqual(editar(feito, l, 'linha', { valorCent: 70000 }).planejados, feito.planejados);
  // Parcelada: o gasto guarda o código da compra, também quando ela é refeita e quando volta a uma vez.
  const parc = lancar(abas, { valorCent: 90000, conta: KE, parcelas: 3, plano: sofa.codigo }), compra = parc.lancamentos[0].compra;
  assert.equal(dele(parc, sofa), compra);
  const refeita = editar(parc, parc.lancamentos[0].codigo, 'compra', { parcelas: 5 });
  assert.deepEqual([refeita.lancamentos.length, dele(refeita, sofa), refeita.lancamentos.every(x => x.plano === sofa.codigo && x.compra === compra)], [5, compra, true]);
  const uma = editar(parc, parc.lancamentos[0].codigo, 'compra', { parcelas: 1 });
  assert.deepEqual([uma.lancamentos.length, dele(uma, sofa)], [1, uma.lancamentos[0].codigo]);
  const solta = editar(parc, parc.lancamentos[0].codigo, 'compra', { plano: '' });
  assert.deepEqual([dele(solta, sofa), solta.lancamentos.some(x => x.plano)], ['', false]);
});

test('o gasto confirmado antes dos planos continua ligado, mesmo sem a coluna nova no lançamento', () => {
  const abas = abasBase('2026-12-01'), l = lanc(abas, { data: '2026-12-10', nome: 'Geladeira', valor: 2890, conta: CE }), p = plan(abas, { nome: 'Geladeira', valor: 3000, ligado: 'sim', lancamento: l.codigo });
  const c = R.criarContexto(abas, HOJE);
  assert.deepEqual([c.planos.length, c.planejados[0]._lancado, R.resumoDoPlano(c, c.planos[0]).saiu], [1, true, 289000]);
  // Editar o lançamento guarda a ligação dos dois lados; tirar a marca solta os dois.
  const mudou = editar(abas, l.codigo, 'linha', { valorCent: 280000 });
  assert.deepEqual([mudou.lancamentos[0].plano, mudou.planejados[0].lancamento], [p.codigo, l.codigo]);
  assert.equal(editar(abas, l.codigo, 'linha', { plano: '' }).planejados[0].lancamento, '');
});

test('estorno de uma compra da verba devolve para ela; o de um gasto de uma vez não mexe nele', () => {
  const { abas, g } = mudanca(), moveis = g('Móveis', 3000, { jeito: 'verba' }), frete = g('Frete', 800), feito = lancar(lancar(abas, { valorCent: 100000, plano: moveis.codigo }), { valorCent: 80000, plano: frete.codigo });
  const estornar = (a, codigo, cent) => { const app = abrir(a); Lancar.novo(app, { estornoDe: codigo }); return gravar(a, Lancar.opsDoForm(app, Object.assign(app.form, { valorCent: cent }))); };
  const [compra, pago] = feito.lancamentos, devolveu = estornar(feito, compra.codigo, 40000), c = R.criarContexto(devolveu, HOJE);
  assert.equal(c.planejados.find(x => x.codigo === moveis.codigo)._resto, 240000);
  const outro = estornar(feito, pago.codigo, 80000);
  assert.deepEqual(outro.planejados, feito.planejados);
});

test('o que se repete e o mês de uma recorrência não levam marca de plano', () => {
  const { abas, g } = mudanca(), moveis = g('Móveis', 3000, { jeito: 'verba' }), feito = lancar(abas, { plano: moveis.codigo, repete: true });
  assert.deepEqual([feito.recorrencias.length, feito.lancamentos.length, feito.lancamentos[0].plano], [1, 1, '']);
});

/* ------------------------------------------------------- juntar para um plano */

function festa(o = {}) {
  const abas = abasBase('2026-12-01'), p = plano(abas, Object.assign({ nome: 'Festa', tipo: 'juntar', situacao: 'valendo', valor: 6000, data: '2027-06-10', mes: '2026-12' }, o.plano));
  (o.reservas || ['Eduardo', 'Geovana']).forEach(q => abas.contas.push({ nome: 'Reserva ' + q, tipo: 'Reserva', dono: q, saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' }));
  return { abas, p };
}
const abreGuardar = (abas, codigo, pessoa, hoje) => { const app = abrir(abas, hoje, pessoa); Acoes.guardar(app, codigo); return app; };

test('guardar: cada um guarda a parte dele, na reserva dele, e quem não tem reserva deixa com o outro', () => {
  const { abas, p } = festa(), valores = f => [f.tipo, f.conta, f.destino, f.valorCent, f.plano];
  assert.deepEqual(valores(abreGuardar(abas, p.codigo, 'Eduardo').form), ['transferência', CE, 'Reserva Eduardo', 50000, p.codigo]);
  assert.deepEqual(valores(abreGuardar(abas, p.codigo, 'Geovana').form), ['transferência', CG, 'Reserva Geovana', 50000, p.codigo]);
  const um = festa({ reservas: ['Eduardo'] });
  assert.deepEqual(valores(abreGuardar(um.abas, um.p.codigo, 'Geovana').form), ['transferência', CE, 'Reserva Eduardo', 100000, um.p.codigo]);
  const dela = festa({ plano: { deQuem: 'Geovana' } });
  assert.deepEqual(valores(abreGuardar(dela.abas, dela.p.codigo, 'Eduardo').form), ['transferência', CG, 'Reserva Geovana', 100000, dela.p.codigo]);
  const sem = festa({ reservas: [] }), app = abreGuardar(sem.abas, sem.p.codigo, 'Eduardo');
  assert.deepEqual([app.form, /Falta uma conta do tipo Reserva/.test(app.disse)], [undefined, true]);
});

test('guardado: a transferência conta para o plano, e o mês fica em dia sem mexer no saldo previsto', () => {
  const { abas, p } = festa(), antes = saldos(abas, HOJE, '2026-12', '2027-06'), app = abreGuardar(abas, p.codigo, 'Eduardo'), feito = gravar(abas, Lancar.opsDoForm(app, app.form)), c = R.criarContexto(feito, HOJE);
  assert.deepEqual([feito.lancamentos[0].plano, feito.lancamentos[0].valor], [p.codigo, 500]);
  assert.deepEqual(R.juntarNoMes(c, '2026-12', 'Eduardo'), []);
  assert.equal(R.juntarNoMes(c, '2026-12', 'Geovana')[0].v, 50000);
  assert.equal(R.contaDeJuntar(c, c.planos[0]).guardado, 50000);
  assert.deepEqual(saldos(feito, HOJE, '2026-12', '2027-06'), antes);
  const tudo = gravar(feito, Lancar.opsDoForm(Object.assign(abreGuardar(feito, p.codigo, 'Geovana')), abreGuardar(feito, p.codigo, 'Geovana').form));
  assert.deepEqual(R.juntarNoMes(R.criarContexto(tudo, HOJE), '2026-12'), []);
  assert.deepEqual(saldos(tudo, HOJE, '2026-12', '2027-06'), antes);
});

/* ------------------------------------------------------- apagar e desfazer */

test('apagar um plano leva as opções e os gastos dele, e não toca no que foi lançado', () => {
  const { abas, codigo } = moradia({ muda: { RCONDOMIN: 650 } }), app = abrir(abas), semPlano = gravar(abas, Planos.opsDeApagar(app, Planos.acharPlano(app.ctx, codigo)));
  assert.deepEqual([semPlano.planos.length, semPlano.planejados.length, semPlano.lancamentos.length, semPlano.recorrencias.length], [0, 0, abas.lancamentos.length, abas.recorrencias.length]);
  const m = mudanca(), frete = m.g('Frete', 800);
  m.g('Tinta', 100);
  const feito = confirmar(m.abas, '~p~' + frete.codigo + '~1', { conta: CE }), a2 = abrir(feito), fim = gravar(feito, Planos.opsDeApagar(a2, a2.ctx.planos[0])), c = R.criarContexto(fim, HOJE);
  assert.deepEqual([fim.planos.length, fim.planejados.length, fim.lancamentos.length, c.problemas], [0, 0, 1, []]);
  assert.equal(R.saldoPrevisto(c, '2026-12', null), 800000 - 80000);
});

test('gasto de antes dos planos: liga, desliga e ganha companhia sem perder nada', () => {
  const abas = abasBase('2026-12-01'), v = plan(abas, { nome: 'Viagem', valor: 2700, data: '2027-01-15', ligado: 'não', conta: CE, categoria: 'Lazer' });
  const vale = (a, sim) => { const app = abrir(a); return gravar(a, Planos.opsDeSituacao(app, app.ctx.planos[0], sim)); };
  const ligado = vale(abas, true);
  assert.deepEqual([ligado.planos.length, ligado.planejados[0].ligado], [0, 'sim']);
  assert.deepEqual(saldos(vale(ligado, false), HOJE, '2026-12', '2027-02'), saldos(abas, HOJE, '2026-12', '2027-02'));
  const antes = saldos(ligado, HOJE, '2026-12', '2027-02'), app = abrir(ligado), novo = Planos.opsDeAbrirPlano(app.ctx.planos[0], 'g1'), virou = gravar(ligado, novo.ops), c = R.criarContexto(virou, HOJE);
  assert.deepEqual([c.planos.length, c.planos[0].nome, c.planos[0]._vale, c.planos[0].gastos.length, c.planejados[0].plano === novo.codigo], [1, 'Viagem', true, 1, true]);
  assert.deepEqual(saldos(virou, HOJE, '2026-12', '2027-02'), antes);
  assert.ok(v.codigo);
});

test('parcelada que é de um plano: apagar o lançamento devolve o gasto', () => {
  const { abas, g } = mudanca(), sofa = g('Sofá', 900, { conta: KE }), ps = parcelada(abas, { data: '2026-12-10', valor: 900, n: 3, conta: KE, nome: 'Sofá' });
  ps.forEach(x => { x.plano = sofa.codigo; });
  sofa.lancamento = ps[0].compra;
  assert.equal(R.criarContexto(abas, HOJE).planejados[0]._lancado, true);
  assert.equal(R.criarContexto(Object.assign({}, abas, { lancamentos: [] }), HOJE).planejados[0]._lancado, false);
});
