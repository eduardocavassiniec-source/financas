// Repetição com número de vezes: a data de fim que sai do número, a vez de cada mês e
// a contagem que continua quando a recorrência muda no meio do caminho.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

globalThis.Regras = createRequire(import.meta.url)('../js/regras.js');
const R = globalThis.Regras;
const { dataDaVez, vezesDaRegra, vezDoItem, quantasFaltam, fimDaRegra, fimDoForm, erroDoFim, resumoDoFim, mudarAte, mudarVezes, lerVezes } = await import('../js/repeticao.js');
const { aindaAcontece, opsDeMudanca, opsDeEncerrar } = await import('../js/mudar-recorrencia.js');

const HOJE = '2026-12-24';
const regra = o => Object.assign({ codigo: 'R1', nome: 'Curso', tipo: 'despesa', categoria: 'Estudo', conta: 'Conta G', deQuem: 'Geovana', pctE: '', frequencia: 'mensal', inicio: '2026-08-17', fim: '2028-07-17',
  valor: 100, valorE: 'fixo', anterior: '', lancadaAte: '', automatica: 'não', obs: '' }, o);
const pago = (data, o) => Object.assign({ codigo: 'L' + data, data, tipo: 'despesa', nome: 'Curso', categoria: 'Estudo', valor: 100, conta: 'Conta G', destino: '', fatura: '', deQuem: 'Geovana', parteE: 0, parteG: 100,
  situacao: 'efetivado', parcela: '', compra: '', recorrencia: 'R1', obs: '' }, o);
const contexto = (recorrencias, lancamentos = []) => R.criarContexto({
  config: { divisaoPadrao: 50, ponto: '2026-11-01', dividaInicial: 0 }, cartoes: [], orcamentos: [], planejados: [], recorrencias, lancamentos,
  contas: [{ nome: 'Conta G', tipo: 'conta corrente', dono: 'Geovana', saldoInicial: 0, dataSaldo: '2026-11-01', ativa: 'sim' }], categorias: [{ nome: 'Estudo', tipo: 'despesa', ativa: 'sim' }]
}, HOJE);
function aplicar(recs, lancs, ops) {
  const abas = { recorrencias: recs.map(x => ({ ...x })), lancamentos: lancs.map(x => ({ ...x })) };
  ops.forEach(o => {
    const t = abas[o.aba], i = t.findIndex(x => x.codigo === o.chave);
    if (o.tipo === 'inserir') t.push({ ...o.dados }); else if (o.tipo === 'alterar') t[i] = { ...o.dados }; else t.splice(i, 1);
  });
  return abas;
}
const formDe = (ctx, rec) => Object.assign({ inicio: rec.inicio, frequencia: rec.frequencia, fim: rec.fim }, fimDaRegra(ctx, rec));
const viva = ctx => ctx.recs.find(r => fimDaRegra(ctx, r).ate === 'vezes');

test('a data da última vez sai do número de vezes', () => {
  assert.equal(dataDaVez('2026-12-24', 'mensal', 24), '2028-11-24');
  assert.equal(dataDaVez('2026-12-31', 'mensal', 3), '2027-02-28');
  assert.equal(dataDaVez('2028-02-29', 'anual', 2), '2029-02-28');
  assert.equal(fimDoForm({ ate: 'vezes', vezes: 24 }, '2026-12-24'), '2028-11-24');
  assert.equal(fimDoForm({ ate: 'data', fim: '2027-03-05', vezes: 24 }, '2026-12-24'), '2027-03-05');
  assert.equal(fimDoForm({ ate: '', fim: '2027-03-05', vezes: 24 }, '2026-12-24'), '');
});

test('a vez de cada mês, também quando foi pago noutro dia', () => {
  const ctx = contexto([regra({})]), vez = data => vezDoItem(ctx, { recorrencia: 'R1', data });
  assert.deepEqual(vez('2026-08-17'), { n: 1, total: 24 });
  assert.deepEqual(vez('2026-12-02'), { n: 5, total: 24 });
  assert.deepEqual(vez('2028-07-17'), { n: 24, total: 24 });
  assert.equal(vez('2028-08-17'), null);
  assert.equal(vezDoItem(ctx, { recorrencia: '', data: HOJE }), null);
});

test('dia 31: a última num mês curto continua na conta', () => {
  const fim = fimDoForm({ ate: 'vezes', vezes: 4 }, '2026-12-31');
  assert.equal(fim, '2027-03-31');
  const curta = fimDoForm({ ate: 'vezes', vezes: 3 }, '2026-12-31'), ctx = contexto([regra({ inicio: '2026-12-31', fim: curta })]);
  assert.equal(curta, '2027-02-28');
  assert.equal(vezesDaRegra(ctx, ctx.recs[0]).total, 3);
});

test('sem fim, ou encerrada num dia qualquer, não tem número de vezes', () => {
  [{ fim: '' }, { fim: '2027-01-05' }, { fim: '2026-08-17' }].forEach(o => {
    const ctx = contexto([regra(o)]);
    assert.equal(vezesDaRegra(ctx, ctx.recs[0]), null);
    assert.equal(fimDaRegra(ctx, ctx.recs[0]).ate, o.fim ? 'data' : '');
  });
  const ctx = contexto([regra({})]), abas = aplicar([regra({})], [], opsDeEncerrar(ctx, ctx.recs[0], HOJE, 'g')), c = contexto(abas.recorrencias);
  assert.equal(vezesDaRegra(c, c.recs[0]), null);
});

