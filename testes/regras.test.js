// Casos de conferência da concepção, contra as regras de cálculo.
// Rodar com: node --test testes/
const test = require('node:test');
const assert = require('node:assert/strict');
const { R, abasBase, lanc, parcelada, rec, ctx, reais } = require('./apoio.js');

const NUBANK = { fechamento: 28, vencimento: 5 };
const C6 = { fechamento: 5, vencimento: 12 };

test('fatura pela data e pelo dia de fechamento', () => {
  assert.equal(R.faturaDaData(NUBANK, '2026-12-20'), '2027-01');
  assert.equal(R.faturaDaData(NUBANK, '2026-12-27'), '2027-01');
  assert.equal(R.faturaDaData(NUBANK, '2026-11-29'), '2027-01');
  assert.equal(R.faturaDaData(C6, '2026-12-02'), '2026-12');
  assert.equal(R.fechamentoDaFatura(NUBANK, '2027-01'), '2026-12-28');
  assert.equal(R.vencimentoDaFatura(NUBANK, '2027-01'), '2027-01-05');
  assert.equal(R.fechamentoDaFatura(C6, '2026-12'), '2026-12-05');
  // Dia que não existe no mês vira o último dia do mês.
  const c31 = { fechamento: 31, vencimento: 10 };
  assert.equal(R.fechamentoDaFatura(c31, '2027-03'), '2027-02-28');
  assert.equal(R.faturaDaData(c31, '2027-02-27'), '2027-03');
  assert.equal(R.faturaDaData(c31, '2027-02-28'), '2027-04');
});

test('caso 2: compra no dia do fechamento vai para a fatura seguinte', () => {
  assert.equal(R.faturaDaData(NUBANK, '2026-12-28'), '2027-02');
  assert.equal(R.faturaDaData(C6, '2026-12-05'), '2027-01');
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-28', valor: 100, conta: 'Nubank Eduardo' });
  const c = ctx(abas, '2026-12-28');
  assert.equal(c.linhas[0].fatura, '2027-02');
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total, 0);
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-02').total), 100);
});

test('caso 1: compra parcelada lançada com atraso espalha as parcelas pelas faturas certas', () => {
  const abas = abasBase('2026-12-01');
  const ps = parcelada(abas, { data: '2026-12-20', valor: 3000, n: 10, conta: 'Nubank Eduardo', nome: 'Magazine Luiza' });
  assert.deepEqual(ps.map(p => p.data), ['2026-12-20', '2027-01-20', '2027-02-20', '2027-03-20', '2027-04-20', '2027-05-20', '2027-06-20', '2027-07-20', '2027-08-20', '2027-09-20']);
  assert.deepEqual(ps.map(p => p.fatura), ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10']);
  assert.ok(ps.every(p => p.valor === 300 && p.parteE === 150 && p.parteG === 150));
  assert.equal(ps[2].parcela, '3/10');
  // Em quem deve a quem, a compra conta inteira no dia dela (R$ 1.500), e uma vez só.
  assert.equal(reais(R.divida(ctx(abas, '2026-12-19')).total), 0);
  assert.equal(reais(R.divida(ctx(abas, '2026-12-20')).total), 1500);
  const c = ctx(abas, '2027-01-20');
  const d = R.divida(c);
  assert.equal(reais(d.total), 1500);
  assert.deepEqual(d.itens.map(i => [i.item.nome, i.item.data, reais(i.delta), i.parcelas]), [['Magazine Luiza', '2026-12-20', 1500, 10]]);
  // Cada parcela conta no mês dela.
  assert.equal(reais(R.resumoDoMes(c, '2026-12', 'casal').gastos.total), 300);
  assert.equal(reais(R.resumoDoMes(c, '2027-03', 'casal').gastos.previsto), 300);
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total), 300);
  // O limite desconta tudo o que ainda não foi pago, parcelas futuras incluídas.
  assert.equal(reais(R.limiteDisponivel(c, 'Nubank Eduardo').disponivel), 9000);
});

test('centavo que sobra vai para a primeira parcela e, na divisão, para quem pagou', () => {
  const ps = R.gerarParcelas({ data: '2026-12-10', valor: 1000, n: 3, cartao: NUBANK, fracE: 0.5, pagador: 'Eduardo' });
  assert.deepEqual(ps.map(p => p.valor), [333.34, 333.33, 333.33]);
  assert.deepEqual(ps.map(p => [p.parteE, p.parteG]), [[166.67, 166.67], [166.67, 166.66], [166.67, 166.66]]);
  const pg = R.gerarParcelas({ data: '2026-12-10', valor: 1000, n: 3, cartao: C6, fracE: 0.5, pagador: 'Geovana' });
  assert.deepEqual(pg.map(p => [p.parteE, p.parteG]), [[166.67, 166.67], [166.66, 166.67], [166.66, 166.67]]);
  // Compra em 31/01: a parcela de fevereiro fica no último dia do mês.
  const p31 = R.gerarParcelas({ data: '2027-01-31', valor: 300, n: 3, cartao: NUBANK, fracE: 1, pagador: 'Eduardo' });
  assert.deepEqual(p31.map(p => p.data), ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.deepEqual(p31.map(p => p.fatura), ['2027-03', '2027-04', '2027-05']);
});

test('caso 3: estorno abate gasto, fatura e dívida juntos', () => {
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-10', valor: 200, conta: 'Nubank Eduardo', categoria: 'Compras', nome: 'Amazon' });
  lanc(abas, { data: '2026-12-12', valor: -50, conta: 'Nubank Eduardo', categoria: 'Compras', nome: 'Amazon', obs: 'estorno' });
  const c = ctx(abas, '2026-12-15');
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total), 150);
  const r = R.resumoDoMes(c, '2026-12', 'casal');
  assert.equal(reais(r.gastos.total), 150);
  assert.equal(reais(r.categorias.find(x => x.nome === 'Compras').total), 150);
  assert.equal(reais(R.divida(c).total), 75);
});

test('caso 4: acerto abate a dívida e não conta como gasto', () => {
  const abas = abasBase('2026-12-01', 626.25);
  lanc(abas, { data: '2026-12-03', tipo: 'acerto', valor: 500, conta: 'Nubank Geovana', destino: 'Inter Eduardo', nome: 'Acerto (Pix)' });
  const c = ctx(abas, '2026-12-04');
  assert.equal(reais(R.divida(c).total), 126.25);
  assert.equal(reais(R.saldoDaConta(c, 'Inter Eduardo', c.hoje)), 5500);
  assert.equal(reais(R.saldoDaConta(c, 'Nubank Geovana', c.hoje)), 2500);
  const r = R.resumoDoMes(c, '2026-12', 'casal');
  assert.equal(r.gastos.total, 0);
  assert.equal(r.receitas.total, 0);
});

