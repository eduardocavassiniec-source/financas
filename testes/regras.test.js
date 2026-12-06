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
  // Lançada em 15/01: só a primeira parcela já gerou dívida (R$ 150).
  let c = ctx(abas, '2027-01-15');
  assert.equal(reais(R.divida(c).total), 150);
  // Em 20/01 a segunda parcela entra na dívida.
  c = ctx(abas, '2027-01-20');
  assert.equal(reais(R.divida(c).total), 300);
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

test('quem deve a quem bate com o esboço (R$ 482,50)', () => {
  const abas = abasBase('2026-12-01', 626.25);
  lanc(abas, { data: '2026-12-02', valor: 44.90, conta: 'Nubank Eduardo', nome: 'Netflix', categoria: 'Assinaturas' });
  lanc(abas, { data: '2026-12-02', valor: 32.40, conta: 'C6 Geovana', nome: 'Uber', categoria: 'Transporte' });
  lanc(abas, { data: '2026-12-03', tipo: 'acerto', valor: 500, conta: 'Nubank Geovana', destino: 'Inter Eduardo', nome: 'Acerto (Pix)' });
  lanc(abas, { data: '2026-12-04', valor: 400, conta: 'Inter Eduardo', nome: 'Carrefour', categoria: 'Alimentação' });
  parcelada(abas, { data: '2026-12-04', valor: 3000, n: 10, conta: 'Nubank Eduardo', nome: 'Magazine Luiza' });
  const d = R.divida(ctx(abas, '2026-12-04'));
  assert.equal(reais(d.total), 482.5);
  assert.deepEqual(d.itens.map(i => reais(i.delta)).sort((a, b) => a - b), [-500, -16.2, 22.45, 150, 200]);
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
  lanc(abas, { data: '2026-12-10', valor: 610, conta: 'VR Eduardo', categoria: 'Alimentação', nome: 'Mercado', deQuem: 'Eduardo' });
  let c = ctx(abas, '2026-12-20');
  assert.equal(reais(R.saldoVR(c, 'VR Eduardo').saldo), 290);
  assert.equal(R.proximoCreditoVR(c, 'VR Eduardo').data, '2027-01-02');
  // Antes do crédito de janeiro ser confirmado, o previsto para o fim de janeiro já é o crédito novo.
  c = ctx(abas, '2027-01-01');
  assert.equal(reais(R.saldoFimDoMes(c, 'VR Eduardo')), 900);
  // Crédito confirmado: a sobra de R$ 290 some.
  lanc(abas, { data: '2027-01-02', tipo: 'receita', valor: 900, conta: 'VR Eduardo', categoria: 'VR', nome: 'VR', deQuem: 'Eduardo', recorrencia: vr.codigo });
  lanc(abas, { data: '2027-01-03', valor: 46.90, conta: 'VR Eduardo', categoria: 'Alimentação', nome: 'iFood', deQuem: 'Eduardo' });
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
  c = ctx(abas, '2026-12-20');
  assert.equal(reais(R.divida(c).total), 150);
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