test('valor novo daqui em diante: a contagem continua', () => {
  const recs = [regra({})], ls = [pago('2026-11-17'), pago('2026-12-17')], ctx = contexto(recs, ls), velha = ctx.recs[0]._bruta;
  const abas = aplicar(recs, ls, opsDeMudanca(ctx, { rec: ctx.recs[0], velha, nova: { ...velha, valor: 120 }, desde: '2027-03-17', grupo: 'g' }).ops);
  const c = contexto(abas.recorrencias, abas.lancamentos), nova = c.recs.find(r => r.codigo !== 'R1');
  assert.deepEqual(vezDoItem(c, { recorrencia: nova.codigo, data: '2027-03-17' }), { n: 8, total: 24 });
  assert.deepEqual(vezDoItem(c, { recorrencia: 'R1', data: '2026-12-17' }), { n: 5, total: 24 });
  // A versão antiga abre com a data dela: reabrir em 24 vezes lançaria os mesmos meses de novo.
  assert.equal(fimDaRegra(c, c.recsPorCodigo.R1).ate, 'data');
  const f = formDe(c, nova);
  assert.deepEqual([f.ate, f.vezes, fimDoForm(f, nova.inicio)], ['vezes', 24, '2028-07-17']);
  mudarVezes(f, -30, nova.inicio);
  assert.equal(f.vezes, 8, 'não dá para pedir menos do que já foi');
  lerVezes(f, '7');
  assert.match(erroDoFim(f, nova.inicio).texto, /Já foram 7 vezes/);
});

test('quantas faltam: as que vêm e as vencidas sem confirmação', () => {
  const faltam = (recs, ls) => { const c = contexto(recs, ls); return quantasFaltam(c, viva(c) || c.recs[0]); };
  assert.deepEqual(faltam([regra({})]), { faltam: 21, total: 24 }, 'de agosto a outubro já estava nos números de partida');
  assert.deepEqual(faltam([regra({})], [pago('2026-11-17')]), { faltam: 20, total: 24 });
  assert.deepEqual(faltam([regra({})], [pago('2026-11-17'), pago('2027-01-17', { situacao: 'previsto' })]), { faltam: 20, total: 24 });
  assert.deepEqual(faltam([regra({ automatica: 'sim' })]), { faltam: 19, total: 24 });
  assert.equal(faltam([regra({ fim: '' })]), null);
});

test('valor que varia: o valor novo recomeça a média, e a contagem não', () => {
  const recs = [regra({ valorE: 'estimado' })], ls = [pago('2026-11-17'), pago('2026-12-17')], ctx = contexto(recs, ls), velha = ctx.recs[0]._bruta;
  const abas = aplicar(recs, ls, opsDeMudanca(ctx, { rec: ctx.recs[0], velha, nova: { ...velha, valor: 150 }, grupo: 'g' }).ops);
  const c = contexto(abas.recorrencias, abas.lancamentos), nova = c.recs.find(r => r.codigo !== 'R1');
  assert.equal(nova.anterior, '');
  assert.deepEqual(vezDoItem(c, { recorrencia: nova.codigo, data: '2027-01-17' }), { n: 6, total: 24 });
});

test('primeira data empurrada, com meses já lançados: continuam sendo 24 ao todo', () => {
  const recs = [regra({ inicio: '2026-11-17', fim: '2028-10-17' })], ls = [pago('2026-11-17'), pago('2026-12-17')], ctx = contexto(recs, ls), velha = ctx.recs[0]._bruta;
  const f = formDe(ctx, ctx.recs[0]), inicio = '2027-02-17', nova = { ...velha, inicio, fim: fimDoForm(f, inicio) };
  assert.equal(nova.fim, '2028-10-17');
  const semLancar = contexto(recs), g = formDe(semLancar, semLancar.recs[0]);
  assert.equal(fimDoForm(g, inicio), '2029-01-17', 'sem nada lançado, as 24 andam junto');
});

test('escolhas da tela: o que está marcado passa de um jeito para o outro', () => {
  const f = { ate: '', vezes: 0, fim: '' };
  mudarAte(f, 'vezes', HOJE);
  assert.equal(f.vezes, 12);
  lerVezes(f, '24');
  mudarAte(f, 'data', HOJE);
  assert.equal(f.fim, '2028-11-24');
  f.fim = '2027-05-30';
  mudarAte(f, 'vezes', HOJE);
  assert.equal(f.vezes, 6);
  ['', '0', '1', '481'].forEach(t => { lerVezes(f, t); assert.equal(erroDoFim(f, HOJE).campo, 'vezes'); });
  assert.equal(erroDoFim({ ate: 'data', fim: '' }, HOJE).campo, 'fim');
  assert.equal(erroDoFim({ ate: 'data', fim: '2026-12-01' }, HOJE).campo, 'fim');
  assert.equal(erroDoFim({ ate: '' }, HOJE), null);
});

