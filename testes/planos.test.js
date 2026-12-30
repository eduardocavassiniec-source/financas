// Planos: o que cada um muda no mês, em quem paga e nos meses que vêm.
const test = require('node:test');
const assert = require('node:assert/strict');
const { R, abasBase, lanc, parcelada, rec, plan, plano, gasto, ctx, reais } = require('./apoio.js');

const HOJE = '2026-12-10';
const VISOES = [null, 'Eduardo', 'Geovana'];
const mesesAte = (de, ate) => { const r = []; for (let m = de; m <= ate; m = R.somaMesesAoMes(m, 1)) r.push(m); return r; };
const soma = l => l.reduce((s, v) => s + v, 0);

// Uma casa com salários, contas, cartão, guardar 20% e tetos: o bastante para tudo se misturar.
function casa(extra) {
  const abas = abasBase('2026-12-01');
  abas.config = Object.assign({}, abas.config, { guardaE: 20, guardaG: 20, pelaMedia: 'nenhuma' }, extra);
  abas.contas.push({ nome: 'Reserva Eduardo', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' });
  rec(abas, { nome: 'Salário E', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-20', valor: 6000 });
  rec(abas, { nome: 'Salário G', tipo: 'receita', categoria: 'Salário', conta: 'Nubank Geovana', deQuem: 'Geovana', inicio: '2026-12-22', valor: 4000 });
  rec(abas, { codigo: 'RCONDOMIN', nome: 'Condomínio', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-15', valor: 900 });
  rec(abas, { codigo: 'RLUZ00000', nome: 'Luz', categoria: 'Moradia', conta: 'C6 Geovana', inicio: '2026-12-18', valor: 100 });
  return abas;
}

// As contas que têm de fechar em qualquer planilha: as duas visões somam a do casal, cada mês
// começa onde o outro acaba e as partes do mês somam os três números dele.
function fecha(abas, hoje, ate) {
  const c = ctx(abas, hoje), mesHoje = hoje.slice(0, 7), ultimo = ate || R.ultimoMesComGasto(c);
  assert.deepEqual(c.problemas, []);
  mesesAte(mesHoje, ultimo).forEach(m => {
    const [t, e, g] = VISOES.map(v => R.saldoPrevisto(c, m, v));
    assert.equal(e + g, t, 'visões em ' + m);
    VISOES.forEach(v => {
      const es = R.entraESai(c, m, v), partes = R.partesDoMes(c, m, v), lado = l => soma(partes.filter(p => p.lado === l).map(p => p.v));
      assert.deepEqual([lado('entra') - lado('sai') - lado('guarda')], [es.entra - es.sai - es.guarda], 'partes de ' + m + ' ' + v);
      if (m > mesHoje) assert.equal(R.saldoPrevisto(c, m, v) - R.saldoPrevisto(c, R.somaMesesAoMes(m, -1), v), es.entra - es.sai - es.guarda, 'saldo de ' + m + ' ' + v);
      partes.forEach(p => p.itens.forEach(i => { if (/^~p~/.test(i.codigo || '')) assert.ok(R.itemPlanejado(c, i.codigo), i.codigo); }));
    });
  });
  return c;
}

test('simulação não mexe em nada: saldo, falta pagar, avisos, faturas e tetos continuam iguais', () => {
  const abas = casa({ tetos: '2026-12: Moradia 35' }), antes = ctx(abas, HOJE);
  const m = plano(abas, { nome: 'Mudança', mes: '2026-12' });
  gasto(abas, m, { nome: 'Garantia', categoria: 'Moradia', valor: 5100 });
  gasto(abas, m, { nome: 'Móveis', valor: 2000, conta: 'Nubank Eduardo', parcelas: 4 });
  gasto(abas, m, { nome: 'Miudezas', valor: 1500, jeito: 'verba', conta: 'Inter Eduardo' });
  const a = plano(abas, { nome: 'Apartamento', tipo: 'escolher', categoria: 'Moradia', mes: '2027-01' });
  const o = plano(abas, { nome: 'Apartamento 1', tipo: 'opção', plano: a.codigo });
  a.opcao = o.codigo;
  gasto(abas, o, { nome: 'Aluguel', categoria: 'Moradia', valor: 1700, jeito: 'todo mês' });
  plano(abas, { nome: 'Viagem', tipo: 'juntar', valor: 5500, data: '2027-12-10', mes: '2027-01' });
  const c = fecha(abas, HOJE, '2027-06');
  mesesAte('2026-12', '2027-06').forEach(mes => VISOES.forEach(v => assert.equal(R.saldoPrevisto(c, mes, v), R.saldoPrevisto(antes, mes, v))));
  assert.deepEqual(R.faltaPagarReceber(c, '2026-12').length, R.faltaPagarReceber(antes, '2026-12').length);
  assert.deepEqual(R.avisos(c).length, R.avisos(antes).length);
  assert.deepEqual(R.tetosDoMes(c, '2026-12').linhas.map(l => l.total), R.tetosDoMes(antes, '2026-12').linhas.map(l => l.total));
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total, 0);
  assert.deepEqual(c.planos.map(p => [p.nome, p.tipo, p._valendo, p.gastos.length]), [['Mudança', 'organizar', false, 3], ['Apartamento', 'escolher', false, 0], ['Viagem', 'juntar', false, 0]]);
});

test('valendo sem conta escolhida: pesa inteiro no casal e pela parte de cada um, no mês dele', () => {
  const abas = casa(), antes = ctx(abas, HOJE);
  const m = plano(abas, { nome: 'Mudança', mes: '2027-05', situacao: 'valendo' });
  gasto(abas, m, { nome: 'Garantia', categoria: 'Moradia', valor: 5100, meses: -1 });
  gasto(abas, m, { nome: 'Pintura', categoria: 'Moradia', valor: 1000, deQuem: 'Eduardo' });
  gasto(abas, m, { nome: 'Frete', valor: 800, pctE: 75 });
  const c = fecha(abas, HOJE, '2027-07');
  const muda = (mes, v) => reais(R.saldoPrevisto(c, mes, v) - R.saldoPrevisto(antes, mes, v));
  assert.deepEqual(['2027-03', '2027-04', '2027-05', '2027-07'].map(x => muda(x, null)), [0, -5100, -6900, -6900]);
  assert.deepEqual([muda('2027-05', 'Eduardo'), muda('2027-05', 'Geovana')], [-(2550 + 1000 + 600), -(2550 + 200)]);
  // Em Falta pagar ele aparece sem conta, no último dia do mês, para os dois ou para o dono.
  const falta = R.faltaPagarReceber(c, '2027-05').filter(i => i.planejado);
  assert.deepEqual(falta.map(i => [i.nome, i.data, i.mesSo, i.conta]), [['Pintura', '2027-05-31', true, ''], ['Frete', '2027-05-31', true, '']]);
  assert.deepEqual(falta.map(i => R.PESSOAS.filter(p => R.ehDe(i, p)).length), [1, 2]);
  // Mudar o mês do plano leva tudo junto.
  m.mes = '2027-06';
  assert.deepEqual(ctx(abas, HOJE).planejados.map(p => p.data), ['2027-05-31', '2027-06-30', '2027-06-30']);
});

test('valendo que passou do mês sem confirmação pesa no mês atual e avisa', () => {
  const abas = casa(), m = plano(abas, { nome: 'Mudança', mes: '2027-01', situacao: 'valendo' });
  gasto(abas, m, { nome: 'Frete', valor: 800 });
  gasto(abas, m, { nome: 'Caixas', valor: 100, conta: 'Inter Eduardo', data: '2027-01-20' });
  const semPlano = casa();
  const c = fecha(abas, '2027-02-05', '2027-04'), antes = ctx(semPlano, '2027-02-05');
  assert.equal(reais(R.saldoPrevisto(c, '2027-02') - R.saldoPrevisto(antes, '2027-02')), -900);
  assert.deepEqual(R.avisos(c).filter(a => a.item && a.item.planejado).map(a => [a.destaque, a.tipo, a.texto]),
    [['Frete', 'atrasado', 'passou do mês sem confirmação'], ['Caixas', 'atrasado', 'passou da data sem confirmação']]);
  assert.deepEqual(R.avisos(ctx(abas, '2027-01-29'), 'Geovana').filter(a => a.item && a.item.planejado).map(a => a.texto), ['planejado para este mês']);
});

test('todo mês: com fim, sem fim e com meses já lançados', () => {
  const abas = casa(), antes = ctx(abas, HOJE), t = plano(abas, { nome: 'Curso', situacao: 'valendo', mes: '2027-01', deQuem: 'Geovana' });
  const seis = gasto(abas, t, { nome: 'Mensalidade', categoria: 'Compras', valor: 200, jeito: 'todo mês', data: '2027-01-15', parcelas: 6, conta: 'Nubank Geovana', deQuem: 'Geovana' });
  gasto(abas, t, { nome: 'Material', categoria: 'Compras', valor: 50, jeito: 'todo mês', deQuem: 'Geovana' });
  let c = fecha(abas, HOJE, '2027-12');
  const muda = mes => reais(R.saldoPrevisto(c, mes) - R.saldoPrevisto(antes, mes));
  assert.deepEqual(['2026-12', '2027-01', '2027-06', '2027-07', '2027-12'].map(muda), [0, -250, -1500, -1550, -1800]);
  assert.deepEqual(c.planejados[0]._fim, '2027-06-15');
  // Janeiro foi pago: o mês sai das previsões, mesmo com o dia e o valor diferentes.
  lanc(abas, { data: '2027-01-18', nome: 'Mensalidade', categoria: 'Compras', valor: 220, conta: 'Nubank Geovana', deQuem: 'Geovana', plano: seis.codigo });
  c = fecha(abas, '2027-01-20', '2027-08');
  assert.deepEqual(R.planejadosVirtuais(c, '2027-01-01', '2027-02-28').map(i => [i.nome, i.data]), [['Mensalidade', '2027-02-15'], ['Material', '2027-01-31'], ['Material', '2027-02-28']]);
  const r = R.resumoDoPlano(c, c.planos[0]);
  assert.deepEqual([reais(r.previsto), reais(r.saiu), reais(r.porMes)], [1200, 220, 50]);
  // Cada vez tem um código que leva a ela, e a vez que já foi lançada não existe mais.
  assert.equal(R.itemPlanejado(c, '~p~' + seis.codigo + '~2027-02-15').data, '2027-02-15');
  assert.equal(R.itemPlanejado(c, '~p~' + seis.codigo + '~2027-01-15'), null);
});

test('todo mês no cartão: cada vez cai na fatura dela', () => {
  const abas = casa(), t = plano(abas, { nome: 'Curso', situacao: 'valendo' });
  gasto(abas, t, { nome: 'Mensalidade', valor: 300, jeito: 'todo mês', data: '2027-01-10', parcelas: 3, conta: 'Nubank Eduardo' });
  const c = fecha(abas, HOJE, '2027-06');
  assert.deepEqual(mesesAte('2027-01', '2027-06').map(m => reais(R.faturaDoCartao(c, 'Nubank Eduardo', m).total)), [0, 300, 300, 300, 0, 0]);
  assert.deepEqual(R.faltaPagarReceber(c, '2027-02').filter(i => i.planejado).map(i => [i.nome, i.data, i.fatura]), [['Mensalidade', '2027-02-10', '2027-03']]);
});

test('verba: as compras abatem, o estorno devolve, e o que sobra continua previsto', () => {
  const abas = casa(), m = plano(abas, { nome: 'Mudança', mes: '2027-01', situacao: 'valendo' });
  const v = gasto(abas, m, { nome: 'Miudezas', valor: 1500, jeito: 'verba' });
  const antes = R.saldoPrevisto(ctx(abas, HOJE), '2027-01');
  const compra = lanc(abas, { data: '2026-12-09', nome: 'Cortina', valor: 187.5, conta: 'Inter Eduardo', plano: v.codigo });
  let c = fecha(abas, HOJE, '2027-04');
  // A compra não conta duas vezes: o saldo de janeiro é o mesmo de antes dela.
  assert.equal(R.saldoPrevisto(c, '2027-01'), antes);
  assert.equal(reais(c.planejados[0]._resto), 1312.5);
  assert.equal(R.faltaPagarReceber(c, '2027-01').filter(i => i.planejado).length, 0, 'verba não se confirma');
  // Parcelada: a verba abate a compra inteira.
  parcelada(abas, { data: '2026-12-09', nome: 'Tapete', valor: 600, n: 3, conta: 'Nubank Eduardo' }).forEach(l => { l.plano = v.codigo; });
  const estorno = lanc(abas, { data: '2026-12-10', nome: 'Cortina', valor: -87.5, conta: 'Inter Eduardo', plano: v.codigo });
  c = fecha(abas, HOJE, '2027-04');
  assert.equal(reais(c.planejados[0]._resto), 1500 - 187.5 - 600 + 87.5);
  // Apagada, a compra devolve para a verba. Tirada do plano, também.
  abas.lancamentos = abas.lancamentos.filter(l => l !== compra);
  estorno.plano = '';
  assert.equal(reais(ctx(abas, HOJE).planejados[0]._resto), 900);
  // Depois do mês dela, o que sobrou pesa no mês atual.
  c = fecha(abas, '2027-03-02', '2027-05');
  assert.deepEqual(R.planejadosVirtuais(c, '0000-01-01', '2027-12-31').map(i => [i.data, reais(i._c), i.codigo]), [['2027-03-31', 900, '~p~' + v.codigo + '~v']]);
  // Encerrada, não prevê mais nada.
  v.encerrada = 'sim';
  assert.equal(R.planejadosVirtuais(ctx(abas, '2027-03-02'), '0000-01-01', '2027-12-31').length, 0);
});

test('verba estourada não prevê nada, e o que passou aparece no plano', () => {
  const abas = casa(), m = plano(abas, { nome: 'Mudança', mes: '2027-01', situacao: 'valendo' });
  const v = gasto(abas, m, { nome: 'Miudezas', valor: 100, jeito: 'verba', conta: 'Inter Eduardo' });
  lanc(abas, { data: '2026-12-09', nome: 'Cortina', valor: 130, conta: 'Inter Eduardo', plano: v.codigo });
  const c = fecha(abas, HOJE, '2027-03');
  assert.equal(R.planejadosVirtuais(c, '0000-01-01', '2027-12-31').length, 0);
  const r = R.resumoDoPlano(c, c.planos[0]);
  assert.deepEqual([reais(r.previsto), reais(r.saiu), reais(c.planejados[0]._resto)], [100, 130, -30]);
});

test('confirmado: o lançamento toma o lugar do previsto, e volta se for apagado', () => {
  const abas = casa(), m = plano(abas, { nome: 'Mudança', mes: '2027-01', situacao: 'valendo' });
  const f = gasto(abas, m, { nome: 'Frete', valor: 800 });
  const l = lanc(abas, { data: '2026-12-09', nome: 'Frete', valor: 750, conta: 'Inter Eduardo', plano: f.codigo });
  f.lancamento = l.codigo;
  let c = fecha(abas, HOJE, '2027-03');
  assert.equal(R.planejadosVirtuais(c, '0000-01-01', '2027-12-31').length, 0);
  const r = R.resumoDoPlano(c, c.planos[0]);
  assert.deepEqual([reais(r.previsto), reais(r.saiu), r.gastos[0].lancados.length], [800, 750, 1]);
  abas.lancamentos = [];
  c = ctx(abas, HOJE);
  assert.equal(R.planejadosVirtuais(c, '0000-01-01', '2027-12-31').length, 1);
});

test('dinheiro que entra desconta do total, não muda os 20% e entra no saldo', () => {
  const abas = casa(), antes = ctx(abas, HOJE), m = plano(abas, { nome: 'Mudança', mes: '2027-01', situacao: 'valendo' });
  gasto(abas, m, { nome: 'Frete', valor: 800 });
  const e = gasto(abas, m, { nome: 'Venda do sofá', valor: 500, sentido: 'entra', categoria: '' });
  let c = fecha(abas, HOJE, '2027-03');
  assert.equal(reais(R.resumoDoPlano(c, c.planos[0]).previsto), 300);
  assert.equal(reais(R.saldoPrevisto(c, '2027-01') - R.saldoPrevisto(antes, '2027-01')), -300);
  assert.equal(R.faltaGuardar(c, '2027-01'), R.faltaGuardar(antes, '2027-01'));
  assert.deepEqual(R.partesDoMes(c, '2027-01', null).filter(p => p.nome === 'Planos').map(p => [p.lado, reais(p.v)]), [['entra', 500], ['sai', 800]]);
  // Recebido de verdade, continua fora dos 20%.
  lanc(abas, { data: '2026-12-09', tipo: 'receita', nome: 'Venda do sofá', categoria: 'Salário', valor: 500, conta: 'Inter Eduardo', deQuem: 'Casal', plano: e.codigo });
  c = fecha(abas, HOJE, '2027-03');
  assert.equal(R.faltaGuardar(c, '2026-12'), R.faltaGuardar(antes, '2026-12'));
});

test('o gasto de um plano não come a média da categoria, nem previsto nem lançado', () => {
  const abas = casa({ ponto: '2026-10-01', pelaMedia: 'Alimentação' });
  abas.contas.forEach(c => { c.dataSaldo = '2026-10-01'; });
  ['2026-10-05', '2026-11-05'].forEach(d => lanc(abas, { data: d, nome: 'Feira', categoria: 'Alimentação', valor: 400, conta: 'Inter Eduardo' }));
  const antes = ctx(abas, HOJE), f = plano(abas, { nome: 'Festa', mes: '2027-01', situacao: 'valendo' });
  const g = gasto(abas, f, { nome: 'Bufê', categoria: 'Alimentação', valor: 300 });
  let c = fecha(abas, HOJE, '2027-03');
  assert.equal(reais(R.saldoPrevisto(c, '2027-01') - R.saldoPrevisto(antes, '2027-01')), -300);
  assert.equal(reais(R.previsaoPelaMedia(c, 'Alimentação', '2027-01').falta), 400);
  lanc(abas, { data: '2026-12-08', nome: 'Bufê', categoria: 'Alimentação', valor: 300, conta: 'Inter Eduardo', plano: g.codigo });
  c = fecha(abas, HOJE, '2027-03');
  const p = R.previsaoPelaMedia(c, 'Alimentação', '2026-12');
  assert.deepEqual([reais(p.falta), p.fora], [400, ['planos']]);
});

test('juntar: quanto guardar por mês até a data, somando aos 20%', () => {
  const abas = casa(), antes = ctx(abas, '2026-12-29');
  const v = plano(abas, { nome: 'Viagem de dezembro', tipo: 'juntar', valor: 5500, data: '2027-12-10', mes: '2027-01', situacao: 'valendo' });
  let c = fecha(abas, '2026-12-29', '2027-12');
  let j = R.contaDeJuntar(c, c.planos[0]);
  assert.deepEqual([reais(j.meses[0].v), j.de, j.ate, j.meses.length, reais(j.guardado), reais(j.falta)], [500, '2027-01', '2027-11', 11, 0, 5500]);
  assert.equal(reais(R.saldoPrevisto(c, '2027-11') - R.saldoPrevisto(antes, '2027-11')), -5500);
  assert.equal(R.saldoPrevisto(c, '2027-12') - R.saldoPrevisto(antes, '2027-12'), -550000);
  // Guardou 600 em janeiro, marcado para o plano: os 20% continuam faltando, e os outros meses diminuem.
  lanc(abas, { data: '2027-01-05', tipo: 'transferência', nome: 'Viagem', valor: 600, conta: 'Inter Eduardo', destino: 'Reserva Eduardo', plano: v.codigo });
  c = fecha(abas, '2027-01-06', '2027-12');
  j = R.contaDeJuntar(c, c.planos[0]);
  assert.deepEqual([reais(j.guardado), reais(j.falta), reais(j.porMes['2027-01'].t), reais(j.porMes['2027-02'].t)], [600, 4900, 0, 490]);
  assert.equal(R.faltaGuardar(c, '2027-01'), R.faltaGuardar(ctx(casa(), '2027-01-06'), '2027-01'));
  assert.deepEqual(R.faltaPagarReceber(c, '2027-01').filter(i => i.juntar).length, 0);
  assert.deepEqual(R.faltaPagarReceber(c, '2027-02').filter(i => i.juntar).map(i => [i.nome, i.data, reais(i._c), reais(i._e)]), [['Viagem de dezembro', '2027-02-28', 490, 245]]);
  // Março sem ter guardado fevereiro: o que falta se divide pelos meses que restam.
  c = fecha(abas, '2027-03-02', '2027-12');
  assert.deepEqual(['2027-03', '2027-04'].map(m => reais(R.contaDeJuntar(c, c.planos[0]).porMes[m].t)), [544.48, 544.44]);
  // Sem a marca, a transferência conta para os 20%, como hoje.
  abas.lancamentos[0].plano = '';
  c = fecha(abas, '2027-01-06', '2027-12');
  assert.equal(reais(R.contaDeJuntar(c, c.planos[0]).guardado), 0);
  assert.ok(R.faltaGuardar(c, '2027-01') < R.faltaGuardar(ctx(casa(), '2027-01-06'), '2027-01'));
});

test('juntar: quem já guardou a parte dele não deve mais nada no mês', () => {
  const abas = casa(), v = plano(abas, { nome: 'Viagem', tipo: 'juntar', valor: 5500, data: '2027-12-10', mes: '2027-01', situacao: 'valendo' });
  const guardar = valor => lanc(abas, { data: '2027-01-05', tipo: 'transferência', nome: 'Viagem', valor, conta: 'Inter Eduardo', destino: 'Reserva Eduardo', plano: v.codigo });
  const falta = c => [null, 'Eduardo', 'Geovana'].map(q => reais(R.faltaJuntar(c, '2027-01', q)));
  assert.deepEqual(falta(fecha(abas, '2027-01-04', '2027-12')), [500, 250, 250]);
  guardar(100);
  assert.deepEqual(falta(fecha(abas, '2027-01-06', '2027-12')), [400, 150, 250]);
  guardar(150);
  assert.deepEqual(falta(fecha(abas, '2027-01-06', '2027-12')), [250, 0, 250]);
  assert.deepEqual(R.faltaPagarReceber(ctx(abas, '2027-01-06'), '2027-01').filter(i => i.juntar).map(i => [i._c, i._e, i._g].map(reais)), [[250, 0, 250]]);
  // Guardou também um pedaço da parte do outro: para o outro fica só o resto.
  guardar(100);
  assert.deepEqual(falta(fecha(abas, '2027-01-06', '2027-12')), [150, 0, 150]);
  guardar(400);
  assert.deepEqual(falta(fecha(abas, '2027-01-06', '2027-12')), [0, 0, 0]);
});

test('juntar: o que já havia, a data perto e a data que passou', () => {
  const abas = casa(), v = plano(abas, { nome: 'Festa', tipo: 'juntar', valor: 1000, guardado: 100, data: '2027-01-20', mes: '2027-01', situacao: 'valendo', deQuem: 'Geovana' });
  let c = fecha(abas, HOJE, '2027-03');
  assert.deepEqual(R.contaDeJuntar(c, c.planos[0]).meses.map(m => [m.mes, reais(m.v)]), [['2027-01', 900]]);
  assert.deepEqual([R.faltaJuntar(c, '2027-01', 'Eduardo'), reais(R.faltaJuntar(c, '2027-01', 'Geovana'))], [0, 900]);
  c = ctx(abas, '2027-02-01');
  assert.deepEqual([R.contaDeJuntar(c, c.planos[0]).meses.length, R.faltaJuntar(c, '2027-02')], [0, 0]);
  v.data = '2027-04-10'; v.valor = 100;
  c = ctx(abas, HOJE);
  assert.equal(R.faltaJuntar(c, '2027-01'), 0, 'já está tudo guardado');
});

test('escolher: a opção soma as contas de hoje, com o valor novo nas que mudam, e se compara com o teto', () => {
  const abas = casa({ tetos: '2026-12: Moradia 35' });
  const a = plano(abas, { nome: 'Apartamento', tipo: 'escolher', categoria: 'Moradia', mes: '2027-02' });
  const um = plano(abas, { nome: 'Apartamento 1', tipo: 'opção', plano: a.codigo }), dois = plano(abas, { nome: 'Apartamento 2', tipo: 'opção', plano: a.codigo });
  gasto(abas, um, { nome: 'Aluguel', categoria: 'Moradia', valor: 1700, jeito: 'todo mês' });
  gasto(abas, dois, { nome: 'Aluguel', categoria: 'Moradia', valor: 2500, jeito: 'todo mês' });
  gasto(abas, dois, { nome: 'Condomínio', categoria: 'Moradia', valor: 600, jeito: 'todo mês', troca: 'RCONDOMIN' });
  a.opcao = dois.codigo;
  let c = fecha(abas, HOJE, '2027-06');
  const p = c.planos[0], s = o => R.resumoDaOpcao(c, p, o);
  assert.deepEqual([s(p.opcoes[0]), s(p.opcoes[1])].map(x => [reais(x.total), reais(x.sobra)]), [[2700, 800], [3200, 300]]);
  assert.deepEqual(s(p.opcoes[1]).contas.map(x => [x.nome, reais(x.valor), reais(x.hoje), !!x.muda]), [['Condomínio', 600, 900, true], ['Luz', 100, 100, false]]);
  // Na simulação, só a opção ligada pesa, e a conta que muda pesa pela diferença.
  const r = R.compararMeses(c, [a.codigo]), dif = r.meses.map(x => reais(x.com - x.sem));
  assert.deepEqual(dif.slice(0, 5), [0, 0, -2200, -4400, -6600]);
  r.meses.forEach(x => assert.equal(x.sem, R.saldoPrevisto(c, x.mes)));
  // Sem opção ligada, o plano não muda nada.
  a.opcao = '';
  c = ctx(abas, HOJE);
  assert.ok(R.compararMeses(c, [a.codigo]).meses.every(x => x.com === x.sem));
  // Valendo, quem conta são as recorrências criadas por ela: aqui, nada em dobro.
  a.opcao = dois.codigo; a.situacao = 'valendo';
  c = fecha(abas, HOJE, '2027-06');
  assert.equal(R.saldoPrevisto(c, '2027-06'), R.saldoPrevisto(ctx(casa(), HOJE), '2027-06'));
});

test('escolher sem aluguel, sem teto e com o teto do Resto', () => {
  const abas = casa();
  const a = plano(abas, { nome: 'Plano de saúde', tipo: 'escolher', categoria: 'Saúde', mes: '2027-02' }), o = plano(abas, { nome: 'Um', tipo: 'opção', plano: a.codigo });
  let c = fecha(abas, HOJE, '2027-04');
  let s = R.resumoDaOpcao(c, c.planos[0], c.planos[0].opcoes[0]);
  assert.deepEqual([s.total, s.teto, s.sobra], [0, null, null]);
  rec(abas, { nome: 'Streaming', categoria: 'Assinaturas', conta: 'Inter Eduardo', inicio: '2026-12-15', valor: 50 });
  rec(abas, { nome: 'Dentista', categoria: 'Saúde', conta: 'Inter Eduardo', inicio: '2026-12-15', valor: 80 });
  gasto(abas, o, { nome: 'Mensalidade', categoria: 'Saúde', valor: 400, jeito: 'todo mês' });
  abas.config.tetos = '2027-03: Moradia 35';
  c = fecha(abas, HOJE, '2027-04');
  s = R.resumoDaOpcao(c, c.planos[0], c.planos[0].opcoes[0]);
  // Os tetos só começam em março: vale o primeiro. No Resto, as outras contas somam juntas.
  assert.deepEqual([s.teto.nome, reais(s.teto.limite), s.contas.map(x => x.nome), reais(s.outras), reais(s.total)], ['Resto', 4500, ['Dentista'], 50, 530]);
});

test('ver os meses: com os planos ligados é o mesmo que eles valendo', () => {
  const abas = casa({ tetos: '2026-12: Moradia 35' });
  const m = plano(abas, { nome: 'Mudança', mes: '2027-05' });
  gasto(abas, m, { nome: 'Garantia', categoria: 'Moradia', valor: 5100 });
  gasto(abas, m, { nome: 'Móveis', valor: 2000, conta: 'Nubank Eduardo', parcelas: 4 });
  gasto(abas, m, { nome: 'Miudezas', valor: 1500, jeito: 'verba' });
  const v = plano(abas, { nome: 'Viagem', tipo: 'juntar', valor: 5500, data: '2027-12-10', mes: '2027-01' });
  let c = ctx(abas, HOJE);
  const r = R.compararMeses(c, [m.codigo, v.codigo]), so = R.compararMeses(c, [m.codigo]), e = R.compararMeses(c, [m.codigo, v.codigo], 'Eduardo'), g = R.compararMeses(c, [m.codigo, v.codigo], 'Geovana');
  assert.equal(r.meses[r.meses.length - 1].mes, '2027-12');
  r.meses.forEach((x, i) => assert.equal(e.meses[i].com + g.meses[i].com, x.com, x.mes));
  const sem = r.meses.map(x => x.sem);
  m.situacao = 'valendo';
  c = fecha(abas, HOJE, '2027-12');
  so.meses.forEach(x => assert.equal(R.saldoPrevisto(c, x.mes), x.com, x.mes));
  v.situacao = 'valendo';
  c = fecha(abas, HOJE, '2027-12');
  r.meses.forEach((x, i) => { assert.equal(R.saldoPrevisto(c, x.mes), x.com, x.mes); assert.equal(x.sem, sem[i]); });
  assert.equal(r.apertado.com, Math.min(...r.meses.map(x => x.com)));
  // O teto do Resto inteiro: tira, mês a mês, o que falta para encher.
  const falta = mesesAte('2026-12', r.apertado.mes).reduce((s, x) => { const t = R.tetosDoMes(r.ctx, x), l = t.linhas[t.linhas.length - 1]; return s + Math.max(0, l.limite - l.total); }, 0);
  assert.equal(r.comResto, r.apertado.com - falta);
});

test('gasto solto, de antes dos planos: vira um plano com ele só, no mesmo estado', () => {
  const abas = casa();
  const on = plan(abas, { nome: 'Viagem à serra', categoria: 'Lazer', valor: 500, data: '2027-01-23', ligado: 'sim' });
  plan(abas, { nome: 'Sofá', valor: 3000, data: '2027-03-01' });
  const c = fecha(abas, HOJE, '2027-04');
  assert.deepEqual(c.planos.map(p => [p.codigo === on.codigo || p.nome, p.tipo, p.solto, p._valendo, p.gastos.length, p._mes]),
    [[true, 'organizar', true, true, 1, '2027-01'], ['Sofá', 'organizar', true, false, 1, '2027-03']]);
  assert.equal(R.linhaDoTempo(c).planos, 0);
  assert.deepEqual(R.compararMeses(c, [c.planos[1].codigo]).meses.map(x => reais(x.com - x.sem)).slice(0, 5), [0, 0, 0, -3000, -3000]);
});

test('linhas com problema ficam fora, e o plano sem gasto nenhum não quebra nada', () => {
  const abas = casa(), vazio = plano(abas, { nome: 'Vazio', situacao: 'valendo' });
  plano(abas, { nome: '', tipo: 'organizar' });
  plano(abas, { nome: 'X', tipo: 'sonhar' });
  plano(abas, { nome: 'Y', tipo: 'juntar', valor: 0, data: '2027-01-10' });
  plano(abas, { nome: 'Z', tipo: 'juntar', valor: 10, data: 'em breve' });
  plano(abas, { nome: 'W', tipo: 'escolher', categoria: 'Casa' });
  const ruim = plano(abas, { nome: 'K', situacao: 'talvez' });
  gasto(abas, ruim, { valor: 10 });
  gasto(abas, { codigo: 'NAOEXISTE' }, { valor: 10 });
  gasto(abas, vazio, { valor: 10, jeito: 'às vezes' });
  gasto(abas, vazio, { valor: 10, sentido: 'entra' });
  gasto(abas, vazio, { valor: 10, categoria: '' });
  gasto(abas, vazio, { valor: 10, conta: 'Nubank Eduardo', sentido: 'entra', categoria: '' });
  const c = ctx(abas, HOJE);
  assert.deepEqual(c.problemas.filter(p => p.aba === 'planos').map(p => p.motivos[0]), ['sem nome', 'tipo diferente de escolher, juntar, organizar ou opção',
    'total que não é um número maior que zero', 'data vazia ou inválida', 'categoria "Casa" que não existe', 'situação diferente de simulação ou valendo']);
  assert.deepEqual(c.problemas.filter(p => p.aba === 'planejados').map(p => p.motivos[0]), ['o plano dele não existe mais', '"como vai ser" diferente de uma vez, todo mês ou verba',
    'categoria de despesa num dinheiro que entra', 'sem categoria', 'dinheiro que entra num cartão']);
  assert.deepEqual(c.planos.map(p => [p.nome, p.gastos.length]), [['Vazio', 0]]);
  assert.deepEqual(R.resumoDoPlano(c, c.planos[0]), { previsto: 0, saiu: 0, porMes: 0, gastos: [], meses: [] });
});

test('contas que fecham com planos sorteados', () => {
  let semente = 7;
  const sorteio = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
  const um = l => l[Math.floor(sorteio() * l.length)];
  for (let i = 0; i < 60; i++) {
    const abas = casa(sorteio() > 0.5 ? { tetos: '2026-12: Moradia 35', pelaMedia: 'Alimentação' } : {});
    for (let k = 0; k < 4; k++) {
      const situacao = um(['valendo', 'simulação', 'valendo']);
      if (sorteio() < 0.3) { plano(abas, { nome: 'J' + k, tipo: 'juntar', valor: Math.round(sorteio() * 9000) + 1, data: um(['2026-12-20', '2027-02-03', '2027-09-30']), mes: um(['', '2026-12', '2027-01']), guardado: um(['', 100]), situacao, deQuem: um(['Casal', 'Eduardo', 'Geovana']), pctE: um(['', 30]) }); continue; }
      const p = plano(abas, { nome: 'O' + k, situacao, mes: um(['2026-11', '2026-12', '2027-01', '2027-04']) });
      for (let n = 0; n < 5; n++) {
        const jeito = um(['uma vez', 'uma vez', 'todo mês', 'verba']), entra = jeito !== 'verba' && sorteio() < 0.2, conta = entra ? um(['', 'Inter Eduardo', 'Nubank Geovana']) : um(['', 'Inter Eduardo', 'Nubank Geovana', 'Nubank Eduardo', 'C6 Geovana', 'VR Geovana']);
        const cartao = /Nubank Eduardo|C6/.test(conta) || !conta, g = gasto(abas, p, {
          nome: 'G' + n, jeito, sentido: entra ? 'entra' : 'sai', categoria: entra ? '' : um(['Moradia', 'Alimentação', 'Lazer']), conta, valor: Math.round(sorteio() * 300000) / 100 + 1, deQuem: um(['Casal', 'Casal', 'Eduardo', 'Geovana']), pctE: um(['', 33]),
          meses: um([-1, 0, 0, 2]), data: um(['', '', '2026-12-05', '2027-01-31', '2027-03-10']), parcelas: jeito === 'verba' ? '' : jeito === 'todo mês' ? um(['', 3]) : cartao && !entra ? um([1, 4]) : ''
        });
        if (jeito === 'verba' && sorteio() < 0.5) lanc(abas, { data: '2026-12-07', nome: 'C', categoria: 'Lazer', valor: Math.round(g.valor * 60) / 100, conta: um(['Inter Eduardo', 'C6 Geovana']), plano: g.codigo });
      }
    }
    fecha(abas, HOJE, '2027-08');
    fecha(abas, '2027-02-11', '2027-08');
  }
});