test('quem deve a quem bate com o esboço (R$ 482,50), com a parcelada inteira', () => {
  const abas = abasBase('2026-12-01', 626.25);
  lanc(abas, { data: '2026-12-02', valor: 44.90, conta: 'Nubank Eduardo', nome: 'Netflix', categoria: 'Assinaturas' });
  lanc(abas, { data: '2026-12-02', valor: 32.40, conta: 'C6 Geovana', nome: 'Uber', categoria: 'Transporte' });
  lanc(abas, { data: '2026-12-03', tipo: 'acerto', valor: 500, conta: 'Nubank Geovana', destino: 'Inter Eduardo', nome: 'Acerto (Pix)' });
  lanc(abas, { data: '2026-12-04', valor: 400, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  parcelada(abas, { data: '2026-12-04', valor: 3000, n: 10, conta: 'Nubank Eduardo', nome: 'Magazine Luiza' });
  const d = R.divida(ctx(abas, '2026-12-04'));
  assert.equal(reais(d.total), 1832.5);
  assert.deepEqual(d.itens.map(i => reais(i.delta)).sort((a, b) => a - b), [-500, -16.2, 22.45, 200, 1500]);
});

test('receita: quem recebeu deve ao outro a parte dele', () => {
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-05', tipo: 'receita', valor: 100, conta: 'Inter Eduardo', categoria: 'Salário', nome: 'Reembolso' });
  lanc(abas, { data: '2026-12-06', tipo: 'receita', valor: 60, conta: 'Nubank Geovana', categoria: 'Salário', nome: 'Reembolso' });
  assert.equal(reais(R.divida(ctx(abas, '2026-12-10')).total), -50 + 30);
});

test('caso 5: VR zera a sobra na data do crédito e a sobra que some não é gasto', () => {
  const abas = abasBase('2026-12-01');
  const vr = rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', inicio: '2026-12-02', valor: 900 });
  lanc(abas, { data: '2026-12-02', tipo: 'receita', valor: 900, conta: 'VR Eduardo', categoria: 'VR', nome: 'VR', deQuem: 'Eduardo', recorrencia: vr.codigo });
  lanc(abas, { data: '2026-12-10', valor: 610, conta: 'VR Eduardo', categoria: 'Lazer', nome: 'Mercado', deQuem: 'Eduardo' });
  let c = ctx(abas, '2026-12-20');
  assert.equal(reais(R.saldoVR(c, 'VR Eduardo').saldo), 290);
  assert.equal(R.proximoCreditoVR(c, 'VR Eduardo').data, '2027-01-02');
  // Antes do crédito de janeiro ser confirmado, o previsto para o fim de janeiro já é o crédito novo.
  c = ctx(abas, '2027-01-01');
  assert.equal(reais(R.saldoFimDoMes(c, 'VR Eduardo')), 900);
  // Crédito confirmado: a sobra de R$ 290 some.
  lanc(abas, { data: '2027-01-02', tipo: 'receita', valor: 900, conta: 'VR Eduardo', categoria: 'VR', nome: 'VR', deQuem: 'Eduardo', recorrencia: vr.codigo });
  lanc(abas, { data: '2027-01-03', valor: 46.90, conta: 'VR Eduardo', categoria: 'Lazer', nome: 'iFood', deQuem: 'Eduardo' });
  c = ctx(abas, '2027-01-03');
  assert.equal(reais(R.saldoVR(c, 'VR Eduardo').saldo), 853.1);
  const r = R.resumoDoMes(c, '2027-01', 'casal');
  assert.equal(reais(r.gastos.total), 46.9);
  assert.equal(reais(r.gastosVR.total), 46.9);
  // Desde 06/12, o crédito do VR conta em Receitas (o gasto com VR já conta em Gastos).
  assert.equal(reais(r.receitas.total), 900);
  assert.equal(reais(r.creditosVR.total), 900);
  // O resultado do mês deixa o VR de fora.
  assert.equal(r.sobra.total, 0);
});

test('VR dos dois: gasto dos dois pago com VR gera dívida', () => {
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-03', valor: 80, conta: 'VR Geovana', categoria: 'Alimentação', nome: 'Feira' });
  assert.equal(reais(R.divida(ctx(abas, '2026-12-05')).total), -40);
});

test('caso 6: recorrência mudada só num mês e dali em diante', () => {
  const abas = abasBase('2026-12-01');
  // Luz com valor estimado pela média.
  const luz = rec(abas, { nome: 'Luz', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-15', valor: 200, valorE: 'estimado' });
  lanc(abas, { data: '2026-12-15', valor: 210, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Luz', recorrencia: luz.codigo });
  lanc(abas, { data: '2027-01-15', valor: 190, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Luz', recorrencia: luz.codigo });
  // Só março muda: nasce a linha de março, prevista, com o valor novo.
  lanc(abas, { data: '2027-03-15', valor: 250, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Luz', recorrencia: luz.codigo, situacao: 'previsto' });
  let c = ctx(abas, '2027-02-01');
  const fev = R.itensDoMes(c, '2027-02').filter(i => i.nome === 'Luz');
  assert.equal(fev.length, 1);
  assert.equal(fev[0].virtual, true);
  assert.equal(reais(fev[0]._c), 200);
  const mar = R.itensDoMes(c, '2027-03').filter(i => i.nome === 'Luz');
  assert.equal(mar.length, 1);
  assert.equal(mar[0].virtual, undefined);
  assert.equal(reais(mar[0]._c), 250);
  const abr = R.itensDoMes(c, '2027-04').filter(i => i.nome === 'Luz');
  assert.equal(reais(abr[0]._c), 200);

  // Aluguel: R$ 2.500 até dez/2026 e R$ 2.700 desde jan/2027, com a regra anterior ligada.
  const a1 = rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-10', fim: '2027-01-09', valor: 2500, pctE: 60 });
  const a2 = rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2027-01-10', valor: 2700, pctE: 60, anterior: a1.codigo });
  c = ctx(abas, '2026-12-05');
  const dez = R.itensDoMes(c, '2026-12').filter(i => i.nome === 'Aluguel');
  const jan = R.itensDoMes(c, '2027-01').filter(i => i.nome === 'Aluguel');
  assert.deepEqual(dez.map(i => [i.recorrencia, reais(i._c), reais(i._e), reais(i._g)]), [[a1.codigo, 2500, 1500, 1000]]);
  assert.deepEqual(jan.map(i => [i.recorrencia, reais(i._c)]), [[a2.codigo, 2700]]);
  assert.deepEqual(R.cadeia(c.recsPorCodigo[a2.codigo], c.recsPorCodigo), [a2.codigo, a1.codigo]);
});

test('média da recorrência continua pela regra anterior', () => {
  const abas = abasBase('2026-12-01');
  const v1 = rec(abas, { nome: 'Internet', conta: 'Inter Eduardo', inicio: '2026-12-01', fim: '2027-01-31', valor: 99, valorE: 'estimado' });
  const v2 = rec(abas, { nome: 'Internet', conta: 'Inter Eduardo', inicio: '2027-02-01', valor: 99, valorE: 'estimado', anterior: v1.codigo });
  lanc(abas, { data: '2026-12-01', valor: 100, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Internet', recorrencia: v1.codigo });
  lanc(abas, { data: '2027-01-01', valor: 110, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Internet', recorrencia: v1.codigo });
  const c = ctx(abas, '2027-01-20');
  assert.equal(reais(R.valorEstimado(c, c.recsPorCodigo[v2.codigo])), 105);
});

test('caso 7: correção à mão refaz as partes e a fatura', () => {
  // Valor mudou: partes na mesma proporção.
  assert.deepEqual(R.partesProporcionais(500, 200, 200, 'Casal', 50, 'Eduardo'), { parteE: 250, parteG: 250 });
  assert.deepEqual(R.partesProporcionais(500, 240, 160, 'Casal', 50, 'Eduardo'), { parteE: 300, parteG: 200 });
  assert.deepEqual(R.partesProporcionais(100.01, 30, 70, 'Casal', 50, 'Geovana'), { parteE: 30, parteG: 70.01 });
  // "De quem" mudou: partes pela regra de quem é.
  assert.deepEqual(R.partesPadrao(500, 'Eduardo', 50, 'Eduardo'), { parteE: 500, parteG: 0 });
  assert.deepEqual(R.partesPadrao(500, 'Geovana', 50, 'Eduardo'), { parteE: 0, parteG: 500 });
  // Data mudou num cartão: a fatura é refeita a partir da data.
  assert.equal(R.faturaDaData(NUBANK, '2026-12-29'), '2027-02');
});

test('caso 8: linha com problema fica fora das contas e vai para a lista', () => {
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-05', valor: 200, parteE: 100, parteG: 50, conta: 'Inter Eduardo', nome: 'Soma errada' });
  lanc(abas, { data: '2026-12-05', valor: 'abc', parteE: 0, parteG: 0, conta: 'Inter Eduardo', nome: 'Valor texto' });
  lanc(abas, { data: '2026-12-05', valor: 80, conta: 'Inter Eduardo', categoria: 'Mercadinho', nome: 'Categoria nova' });
  lanc(abas, { data: '2026-12-05', valor: 80, conta: 'Inter Eduardo', deQuem: 'Eduardo', parteE: 40, parteG: 40, nome: 'De quem errado' });
  lanc(abas, { data: '2026-12-05', tipo: 'transferência', valor: 80, conta: 'Inter Eduardo', destino: 'Nubank Geovana', nome: 'Transferência entre os dois' });
  lanc(abas, { data: '2026-12-05', valor: 40, conta: 'Inter Eduardo', nome: 'Certa' });
  const c = ctx(abas, '2026-12-06');
  assert.equal(c.linhas.length, 1);
  assert.equal(c.problemas.length, 5);
  const motivos = c.problemas.map(p => p.motivos.join('; ')).join(' | ');
  assert.match(motivos, /soma das partes diferente do valor/);
  assert.match(motivos, /valor que não é número/);
  assert.match(motivos, /categoria "Mercadinho" que não existe/);
  assert.match(motivos, /é do Eduardo, mas a Geovana tem parte/);
  assert.match(motivos, /transferência entre os dois/);
  assert.equal(reais(R.divida(c).total), 20);
  assert.equal(reais(R.saldoDaConta(c, 'Inter Eduardo', c.hoje)), 4960);
});

test('caso 10: previsão individual conta só a parte de cada um, com dívida em aberto', () => {
  const abas = abasBase('2026-12-01', 482.5);
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-10', valor: 2500 });
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-05', valor: 8000 });
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Nubank Geovana', deQuem: 'Geovana', inicio: '2026-12-05', valor: 6000 });
  rec(abas, { nome: 'Streaming', categoria: 'Assinaturas', conta: 'C6 Geovana', inicio: '2026-12-08', valor: 40 });
  const c = ctx(abas, '2026-12-04');
  const geo = R.resumoDoMes(c, '2027-02', 'Geovana');
  const edu = R.resumoDoMes(c, '2027-02', 'Eduardo');
  const casal = R.resumoDoMes(c, '2027-02', 'casal');
  assert.equal(reais(geo.receitas.total), 6000);
  assert.equal(reais(geo.gastos.total), 1270);
  assert.equal(reais(geo.sobra.total), 4730);
  assert.equal(reais(edu.sobra.total), 8000 - 1270);
  assert.equal(reais(casal.sobra.total), 14000 - 2540);
  // A dívida em aberto não mexe na previsão de ninguém, e o saldo de hoje é o dinheiro real.
  assert.equal(reais(R.divida(c).total), 482.5);
  assert.equal(reais(R.saldoDaConta(c, 'Inter Eduardo', c.hoje)), 5000);
});

test('estados da fatura: aberta, fechada, paga, e limite depois do pagamento', () => {
  const abas = abasBase('2026-11-20');
  lanc(abas, { data: '2026-11-25', valor: 1840.20, conta: 'Nubank Eduardo', nome: 'Compras do mês' });
  lanc(abas, { data: '2026-12-01', valor: 100, conta: 'Nubank Eduardo', nome: 'Farmácia', categoria: 'Saúde' });
  let c = ctx(abas, '2026-12-04');
  let dez = R.faturaDoCartao(c, 'Nubank Eduardo', '2026-12');
  assert.equal(dez.estado, 'fechada');
  assert.equal(reais(dez.total), 1840.2);
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').estado, 'aberta');
  assert.equal(R.faturaEmDestaque(c, 'Nubank Eduardo'), '2026-12');
  const av = R.avisos(c);
  assert.ok(av.some(a => a.tipo === 'fatura-vence' && a.texto === 'vence amanhã' && reais(a.valor) === 1840.2));
  lanc(abas, { data: '2026-12-05', tipo: 'pagamento de fatura', valor: 1840.20, conta: 'Inter Eduardo', destino: 'Nubank Eduardo', fatura: '2026-12', nome: 'Pagamento da fatura' });
  c = ctx(abas, '2026-12-05');
  dez = R.faturaDoCartao(c, 'Nubank Eduardo', '2026-12');
  assert.equal(dez.estado, 'paga');
  assert.equal(reais(R.limiteDisponivel(c, 'Nubank Eduardo').disponivel), 12000 - 100);
  assert.equal(R.faturaEmDestaque(c, 'Nubank Eduardo'), '2027-01');
  assert.equal(reais(R.saldoDaConta(c, 'Inter Eduardo', c.hoje)), 5000 - 1840.2);
});

test('saldo previsto para o fim do mês: previstos do mês e faturas que vencem nele', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-10', valor: 2500 });
  lanc(abas, { data: '2026-12-02', valor: 300, conta: 'C6 Geovana', nome: 'Mercado', categoria: 'Alimentação' });
  lanc(abas, { data: '2026-12-03', valor: 100, conta: 'Nubank Eduardo', nome: 'Farmácia', categoria: 'Saúde' });
  const c = ctx(abas, '2026-12-04');
  // Inter Eduardo: 5.000 menos o aluguel previsto. A fatura do Nubank que vence em dezembro está vazia.
  assert.equal(reais(R.saldoFimDoMes(c, 'Inter Eduardo')), 2500);
  // Nubank Geovana: 3.000 menos a fatura do C6 que vence em 12/12.
  assert.equal(reais(R.saldoFimDoMes(c, 'Nubank Geovana')), 2700);
  // Avisos: a fatura do C6 fecha amanhã.
  assert.ok(R.avisos(c).some(a => a.tipo === 'fecha' && a.destaque === 'Fatura C6 Geovana' && a.texto === 'fecha amanhã'));
});

test('previsto na conta que passou da data vira aviso e aparece em falta pagar', () => {
  const abas = abasBase('2026-11-25');
  const net = rec(abas, { nome: 'Internet', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-01', valor: 120 });
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-10', valor: 2500 });
  let c = ctx(abas, '2026-12-04');
  const av = R.avisos(c);
  assert.ok(av.some(a => a.tipo === 'atrasado' && a.destaque === 'Internet'));
  const falta = R.faltaPagarReceber(c, '2026-12');
  assert.deepEqual(falta.map(i => i.nome), ['Internet', 'Aluguel']);
  // Confirmar cria a linha do mês e o previsto some.
  lanc(abas, { data: '2026-12-01', valor: 120, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Internet', recorrencia: net.codigo });
  c = ctx(abas, '2026-12-04');
  assert.deepEqual(R.faltaPagarReceber(c, '2026-12').map(i => i.nome), ['Aluguel']);
  assert.equal(reais(R.saldoDaConta(c, 'Inter Eduardo', c.hoje)), 4880);
});

test('recorrência no cartão: entra sozinha e não volta depois de apagada', () => {
  const abas = abasBase('2026-12-01');
  const nf = rec(abas, { nome: 'Netflix', categoria: 'Assinaturas', conta: 'Nubank Eduardo', inicio: '2026-12-02', valor: 44.90 });
  let c = ctx(abas, '2026-12-04');
  // Antes de o script criar a linha, a ocorrência já conta na fatura e na dívida.
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total), 44.9);
  assert.equal(reais(R.divida(c).total), 22.45);
  // O script criou a linha de dezembro e marcou "lançada até".
  lanc(abas, { data: '2026-12-02', valor: 44.90, conta: 'Nubank Eduardo', categoria: 'Assinaturas', nome: 'Netflix', recorrencia: nf.codigo });
  nf.lancadaAte = '2026-12-02';
  c = ctx(abas, '2026-12-04');
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total), 44.9);
  // A ocorrência de janeiro aparece nas faturas futuras.
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-02').total), 44.9);
  // Apagaram a linha de dezembro de propósito: ela não volta.
  abas.lancamentos = abas.lancamentos.filter(l => l.recorrencia !== nf.codigo);
  c = ctx(abas, '2026-12-04');
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total, 0);
  assert.equal(R.divida(c).total, 0);
});

test('ponto de partida: ajuste da fatura aberta completa o que o app já soma', () => {
  const abas = abasBase('2026-12-15');
  // TV comprada em outubro em 10x, lançada no ponto de partida com a data original.
  parcelada(abas, { data: '2026-10-20', valor: 3000, n: 10, conta: 'Nubank Eduardo', nome: 'TV' });
  let c = ctx(abas, '2026-12-15');
  // Parcelas antes da troca não mexem em fatura nem dívida.
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2026-11').total, 0);
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2026-12').total, 0);
  // A parcela de 20/12 já está na fatura aberta de janeiro.
  const ja = R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01');
  assert.equal(reais(ja.total), 300);
  // O banco mostra R$ 1.100,00 na fatura aberta, parcela incluída: o ajuste é a diferença.
  lanc(abas, { data: '2026-12-15', tipo: 'ajuste', valor: 1100 - reais(ja.total), conta: 'Nubank Eduardo', fatura: '2027-01', nome: 'Ajuste do ponto de partida' });
  c = ctx(abas, '2026-12-15');
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total), 1100);
  // O ajuste não é gasto de nenhuma categoria e não mexe na dívida.
  // Em dezembro, o único gasto é a parcela de 20/12.
  assert.equal(reais(R.resumoDoMes(c, '2026-12', 'casal').gastos.total), 300);
  assert.equal(R.divida(c).total, 0);
  // A compra é de antes da troca: a parte do outro já está na dívida de partida, e
  // nenhuma parcela soma de novo em quem deve a quem.
  c = ctx(abas, '2027-02-20');
  assert.equal(R.divida(c).total, 0);
});

test('ocorrências mensais e anuais', () => {
  assert.deepEqual(R.ocorrencias({ inicio: '2027-01-31', frequencia: 'mensal' }, '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(R.ocorrencias({ inicio: '2025-03-10', frequencia: 'anual' }, '2026-01-01', '2028-12-31'), ['2026-03-10', '2027-03-10', '2028-03-10']);
  assert.deepEqual(R.ocorrencias({ inicio: '2026-12-10', fim: '2027-02-09', frequencia: 'mensal' }, '2026-01-01', '2027-12-31'), ['2026-12-10', '2027-01-10']);
});

test('nome lembra categoria, conta e de quem da última vez daquela pessoa', () => {
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-02', valor: 50, conta: 'C6 Geovana', categoria: 'Alimentação', nome: 'iFood', deQuem: 'Geovana', criadoPor: 'Geovana', criadoEm: '2026-12-02T12:00:00' });
  lanc(abas, { data: '2026-12-03', valor: 70, conta: 'Nubank Eduardo', categoria: 'Alimentação', nome: 'iFood', deQuem: 'Casal', criadoPor: 'Eduardo', criadoEm: '2026-12-03T12:00:00' });
  lanc(abas, { data: '2026-12-04', valor: 30, conta: 'C6 Geovana', categoria: 'Lazer', nome: 'iFood', deQuem: 'Casal', criadoPor: 'Geovana', criadoEm: '2026-12-04T12:00:00' });
  const c = ctx(abas, '2026-12-05');
  assert.deepEqual(R.nomesSugeridos(c)[0], { nome: 'iFood', vezes: 3 });
  const g = R.ultimoUso(c, 'ifood', 'Geovana');
  assert.equal(g.categoria, 'Lazer');
  assert.equal(g.conta, 'C6 Geovana');
  const e = R.ultimoUso(c, 'iFood', 'Eduardo');
  assert.equal(e.conta, 'Nubank Eduardo');
});

test('impressão digital e grupos batem dos dois lados', () => {
  assert.equal(R.impressao(['a', 1, '']), R.impressao(['a', 1, '']));
  assert.notEqual(R.impressao(['a', 1, '']), R.impressao(['a', 2, '']));
  const g = R.grupoDaChave('lancamentos', 'L23456789');
  assert.ok(g >= 0 && g < 256);
  assert.equal(R.grupoDaChave('contas', 'Inter'), 0);
  assert.equal(R.somaDoGrupo(['00000001', '00000002']), '3.2');
  assert.match(R.novoCodigo('L'), /^L[2-9A-HJ-NP-Z]{8}$/);
});

test('saldo no fim de um mês qualquer: previsão nos futuros, o que havia nos passados', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-10', valor: 2500 });
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', pctE: 100, inicio: '2026-12-05', valor: 6000 });
  rec(abas, { nome: 'Netflix', categoria: 'Assinaturas', conta: 'Nubank Eduardo', inicio: '2026-12-15', valor: 40 });
  parcelada(abas, { data: '2026-12-03', valor: 600, n: 3, conta: 'Nubank Eduardo', nome: 'Cadeira' });
  lanc(abas, { data: '2026-12-02', valor: 300, conta: 'C6 Geovana', nome: 'Mercado', categoria: 'Alimentação' });
  let c = ctx(abas, '2026-12-04');
  // Mês atual: igual ao fim do mês da tela Contas.
  assert.equal(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2026-12'), R.saldoFimDoMes(c, 'Inter Eduardo'));
  assert.equal(reais(R.saldoFimDoMes(c, 'Inter Eduardo')), 5000 + 6000 - 2500);
  // Janeiro: dois salários e dois aluguéis, menos a fatura que vence em 05/01 (parcela 1 e Netflix de dezembro).
  assert.equal(reais(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2027-01')), 5000 + 12000 - 5000 - 240);
  // Fevereiro: mais um salário e um aluguel, menos a fatura de 05/02 (parcela 2 e Netflix de janeiro).
  assert.equal(reais(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2027-02')), 5000 + 18000 - 7500 - 480);
  // Geovana: a fatura do C6 de dezembro sai, e a de janeiro está vazia.
  assert.equal(reais(R.saldoNoFimDoMes(c, 'Nubank Geovana', '2027-01')), 2700);
  // VR não tem previsão fora do mês atual; antes do saldo inicial não há número.
  assert.equal(R.saldoNoFimDoMes(c, 'VR Eduardo', '2027-01'), null);
  assert.equal(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2026-11'), null);
  // Mês passado: o que a conta tinha de fato. Salário e aluguel não confirmados não entram.
  c = ctx(abas, '2027-01-10');
  assert.equal(reais(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2026-12')), 5000);
});

test('VR em barra: o 100% é o último crédito, e o crédito conta em Receitas', () => {
  const abas = abasBase('2026-12-01');
  const credito = rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', pctE: 100, inicio: '2026-12-07', valor: 600 });
  lanc(abas, { data: '2026-12-03', valor: 45, conta: 'VR Eduardo', nome: 'Restaurante', categoria: 'Alimentação', deQuem: 'Eduardo' });
  let c = ctx(abas, '2026-12-05');
  let u = R.usoVR(c, 'VR Eduardo');
  // Antes do primeiro crédito, o 100% é o saldo do ponto de partida.
  assert.deepEqual([reais(u.total), reais(u.usado), u.pct, reais(u.saldo)], [150, 45, 30, 105]);
  assert.equal(u.proximo.data, '2026-12-07');
  // Crédito confirmado em 07/12 e um gasto depois: o 100% passa a ser o crédito.
  lanc(abas, { data: '2026-12-07', tipo: 'receita', valor: 600, conta: 'VR Eduardo', nome: 'VR', categoria: 'VR', deQuem: 'Eduardo', recorrencia: credito.codigo });
  lanc(abas, { data: '2026-12-08', valor: 90, conta: 'VR Eduardo', nome: 'Mercado', categoria: 'Alimentação', deQuem: 'Eduardo' });
  c = ctx(abas, '2026-12-09');
  u = R.usoVR(c, 'VR Eduardo');
  assert.deepEqual([reais(u.total), reais(u.usado), u.pct, reais(u.saldo)], [600, 90, 15, 510]);
  const r = R.resumoDoMes(c, '2026-12', 'casal');
  assert.equal(reais(r.receitas.total), 600);
  assert.equal(reais(r.creditosVR.total), 600);
  assert.equal(reais(r.gastos.total), 135);
});

// Os créditos e os gastos do VR de uma pessoa em dezembro e janeiro, para os testes dos
// extras e da sobra.
function umVR(abas, dono, o = {}) {
  const conta = 'VR ' + dono;
  const r = rec(abas, Object.assign({ nome: 'VR', tipo: 'receita', categoria: 'VR', conta, deQuem: dono, inicio: '2026-12-01', valor: 900 }, o));
  const entra = (data, valor, nome = 'VR', recorrencia = r.codigo) => lanc(abas, { data, tipo: 'receita', valor, conta, nome, categoria: 'VR', deQuem: dono, recorrencia });
  const gasta = (data, valor, nome = 'Mercado') => lanc(abas, { data, valor, conta, nome, categoria: 'Alimentação', deQuem: dono });
  const uso = hoje => { const u = R.usoVR(ctx(abas, hoje), conta); return { total: reais(u.total), usado: reais(u.usado), saldo: reais(u.saldo), pct: u.pct, desde: u.desde, gastos: u.gastos.map(reais), proximo: u.proximo && u.proximo.data }; };
  const sobra = hoje => reais(R.usoVR(ctx(abas, hoje), conta).sobra);
  return { r, entra, gasta, uso, sobra };
}

test('VR com extra: a cesta soma ao que havia, e só o VR do mês seguinte zera a sobra', () => {
  const abas = abasBase('2026-12-01'), { r, entra, gasta, uso } = umVR(abas, 'Eduardo');
  entra('2026-12-01', 900);
  entra('2026-12-01', 150, 'Vale', '');
  gasta('2026-12-03', 200);
  assert.deepEqual(uso('2026-12-10'), { total: 1050, usado: 200, saldo: 850, pct: 19, desde: '2026-12-01', gastos: [200], proximo: '2027-01-01' });
  entra('2026-12-14', 350, 'Cesta', '');
  gasta('2026-12-15', 300);
  assert.deepEqual(uso('2026-12-20'), { total: 1400, usado: 500, saldo: 900, pct: 36, desde: '2026-12-01', gastos: [200, 300], proximo: '2027-01-01' });
  // O saldo no passado usa a mesma regra.
  assert.equal(reais(R.saldoDaConta(ctx(abas, '2026-12-20'), 'VR Eduardo', '2026-12-14')), 1200);
  entra('2027-01-01', 900);
  assert.deepEqual(uso('2027-01-02'), { total: 900, usado: 0, saldo: 900, pct: 0, desde: '2027-01-01', gastos: [], proximo: '2027-02-01' });
  // Uma regra nova ("Mudar daqui em diante") é o VR do mês do mesmo jeito.
  r.fim = '2027-01-31';
  const nova = rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', inicio: '2027-02-01', valor: 1000, anterior: r.codigo });
  entra('2027-02-01', 1000, 'VR', nova.codigo);
  assert.equal(uso('2027-02-03').saldo, 1000);
});

test('VR com extra antes do crédito do mês: soma à sobra, que zera só no dia do VR', () => {
  const abas = abasBase('2026-12-01'), { entra, gasta, uso } = umVR(abas, 'Eduardo', { inicio: '2026-12-05' });
  entra('2026-12-05', 900); gasta('2026-12-10', 700);
  entra('2027-01-02', 100, 'Vale', '');
  let u = uso('2027-01-03');
  assert.deepEqual([u.total, u.saldo, u.desde, u.proximo], [1000, 300, '2026-12-05', '2027-01-05']);
  entra('2027-01-05', 900);
  u = uso('2027-01-05');
  assert.deepEqual([u.total, u.saldo, u.desde], [900, 900, '2027-01-05']);
  // Um extra lançado com data à frente não é o próximo crédito.
  entra('2027-01-20', 80, 'Vale', '');
  assert.equal(uso('2027-01-06').proximo, '2027-02-05');
  // O que se repete uma vez por ano também é extra, mesmo caindo antes do VR.
  const cesta = rec(abas, { nome: 'Cesta', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', frequencia: 'anual', inicio: '2027-02-02', valor: 350 });
  assert.equal(uso('2027-01-31').proximo, '2027-02-05');
  entra('2027-02-02', 350, 'Cesta', cesta.codigo);
  assert.deepEqual([uso('2027-02-03').saldo, uso('2027-02-03').desde], [900 + 80 + 350, '2027-01-05']);
});

test('VR que acumula: a sobra da Geovana passa para o mês seguinte, e a do Eduardo zera', () => {
  for (const dono of ['Geovana', 'Eduardo']) {
    const abas = abasBase('2026-12-01'), { entra, gasta, uso, sobra } = umVR(abas, dono), passa = dono === 'Geovana';
    entra('2026-12-01', 900); gasta('2026-12-10', 640);
    assert.deepEqual([uso('2026-12-31').total, uso('2026-12-31').saldo], [900, 260], 'em dezembro nada muda');
    entra('2027-01-01', 900);
    let dia = '2027-01-01', u = uso(dia);
    assert.deepEqual([u.total, u.usado, u.saldo, sobra(dia), u.desde], passa ? [1160, 0, 1160, 260, '2027-01-01'] : [900, 0, 900, 0, '2027-01-01']);
    entra('2027-01-10', 100, 'Vale', ''); gasta('2027-01-12', 300);
    u = uso(dia = '2027-01-20');
    assert.deepEqual([u.total, u.usado, u.saldo, sobra(dia), u.gastos.length], passa ? [1260, 300, 960, 260, 1] : [1000, 300, 700, 0, 1]);
    // Dois meses seguidos somam, e o passado continua com o número que tinha.
    entra('2027-02-01', 900);
    u = uso(dia = '2027-02-01');
    assert.deepEqual([u.total, u.saldo, sobra(dia)], passa ? [1860, 1860, 960] : [900, 900, 0]);
    assert.equal(reais(R.saldoDaConta(ctx(abas, '2027-02-01'), 'VR ' + dono, '2027-01-20')), passa ? 960 : 700);
  }
});

test('VR que acumula: o crédito de dezembro ainda zera, e o ajuste que levou a sobra à mão não conta em dobro', () => {
  const abas = abasBase('2026-11-01'), { entra, gasta, uso, sobra } = umVR(abas, 'Geovana', { inicio: '2026-11-01' });
  const ajuste = (data, valor) => lanc(abas, { data, tipo: 'ajuste', valor, conta: 'VR Geovana', nome: 'Ajuste' });
  entra('2026-11-01', 900); ajuste('2026-11-03', 400); gasta('2026-11-20', 1000);
  entra('2026-12-01', 900); ajuste('2026-12-01', 300); gasta('2026-12-15', 700);
  assert.equal(uso('2026-12-29').saldo, 500);
  entra('2027-01-01', 900);
  assert.deepEqual([uso('2027-01-01').saldo, sobra('2027-01-01')], [1400, 500]);
  // Gastou mais do que tinha: a falta também passa.
  gasta('2027-01-20', 1500); entra('2027-02-01', 900);
  assert.deepEqual([uso('2027-02-01').saldo, uso('2027-02-01').total, sobra('2027-02-01')], [800, 800, -100]);
});

test('VR que acumula, no mês em detalhe: cada mês começa com o que deve sobrar do anterior', () => {
  const abas = abasBase('2026-12-01'), { entra } = umVR(abas, 'Geovana'), outro = umVR(abas, 'Eduardo');
  const gasta = (data, valor, dono = 'Geovana') => lanc(abas, { data, valor, conta: 'VR ' + dono, nome: 'Loja', categoria: 'Lazer', deQuem: dono });
  entra('2026-12-01', 900); gasta('2026-12-10', 640); gasta('2026-12-28', 60); outro.entra('2026-12-01', 900); gasta('2026-12-05', 100, 'Eduardo');
  let c = ctx(abas, '2026-12-20');
  const vr = (mes, quem) => { const v = R.mesAberto(c, mes, quem || null).vr; return [reais(v.antes), reais(v.entra), reais(v.gasto), reais(v.resta)]; };
  assert.deepEqual(vr('2026-12', 'Geovana'), [0, 900, 700, 200]);
  assert.deepEqual(vr('2027-01', 'Geovana'), [200, 900, 0, 1100]);
  assert.deepEqual(vr('2027-03', 'Geovana'), [2000, 900, 0, 2900]);
  assert.deepEqual(vr('2027-01', 'Eduardo'), [0, 900, 0, 900]);
  // No casal, só a sobra dela passa.
  assert.deepEqual(vr('2027-01'), [200, 1800, 0, 2000]);
  // No mês seguinte, o começo é o que sobrou de verdade.
  entra('2027-01-01', 900); gasta('2027-01-05', 50);
  c = ctx(abas, '2027-01-10');
  assert.deepEqual(vr('2027-01', 'Geovana'), [200, 900, 50, 1050]);
  assert.deepEqual(vr('2027-02', 'Geovana'), [1050, 900, 0, 1950]);
  // A previsão de um mês é o que a conta mostra quando ele chega.
  entra('2027-02-01', 900);
  assert.equal(reais(R.saldoVR(ctx(abas, '2027-02-01'), 'VR Geovana').saldo), 1950);
});

test('VR lançado à mão, sem recorrência: o primeiro crédito de cada mês zera, e o outro soma', () => {
  const abas = abasBase('2026-12-01');
  const entra = (data, valor) => lanc(abas, { data, tipo: 'receita', valor, conta: 'VR Eduardo', nome: 'VR', categoria: 'VR', deQuem: 'Eduardo' });
  const saldo = hoje => reais(R.saldoVR(ctx(abas, hoje), 'VR Eduardo').saldo);
  assert.equal(saldo('2026-12-02'), 150);
  entra('2026-12-03', 600); entra('2026-12-20', 200);
  lanc(abas, { data: '2026-12-10', valor: 90, conta: 'VR Eduardo', nome: 'Mercado', categoria: 'Alimentação', deQuem: 'Eduardo' });
  assert.equal(saldo('2026-12-31'), 710);
  entra('2027-01-04', 600);
  assert.equal(saldo('2027-01-04'), 600);
  // O crédito já lançado para fevereiro é o próximo.
  entra('2027-02-03', 600);
  assert.equal(R.proximoCreditoVR(ctx(abas, '2027-01-04'), 'VR Eduardo').data, '2027-02-03');
});

test('gastos do VR para a barra: um pedaço por gasto, e o estorno desconta do último', () => {
  const abas = abasBase('2026-12-01'), { entra, gasta, uso } = umVR(abas, 'Geovana');
  entra('2026-12-01', 900);
  gasta('2026-12-09', 40); gasta('2026-12-02', 300); gasta('2026-12-05', 60.5);
  assert.deepEqual(uso('2026-12-10').gastos, [300, 60.5, 40]);
  gasta('2026-12-11', -70, 'Estorno');
  let u = uso('2026-12-12');
  assert.deepEqual([u.gastos, u.total, u.usado, u.saldo], [[300, 30.5], 900, 330.5, 569.5]);
  // Ajuste para menos é um pedaço comido. Para mais, passando do que foi gasto, é crédito.
  lanc(abas, { data: '2026-12-13', tipo: 'ajuste', valor: -9.5, conta: 'VR Geovana', nome: 'Ajuste' });
  assert.deepEqual(uso('2026-12-13').gastos, [300, 30.5, 9.5]);
  lanc(abas, { data: '2026-12-14', tipo: 'ajuste', valor: 400, conta: 'VR Geovana', nome: 'Ajuste' });
  u = uso('2026-12-14');
  assert.deepEqual([u.gastos, u.total, u.usado, u.saldo], [[], 960, 0, 960]);
  // Gastou mais do que tinha: o saldo fica negativo e a conta continua fechando.
  gasta('2026-12-15', 1000);
  u = uso('2026-12-15');
  assert.deepEqual([u.gastos, u.total, u.saldo, u.pct], [[1000], 960, -40, 100]);
});

test('entradas previstas: a que entra sozinha e a já confirmada aparecem até o dia delas', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2027-01-05', valor: 4000 });
  rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Geovana', deQuem: 'Geovana', inicio: '2027-01-02', valor: 900, automatica: 'sim' });
  rec(abas, { nome: 'Plano de saúde', categoria: 'Saúde', conta: 'Nubank Geovana', inicio: '2027-01-08', valor: 300, automatica: 'sim' });
  const nomes = (hoje, mes) => R.faltaPagarReceber(ctx(abas, hoje), mes).map(i => i.nome);
  assert.deepEqual(nomes('2026-12-20', '2027-01'), ['VR', 'Salário']);
  assert.deepEqual(nomes('2026-12-20', '2026-12'), []);
  assert.deepEqual(nomes('2027-01-01', '2027-01'), ['VR', 'Salário']);
  // No dia, a que entra sozinha já entrou.
  assert.deepEqual(nomes('2027-01-02', '2027-01'), ['Salário']);
  // Confirmada antes da hora, com a data dela: continua na lista até o dia, sem esperar ninguém.
  const sal = abas.recorrencias[0];
  lanc(abas, { data: '2027-01-05', tipo: 'receita', valor: 4100, conta: 'Inter Eduardo', nome: 'Salário', categoria: 'Salário', deQuem: 'Eduardo', recorrencia: sal.codigo });
  assert.deepEqual(R.faltaPagarReceber(ctx(abas, '2027-01-03'), '2027-01').map(i => [i.nome, reais(i._c), i.situacao]), [['Salário', 4100, 'efetivado']]);
  assert.deepEqual(nomes('2027-01-05', '2027-01'), []);
  // A soma é a mesma do que ainda não entrou no mês.
  const c = ctx(abas, '2026-12-20'), soma = R.faltaPagarReceber(c, '2027-01').reduce((s, i) => s + i._c, 0);
  assert.equal(soma, R.resumoDoMes(c, '2027-01', 'casal').receitas.previsto);
});

test('recorrência que entra sozinha: sem confirmação, conta na dívida e na previsão', () => {
  const abas = abasBase('2026-12-01');
  const aluguel = rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-03', valor: 2000, automatica: 'sim' });
  rec(abas, { nome: 'Luz', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-03', valor: 200, valorE: 'estimado', automatica: 'sim' });
  const c = ctx(abas, '2026-12-05');
  // O aluguel de 03/12 ainda não virou linha (quem cria é a rotina), mas já conta como efetivado.
  const alu = R.itensDoMes(c, '2026-12').find(i => i.recorrencia === aluguel.codigo);
  assert.equal(alu.auto, true);
  assert.equal(R.statusDoItem(alu, c.hoje), 'efetivado');
  assert.equal(reais(R.divida(c).total), 1000);
  // Valor estimado não entra sozinho: a luz continua esperando confirmação.
  assert.deepEqual(R.faltaPagarReceber(c, '2026-12').map(i => i.nome), ['Luz']);
  assert.ok(!R.avisos(c).some(a => a.destaque === 'Aluguel'));
  assert.ok(R.avisos(c).some(a => a.destaque === 'Luz' && a.tipo === 'atrasado'));
  // A previsão desconta o que vai entrar sozinho.
  assert.equal(reais(R.saldoFimDoMes(c, 'Inter Eduardo')), 5000 - 2000 - 200);
  assert.equal(reais(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2027-01')), 5000 - 4000 - 400);
});

test('configurações: o rótulo vale sem diferença de maiúsculas (a divisão padrão era ignorada)', () => {
  const cfg = R.configDasLinhas([
    { chave: 'divisão padrão (% do Eduardo)', valor: 60 },
    { chave: '  DATA DO PONTO DE PARTIDA ', valor: '2026-12-01' },
    { chave: 'mensagem de boas-vindas para a Geovana', valor: 'Oi' }
  ]);
  assert.equal(cfg.divisaoPadrao, 60);
  assert.equal(cfg.ponto, '2026-12-01');
  assert.equal(cfg.boasVindasGeovana, 'Oi');
  assert.equal(cfg.dividaInicial, 0);
});

/* ------------------------------------------- segunda etapa, parte 1 */

const { orc } = require('./apoio.js');

test('orçamento por dono: cada gasto entra no orçamento de quem ele é, pelo valor inteiro', () => {
  const abas = abasBase('2026-12-01');
  orc(abas, { categoria: 'Alimentação', dono: 'Casal', limite: 2000 });
  orc(abas, { categoria: 'Lazer', dono: 'Eduardo', limite: 300 });
  // Dos dois: entram pelo valor inteiro, não importa quem pagou nem a divisão.
  lanc(abas, { data: '2026-12-03', valor: 800, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  lanc(abas, { data: '2026-12-05', valor: 380, conta: 'VR Geovana', nome: 'Feira', categoria: 'Alimentação', parteE: 114, parteG: 266 });
  lanc(abas, { data: '2026-12-06', valor: -30, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação', obs: 'estorno' });
  // Previsto (recorrência na conta que ainda não chegou) também conta.
  rec(abas, { nome: 'Feira do mês', categoria: 'Alimentação', conta: 'Inter Eduardo', inicio: '2026-12-20', valor: 530 });
  // Só da Geovana e só do Eduardo: ficam fora do orçamento dos dois.
  lanc(abas, { data: '2026-12-07', valor: 200, conta: 'C6 Geovana', nome: 'iFood', categoria: 'Alimentação', deQuem: 'Geovana' });
  lanc(abas, { data: '2026-12-07', valor: 50, conta: 'Nubank Eduardo', nome: 'Padaria', categoria: 'Alimentação', deQuem: 'Eduardo' });
  // Lazer do Eduardo: só os gastos dele; o cinema dos dois fica fora.
  lanc(abas, { data: '2026-12-08', valor: 342, conta: 'Nubank Eduardo', nome: 'Show', categoria: 'Lazer', deQuem: 'Eduardo' });
  lanc(abas, { data: '2026-12-08', valor: 90, conta: 'Nubank Eduardo', nome: 'Cinema', categoria: 'Lazer' });
  const c = ctx(abas, '2026-12-10');
  const [ali, laz] = R.orcamentosDoMes(c, '2026-12');
  assert.deepEqual([ali.categoria, ali.dono, reais(ali.efetivado), reais(ali.previsto), reais(ali.total)], ['Alimentação', 'Casal', 1150, 530, 1680]);
  assert.deepEqual([ali.pct, ali.nivel, reais(ali.falta), reais(ali.passou)], [84, 'perto', 320, 0]);
  assert.deepEqual([laz.categoria, laz.dono, reais(laz.total), laz.pct, laz.nivel, reais(laz.passou)], ['Lazer', 'Eduardo', 342, 114, 'passou', 42]);
  // O total da categoria continua com tudo, para a tela mostrar o que ficou fora.
  const porDono = R.gastosPorDono(c, '2026-12')['Alimentação'];
  assert.deepEqual([reais(porDono.Casal.total), reais(porDono.Geovana.total), reais(porDono.Eduardo.total)], [1680, 200, 50]);
});

test('orçamento: 80% cravado já avisa, e sem gasto fica zerado', () => {
  const abas = abasBase('2026-12-01');
  orc(abas, { categoria: 'Transporte', limite: 1000 });
  orc(abas, { categoria: 'Saúde', limite: 500 });
  lanc(abas, { data: '2026-12-03', valor: 799.99, conta: 'Inter Eduardo', nome: 'Uber', categoria: 'Transporte' });
  let c = ctx(abas, '2026-12-10');
  let [saude, transp] = R.orcamentosDoMes(c, '2026-12');
  assert.deepEqual([transp.pct, transp.nivel], [79, 'ok']);
  assert.deepEqual([saude.categoria, saude.total, saude.pct, saude.nivel, reais(saude.falta)], ['Saúde', 0, 0, 'ok', 500]);
  lanc(abas, { data: '2026-12-04', valor: 0.01, conta: 'Inter Eduardo', nome: 'Uber', categoria: 'Transporte' });
  c = ctx(abas, '2026-12-10');
  transp = R.orcamentosDoMes(c, '2026-12').find(s => s.categoria === 'Transporte');
  assert.deepEqual([transp.pct, transp.nivel], [80, 'perto']);
  // Exatamente no limite ainda não passou; um centavo a mais, passou.
  lanc(abas, { data: '2026-12-05', valor: 200, conta: 'Inter Eduardo', nome: 'Uber', categoria: 'Transporte' });
  c = ctx(abas, '2026-12-10');
  transp = R.orcamentosDoMes(c, '2026-12').find(s => s.categoria === 'Transporte');
  assert.deepEqual([transp.pct, transp.nivel], [100, 'perto']);
  lanc(abas, { data: '2026-12-05', valor: 0.01, conta: 'Inter Eduardo', nome: 'Uber', categoria: 'Transporte' });
  c = ctx(abas, '2026-12-10');
  transp = R.orcamentosDoMes(c, '2026-12').find(s => s.categoria === 'Transporte');
  assert.deepEqual([transp.pct, transp.nivel, transp.passou], [101, 'passou', 1]);
});

test('orçamento vale de "desde" até "até": mudar o limite fecha a linha antiga e abre outra', () => {
  const abas = abasBase('2026-12-01');
  const antigo = orc(abas, { categoria: 'Alimentação', limite: 1500, desde: '2026-12', ate: '2027-01' });
  const novo = orc(abas, { categoria: 'Alimentação', limite: 2000, desde: '2027-02' });
  const c = ctx(abas, '2026-12-10');
  assert.equal(R.orcamentoNoMes(c, 'Alimentação', 'Casal', '2026-11'), null);
  assert.equal(R.orcamentoNoMes(c, 'Alimentação', 'Casal', '2026-12').codigo, antigo.codigo);
  assert.equal(R.orcamentoNoMes(c, 'Alimentação', 'Casal', '2027-01').codigo, antigo.codigo);
  assert.equal(R.orcamentoNoMes(c, 'Alimentação', 'Casal', '2027-02').codigo, novo.codigo);
  assert.equal(R.orcamentoNoMes(c, 'Alimentação', 'Casal', '2031-07').codigo, novo.codigo);
  assert.equal(R.orcamentoNoMes(c, 'Alimentação', 'Eduardo', '2027-02'), null);
  assert.equal(R.orcamentosDoMes(c, '2027-01')[0].limite, 150000);
  assert.equal(R.orcamentosDoMes(c, '2027-03')[0].limite, 200000);
  assert.equal(c.problemas.length, 0);
});

test('linha de orçamento com problema fica fora das contas e vai para a lista', () => {
  const abas = abasBase('2026-12-01');
  const bom = orc(abas, { categoria: 'Lazer', dono: 'Eduardo', limite: 300, desde: '2026-11' });
  orc(abas, { categoria: 'Viagem', limite: 100 });
  orc(abas, { categoria: 'Salário', limite: 100 });
  orc(abas, { categoria: 'Moradia', dono: 'Os dois', limite: 100 });
  orc(abas, { categoria: 'Saúde', limite: 0 });
  orc(abas, { categoria: 'Compras', limite: 'muito' });
  orc(abas, { categoria: 'Transporte', desde: 'dez/2026' });
  orc(abas, { categoria: 'Assinaturas', desde: '2027-02', ate: '2027-01' });
  // Mesmo dono e categoria valendo junto: fica o que começou antes.
  const sobreposto = orc(abas, { categoria: 'Lazer', dono: 'Eduardo', limite: 500, desde: '2027-01' });
  const c = ctx(abas, '2026-12-10');
  const motivos = c.problemas.filter(p => p.aba === 'orcamentos').map(p => p.motivos[0]);
  assert.deepEqual(motivos, [
    'categoria "Viagem" que não existe', 'orçamento numa categoria de receita',
    'dono vazio ou desconhecido (use Casal, Eduardo ou Geovana)', 'limite que não é um número maior que zero',
    'limite que não é um número maior que zero', '"desde" vazio ou inválido', '"até" antes de "desde"',
    'já vale outro orçamento do Eduardo em Lazer nesses meses, desde nov/2026, sem fim'
  ]);
  assert.equal(c.problemas.find(p => p.chave === sobreposto.codigo).nome, 'Lazer do Eduardo');
  assert.deepEqual(c.orcamentos.map(o => o.codigo), [bom.codigo]);
  assert.equal(R.orcamentoNoMes(c, 'Lazer', 'Eduardo', '2027-03').limite, 300);
});

test('avisos de orçamento por celular: os dos dois e os da pessoa, o que passou primeiro', () => {
  const abas = abasBase('2026-12-01');
  orc(abas, { categoria: 'Alimentação', dono: 'Casal', limite: 1000 });
  orc(abas, { categoria: 'Lazer', dono: 'Eduardo', limite: 100 });
  orc(abas, { categoria: 'Compras', dono: 'Geovana', limite: 100 });
  orc(abas, { categoria: 'Saúde', dono: 'Casal', limite: 1000 });
  lanc(abas, { data: '2026-12-03', valor: 850, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  lanc(abas, { data: '2026-12-03', valor: 120, conta: 'Inter Eduardo', nome: 'Show', categoria: 'Lazer', deQuem: 'Eduardo' });
  lanc(abas, { data: '2026-12-03', valor: 90, conta: 'Nubank Geovana', nome: 'Renner', categoria: 'Compras', deQuem: 'Geovana' });
  lanc(abas, { data: '2026-12-03', valor: 10, conta: 'Inter Eduardo', nome: 'Farmácia', categoria: 'Saúde' });
  const c = ctx(abas, '2026-12-10');
  const ver = p => R.avisosDeOrcamento(c, '2026-12', p).map(s => s.categoria + ' ' + s.dono + ' ' + s.nivel);
  assert.deepEqual(ver('Eduardo'), ['Lazer Eduardo passou', 'Alimentação Casal perto']);
  assert.deepEqual(ver('Geovana'), ['Alimentação Casal perto', 'Compras Geovana perto']);
});

test('média dos três meses completos anteriores, na visão do casal e na de cada um', () => {
  const abas = abasBase('2026-09-01');
  lanc(abas, { data: '2026-09-10', valor: 300, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  lanc(abas, { data: '2026-10-10', valor: 600, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  lanc(abas, { data: '2026-10-11', valor: 90, conta: 'Inter Eduardo', nome: 'Uber', categoria: 'Transporte', deQuem: 'Eduardo' });
  // Novembro sem Alimentação: entra como zero na média.
  lanc(abas, { data: '2026-12-05', valor: 500, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  const c = ctx(abas, '2026-12-10');
  assert.equal(R.primeiroMesCompleto(c), '2026-09');
  assert.equal(R.mesDaPrimeiraMedia(c), '2026-12');
  assert.equal(R.temMedia(c, '2026-11'), false);
  assert.equal(R.temMedia(c, '2026-12'), true);
  // Mês futuro: os três anteriores ainda não terminaram.
  assert.equal(R.temMedia(c, '2027-01'), false);
  assert.equal(R.mediasDoMes(c, '2027-01', 'casal'), null);
  const casal = R.mediasDoMes(c, '2026-12', 'casal');
  assert.deepEqual([reais(casal['Alimentação']), reais(casal['Transporte'])], [300, 30]);
  assert.equal(R.diferencaDaMedia(50000, casal['Alimentação']), 67);
  assert.equal(R.diferencaDaMedia(50000, 0), null);
  const edu = R.mediasDoMes(c, '2026-12', 'Eduardo');
  assert.deepEqual([reais(edu['Alimentação']), reais(edu['Transporte'])], [150, 30]);
  assert.equal(reais(R.mediasDoMes(c, '2026-12', 'Geovana')['Alimentação']), 150);
  // Ponto de partida no meio do mês: aquele mês não está completo.
  const meio = ctx(abasBase('2026-09-15'), '2026-12-10');
  assert.equal(R.primeiroMesCompleto(meio), '2026-10');
  assert.equal(R.mesDaPrimeiraMedia(meio), '2027-01');
  assert.equal(R.temMedia(meio, '2026-12'), false);
});

/* ------------------------------------------- segunda etapa, parte 2 */

const { plan } = require('./apoio.js');

test('gasto planejado desligado não mexe em número nenhum', () => {
  const abas = abasBase('2026-12-01');
  plan(abas, { nome: 'Geladeira', valor: 3000, data: '2026-12-20' });
  plan(abas, { nome: 'Sofá', valor: 4500, data: '2026-12-20', conta: 'Nubank Eduardo', parcelas: 6 });
  const c = ctx(abas, '2026-12-10');
  assert.equal(R.resumoDoMes(c, '2026-12', 'casal').gastos.total, 0);
  assert.equal(reais(R.saldoFimDoMes(c, 'Inter Eduardo')), 5000);
  assert.equal(R.faltaPagarReceber(c, '2026-12').length, 0);
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total, 0);
  assert.equal(R.avisos(c).length, 0);
});

test('planejado ligado na conta: previsto no mês, em falta pagar, no saldo do fim do mês e nos avisos, sem dívida', () => {
  const abas = abasBase('2026-12-01');
  const g = plan(abas, { nome: 'Geladeira', valor: 3000, data: '2026-12-20', ligado: 'sim' });
  let c = ctx(abas, '2026-12-10');
  const r = R.resumoDoMes(c, '2026-12', 'casal');
  assert.deepEqual([reais(r.gastos.previsto), reais(r.categorias[0].previsto), r.categorias[0].nome], [3000, 3000, 'Compras']);
  assert.equal(reais(R.resumoDoMes(c, '2026-12', 'Eduardo').gastos.total), 1500);
  const falta = R.faltaPagarReceber(c, '2026-12');
  assert.deepEqual(falta.map(i => [i.nome, i.planejado, reais(i._c), i.codigo]), [['Geladeira', true, 3000, '~p~' + g.codigo + '~1']]);
  assert.equal(reais(R.saldoFimDoMes(c, 'Inter Eduardo')), 2000);
  assert.equal(R.divida(c).total, 0);
  assert.equal(R.lancamentosDoMes(c, '2026-12', {}).filter(i => i.planejado).length, 1);
  c = ctx(abas, '2026-12-18');
  assert.deepEqual(R.avisos(c).map(a => a.texto), ['planejado para daqui a 2 dias']);
  // Passou da data sem confirmação: atrasado, e continua esperando.
  c = ctx(abas, '2026-12-22');
  assert.deepEqual(R.avisos(c).map(a => [a.tipo, a.texto]), [['atrasado', 'passou da data sem confirmação']]);
  assert.equal(R.statusDoItem(R.faltaPagarReceber(c, '2026-12')[0], c.hoje), 'previsto');
  assert.equal(R.divida(c).total, 0);
});

test('planejado ligado no cartão: cada parcela na sua fatura, sem descontar o limite', () => {
  const abas = abasBase('2026-12-01');
  const s = plan(abas, { nome: 'Sofá', valor: 4500, data: '2026-12-20', conta: 'Nubank Eduardo', parcelas: 6, ligado: 'sim' });
  let c = ctx(abas, '2026-12-10');
  const itens = R.itensDoPlanejado(c, c.planejados[0]);
  assert.deepEqual(itens.map(i => [i.fatura, reais(i._c), i.parcela]),
    [['2027-01', 750, '1/6'], ['2027-02', 750, '2/6'], ['2027-03', 750, '3/6'], ['2027-04', 750, '4/6'], ['2027-05', 750, '5/6'], ['2027-06', 750, '6/6']]);
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total), 750);
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-06').total), 750);
  assert.equal(reais(R.limiteDisponivel(c, 'Nubank Eduardo').disponivel), 12000);
  assert.equal(reais(R.resumoDoMes(c, '2026-12', 'casal').gastos.previsto), 750);
  assert.equal(reais(R.resumoDoMes(c, '2027-03', 'casal').gastos.previsto), 750);
  // Em falta pagar, a compra aparece inteira, no mês da data dela.
  const [inteiro] = R.faltaPagarReceber(c, '2026-12');
  assert.deepEqual([inteiro.nome, inteiro.inteiro, reais(inteiro._c), inteiro.parcelas, inteiro.codigo], ['Sofá', true, 4500, 6, '~p~' + s.codigo + '~0']);
  assert.equal(R.faltaPagarReceber(c, '2027-01').length, 0);
  // A fatura de janeiro vence em 05/01 e sai da Inter no saldo de janeiro.
  assert.equal(reais(R.saldoNoFimDoMes(c, 'Inter Eduardo', '2027-01')), 5000 - 750);
  // Depois do fechamento (28/12), a fatura fechada fica com o que o banco cobrou.
  c = ctx(abas, '2026-12-29');
  assert.equal(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-01').total, 0);
  assert.equal(reais(R.faturaDoCartao(c, 'Nubank Eduardo', '2027-02').total), 750);
  assert.equal(R.divida(c).total, 0);
  assert.deepEqual(R.avisos(c).filter(a => a.item && a.item.planejado).map(a => a.tipo), ['atrasado']);
});

test('planejado que virou lançamento sai das previsões, e volta se o lançamento for apagado', () => {
  const abas = abasBase('2026-12-01');
  const l = lanc(abas, { data: '2026-12-08', nome: 'Geladeira', valor: 2890, conta: 'Inter Eduardo' });
  plan(abas, { nome: 'Geladeira', valor: 3000, data: '2026-12-20', ligado: 'sim', lancamento: l.codigo });
  let c = ctx(abas, '2026-12-10');
  assert.equal(reais(R.resumoDoMes(c, '2026-12', 'casal').gastos.total), 2890);
  assert.equal(R.faltaPagarReceber(c, '2026-12').length, 0);
  assert.equal(reais(R.saldoFimDoMes(c, 'Inter Eduardo')), 5000 - 2890);
  assert.equal(c.planejados[0]._lancado, true);
  // Compra parcelada: o planejado guarda o código da compra.
  const compra = parcelada(abas, { data: '2026-12-09', nome: 'Sofá', valor: 4200, n: 6, conta: 'Nubank Eduardo' })[0].compra;
  plan(abas, { nome: 'Sofá', valor: 4500, data: '2026-12-20', conta: 'Nubank Eduardo', parcelas: 6, ligado: 'sim', lancamento: compra });
  c = ctx(abas, '2026-12-10');
  assert.deepEqual(c.planejados.map(p => p._lancado), [true, true]);
  // Apagaram o lançamento da geladeira: ela volta para falta pagar.
  abas.lancamentos = abas.lancamentos.filter(x => x.codigo !== l.codigo);
  c = ctx(abas, '2026-12-10');
  assert.deepEqual(c.planejados.map(p => p._lancado), [false, true]);
  assert.deepEqual(R.faltaPagarReceber(c, '2026-12').map(i => i.nome), ['Geladeira']);
});

test('orçamento conta o planejado ligado como previsto', () => {
  const abas = abasBase('2026-12-01');
  orc(abas, { categoria: 'Compras', limite: 1000 });
  plan(abas, { nome: 'Cadeira', valor: 850, data: '2026-12-20', ligado: 'sim' });
  const c = ctx(abas, '2026-12-10');
  const [s] = R.orcamentosDoMes(c, '2026-12');
  assert.deepEqual([reais(s.previsto), s.pct, s.nivel], [850, 85, 'perto']);
});

test('linha de planejado com problema fica fora e vai para a lista', () => {
  const abas = abasBase('2026-12-01');
  plan(abas, { nome: '' });
  plan(abas, { categoria: 'Salário' });
  plan(abas, { valor: 0 });
  plan(abas, { data: '20/12/2026' });
  plan(abas, { conta: 'Itaú' });
  plan(abas, { parcelas: 3 });
  plan(abas, { conta: 'Nubank Eduardo', parcelas: 60 });
  plan(abas, { deQuem: 'Os dois' });
  plan(abas, { ligado: 'talvez' });
  const bom = plan(abas, { conta: 'Nubank Eduardo', parcelas: 3, ligado: 'sim' });
  const c = ctx(abas, '2026-12-10');
  assert.deepEqual(c.problemas.filter(p => p.aba === 'planejados').map(p => p.motivos[0]), [
    'sem nome', 'categoria de receita num gasto planejado', 'valor que não é um número maior que zero', 'data vazia ou inválida',
    'conta ou cartão "Itaú" que não existe', 'parcelas numa conta (só o cartão parcela)', 'parcelas fora de 1 a 48',
    '"de quem" vazio ou desconhecido', '"ligado" diferente de sim ou não'
  ]);
  assert.deepEqual(c.planejados.map(p => p.codigo), [bom.codigo]);
});

/* ------------------------------------------- segunda etapa, parte 3 */

const meses = (lt) => lt.meses.map(x => [x.mes, reais(x.saldo)]);

test('linha do tempo do casal: contas correntes sem o VR, recorrências, faturas e planejados ligados', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-20', valor: 6000 });
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Nubank Geovana', inicio: '2026-12-15', valor: 2000 });
  rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', inicio: '2026-12-02', valor: 900 });
  parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  const viagem = plan(abas, { nome: 'Viagem', categoria: 'Lazer', valor: 16000, data: '2027-07-10', ligado: 'sim' });
  let c = ctx(abas, '2026-12-10');
  const lt = R.linhaDoTempo(c, null);
  assert.equal(reais(lt.hoje), 8000);
  assert.deepEqual(meses(lt).slice(0, 4), [['2026-12', 12000], ['2027-01', 15700], ['2027-02', 19400], ['2027-03', 23100]]);
  assert.deepEqual(meses(lt).slice(6, 8), [['2027-06', 35100], ['2027-07', 23100]]);
  // O último gasto lançado que não é recorrência é a viagem, em julho: a linha para ali.
  assert.deepEqual([lt.meses.length, lt.meses[lt.meses.length - 1].mes], [8, '2027-07']);
  assert.deepEqual([lt.apertado.mes, lt.negativo, lt.planejados], ['2026-12', null, 0]);
  // Sem orçamento, o fim deste mês é o mesmo da tela Contas.
  assert.equal(R.saldoPrevisto(c, '2026-12', null), R.saldoFimDoMes(c, 'Inter Eduardo') + R.saldoFimDoMes(c, 'Nubank Geovana'));
  // Desligar a viagem tira os R$ 16.000 de julho em diante.
  viagem.ligado = 'não';
  c = ctx(abas, '2026-12-10');
  assert.equal(reais(R.saldoPrevisto(c, '2027-07', null)), 39100);
  // Sem ela, a linha vai até a fatura da terceira parcela da cadeira.
  assert.deepEqual(R.linhaDoTempo(c, null).meses.map(x => x.mes), ['2026-12', '2027-01', '2027-02', '2027-03']);
});

test('linha do tempo: mês mais apertado, primeiro negativo e os planejados que pesam nele', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-20', valor: 1000 });
  plan(abas, { nome: 'Viagem', categoria: 'Lazer', valor: 16000, data: '2027-03-10', ligado: 'sim' });
  plan(abas, { nome: 'Sofá', valor: 3000, data: '2027-09-10', ligado: 'sim' });
  const c = ctx(abas, '2026-12-10');
  const lt = R.linhaDoTempo(c, null);
  assert.deepEqual([lt.apertado.mes, reais(lt.apertado.saldo), lt.negativo.mes, lt.planejados], ['2027-03', -4000, '2027-03', 1]);
  // Na visão de cada um: a viagem sai da conta do Eduardo, e a metade da Geovana entra como acertada.
  const e = R.linhaDoTempo(c, 'Eduardo'), g = R.linhaDoTempo(c, 'Geovana');
  assert.deepEqual([reais(e.hoje), reais(g.hoje)], [5000, 3000]);
  assert.equal(reais(R.saldoPrevisto(c, '2027-03', 'Eduardo')), 5000 + 4000 - 16000 + 8000);
  assert.equal(reais(R.saldoPrevisto(c, '2027-03', 'Geovana')), 3000 - 8000);
  // Para a Geovana, sem receita, o sofá de setembro deixa setembro ainda mais apertado.
  assert.deepEqual([g.negativo.mes, g.apertado.mes, reais(g.apertado.saldo), g.planejados], ['2027-03', '2027-09', -6500, 2]);
  e.meses.forEach((x, k) => assert.equal(x.saldo + g.meses[k].saldo, lt.meses[k].saldo, x.mes));
});

test('visão de cada um: a dívida de hoje e a das parcelas futuras entram como acertadas', () => {
  const abas = abasBase('2026-12-01');
  parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  const c = ctx(abas, '2026-12-10');
  // Quem deve a quem conta a compra inteira, e a previsão espera o mês de cada parcela.
  assert.equal(reais(R.divida(c).total), 450);
  assert.deepEqual(R.linhaDoTempo(c, 'Eduardo').meses.slice(0, 4).map(x => reais(x.saldo)), [5150, 5000, 4850, 4550]);
  assert.deepEqual(R.linhaDoTempo(c, 'Geovana').meses.slice(0, 4).map(x => reais(x.saldo)), [2850, 2700, 2550, 2550]);
  assert.deepEqual(R.linhaDoTempo(c, null).meses.slice(0, 4).map(x => reais(x.saldo)), [8000, 7700, 7400, 7100]);
});

test('orçamento na previsão: o que falta gastar, sem a parte que costuma sair do VR', () => {
  const abas = abasBase('2026-09-01');
  lanc(abas, { data: '2026-10-15', nome: 'Mercado', categoria: 'Compras', valor: 900, conta: 'VR Geovana' });
  lanc(abas, { data: '2026-11-15', nome: 'Mercado', categoria: 'Compras', valor: 600, conta: 'VR Geovana' });
  lanc(abas, { data: '2026-11-20', nome: 'Feira', categoria: 'Compras', valor: 500, conta: 'Inter Eduardo' });
  orc(abas, { categoria: 'Compras', dono: 'Casal', limite: 2000 });
  const c = ctx(abas, '2026-12-10');
  assert.deepEqual(R.pagoComVR(c, 'Compras', 'Casal'), { Eduardo: 0, Geovana: 0.75 });
  // Casal: entra 25% do que falta, todo mês.
  assert.deepEqual([reais(R.saidaDosOrcamentos(c, '2026-12', null)), reais(R.saidaDosOrcamentos(c, '2027-01', null))], [500, 500]);
  const contas = m => R.saldoNoFimDoMes(c, 'Inter Eduardo', m) + R.saldoNoFimDoMes(c, 'Nubank Geovana', m);
  assert.equal(R.saldoPrevisto(c, '2026-12', null), contas('2026-12') - 50000);
  assert.equal(R.saldoPrevisto(c, '2027-01', null), contas('2027-01') - 100000);
  // Cada um: o Eduardo paga a metade dele, também a que o VR da Geovana cobre; ela recebe essa metade de volta.
  assert.deepEqual([reais(R.saidaDosOrcamentos(c, '2026-12', 'Eduardo')), reais(R.saidaDosOrcamentos(c, '2026-12', 'Geovana'))], [1000, -500]);
  // A dívida de hoje: o Eduardo deve 750 do VR e a Geovana, 250 da feira.
  assert.equal(reais(R.divida(c).total), -500);
  assert.equal(R.saldoPrevisto(c, '2026-12', 'Eduardo'), R.saldoNoFimDoMes(c, 'Inter Eduardo', '2026-12') - 50000 - 100000);
  R.linhaDoTempo(c, 'Eduardo').meses.forEach((x, k) => {
    assert.ok(Math.abs(x.saldo + R.linhaDoTempo(c, 'Geovana').meses[k].saldo - R.linhaDoTempo(c, null).meses[k].saldo) <= 2, x.mes);
  });
});

test('orçamento na previsão: sem histórico entra tudo, e o previsto do mês não conta duas vezes', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Mercado do mês', categoria: 'Alimentação', conta: 'Inter Eduardo', inicio: '2026-12-15', valor: 300 });
  orc(abas, { categoria: 'Alimentação', dono: 'Casal', limite: 1000 });
  orc(abas, { categoria: 'Lazer', dono: 'Geovana', limite: 400, ate: '2027-01' });
  lanc(abas, { data: '2026-12-05', nome: 'Cinema', categoria: 'Lazer', valor: 150, conta: 'Nubank Geovana', deQuem: 'Geovana' });
  const c = ctx(abas, '2026-12-10');
  // Dezembro: Alimentação 1000 - 300 previsto; Lazer da Geovana 400 - 150. Janeiro: 700 + 400. Fevereiro: só Alimentação.
  assert.deepEqual(['2026-12', '2027-01', '2027-02'].map(m => reais(R.saidaDosOrcamentos(c, m, null))), [950, 1100, 700]);
  assert.deepEqual(['2026-12', '2027-01'].map(m => reais(R.saidaDosOrcamentos(c, m, 'Geovana'))), [600, 750]);
  assert.deepEqual(['2026-12', '2027-01'].map(m => reais(R.saidaDosOrcamentos(c, m, 'Eduardo'))), [350, 350]);
  // No mês passado, o saldo é o que as contas tinham.
  const c2 = ctx(abas, '2027-01-10');
  assert.equal(R.saldoPrevisto(c2, '2026-12', null), R.saldoNoFimDoMes(c2, 'Inter Eduardo', '2026-12') + R.saldoNoFimDoMes(c2, 'Nubank Geovana', '2026-12'));
});

/* ------------------------- pacote 2: entra e sai na linha do tempo */

// Em todo mês e em toda visão, entra menos sai menos guarda fecha com a diferença
// de saldo. Cada mês começa no saldo do anterior, mais o saldo inicial da conta
// que começa nele.
function confereCascata(c, folga = 1) {
  [null, 'Eduardo', 'Geovana'].forEach(pessoa => {
    const lt = R.linhaDoTempo(c, pessoa);
    if (!lt) return;
    const contas = c.listaContas.filter(x => x.ativa && !x.ehVR && !x.ehReserva && (!pessoa || x.dono === pessoa));
    lt.meses.forEach((x, i) => {
      const quem = (pessoa || 'Casal') + ' ' + x.mes;
      const novas = contas.filter(k => k.dataSaldo.slice(0, 7) === x.mes).reduce((s, k) => s + k.saldoInicial, 0);
      if (i) assert.equal(x.inicio, lt.meses[i - 1].saldo + novas, quem + ' início');
      assert.ok(x.entra >= 0 && x.sai >= 0 && x.guarda >= 0, quem + ' sem negativo');
      assert.ok(Math.abs(x.inicio + x.entra - x.sai - x.guarda - x.saldo) <= folga, quem + ': ' + [x.inicio, x.entra, x.sai, x.guarda, x.saldo].join(' '));
      assert.equal(x.saldo, R.saldoPrevisto(c, x.mes, pessoa), quem + ' saldo');
    });
  });
}

test('entra e sai: salário, aluguel e a fatura no mês em que vence', () => {
  const abas = abasBase('2026-12-01');
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-20', valor: 6000 });
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Nubank Geovana', inicio: '2026-12-15', valor: 2000 });
  rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', inicio: '2026-12-02', valor: 900 });
  parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  plan(abas, { nome: 'Viagem', categoria: 'Lazer', valor: 16000, data: '2027-07-10', ligado: 'sim' });
  const c = ctx(abas, '2026-12-10');
  const lt = R.linhaDoTempo(c, null);
  assert.deepEqual(lt.meses.slice(0, 2).map(x => [x.mes, reais(x.entra), reais(x.sai)]), [['2026-12', 6000, 2000], ['2027-01', 6000, 2300]]);
  assert.deepEqual([reais(lt.meses[7].entra), reais(lt.meses[7].sai)], [6000, 18000]);
  confereCascata(c);
});

test('entra e sai: transferência entre contas correntes não conta; para o VR, sai', () => {
  const abas = abasBase('2026-12-01');
  abas.contas.push({ nome: 'Carteira', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 80, dataSaldo: '2026-12-01', ativa: 'sim' });
  lanc(abas, { data: '2026-12-18', tipo: 'transferência', nome: 'Saque', valor: 500, conta: 'Inter Eduardo', destino: 'Carteira', situacao: 'previsto' });
  lanc(abas, { data: '2026-12-20', tipo: 'transferência', nome: 'Para o VR', valor: 200, conta: 'Inter Eduardo', destino: 'VR Eduardo', situacao: 'previsto' });
  const c = ctx(abas, '2026-12-10');
  assert.equal(c.problemas.length, 0);
  // O saque fica dentro das contas correntes; só os 200 que vão para o VR saem.
  for (const p of [null, 'Eduardo']) {
    const [dez] = R.linhaDoTempo(c, p).meses;
    assert.deepEqual([reais(dez.entra), reais(dez.sai)], [0, 200], p || 'Casal');
  }
  confereCascata(c);
});

test('entra e sai na visão de cada um: o gasto dos dois sai pela parte de cada um, e a dívida de hoje entra no mês atual', () => {
  const abas = abasBase('2026-12-01');
  lanc(abas, { data: '2026-12-05', nome: 'Mercado', categoria: 'Alimentação', valor: 300, conta: 'Nubank Geovana' });
  lanc(abas, { data: '2026-12-15', nome: 'Luz', categoria: 'Moradia', valor: 200, conta: 'Inter Eduardo', situacao: 'previsto' });
  parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  const c = ctx(abas, '2026-12-10');
  // Hoje: a Geovana deve 450 da cadeira e o Eduardo, 150 do mercado.
  assert.equal(reais(R.divida(c).total), 300);
  const e = R.linhaDoTempo(c, 'Eduardo').meses, g = R.linhaDoTempo(c, 'Geovana').meses;
  // Dezembro inteiro: o mercado que a Geovana já pagou e a metade da luz de cada um.
  assert.deepEqual([reais(e[0].sai), reais(g[0].sai)], [100, 400]);
  // Janeiro: o Eduardo paga a fatura inteira (300) e recebe a metade da segunda parcela (150) da Geovana.
  assert.deepEqual([reais(e[1].entra), reais(e[1].sai), reais(g[1].entra), reais(g[1].sai)], [150, 300, 0, 150]);
  confereCascata(c);
});

test('entra e sai: orçamento com VR e dívida de hoje fecham com o saldo em toda visão', () => {
  const abas = abasBase('2026-09-01');
  lanc(abas, { data: '2026-10-15', nome: 'Mercado', categoria: 'Alimentação', valor: 900, conta: 'VR Geovana' });
  lanc(abas, { data: '2026-11-20', nome: 'Feira', categoria: 'Alimentação', valor: 500, conta: 'Inter Eduardo' });
  lanc(abas, { data: '2026-12-02', nome: 'Pizza', categoria: 'Lazer', valor: 120, conta: 'C6 Geovana' });
  orc(abas, { categoria: 'Alimentação', dono: 'Casal', limite: 2000 });
  orc(abas, { categoria: 'Lazer', dono: 'Geovana', limite: 300 });
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Nubank Geovana', deQuem: 'Geovana', inicio: '2026-12-05', valor: 4000 });
  plan(abas, { nome: 'Sofá', valor: 4500, data: '2027-02-20', conta: 'Nubank Eduardo', parcelas: 6, ligado: 'sim' });
  const c = ctx(abas, '2026-12-10');
  confereCascata(c);
});

/* ------------------------------------------------- pacote 3 (22/12/2026) */

// Cartão que fecha no dia 3 e vence no dia 10 do mesmo mês.
const FECHA3 = { fechamento: 3, vencimento: 10 };

test('primeira fatura escolhida: a parcela acompanha o banco, e as datas continuam as da compra', () => {
  const pelaData = R.gerarParcelas({ data: '2026-04-01', valor: 1200, n: 12, cartao: FECHA3, fracE: 1, pagador: 'Eduardo' });
  assert.equal(pelaData[0].fatura, '2026-04');
  assert.equal(pelaData.find(p => p.fatura === '2026-12').parcela, '9/12');
  const peloBanco = R.gerarParcelas({ data: '2026-04-01', valor: 1200, n: 12, cartao: FECHA3, fracE: 1, pagador: 'Eduardo', fatura1: '2026-05' });
  assert.equal(peloBanco[0].fatura, '2026-05');
  assert.equal(peloBanco.find(p => p.fatura === '2026-11').parcela, '7/12');
  assert.equal(peloBanco.find(p => p.fatura === '2026-12').parcela, '8/12');
  assert.deepEqual(peloBanco.map(p => p.data), pelaData.map(p => p.data));
  // Vazia ou torta, vale a da data. Numa conta, não há fatura.
  assert.equal(R.gerarParcelas({ data: '2026-04-01', valor: 10, n: 1, cartao: FECHA3, fracE: 1, pagador: 'Eduardo', fatura1: '' })[0].fatura, '2026-04');
  assert.equal(R.gerarParcelas({ data: '2026-04-01', valor: 10, n: 1, cartao: FECHA3, fracE: 1, pagador: 'Eduardo', fatura1: 'maio' })[0].fatura, '2026-04');
  assert.equal(R.gerarParcelas({ data: '2026-04-01', valor: 10, n: 1, cartao: null, fracE: 1, pagador: 'Eduardo', fatura1: '2026-05' })[0].fatura, '');
});

function abasComFaturas() {
  const abas = abasBase('2026-11-01');
  Object.assign(abas.cartoes[0], FECHA3);
  lanc(abas, { data: '2026-11-01', valor: 300, conta: 'Nubank Eduardo', deQuem: 'Eduardo' });
  lanc(abas, { data: '2026-11-20', valor: 500, conta: 'Nubank Eduardo', deQuem: 'Eduardo' });
  lanc(abas, { data: '2026-12-15', valor: 70, conta: 'Nubank Eduardo', deQuem: 'Eduardo' });
  return abas;
}
const resumoFaturas = (c, mes) => R.faturasAPagar(c, mes).map(f => [f.cartao.nome, f.mes, reais(f.restante), f.estado, f.vencida]);

test('faturas a pagar: aparecem no mês em que vencem, mesmo que ele já tenha passado', () => {
  const c = ctx(abasComFaturas(), '2026-12-22');
  assert.deepEqual(resumoFaturas(c, '2026-11'), [['Nubank Eduardo', '2026-11', 300, 'fechada', true]]);
  // No mês atual entram também as de antes, da mais velha para a mais nova.
  assert.deepEqual(resumoFaturas(c, '2026-12'), [['Nubank Eduardo', '2026-11', 300, 'fechada', true], ['Nubank Eduardo', '2026-12', 500, 'fechada', true]]);
  // A do mês que vem ainda está aberta.
  assert.deepEqual(resumoFaturas(c, '2027-01'), [['Nubank Eduardo', '2027-01', 70, 'aberta', false]]);
  assert.deepEqual(resumoFaturas(c, '2027-02'), []);
});

test('faturas a pagar: a paga sai da lista, a paga em parte fica com o que falta e o cartão arquivado não entra', () => {
  const abas = abasComFaturas();
  lanc(abas, { data: '2026-11-10', tipo: 'pagamento de fatura', nome: 'Pagamento da fatura', valor: 300, conta: 'Inter Eduardo', destino: 'Nubank Eduardo', fatura: '2026-11' });
  lanc(abas, { data: '2026-12-10', tipo: 'pagamento de fatura', nome: 'Pagamento da fatura', valor: 120, conta: 'Inter Eduardo', destino: 'Nubank Eduardo', fatura: '2026-12' });
  const c = ctx(abas, '2026-12-22');
  assert.deepEqual(resumoFaturas(c, '2026-11'), []);
  assert.deepEqual(resumoFaturas(c, '2026-12'), [['Nubank Eduardo', '2026-12', 380, 'fechada', true]]);
  // Aparecer para pagar não muda os gastos: as compras contam na data delas.
  assert.equal(reais(R.resumoDoMes(c, '2026-12', 'casal').gastos.total), 70);
  abas.cartoes[0].ativo = 'não';
  assert.deepEqual(resumoFaturas(ctx(abas, '2026-12-22'), '2026-12'), []);
});

/* ------------------------------------------------- pacote 4 (23/12/2026) */

test('mês a mês: começa no ponto de partida e vai até o último gasto que não é recorrência', () => {
  const abas = abasBase('2026-11-01');
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-11-10', valor: 1000 });
  lanc(abas, { data: '2026-11-05', tipo: 'receita', nome: 'Salário', categoria: 'Salário', valor: 4000, conta: 'Inter Eduardo', deQuem: 'Eduardo' });
  lanc(abas, { data: '2026-11-20', nome: 'Mercado', categoria: 'Alimentação', valor: 700, conta: 'Nubank Geovana', deQuem: 'Geovana' });
  let c = ctx(abas, '2026-12-10');
  // Sem parcela nem gasto futuro, para no mês atual: não há mínimo de meses.
  let lt = R.linhaDoTempo(c, null);
  assert.deepEqual(lt.meses.map(x => [x.mes, x.passado]), [['2026-11', true], ['2026-12', false]]);
  // Novembro é o que aconteceu: saldo de partida, o que entrou e o que saiu.
  assert.deepEqual([lt.meses[0].inicio, lt.meses[0].entra, lt.meses[0].sai, lt.meses[0].saldo].map(reais), [8000, 4000, 700, 11300]);
  // Doze parcelas: a última cai na fatura que vence em janeiro de 2028.
  parcelada(abas, { data: '2026-12-29', nome: 'Geladeira', valor: 3600, n: 12, conta: 'Nubank Eduardo' });
  c = ctx(abas, '2026-12-30');
  lt = R.linhaDoTempo(c, null);
  assert.deepEqual([lt.meses[0].mes, lt.meses[lt.meses.length - 1].mes, lt.meses.length], ['2026-11', '2028-01', 15]);
  assert.equal(lt.meses[lt.meses.length - 1].mes, abas.lancamentos.map(l => l.fatura).sort().pop());
  confereCascata(c);
});

test('mês a mês: o que não estica o gráfico', () => {
  const ultimo = (mexe, pessoa) => {
    const abas = abasBase('2026-12-01');
    mexe(abas);
    return R.ultimoMesComGasto(ctx(abas, '2026-12-10'), pessoa || null);
  };
  assert.equal(ultimo(() => {}), '2026-12');
  // Recorrência que dura anos, receita futura, transferência, estorno e planejado desligado.
  assert.equal(ultimo(a => rec(a, { nome: 'Escola', conta: 'Inter Eduardo', inicio: '2026-12-05', valor: 100 })), '2026-12');
  assert.equal(ultimo(a => lanc(a, { data: '2027-06-10', tipo: 'receita', nome: 'Férias', categoria: 'Salário', valor: 100, conta: 'Inter Eduardo', situacao: 'previsto' })), '2026-12');
  assert.equal(ultimo(a => lanc(a, { data: '2027-06-10', tipo: 'transferência', valor: 100, conta: 'Inter Eduardo', destino: 'VR Eduardo', situacao: 'previsto' })), '2026-12');
  assert.equal(ultimo(a => lanc(a, { data: '2027-06-10', valor: -100, conta: 'Nubank Eduardo' })), '2026-12');
  assert.equal(ultimo(a => plan(a, { data: '2027-06-10' })), '2026-12');
  // Gasto no VR, porque o saldo do gráfico é sem ele, e data digitada errada.
  assert.equal(ultimo(a => lanc(a, { data: '2027-06-10', valor: 100, conta: 'VR Eduardo', situacao: 'previsto' })), '2026-12');
  assert.equal(ultimo(a => lanc(a, { data: '2206-06-10', valor: 100, conta: 'Inter Eduardo', situacao: 'previsto' })), '2026-12');
  // O que estica: gasto com data futura, planejado ligado e a fatura da compra.
  assert.equal(ultimo(a => lanc(a, { data: '2027-06-10', valor: 100, conta: 'Inter Eduardo', situacao: 'previsto' })), '2027-06');
  assert.equal(ultimo(a => plan(a, { data: '2027-06-10', ligado: 'sim' })), '2027-06');
  assert.equal(ultimo(a => plan(a, { data: '2027-06-30', ligado: 'sim', conta: 'Nubank Eduardo', parcelas: 3 })), '2027-10');
  assert.equal(ultimo(a => lanc(a, { data: '2026-12-30', valor: 100, conta: 'Nubank Eduardo' })), '2027-02');
  // Na visão de cada um, só o que é da pessoa ou sai da conta dela.
  const dele = a => lanc(a, { data: '2027-06-10', valor: 100, conta: 'Inter Eduardo', deQuem: 'Eduardo', situacao: 'previsto' });
  assert.deepEqual([ultimo(dele, 'Eduardo'), ultimo(dele, 'Geovana')], ['2027-06', '2026-12']);
});

const RESERVA_E = { nome: 'Reserva E', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 700, dataSaldo: '2026-12-01', ativa: 'sim' };
const RESERVA_G = { nome: 'Reserva G', tipo: 'Reserva', dono: 'Geovana', saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' };

test('reserva: fora dos saldos, e a transferência para ela aparece como guardada', () => {
  const abas = abasBase('2026-12-01');
  abas.contas.push(Object.assign({}, RESERVA_E));
  lanc(abas, { data: '2026-12-03', tipo: 'transferência', nome: 'Guardei', valor: 800, conta: 'Inter Eduardo', destino: 'Reserva E' });
  const c = ctx(abas, '2026-12-10');
  assert.equal(c.problemas.length, 0);
  assert.equal(c.contas['Reserva E'].ehReserva, true);
  assert.equal(reais(R.saldoDaConta(c, 'Reserva E', '2026-12-10')), 1500);
  assert.equal(reais(R.saldoDaConta(c, 'Inter Eduardo', '2026-12-10')), 4200);
  const lt = R.linhaDoTempo(c, null);
  // Os 700 de partida da reserva não entram em lugar nenhum.
  assert.equal(reais(lt.hoje), 7200);
  assert.deepEqual([lt.meses[0].inicio, lt.meses[0].entra, lt.meses[0].sai, lt.meses[0].guarda, lt.meses[0].saldo].map(reais), [8000, 0, 0, 800, 7200]);
  assert.equal(R.divida(c).total, 0);
  confereCascata(c);
  // Voltou dinheiro da reserva para a conta: é entrada.
  lanc(abas, { data: '2026-12-08', tipo: 'transferência', nome: 'Resgate', valor: 300, conta: 'Reserva E', destino: 'Inter Eduardo' });
  const c2 = ctx(abas, '2026-12-10'), dez = R.linhaDoTempo(c2, 'Eduardo').meses[0];
  assert.deepEqual([dez.entra, dez.sai, dez.guarda, dez.saldo].map(reais), [300, 0, 800, 4500]);
  confereCascata(c2);
});

test('quanto cada um guarda: a porcentagem das receitas, menos o que já foi para a reserva', () => {
  const abas = abasBase('2026-12-01');
  abas.config.guardaE = 20; abas.config.guardaG = 10;
  abas.contas.push(Object.assign({}, RESERVA_E), Object.assign({}, RESERVA_G));
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-05', valor: 5000 });
  rec(abas, { nome: 'Salário G', tipo: 'receita', categoria: 'Salário', conta: 'Nubank Geovana', deQuem: 'Geovana', inicio: '2026-12-05', valor: 4000 });
  rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', inicio: '2026-12-02', valor: 900 });
  plan(abas, { nome: 'Sofá', valor: 100, data: '2027-01-20', ligado: 'sim', deQuem: 'Eduardo' });
  const falta = (c, m) => ['Eduardo', 'Geovana', null].map(p => reais(R.faltaGuardar(c, m, p)));
  let c = ctx(abas, '2026-12-10');
  // O VR não conta.
  assert.deepEqual(falta(c, '2026-12'), [1000, 400, 1400]);
  assert.deepEqual(falta(c, '2027-01'), [1000, 400, 1400]);
  assert.deepEqual(R.linhaDoTempo(c, null).meses.map(x => [reais(x.guarda), reais(x.saldo)]), [[1400, 15600], [1400, 23100]]);
  confereCascata(c);
  // Já guardou 600 e tem 100 lançados para o fim do mês: faltam 300.
  lanc(abas, { data: '2026-12-06', tipo: 'transferência', valor: 600, conta: 'Inter Eduardo', destino: 'Reserva E' });
  lanc(abas, { data: '2026-12-28', tipo: 'transferência', valor: 100, conta: 'Inter Eduardo', destino: 'Reserva E', situacao: 'previsto' });
  c = ctx(abas, '2026-12-10');
  assert.deepEqual(falta(c, '2026-12'), [300, 400, 700]);
  // O total guardado no mês continua o mesmo, e janeiro não muda.
  assert.deepEqual(R.linhaDoTempo(c, null).meses.map(x => reais(x.guarda)), [1400, 1400]);
  confereCascata(c);
  // Guardou a mais: não falta nada, e o que passou não vira crédito no mês seguinte.
  lanc(abas, { data: '2026-12-07', tipo: 'transferência', valor: 2000, conta: 'Inter Eduardo', destino: 'Reserva E' });
  c = ctx(abas, '2026-12-10');
  assert.deepEqual([falta(c, '2026-12'), falta(c, '2027-01')], [[0, 400, 400], [1000, 400, 1400]]);
  // Transferência de uma reserva para outra não é dinheiro guardado de novo.
  abas.contas.push(Object.assign({}, RESERVA_E, { nome: 'Investimentos E' }));
  lanc(abas, { data: '2027-01-02', tipo: 'transferência', valor: 500, conta: 'Reserva E', destino: 'Investimentos E', situacao: 'previsto' });
  c = ctx(abas, '2026-12-10');
  assert.deepEqual(falta(c, '2027-01'), [1000, 400, 1400]);
  confereCascata(c);
  // Num mês que passou vale só o que aconteceu: nada é tirado.
  c = ctx(abas, '2027-01-10');
  const dez = R.linhaDoTempo(c, 'Geovana').meses[0];
  assert.deepEqual([dez.passado, dez.guarda, dez.saldo], [true, 0, 300000]);
  confereCascata(c);
});

test('quanto cada um guarda: 20 quando a planilha ainda não tem a linha, 0 desliga, valor estranho vale 0', () => {
  const cfg = (valorE, valorG) => {
    const linhas = [];
    if (valorE !== undefined) linhas.push({ chave: 'quanto o Eduardo guarda (% das receitas)', valor: valorE });
    if (valorG !== undefined) linhas.push({ chave: 'Quanto a Geovana guarda (% das receitas)', valor: valorG });
    const abas = abasBase('2026-12-01');
    abas.config = R.configDasLinhas(linhas);
    return ctx(abas, '2026-12-10').config.guarda;
  };
  assert.deepEqual(cfg(), { Eduardo: 20, Geovana: 20 });
  assert.deepEqual(cfg('', ''), { Eduardo: 20, Geovana: 20 });
  assert.deepEqual(cfg(0, 12.5), { Eduardo: 0, Geovana: 12.5 });
  assert.deepEqual(cfg('15', '7,5'), { Eduardo: 15, Geovana: 7.5 });
  assert.deepEqual(cfg('bastante', 150), { Eduardo: 0, Geovana: 0 });
});

test('mês a mês com dados sorteados: entra, sai e guarda fecham com o saldo em toda visão', () => {
  // Sorteio repetível, para a falha poder ser refeita.
  let semente = 20261223;
  const sorte = n => { semente = (semente * 1103515245 + 12345) % 2147483648; return Math.floor(semente / 2147483648 * n); };
  const um = lista => lista[sorte(lista.length)];
  const dia = () => R.somaDias('2026-10-01', sorte(260));
  for (let rodada = 0; rodada < 120; rodada++) {
    const abas = abasBase(um(['2026-10-01', '2026-11-01', '2026-12-01', '2026-12-08']), um([0, 0, 350.55, -120]));
    abas.config.guardaE = um([0, 20, 33.3]); abas.config.guardaG = um([0, 20, 12.5]);
    abas.contas.push(Object.assign({}, RESERVA_E), Object.assign({}, RESERVA_G),
      { nome: 'Carteira', tipo: 'conta corrente', dono: um(R.PESSOAS), saldoInicial: sorte(50000) / 100, dataSaldo: um(['2026-11-15', '2026-12-05', '2026-12-28', '2027-02-10']), ativa: um(['sim', 'sim', 'não']) });
    const contas = ['Inter Eduardo', 'Nubank Geovana', 'Carteira', 'VR Eduardo'], cartoes = ['Nubank Eduardo', 'C6 Geovana'];
    const valor = () => (sorte(90000) + 1) / 100, quem = () => um(['Casal', 'Eduardo', 'Geovana']);
    for (let k = 0; k < 14; k++) {
      const data = dia(), situacao = data > '2026-12-10' ? um(['previsto', 'efetivado']) : um(['efetivado', 'efetivado', 'previsto']);
      const tipo = sorte(10);
      if (tipo < 4) lanc(abas, { data, valor: valor() * um([1, 1, 1, -1]), conta: um(contas), deQuem: quem(), situacao });
      else if (tipo < 6) parcelada(abas, { data, valor: valor(), n: 1 + sorte(6), conta: um(cartoes), deQuem: quem() });
      else if (tipo < 7) lanc(abas, { data, tipo: 'receita', categoria: 'Salário', valor: valor(), conta: um(contas), deQuem: quem(), situacao });
      else if (tipo < 8) lanc(abas, { data, tipo: 'transferência', valor: valor(), conta: 'Inter Eduardo', destino: um(['Reserva E', 'VR Eduardo']), situacao });
      else if (tipo < 9) lanc(abas, { data, tipo: 'acerto', valor: valor(), conta: 'Nubank Geovana', destino: 'Inter Eduardo', situacao });
      else lanc(abas, { data, tipo: 'transferência', valor: valor(), conta: um(['Nubank Geovana', 'Reserva G']), destino: 'Nubank Geovana', situacao });
    }
    rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-10-05', valor: valor() * 5 });
    rec(abas, { nome: 'Aluguel', conta: um(contas.slice(0, 2)), inicio: '2026-11-10', valor: valor(), deQuem: quem() });
    rec(abas, { nome: 'Streaming', conta: 'C6 Geovana', inicio: '2026-10-08', valor: valor() });
    orc(abas, { categoria: 'Compras', dono: quem(), limite: valor() });
    plan(abas, { nome: 'Sofá', valor: valor(), data: '2027-02-20', conta: um(['Nubank Eduardo', 'Inter Eduardo']), ligado: 'sim', deQuem: quem() });
    const c = ctx(abas, '2026-12-10');
    try { confereCascata(c, 3); } catch (e) { e.message = 'rodada ' + rodada + ': ' + e.message; throw e; }
  }
});

test('mês a mês: rápido com 5 anos pela frente e centenas de lançamentos', () => {
  const abas = abasBase('2026-11-01');
  abas.config.guardaE = 20; abas.config.guardaG = 20;
  for (let k = 0; k < 900; k++) lanc(abas, { data: R.somaDias('2026-11-01', k % 40), valor: 10 + k / 100, conta: k % 2 ? 'Inter Eduardo' : 'Nubank Eduardo' });
  for (let k = 0; k < 15; k++) rec(abas, { nome: 'Conta ' + k, conta: k % 2 ? 'Inter Eduardo' : 'C6 Geovana', inicio: '2026-11-05', valor: 50 + k });
  parcelada(abas, { data: '2026-12-01', valor: 4800, n: 48, conta: 'Nubank Eduardo' });
  const c = ctx(abas, '2026-12-10'), t0 = process.hrtime.bigint();
  const lt = R.linhaDoTempo(c, null);
  R.linhaDoTempo(c, 'Eduardo');
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(lt.meses.length, 50);
  console.log('mês a mês de 50 meses, duas visões: ' + ms.toFixed(0) + ' ms');
  assert.ok(ms < 3000, ms + ' ms');
});

/* ------------------- a compra parcelada conta inteira em quem deve a quem */

test('parcelada inteira: editar, apagar parcela e estornar mudam a dívida na hora', () => {
  const abas = abasBase('2026-12-01');
  const ps = parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  const total = () => reais(R.divida(ctx(abas, '2026-12-10')).total);
  assert.equal(total(), 450);
  // Uma parcela que ainda vai chegar, com a divisão corrigida só nela.
  Object.assign(ps[2], { parteE: 200, parteG: 100 });
  assert.equal(total(), 400);
  Object.assign(ps[2], { parteE: 150, parteG: 150 });
  // Sem a primeira parcela, a compra continua no dia em que foi feita.
  abas.lancamentos.splice(abas.lancamentos.indexOf(ps[0]), 1);
  assert.equal(total(), 300);
  assert.equal(R.divida(ctx(abas, '2026-12-10')).itens[0].item.data, '2026-12-08');
  assert.equal(reais(R.divida(ctx(abas, '2026-12-07')).total), 0);
  // O estorno da compra inteira zera, mesmo com parcelas por vir.
  lanc(abas, { data: '2026-12-09', nome: 'Cadeira', valor: -600, conta: 'Nubank Eduardo', obs: 'estorno' });
  assert.equal(total(), 0);
  // No cartão da Geovana, quem passa a dever é o Eduardo; a que é só de um não conta.
  parcelada(abas, { data: '2026-12-10', nome: 'Mesa', valor: 1200, n: 12, conta: 'C6 Geovana' });
  parcelada(abas, { data: '2026-12-10', nome: 'Tênis', valor: 600, n: 6, conta: 'Nubank Eduardo', deQuem: 'Eduardo' });
  assert.equal(total(), -600);
});

test('parcelada inteira: a previsão não devolve o que já foi compensado com outra compra', () => {
  const abas = abasBase('2026-12-01');
  parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  const meses = q => R.linhaDoTempo(ctx(abas, '2026-12-10'), q).meses.slice(0, 4).map(x => reais(x.saldo));
  assert.deepEqual(meses('Geovana'), [2850, 2700, 2550, 2550]);
  // A Geovana paga 900 de mercado para os dois: ninguém deve nada, e nada fica por acertar.
  lanc(abas, { data: '2026-12-09', nome: 'Mercado', categoria: 'Alimentação', valor: 900, conta: 'Nubank Geovana' });
  assert.equal(R.divida(ctx(abas, '2026-12-10')).total, 0);
  assert.deepEqual(meses('Geovana'), [2100, 2100, 2100, 2100]);
  assert.deepEqual(meses('Eduardo'), [5000, 4700, 4400, 4100]);
  // Compensou só uma parte: o que resta entra com as últimas parcelas.
  abas.lancamentos[abas.lancamentos.length - 1] = lanc(abasBase('2026-12-01'), { data: '2026-12-09', nome: 'Mercado', valor: 500, conta: 'Nubank Geovana' });
  assert.equal(reais(R.divida(ctx(abas, '2026-12-10')).total), 200);
  assert.deepEqual(meses('Geovana'), [2500, 2450, 2300, 2300]);
  // Quem deve é o dono do cartão: ele acerta agora, e não volta nada com as parcelas.
  lanc(abas, { data: '2026-12-10', nome: 'Hotel', valor: 1000, conta: 'Nubank Geovana' });
  assert.equal(reais(R.divida(ctx(abas, '2026-12-10')).total), -300);
  assert.deepEqual(meses('Geovana'), [1800, 1800, 1800, 1800]);
  [null, 'Eduardo', 'Geovana'].forEach(() => confereCascata(ctx(abas, '2026-12-10')));
});

test('parcelada inteira: com data futura só conta no dia da compra', () => {
  const abas = abasBase('2026-12-01');
  parcelada(abas, { data: '2026-12-20', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  const c = ctx(abas, '2026-12-10');
  assert.equal(R.divida(c).total, 0);
  assert.deepEqual(R.linhaDoTempo(c, 'Geovana').meses.slice(0, 4).map(x => reais(x.saldo)), [2850, 2700, 2550, 2550]);
  assert.equal(reais(R.divida(ctx(abas, '2026-12-20')).total), 450);
});

test('parcelada inteira: em casos sorteados, as duas visões somam a do casal e a cascata fecha', () => {
  let semente = 7;
  const sorte = n => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
  for (let k = 0; k < 120; k++) {
    const abas = abasBase('2026-12-01', sorte(3) ? sorte(800) - 400 : 0);
    const dia = () => '20' + (sorte(4) ? '26-12-' : '26-11-') + String(1 + sorte(28)).padStart(2, '0');
    for (let j = 0; j < 1 + sorte(5); j++) parcelada(abas, { data: dia(), valor: 50 + sorte(300000) / 100, n: 2 + sorte(11), conta: sorte(2) ? 'Nubank Eduardo' : 'C6 Geovana', deQuem: ['Casal', 'Casal', 'Casal', 'Eduardo', 'Geovana'][sorte(5)] });
    for (let j = 0; j < sorte(6); j++) lanc(abas, { data: dia(), valor: 10 + sorte(90000) / 100, conta: sorte(2) ? 'Inter Eduardo' : 'Nubank Geovana' });
    if (sorte(2)) lanc(abas, { data: '2026-12-09', tipo: 'acerto', valor: 5 + sorte(60000) / 100, conta: 'Nubank Geovana', destino: 'Inter Eduardo', nome: 'Acerto (Pix)' });
    const c = ctx(abas, '2026-12-15'), d = R.divida(c);
    assert.equal(d.itens.reduce((s, i) => s + i.delta, d.inicial), d.total);
    assert.equal(R.dividaAcertadaAte(c, '2030-12-31'), d.total);
    // O acertado anda de zero até o que se deve hoje, sem passar nem voltar.
    let antes = 0;
    ['2026-12-31', '2027-02-28', '2027-06-30', '2028-12-31'].forEach(ate => {
      const v = Math.sign(d.total) * R.dividaAcertadaAte(c, ate);
      assert.ok(v >= antes && v <= Math.abs(d.total), ate);
      antes = v;
    });
    confereCascata(c);
    const e = R.linhaDoTempo(c, 'Eduardo').meses, g = R.linhaDoTempo(c, 'Geovana').meses;
    R.linhaDoTempo(c, null).meses.forEach((x, i) => { if (e[i] && g[i]) assert.equal(e[i].saldo + g[i].saldo, x.saldo, x.mes); });
  }
});

/* ---------------------------------- pacote 12: Mercado previsto pela média */

function comMercado(ponto) {
  const abas = abasBase(ponto);
  abas.categorias.push({ nome: 'Mercado', tipo: 'despesa', ativa: 'sim' });
  return abas;
}
const compra = (abas, data, valor, conta = 'Inter Eduardo', deQuem = 'Casal') => lanc(abas, { data, valor, conta, deQuem, nome: 'Supermercado', categoria: 'Mercado' });
const previsto = (c, mes, pessoa = null) => R.previsaoPelaMedia(c, 'Mercado', mes, pessoa);

test('previsão pela média: só os meses completos, e cada compra do mês desconta', () => {
  const abas = comMercado('2026-10-01');
  compra(abas, '2026-10-08', 900); compra(abas, '2026-11-05', 700); compra(abas, '2026-11-20', 400);
  compra(abas, '2026-12-03', 300);
  const c = ctx(abas, '2026-12-10');
  // Média de 900 e 1100. Dezembro está em andamento e não entra nela.
  assert.deepEqual(previsto(c, '2026-12').meses.map(m => [m.mes, reais(m.total)]), [['2026-10', 900], ['2026-11', 1100]]);
  assert.deepEqual([reais(previsto(c, '2026-12').media), reais(previsto(c, '2026-12').falta), reais(previsto(c, '2027-01').falta)], [1000, 700, 1000]);
  const dez = R.resumoDoMes(c, '2026-12', 'casal'), merc = dez.categorias.find(x => x.nome === 'Mercado');
  assert.deepEqual([reais(merc.efetivado), reais(merc.previsto), reais(merc.total), reais(dez.gastos.total)], [300, 700, 1000, 1000]);
  assert.equal(reais(R.resumoDoMes(c, '2027-01', 'casal').gastos.previsto), 1000);
  // Mês que passou mostra só o que foi gasto.
  assert.equal(previsto(c, '2026-11'), null);
  assert.equal(reais(R.resumoDoMes(c, '2026-11', 'casal').gastos.total), 1100);
  // Virou o mês: dezembro entra na média sozinho.
  assert.equal(reais(previsto(ctx(abas, '2027-01-01'), '2027-01').media), 766.67);
});

test('previsão pela média: passou da média, compra já prevista e estorno', () => {
  const abas = comMercado('2026-11-01');
  compra(abas, '2026-11-05', 1100); compra(abas, '2026-11-06', -100);
  rec(abas, { nome: 'Feira', categoria: 'Mercado', conta: 'Inter Eduardo', inicio: '2026-12-20', valor: 200 });
  compra(abas, '2026-12-02', 500);
  const c = ctx(abas, '2026-12-10');
  // A feira é uma recorrência: já tem a previsão dela, e soma por cima da média.
  assert.deepEqual([reais(previsto(c, '2026-12').media), reais(previsto(c, '2026-12').falta), reais(previsto(c, '2027-01').falta)], [1000, 500, 1000]);
  assert.equal(reais(R.resumoDoMes(c, '2027-01', 'casal').gastos.total), 1200);
  compra(abas, '2026-12-09', 650);
  const p = previsto(ctx(abas, '2026-12-10'), '2026-12');
  assert.deepEqual([p.falta, p.doSaldo, reais(p.passou)], [0, 0, 150]);
});

test('previsão pela média: até 12 meses, a partir do primeiro com gasto', () => {
  const abas = comMercado('2026-01-01');
  for (let k = 0; k < 14; k++) compra(abas, R.somaMesesAoMes('2026-04', k) + '-10', 100 * (k + 1));
  // Janeiro a março, sem Mercado, não puxam a média para baixo.
  assert.deepEqual([previsto(ctx(abas, '2026-06-15'), '2026-06').meses.length, reais(previsto(ctx(abas, '2026-06-15'), '2026-06').media)], [2, 150]);
  const p = previsto(ctx(abas, '2027-06-15'), '2027-06');
  assert.deepEqual([p.meses.length, p.meses[0].mes, p.meses[11].mes, reais(p.media)], [12, '2026-06', '2027-05', 850]);
  // Um mês sem Mercado no meio conta como zero.
  const falha = comMercado('2026-09-01');
  compra(falha, '2026-09-10', 300); compra(falha, '2026-11-10', 300);
  assert.equal(reais(previsto(ctx(falha, '2026-12-10'), '2026-12').media), 200);
});

test('previsão pela média: sem mês completo, sem a categoria ou com ela arquivada, nada muda', () => {
  const novo = comMercado('2026-12-01');
  compra(novo, '2026-12-05', 300);
  assert.equal(previsto(ctx(novo, '2026-12-10'), '2027-01'), null);
  assert.equal(R.saidaPelaMedia(ctx(novo, '2026-12-10'), '2027-01', null), 0);
  // O mês do ponto de partida só conta quando começa no dia 1.
  const meio = comMercado('2026-11-15');
  compra(meio, '2026-11-20', 300);
  assert.equal(previsto(ctx(meio, '2026-12-10'), '2026-12'), null);
  assert.equal(previsto(ctx(abasBase('2026-11-01'), '2026-12-10'), '2026-12'), null);
  const guardada = comMercado('2026-11-01');
  compra(guardada, '2026-11-20', 300);
  guardada.categorias[guardada.categorias.length - 1].ativa = 'não';
  assert.equal(previsto(ctx(guardada, '2026-12-10'), '2026-12'), null);
  const outra = abasBase('2026-11-01');
  lanc(outra, { data: '2026-11-20', valor: 300, conta: 'Inter Eduardo', categoria: 'Lazer' });
  assert.equal(R.previsaoPelaMedia(ctx(outra, '2026-12-10'), 'Lazer', '2026-12', null), null);
});

test('previsão pela média: do saldo sai só a parte que não costuma ser paga com VR', () => {
  const abas = comMercado('2026-11-01');
  compra(abas, '2026-11-05', 800, 'VR Geovana'); compra(abas, '2026-11-12', 150, 'Inter Eduardo'); compra(abas, '2026-11-20', 50, 'C6 Geovana');
  compra(abas, '2026-12-05', 400, 'VR Geovana');
  const c = ctx(abas, '2026-12-10');
  assert.deepEqual([reais(previsto(c, '2026-12').falta), reais(previsto(c, '2026-12').doSaldo), reais(previsto(c, '2027-01').doSaldo)], [600, 120, 200]);
  // Nos gastos do mês, o Mercado aparece inteiro.
  assert.equal(reais(R.resumoDoMes(c, '2027-01', 'casal').gastos.total), 1000);
  const contas = m => R.saldoNoFimDoMes(c, 'Inter Eduardo', m) + R.saldoNoFimDoMes(c, 'Nubank Geovana', m);
  assert.equal(R.saldoPrevisto(c, '2026-12', null), contas('2026-12') - 12000);
  assert.equal(R.saldoPrevisto(c, '2027-01', null), contas('2027-01') - 32000);
  // Cada um: o Eduardo paga a metade dele do que o VR dela cobre, e ela recebe essa metade.
  assert.deepEqual(['Eduardo', 'Geovana'].map(q => reais(previsto(c, '2027-01', q).falta)), [500, 500]);
  assert.deepEqual(['Eduardo', 'Geovana'].map(q => reais(previsto(c, '2027-01', q).doSaldo)), [500, -300]);
  confereCascata(c);
  // Tudo no VR: o saldo não muda.
  const so = comMercado('2026-11-01');
  compra(so, '2026-11-05', 800, 'VR Geovana');
  assert.equal(R.saidaPelaMedia(ctx(so, '2026-12-10'), '2027-01', null), 0);
});

test('previsão pela média: com orçamento ligado, o que falta não sai duas vezes do saldo', () => {
  const abas = comMercado('2026-11-01');
  compra(abas, '2026-11-05', 1000);
  orc(abas, { categoria: 'Mercado', dono: 'Casal', limite: 1500 });
  orc(abas, { categoria: 'Lazer', dono: 'Casal', limite: 200 });
  const c = ctx(abas, '2026-12-10');
  assert.deepEqual([reais(R.saidaDosOrcamentos(c, '2026-12', null)), reais(R.saidaPelaMedia(c, '2026-12', null))], [200, 1000]);
  assert.equal(reais(R.orcamentosDoMes(c, '2026-12').find(s => s.categoria === 'Mercado').total), 0);
  // Sem média ainda, vale o orçamento, como nas outras categorias.
  const novo = comMercado('2026-12-01');
  orc(novo, { categoria: 'Mercado', dono: 'Casal', limite: 1500 });
  assert.equal(reais(R.saidaDosOrcamentos(ctx(novo, '2026-12-10'), '2026-12', null)), 1500);
});

test('previsão pela média: em casos sorteados, as duas visões somam a do casal e a cascata fecha', () => {
  let semente = 11;
  const sorte = n => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
  const contas = ['Inter Eduardo', 'Nubank Geovana', 'VR Eduardo', 'VR Geovana', 'Nubank Eduardo', 'C6 Geovana'];
  for (let k = 0; k < 150; k++) {
    const abas = comMercado(R.somaMesesAoMes('2026-12', -sorte(16)) + '-01');
    for (let j = 0; j < 2 + sorte(25); j++) {
      const valor = (sorte(9) ? 1 : -1) * (5 + sorte(60000) / 100), data = R.somaMesesAoMes('2026-12', -sorte(5)) + '-' + String(1 + sorte(28)).padStart(2, '0');
      if (data >= abas.config.ponto) compra(abas, data, valor, contas[sorte(6)], ['Casal', 'Casal', 'Eduardo', 'Geovana'][sorte(4)]);
    }
    if (sorte(2)) rec(abas, { nome: 'Feira', categoria: 'Mercado', conta: contas[sorte(6)], inicio: '2026-12-20', valor: 20 + sorte(200) });
    lanc(abas, { data: '2027-05-10', valor: 100, conta: 'Inter Eduardo', situacao: 'previsto' });
    const c = ctx(abas, '2026-12-15');
    ['2026-12', '2027-01', '2027-04'].forEach(mes => {
      const p = previsto(c, mes);
      if (!p) return;
      assert.ok(p.falta >= 0 && p.doSaldo >= 0 && p.doSaldo <= p.falta && (!p.falta || !p.passou), JSON.stringify(p));
      const e = previsto(c, mes, 'Eduardo'), g = previsto(c, mes, 'Geovana');
      assert.deepEqual([e.falta + g.falta, e.doSaldo + g.doSaldo], [p.falta, p.doSaldo]);
      const total = v => (R.resumoDoMes(c, mes, v).categorias.find(x => x.nome === 'Mercado') || { total: 0 }).total;
      assert.equal(total('casal'), Math.max(p.media, p.lancado));
      assert.equal(total('Eduardo') + total('Geovana'), total('casal'));
    });
    confereCascata(c);
    const e = R.linhaDoTempo(c, 'Eduardo').meses, g = R.linhaDoTempo(c, 'Geovana').meses;
    R.linhaDoTempo(c, null).meses.forEach((x, i) => assert.equal(e[i].saldo + g[i].saldo, x.saldo, x.mes));
  }
});

/* ------------------- pacote 17: mais médias, o mês que não vem e o mês aberto */

// Mercado, Alimentação, Transporte e Farmácia.
function comMedias(ponto) {
  const abas = comMercado(ponto);
  abas.categorias.push({ nome: 'Farmácia', tipo: 'despesa', ativa: 'sim' });
  return abas;
}
const gasto = (abas, categoria, nome, data, valor, conta = 'Inter Eduardo', deQuem = 'Casal') => lanc(abas, { data, valor, conta, deQuem, nome, categoria });

test('previsão pela média: Transporte sem o seguro e sem as recorrências, e o resto pela categoria', () => {
  const abas = comMedias('2026-11-01');
  gasto(abas, 'Alimentação', 'iFood', '2026-11-10', 400); gasto(abas, 'Farmácia', 'Remédio', '2026-11-11', 90);
  gasto(abas, 'Transporte', 'Combustível', '2026-11-06', 340); gasto(abas, 'Transporte', 'Uber', '2026-11-18', 60); gasto(abas, 'Transporte', 'Seguradora de veículos, guincho', '2026-11-19', 40);
  gasto(abas, 'Transporte', 'SEGURO do carro', '2026-11-20', 258); gasto(abas, 'Transporte', 'Devolução do seguro', '2026-11-21', -776);
  const fin = rec(abas, { nome: 'Financiamento', categoria: 'Transporte', conta: 'Inter Eduardo', inicio: '2026-11-25', valor: 200 });
  const pago = (data, valor) => lanc(abas, { data, valor, conta: 'Inter Eduardo', nome: 'Financiamento', categoria: 'Transporte', recorrencia: fin.codigo });
  pago('2026-11-25', 200); gasto(abas, 'Lazer', 'Uber', '2026-11-21', 500);
  gasto(abas, 'Transporte', 'Uber', '2026-12-06', 130); gasto(abas, 'Transporte', 'Seguro do carro', '2027-01-08', 258);
  const c = ctx(abas, '2026-12-10'), de = mes => R.previsaoPelaMedia(c, 'Transporte', mes, null);
  assert.deepEqual(R.gastosPelaMedia(c, '2027-01', null).map(p => [p.nome, p.fora, reais(p.media)]),
    [['Alimentação', [], 400], ['Transporte', ['seguro', 'recorrências'], 440], ['Farmácia', [], 90]]);
  assert.deepEqual([reais(de('2026-12').falta), reais(de('2026-12').ja), reais(de('2027-01').falta)], [310, 130, 440]);
  // No total da categoria entram também o seguro e a recorrência, no mês deles.
  const cat = mes => R.resumoDoMes(c, mes, 'casal').categorias.find(x => x.nome === 'Transporte');
  assert.deepEqual([reais(cat('2026-12').efetivado), reais(cat('2026-12').previsto), reais(cat('2027-01').total)], [130, 510, 898]);
  assert.equal(R.previsaoPelaMedia(c, 'Lazer', '2027-01', null), null);
  assert.equal(reais(R.saidaPelaMedia(c, '2027-01', null)), 930);
  confereCascata(c);
});

test('previsão pela média: com orçamento em Transporte, quem conta no saldo é a média', () => {
  const abas = comMedias('2026-11-01');
  gasto(abas, 'Transporte', 'Combustível', '2026-11-06', 300);
  orc(abas, { categoria: 'Transporte', dono: 'Casal', limite: 500 });
  const c = ctx(abas, '2026-12-10');
  assert.deepEqual([reais(R.saidaDosOrcamentos(c, '2027-01', null)), reais(R.saidaPelaMedia(c, '2027-01', null))], [0, 300]);
});

/* ------------------------- pacote 18: as listas da média nas configurações */

function comCachorro(config) {
  const abas = comMedias('2026-11-01');
  abas.categorias.push({ nome: 'Cachorro', tipo: 'despesa', ativa: 'sim' });
  gasto(abas, 'Cachorro', 'Banho', '2026-11-11', 80); gasto(abas, 'Cachorro', 'Ração', '2026-11-20', 220);
  gasto(abas, 'Mercado', 'Supermercado', '2026-11-05', 1000);
  gasto(abas, 'Cachorro', 'Ração', '2027-01-10', 120);
  return ctx(Object.assign(abas, { config: Object.assign({}, abas.config, config) }), '2026-12-10');
}
const previstas = c => R.gastosPelaMedia(c, '2027-01', null).map(p => [p.nome, reais(p.falta)]);

test('previsão pela média: quais categorias entram vem das configurações', () => {
  assert.deepEqual(previstas(comCachorro({})), [['Mercado', 1000]]);
  assert.deepEqual(previstas(comCachorro({ pelaMedia: '' })), [['Mercado', 1000]]);
  // Ligada, a categoria entra no mês e no saldo, menos o que já está lançado.
  const c = comCachorro({ pelaMedia: 'Mercado;Cachorro ; Mercado;' });
  assert.deepEqual(c.config.pelaMedia, ['Mercado', 'Cachorro']);
  assert.deepEqual(previstas(c), [['Mercado', 1000], ['Cachorro', 180]]);
  assert.equal(reais(R.resumoDoMes(c, '2027-01', 'casal').categorias.find(x => x.nome === 'Cachorro').total), 300);
  assert.equal(reais(R.saidaPelaMedia(c, '2027-01', null) - R.saidaPelaMedia(comCachorro({}), '2027-01', null)), 180);
  confereCascata(c);
  // Nenhuma ligada, e um nome que não existe mais.
  ['nenhuma', 'Nenhum', 'Gato'].forEach(v => assert.deepEqual(previstas(comCachorro({ pelaMedia: v })), []));
});

test('previsão pela média: ligar, desligar e trocar o nome mexem só na categoria', () => {
  const troca = (v, nome, novo) => R.trocarPelaMedia(comCachorro({ pelaMedia: v }), nome, novo);
  assert.equal(troca('', 'Cachorro', 'Cachorro'), 'Mercado; Alimentação; Transporte; Farmácia; Cachorro');
  assert.equal(troca('Mercado; Cachorro', 'Cachorro', 'Cachorro'), 'Mercado; Cachorro');
  assert.equal(troca('Mercado; Cachorro', 'Mercado', ''), 'Cachorro');
  assert.equal(troca('Mercado', 'Mercado', ''), 'nenhuma');
  assert.equal(troca('nenhuma', 'Mercado', 'Mercado'), 'Mercado');
  assert.equal(troca('Mercado; Cachorro; Farmácia', 'Cachorro', 'Bicho'), 'Mercado; Bicho; Farmácia');
});

test('previsão pela média: os nomes que ficam fora vêm das configurações', () => {
  const com = foraDaMedia => {
    const abas = comMedias('2026-11-01');
    gasto(abas, 'Transporte', 'Combustível', '2026-11-06', 300); gasto(abas, 'Transporte', 'Seguro da moto', '2026-11-08', 160);
    gasto(abas, 'Transporte', 'SEGURO DO FUSCA', '2026-11-20', 250); gasto(abas, 'Transporte', 'Seguro do Fusca', '2027-01-20', 250);
    return ctx(Object.assign(abas, { config: Object.assign({}, abas.config, foraDaMedia === undefined ? {} : { foraDaMedia }) }), '2026-12-10');
  };
  const ve = c => { const p = R.previsaoPelaMedia(c, 'Transporte', '2027-01', null); return [reais(p.media), reais(p.falta), p.fora]; };
  assert.deepEqual(ve(com()), [300, 300, ['seguro']]);
  // Só o do Fusca: o da moto passa a contar, e a parcela de janeiro soma por cima da média.
  const c = com('seguro do fusca');
  assert.deepEqual(ve(c), [460, 460, ['seguro do fusca']]);
  assert.equal(reais(R.resumoDoMes(c, '2027-01', 'casal').categorias.find(x => x.nome === 'Transporte').total), 710);
  assert.deepEqual(ve(com('nenhum')), [710, 460, []]);
  confereCascata(c);
});

test('valor que varia: o mês em zero não entra na média', () => {
  const abas = abasBase('2026-11-01');
  const r = rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-11-05', valor: 5000, valorE: 'estimado' });
  const veio = (data, valor) => lanc(abas, { data, tipo: 'receita', valor, conta: 'Inter Eduardo', categoria: 'Salário', nome: 'Salário', deQuem: 'Eduardo', recorrencia: r.codigo });
  veio('2026-11-05', 5200); veio('2026-12-05', 5000); veio('2027-01-05', 0);
  const c = ctx(abas, '2027-01-10');
  assert.equal(reais(R.valorEstimado(c, c.recs[0])), 5100);
  // Janeiro continua com o zero dele: não volta como previsto nem repete.
  assert.equal(R.ocorrenciasVirtuais(c, '2027-01-01', '2027-01-31').length, 0);
  assert.equal(reais(R.entraESai(c, '2027-01', null).entra), 0);
  assert.equal(reais(R.entraESai(c, '2027-02', null).entra), 5100);
  // Só zeros: vale o valor da regra.
  const so = abasBase('2026-12-01');
  const z = rec(so, { nome: 'Luz', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-05', valor: 130, valorE: 'estimado' });
  lanc(so, { data: '2026-12-05', valor: 0, conta: 'Inter Eduardo', categoria: 'Moradia', nome: 'Luz', recorrencia: z.codigo });
  const cz = ctx(so, '2026-12-10');
  assert.equal(reais(R.valorEstimado(cz, cz.recs[0])), 130);
});

// As partes somadas dão o que entra, o que sai e o que é guardado, e o mês fecha.
function confereMesAberto(c, ate) {
  let quantos = 0;
  [null, 'Eduardo', 'Geovana'].forEach(pessoa => {
    const lt = R.linhaDoTempo(c, pessoa);
    if (!lt) return;
    for (let mes = lt.meses[0].mes; mes <= ate; mes = R.somaMesesAoMes(mes, 1)) {
      const m = R.mesAberto(c, mes, pessoa), es = R.entraESai(c, mes, pessoa), quem = (pessoa || 'Casal') + ' ' + mes;
      const lado = l => m.partes.filter(p => p.lado === l).reduce((s, p) => s + p.v, 0);
      assert.ok(Math.abs(lado('entra') - es.entra) <= 1 && Math.abs(lado('sai') - es.sai) <= 1 && Math.abs(lado('guarda') - es.guarda) <= 1, quem + ': ' + JSON.stringify([m.partes, es]));
      assert.ok(Math.abs(m.inicio + es.entra - es.sai - es.guarda - m.saldo) <= 1, quem + ' fecha');
      m.partes.forEach(p => {
        assert.ok(p.v > 0, quem + ' ' + p.nome);
        assert.equal(p.itens.reduce((s, i) => s + i.v, 0), p.v, quem + ' ' + p.nome);
      });
      assert.equal(new Set(m.partes.map(p => p.lado + p.nome)).size, m.partes.length);
      quantos++;
    }
    assert.equal(R.mesAberto(c, R.somaMesesAoMes(lt.meses[0].mes, -1), pessoa), null);
  });
  return quantos;
}

test('mês aberto: cada parte com o nome e os itens dela, e o VR à parte', () => {
  const abas = comMedias('2026-11-01');
  abas.config.guardaE = 20;
  rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', inicio: '2026-12-05', valor: 6000 });
  rec(abas, { nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Geovana', deQuem: 'Geovana', inicio: '2026-12-28', valor: 900 });
  rec(abas, { nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-10', valor: 2000 });
  parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 900, n: 3, conta: 'Nubank Eduardo' });
  compra(abas, '2026-11-05', 800, 'VR Geovana'); compra(abas, '2026-11-12', 200);
  gasto(abas, 'Transporte', 'Combustível', '2026-11-06', 340);
  const c = ctx(abas, '2026-12-09'), ver = (mes, q) => R.mesAberto(c, mes, q).partes.map(p => [p.lado, p.nome, reais(p.v), p.itens.map(i => i.nome || i.pessoa || 'divida')]);
  assert.deepEqual(ver('2027-01', null), [
    ['entra', 'Salário', 6000, ['Salário']], ['sai', 'Contas recorrentes', 2000, ['Aluguel']], ['sai', 'Faturas de cartão', 300, ['Nubank Eduardo']],
    ['sai', 'Gastos pela média', 540, ['Mercado', 'Transporte']], ['guarda', 'Reserva', 1200, ['Eduardo']]]);
  const vr = R.mesAberto(c, '2027-01', null).vr;
  assert.deepEqual([reais(vr.antes), reais(vr.entra), reais(vr.gasto), vr.media.map(x => [x.nome, reais(x.v)]), reais(vr.resta)], [100, 900, 0, [['Mercado', 800]], 200]);
  assert.equal(R.mesAberto(c, '2027-01', 'Eduardo').vr, null);
  assert.equal(reais(R.mesAberto(c, '2027-01', 'Geovana').vr.resta), 200);
  // O VR dela paga a parte dele: na visão dela, o Mercado devolve.
  const dela = R.mesAberto(c, '2027-01', 'Geovana').partes.find(p => p.nome === 'Gastos pela média');
  assert.deepEqual([dela.lado, reais(dela.v), dela.itens.map(i => [i.nome, reais(i.v)])], ['entra', 130, [['Mercado', 300], ['Transporte', -170]]]);
  // O contrário, no VR dele, com um gasto dos dois já marcado para janeiro.
  const outro = comMedias('2026-11-01');
  gasto(outro, 'Farmácia', 'Remédio', '2026-11-10', 100, 'VR Eduardo');
  gasto(outro, 'Lazer', 'Cinema', '2027-01-10', 60, 'VR Geovana');
  const o = ctx(outro, '2026-12-09'), partes = q => R.mesAberto(o, '2027-01', q).partes.map(p => [p.lado, p.nome, reais(p.v)]);
  assert.deepEqual(partes('Eduardo'), [['entra', 'Gastos pela média', 50], ['sai', 'Acerto entre vocês', 30]]);
  assert.deepEqual(partes('Geovana'), [['entra', 'Acerto entre vocês', 30], ['sai', 'Gastos pela média', 50]]);
  assert.deepEqual(partes(null), []);
  // Depois do último mês da linha do tempo, a conta segue.
  assert.equal(R.mesAberto(c, '2028-01', null).saldo, R.saldoPrevisto(c, '2028-01', null));
  // No mês que passou, só o que aconteceu.
  assert.deepEqual(ver('2026-11', null), [['sai', 'Outros gastos', 540, ['Combustível', 'Supermercado']]]);
  assert.ok(confereMesAberto(c, '2027-06') > 20);
});

test('mês aberto: em casos sorteados, as partes somam o que entra, sai e é guardado', () => {
  let semente = 29, vezes = 0;
  const sorte = n => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; }, um = l => l[sorte(l.length)];
  const contas = ['Inter Eduardo', 'Nubank Geovana', 'VR Eduardo', 'VR Geovana', 'Nubank Eduardo', 'C6 Geovana'], quem = ['Casal', 'Casal', 'Eduardo', 'Geovana'];
  const categorias = [['Mercado', 'Compra'], ['Alimentação', 'Almoço'], ['Transporte', 'Combustível'], ['Transporte', 'Uber'], ['Transporte', 'Seguro'], ['Farmácia', 'Remédio'], ['Lazer', 'Cinema']];
  for (let k = 0; k < 120; k++) {
    const abas = comMedias(R.somaMesesAoMes('2026-12', -sorte(4)) + (sorte(3) ? '-01' : '-10'));
    if (sorte(2)) abas.config.guardaE = 20;
    abas.contas.push({ nome: 'Reserva Eduardo', tipo: R.TIPOS_CONTA.find(t => /reserva/i.test(t)), dono: 'Eduardo', saldoInicial: 700, dataSaldo: abas.config.ponto, ativa: 'sim' });
    if (sorte(2)) lanc(abas, { data: '2026-12-1' + sorte(9), tipo: 'transferência', valor: 300, conta: 'Inter Eduardo', destino: 'Reserva Eduardo', situacao: um(['efetivado', 'previsto']) });
    if (!sorte(3)) lanc(abas, { data: '2026-12-1' + sorte(9), tipo: 'transferência', valor: 120, conta: 'Reserva Eduardo', destino: 'Inter Eduardo' });
    if (!sorte(3)) lanc(abas, { data: '2026-12-11', tipo: 'ajuste', valor: um([-35, 40]), conta: 'Inter Eduardo' });
    if (!sorte(3)) lanc(abas, { data: '2026-12-12', tipo: 'pagamento de fatura', valor: 90, conta: 'Inter Eduardo', destino: 'Nubank Eduardo', fatura: '2026-12' });
    const dia = (de, n) => R.somaMesesAoMes('2026-12', de + sorte(n)) + '-' + String(1 + sorte(28)).padStart(2, '0');
    for (let j = 0; j < 8 + sorte(25); j++) {
      const [categoria, nome] = um(categorias), data = dia(-4, 7);
      if (data >= abas.config.ponto) lanc(abas, { data, valor: (sorte(9) ? 1 : -1) * (5 + sorte(60000) / 100), conta: um(contas), deQuem: um(quem), nome, categoria, situacao: data > '2026-12-15' || !sorte(6) ? 'previsto' : 'efetivado' });
    }
    rec(abas, { nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: um(contas), deQuem: um(quem), inicio: dia(-1, 3), valor: 3000 + sorte(3000), valorE: um(['fixo', 'estimado']) });
    for (let j = sorte(4); j > 0; j--) { const [categoria] = um(categorias); rec(abas, { nome: 'Conta ' + j, categoria, conta: um(contas), deQuem: um(quem), inicio: dia(-1, 3), valor: 20 + sorte(500) }); }
    if (sorte(2)) parcelada(abas, { data: '2026-12-08', nome: 'Cadeira', valor: 100 + sorte(900), n: 2 + sorte(5), conta: um(['Nubank Eduardo', 'C6 Geovana']) });
    if (sorte(2)) lanc(abas, { data: dia(-1, 3), tipo: 'transferência', valor: 50 + sorte(900), conta: 'Inter Eduardo', destino: um(['Nubank Geovana', 'VR Eduardo']) });
    if (sorte(3) === 0) lanc(abas, { data: '2026-12-10', tipo: 'acerto', valor: 80, conta: 'Nubank Geovana', destino: 'Inter Eduardo' });
    if (sorte(2)) plan(abas, { nome: 'Viagem', categoria: 'Lazer', valor: 1600, data: dia(1, 3), ligado: 'sim' });
    if (sorte(3) === 0) orc(abas, { categoria: um(['Lazer', 'Transporte', 'Mercado']), dono: um(quem), limite: 200 + sorte(900) });
    vezes += confereMesAberto(ctx(abas, '2026-12-15'), '2027-07');
  }
  assert.ok(vezes > 2500, vezes + ' meses');
});

/* ------------------------------------------- pacote 19: os tetos do mês */

const TETOS = '2027-01: Moradia 30; Transporte 12,5; Comida VR (Mercado, Alimentação)';

// Dois salários de 5.000 e 3.000, com 13º e um extra, e o VR de cada um.
function comTetos(tetos = TETOS, config = {}) {
  const abas = abasBase('2026-12-01');
  abas.categorias.push({ nome: 'Mercado', tipo: 'despesa', ativa: 'sim' }, { nome: 'Cachorro', tipo: 'despesa', ativa: 'sim' });
  const entra = o => rec(abas, Object.assign({ nome: o.categoria, tipo: 'receita', inicio: '2026-12-05' }, o));
  entra({ categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', valor: 5000 });
  entra({ categoria: 'Salário', conta: 'Nubank Geovana', deQuem: 'Geovana', valor: 3000 });
  entra({ categoria: 'Salário', nome: '13º', conta: 'Inter Eduardo', deQuem: 'Eduardo', valor: 4000, frequencia: 'anual' });
  entra({ categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', valor: 900 });
  entra({ categoria: 'VR', conta: 'VR Geovana', deQuem: 'Geovana', valor: 1100 });
  lanc(abas, { data: '2027-01-08', tipo: 'receita', valor: 700, conta: 'Inter Eduardo', categoria: 'Salário', nome: 'Férias', deQuem: 'Eduardo' });
  Object.assign(abas.config, { tetos, guardaE: 20, guardaG: 20 }, config);
  return abas;
}
const teto = (c, mes, nome) => { const l = R.tetosDoMes(c, mes).linhas.find(x => x.nome === nome); return l && [reais(l.limite), reais(l.efetivado), reais(l.previsto), l.nivel]; };

test('tetos: o limite sai da receita que se repete, sem o VR, e o Resto fecha a conta', () => {
  const t = R.tetosDoMes(ctx(comTetos(), '2027-01-10'), '2027-01');
  assert.deepEqual([t.receita.semVR, t.receita.vr, t.receita.guardar].map(reais), [8000, 2000, 1600]);
  assert.deepEqual([t.receita.guardarPct, t.receita.soSalario], [20, true]);
  assert.deepEqual(t.linhas.map(l => [l.nome, l.pctTeto, reais(l.limite), l.vr, l.resto]), [
    ['Moradia', 30, 2400, false, false], ['Transporte', 12.5, 1000, false, false], ['Comida', 0, 2000, true, false], ['Resto', 37.5, 3000, false, true]]);
  // Os tetos, o Resto e o que é guardado somam a receita, em qualquer divisão.
  ['Moradia 33,33; Transporte 7,77', 'Moradia 1', 'Moradia 79,99', ''].forEach(p => {
    const c = ctx(comTetos('2027-01: ' + (p || 'Comida VR (Mercado)'), { guardaE: 17, guardaG: 23 }), '2027-01-10'), x = R.tetosDoMes(c, '2027-01');
    assert.equal(x.linhas.filter(l => !l.vr).reduce((s, l) => s + l.limite, 0) + x.receita.guardar, x.receita.semVR, p);
  });
});

test('tetos: a base não muda com o mês em que o salário não veio, nem com a receita que acabou', () => {
  const abas = comTetos(), sal = abas.recorrencias[0];
  lanc(abas, { data: '2027-01-05', tipo: 'receita', valor: 0, conta: 'Inter Eduardo', categoria: 'Salário', nome: 'Salário', deQuem: 'Eduardo', recorrencia: sal.codigo });
  rec(abas, { nome: 'Bico', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', valor: 500, inicio: '2026-12-10', fim: '2027-02-10' });
  rec(abas, { nome: 'Aluguel da garagem', tipo: 'receita', categoria: 'Extra', conta: 'Inter Eduardo', deQuem: 'Casal', valor: 300, inicio: '2027-04-10' });
  abas.categorias.push({ nome: 'Extra', tipo: 'receita', ativa: 'sim' });
  const c = ctx(abas, '2027-01-10'), base = m => { const r = R.receitaDeTodoMes(c, m); return [reais(r.semVR), r.soSalario]; };
  assert.deepEqual(['2027-01', '2027-02', '2027-03', '2027-04'].map(base), [[8500, true], [8500, true], [8000, true], [8300, false]]);
});

test('tetos: somam os gastos dos dois, de qualquer conta, e avisam em 80% e quando passa', () => {
  const abas = comTetos();
  rec(abas, { nome: 'Condomínio', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-20', valor: 900 });
  gasto(abas, 'Moradia', 'Luz', '2027-01-04', 150, 'Nubank Geovana', 'Geovana');
  gasto(abas, 'Moradia', 'Conserto', '2027-01-06', 250, 'Nubank Eduardo', 'Eduardo');
  gasto(abas, 'Mercado', 'Feira', '2027-01-05', 300, 'VR Geovana'); gasto(abas, 'Alimentação', 'Almoço', '2027-01-05', 100);
  gasto(abas, 'Cachorro', 'Ração', '2027-01-07', 120); gasto(abas, 'Lazer', 'Cinema', '2027-01-07', 80); gasto(abas, 'Lazer', 'Cinema', '2027-02-07', 80);
  lanc(abas, { data: '2027-01-07', tipo: 'transferência', valor: 500, conta: 'Inter Eduardo', destino: 'Nubank Geovana', nome: 'Pix' });
  const c = ctx(abas, '2027-01-10');
  assert.deepEqual(teto(c, '2027-01', 'Moradia'), [2400, 400, 900, 'ok']);
  assert.deepEqual(teto(c, '2027-01', 'Comida'), [2000, 400, 0, 'ok']);
  assert.deepEqual(teto(c, '2027-01', 'Resto'), [3000, 200, 0, 'ok']);
  assert.deepEqual(R.tetosDoMes(c, '2027-01').linhas.map(l => l.categorias.map(x => [x.nome, reais(x.total)])), [
    [['Moradia', 1300]], [['Transporte', 0]], [['Mercado', 300], ['Alimentação', 100]], [['Cachorro', 120], ['Lazer', 80]]]);
  // Tudo o que é gasto no mês está em algum teto ou no Resto.
  assert.equal(R.tetosDoMes(c, '2027-01').linhas.reduce((s, l) => s + l.total, 0), R.resumoDoMes(c, '2027-01', 'casal').gastos.total);
  // 799,99, 800, 1.000 e 1.000,01 de 1.000.
  [[799.99, 'ok'], [800, 'perto'], [1000, 'perto'], [1000.01, 'passou']].forEach(([v, nivel]) => {
    const a = comTetos(); gasto(a, 'Transporte', 'Oficina', '2027-01-04', v);
    const l = R.tetosDoMes(ctx(a, '2027-01-10'), '2027-01').linhas[1];
    assert.deepEqual([l.nivel, reais(l.falta), reais(l.passou)], [nivel, v > 1000 ? 0 : reais(100000 - Math.round(v * 100)), v > 1000 ? 0.01 : 0]);
  });
  // O saldo previsto é o mesmo, com e sem teto.
  assert.deepEqual(meses(R.linhaDoTempo(c, null)), meses(R.linhaDoTempo(ctx(Object.assign(abas, { config: Object.assign({}, abas.config, { tetos: '' }) }), '2027-01-10'), null)));
});

test('tetos: cada parte vale do mês dela em diante, e mudar não mexe nos meses anteriores', () => {
  const com = v => ctx(comTetos(v), '2027-01-10'), so = (c, m) => { const t = R.tetosDoMes(c, m); return t && t.linhas[0].pctTeto; };
  const c = com('2027-04: Moradia 25 | 2027-01: Moradia 30');
  assert.deepEqual(['2026-12', '2027-01', '2027-03', '2027-04', '2028-01'].map(m => so(c, m)), [null, 30, 30, 25, 25]);
  const novo = [{ nome: 'Moradia', vr: false, pct: 28.5, categorias: ['Moradia'] }], troca = (v, m, g) => R.trocarTetos(com(v), m, g);
  assert.equal(troca('', '2027-01', novo), '2027-01: Moradia 28,5');
  assert.equal(troca('2027-01: Moradia 30', '2027-03', novo), '2027-01: Moradia 30 | 2027-03: Moradia 28,5');
  assert.equal(troca('2027-01: Moradia 30 | 2027-03: Moradia 28,5', '2027-03', [Object.assign({}, novo[0], { pct: 27 })]), '2027-01: Moradia 30 | 2027-03: Moradia 27');
  // Em diante é em diante: o que estava marcado para depois sai.
  assert.equal(troca('2027-01: Moradia 30 | 2027-03: Moradia 20', '2027-02', novo), '2027-01: Moradia 30 | 2027-02: Moradia 28,5');
  // Igual ao que já valia: não cria uma parte à toa.
  assert.equal(troca('2027-01: Moradia 28,5', '2027-05', novo), '2027-01: Moradia 28,5');
  // Tirar todos vale dali em diante.
  const nenhum = com(troca('2027-01: Moradia 30', '2027-03', []));
  assert.deepEqual([so(nenhum, '2027-02'), so(nenhum, '2027-03')], [30, null]);
  assert.equal(troca('', '2027-03', []), '');
});

test('tetos: o texto da planilha volta igual, com nomes difíceis, e o que não dá para ler fica de fora', () => {
  const vai = (v, m = '2027-01') => { const c = ctx(comTetos(v), '2027-01-10'), t = R.tetosQueValem(c, m); return t && t.grupos; };
  const dificil = [{ nome: 'Casa 2 (nova); 50%', vr: false, pct: 12.5, categorias: ['Luz, água | gás', 'Aluguel: casa'] }, { nome: 'VR', vr: true, pct: 0, categorias: ['VR 10'] }];
  const texto = R.escreverTetos([{ desde: '2027-01', grupos: dificil }]);
  assert.deepEqual(vai(texto), dificil);
  assert.equal(R.escreverTetos([{ desde: '2027-01', grupos: vai(TETOS) }]), TETOS);
  // Espaços, quebras de linha e ponto no lugar da vírgula, de quem escreveu na planilha.
  assert.deepEqual(vai(' 2027-01 :Moradia  30 ;\n Transporte 12.5;Comida VR(Mercado,Alimentação); '), vai(TETOS));
  // Uma categoria conta num teto só, e o grupo sem categoria não existe.
  assert.deepEqual(vai('2027-01: Casa 30 (Moradia, Moradia); Moradia 10; Transporte 8').map(g => [g.nome, g.categorias]), [['Casa', ['Moradia']], ['Transporte', ['Transporte']]]);
  ['', 'qualquer coisa', 'Moradia 30', '2027-13: Moradia 30', '2027-01: Moradia', '2027-01:', '|;|'].forEach(v => assert.equal(vai(v), null, v));
});

test('tetos: a categoria que muda de nome leva o teto junto, em todos os meses', () => {
  const c = ctx(comTetos('2027-01: Moradia 30; Comida VR (Mercado, Alimentação) | 2027-04: Lar 25 (Moradia); Mercado 10'), '2027-01-10');
  assert.equal(R.renomearNosTetos(c, 'Moradia', 'Casa'), '2027-01: Casa 30; Comida VR (Mercado, Alimentação) | 2027-04: Lar 25 (Casa); Mercado 10');
  assert.equal(R.renomearNosTetos(c, 'Mercado', 'Feira'), '2027-01: Moradia 30; Comida VR (Feira, Alimentação) | 2027-04: Lar 25 (Moradia); Feira 10');
  assert.equal(R.renomearNosTetos(c, 'Lazer', 'Passeio'), null);
});

test('tetos: sem receita que se repete, e com a soma acima de 100%', () => {
  const abas = comTetos(); abas.recorrencias.length = 0; gasto(abas, 'Lazer', 'Cinema', '2027-01-07', 80);
  const t = R.tetosDoMes(ctx(abas, '2027-01-10'), '2027-01');
  assert.deepEqual(t.linhas.map(l => [l.limite, l.nivel, l.pct]), [[0, 'ok', 0], [0, 'ok', 0], [0, 'ok', 0], [0, 'passou', 0]]);
  assert.equal(t.receita.guardarPct, 0);
  const c = ctx(comTetos('2027-01: Moradia 60; Transporte 30'), '2027-01-10'), r = R.tetosDoMes(c, '2027-01');
  assert.deepEqual([r.linhas[2].limite, r.linhas[2].pctTeto, R.restoDosTetos(r.receita, r.grupos).pct], [0, 0, -10]);
});