test('o resumo diz a última, o total e em qual vez está', () => {
  const app = { hoje: HOJE }, texto = (f, inicio, valor, freq = 'mensal') => resumoDoFim(app, f, inicio, freq, valor).replace(/<[^>]+>/g, '').replace(/\s/g, ' ');
  assert.equal(texto({ ate: 'vezes', vezes: 24 }, HOJE, 35000), 'A última é em 24/11/2028. No total, R$ 8.400,00.');
  assert.equal(texto({ ate: 'vezes', vezes: 24 }, '2026-08-10', 0), 'A última é em 10/07/2028. Dezembro é a 5ª de 24. Depois dela, faltam 19.');
  assert.equal(texto({ ate: 'vezes', vezes: 5 }, '2026-08-10', 0), 'A última é em 10/12/2026. Dezembro é a 5ª de 5. É a última.');
  assert.equal(texto({ ate: 'vezes', vezes: 2 }, '2026-08-10', 0), 'A última é em 10/09/2026. Todas já passaram.');
  assert.equal(texto({ ate: 'data', fim: '2027-03-01' }, HOJE, 10000), 'São 3 vezes, a última em 24/02/2027. No total, R$ 300,00.');
  assert.equal(texto({ ate: 'vezes', vezes: 3 }, HOJE, 10000, 'anual'), 'A última é em 24/12/2028. No total, R$ 300,00.');
  assert.equal(texto({ ate: 'vezes', vezes: 0 }, HOJE, 10000), '');
  // Do meio em diante, o total com o valor de agora seria mentira.
  assert.equal(texto({ ate: 'vezes', vezes: 24, comeco: '2026-08-17', contaDesde: '2026-08-17' }, '2027-03-17', 12000), 'A última é em 17/07/2028. Dezembro é a 5ª de 24. Depois dela, faltam 19.');
});

// Um sorteio curto: depois de mudar conta, valor, dia, número de vezes e de quando vale,
// cada vez aparece num mês só, de 1 até o total pedido.
test('sorteio de mudanças: cada vez uma vez só', () => {
  let semente = 7;
  const rnd = () => { semente = (semente * 1103515245 + 12345) & 0x7fffffff; return semente / 0x7fffffff; }, um = l => l[Math.floor(rnd() * l.length)];
  for (let volta = 0; volta < 3000; volta++) {
    let vezes = um([3, 6, 12, 24]);
    const inicio = R.dataNoMes(um(['2026-09', '2026-11', '2026-12']), um([1, 10, 17, 28, 30, 31]));
    let recs = [regra({ inicio, fim: dataDaVez(inicio, 'mensal', vezes), valorE: um(['fixo', 'estimado']) })];
    let ls = R.ocorrencias(recs[0], '2026-11-01', HOJE).filter(() => rnd() < .8).map(d => pago(d));
    const passos = [];
    for (let k = um([1, 2, 3]); k > 0; k--) {
      const ctx = contexto(recs, ls), rec = viva(ctx);
      if (!rec || !aindaAcontece(ctx, rec)) break;
      const velha = rec._bruta, f = formDe(ctx, rec), nova = { ...velha };
      if (rnd() < .5) nova.valor = um([100, 150, 200]);
      // No que varia, a ligação entre as versões é pelo dia em que uma acaba: ali o dia não muda.
      if (rnd() < .3 && velha.valorE === 'fixo') nova.inicio = R.dataNoMes(R.mesDe(velha.inicio), um([1, 10, 17, 28, 30, 31]));
      // Menos vezes do que já foi lançado deixa os lançamentos feitos de fora da conta, como a tela avisa.
      if (rnd() < .3) { const antes = f.vezes; f.vezes = um([3, 6, 12, 24, 36]); if (erroDoFim(f, nova.inicio) || f.vezes < 4) f.vezes = antes; }
      nova.fim = fimDoForm(f, nova.inicio);
      const datas = R.ocorrencias(velha, velha.inicio, velha.fim), desde = um(['', '', um(datas)]);
      passos.push([nova.valor, nova.inicio, f.vezes, desde]);
      ({ recorrencias: recs, lancamentos: ls } = aplicar(recs, ls, opsDeMudanca(ctx, { rec, velha, nova, desde, grupo: 'g' + k }).ops));
      vezes = f.vezes;
    }
    const c = contexto(recs, ls), onde = JSON.stringify({ volta, inicio, passos, recs: recs.map(r => [r.codigo, r.inicio, r.fim, r.anterior]) });
    const itens = ls.concat(R.ocorrenciasVirtuais(c, '2026-11-01', '2030-12-31')), ns = itens.map(i => (vezDoItem(c, i) || {}).n).sort((a, b) => a - b);
    const antesDoPonto = inicio < '2026-11-01' ? 2 : 0;
    assert.deepEqual(ns, Array.from({ length: vezes - antesDoPonto }, (x, i) => i + 1 + antesDoPonto), onde);
    assert.equal(fimDaRegra(c, viva(c)).vezes, vezes, onde);
  }
});
