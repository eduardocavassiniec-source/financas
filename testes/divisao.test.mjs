// A divisão por trás dos centavos gravados: abrir e salvar não pode passar centavo de um
// para o outro, e um valor novo segue o mesmo percentual de antes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

globalThis.Regras = createRequire(import.meta.url)('../js/regras.js');
const R = globalThis.Regras;
const { fracaoDasPartes, partesNoValor } = await import('../js/divisao.js');
const donos = ['Eduardo', 'Geovana'];
const linha = (v, pct, dono, deQuem = 'Casal') => { const p = R.dividir(v, pct / 100, dono); return { v, e: p.e, parteE: R.real(p.e), parteG: R.real(p.g), deQuem }; };

test('meio a meio com centavo ímpar continua 50%, com o centavo de qualquer lado', () => {
  for (let v = 1; v <= 30000; v++) {
    donos.forEach(dono => assert.equal(fracaoDasPartes([linha(v, 50, dono)], 50, dono), 0.5, v + ' ' + dono));
    // O centavo ficou com o outro: mudou de conta numa versão antiga, por exemplo.
    if (v > 100) assert.equal(fracaoDasPartes([linha(v, 50, 'Eduardo')], 50, 'Geovana'), 0.5, v + ' trocado');
  }
});

test('o percentual achado dá as mesmas partes, de 1% a 99%, também nas parcelas', () => {
  for (let k = 0; k < 40000; k++) {
    const v = 1 + Math.floor(Math.random() * 300000), pct = 1 + Math.floor(Math.random() * 99), dono = donos[k % 2], padrao = [50, 60, 45][k % 3], n = 1 + k % 6;
    const linhas = R.gerarParcelas({ data: '2026-12-02', valor: R.real(v), n, cartao: null, fracE: pct / 100, pagador: dono }).map(p => ({ v: R.cent(p.valor), e: R.cent(p.parteE) }));
    const frac = fracaoDasPartes(linhas, padrao, dono);
    if (n === 1) assert.ok(Math.abs(R.dividir(v, frac, dono).e - linhas[0].e) <= 1, [v, pct, dono].join(' '));
    // Acima de R$ 100 por parcela só um percentual inteiro cabe nos centavos.
    if (v / n > 10000) assert.equal(frac, pct / 100, [v, pct, dono, n].join(' '));
  }
});

test('divisão por valor exato, sem percentual redondo, guarda a proporção', () => {
  const frac = fracaoDasPartes([{ v: 12345, e: 4400 }], 50, 'Eduardo');
  assert.equal(R.dividir(12345, frac, 'Eduardo').e, 4400);
  assert.ok(Math.abs(frac - 4400 / 12345) < 1e-9);
});

test('valor novo: o mesmo percentual; valor igual: as mesmas partes', () => {
  const l = linha(7777, 50, 'Eduardo');
  assert.deepEqual(partesNoValor(10000, l, 50, 'Eduardo'), { e: 5000, g: 5000 });
  assert.deepEqual(partesNoValor(7777, Object.assign({}, l, { parteE: 38.88, parteG: 38.89 }), 50, 'Eduardo'), { e: 3888, g: 3889 });
  assert.deepEqual(partesNoValor(10000, linha(1999, 70, 'Geovana'), 50, 'Geovana'), { e: 7000, g: 3000 });
  assert.deepEqual(partesNoValor(5001, linha(1999, 100, 'Geovana', 'Eduardo'), 50, 'Geovana'), { e: 5001, g: 0 });
  assert.deepEqual(partesNoValor(5000, { deQuem: 'Casal', parteE: '', parteG: '' }, 60, 'Eduardo'), { e: 3000, g: 2000 });
});
