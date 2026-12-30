// A conferência com o banco. Lojas, pessoas e valores são todos inventados.
// Rodar com: node --test testes/
const test = require('node:test');
const assert = require('node:assert/strict');
const { R, abasBase, lanc, parcelada, rec, plan, plano, gasto, ctx } = require('./apoio.js');
const C = require('../js/conferir.js');

const CONTA = 'Inter Eduardo', CARTAO = 'Nubank Eduardo', HOJE = '2026-12-20';
let seq = 0;
const mov = (data, valor, texto, o = {}) => Object.assign({ id: 'm' + (++seq), conta: CONTA, data, valor, texto }, o);
const noCartao = (data, valor, texto, o = {}) => mov(data, valor, texto, Object.assign({ conta: CARTAO }, o));
// Cada parcela que o cartão manda, com a data da compra.
const parcelas = (data, valor, n, texto, quantas = 1) => R.gerarParcelas({ data, valor, n, cartao: { fechamento: 28, vencimento: 5 }, fracE: 1 }).slice(0, quantas)
  .map((p, k) => noCartao(p.data, p.valor, texto, { parcela: (k + 1) + '/' + n, comprada: data }));
function conferir(abas, movs, o = {}) {
  return C.comparar(ctx(abas, o.hoje || HOJE), movs, { contas: o.contas || [CONTA, CARTAO], desde: o.desde || '2026-12-01', ate: o.ate, decisoes: o.decisoes });
}
const conta = (abas, data, valor, nome, o) => lanc(abas, Object.assign({ data, valor, nome, conta: CONTA }, o));
const cartao = (abas, data, valor, nome, o) => lanc(abas, Object.assign({ data, valor, nome, conta: CARTAO }, o));
// "falta 1, diferente 0, sumiu 0, perguntas 0", só com o que não é zero.
const resumo = r => ['falta', 'diferente', 'sumiu', 'perguntas', 'juntei'].filter(k => r[k].length).map(k => k + ' ' + r[k].length).join(', ');
const nada = r => assert.equal(resumo(r), '');

/* ------------------------------------------------------ textos do banco */

test('o texto do extrato vira o nome da loja, sem a cidade, a maquininha e a parcela', () => {
  assert.equal(C.nomeParaMostrar('PADARIA MODELOSAO PAULOBRA'), 'Padaria Modelo');
  assert.equal(C.nomeParaMostrar('MP *LOJADETESTEOSASCOBRA'), 'Lojadeteste');
  assert.equal(C.nomeParaMostrar('PG *REVISTA EXEMPLOBARUERIBRA'), 'Revista Exemplo');
  assert.equal(C.nomeParaMostrar('LOJA EXEMPLOPORTO ALEG02/08'), 'Loja Exemplo');
  assert.equal(C.nomeParaMostrar('RESTAURANTE E LANCHONEVILA DISTANTEBRA'), 'Restaurante e Lanchone');
  assert.equal(C.nomeParaMostrar('Pix enviado FULANA DE TAL'), 'Fulana de Tal');
  assert.equal(C.nomeParaMostrar('CANCELAMENTO PARCIAL DE COMPRA - LOJA EXEMPLOSAO PAULOBRA'), 'Loja Exemplo');
  assert.equal(C.nomeParaMostrar('MODELO COMERCIO LTDA  RECIFE    BRA'), 'Modelo Comercio');
  assert.equal(C.nomeParaMostrar('DL*UBERRIDESSAO PAULOBRA'), 'Uber');
  assert.equal(C.nomeParaMostrar(''), '');
  assert.equal(C.textoParaMostrar('MP *LOJADETESTEOSASCOBRA'), 'MP *LOJADETESTE');
  assert.equal(C.textoParaMostrar('Pix enviado FULANA DE TAL'), 'Pix enviado FULANA DE TAL');
});

test('a parcela sai do fim do texto, e data ou fração sem sentido não é parcela', () => {
  assert.equal(C.parcelaDoTexto('LOJA EXEMPLO 02/05'), '2/5');
  assert.equal(C.parcelaDoTexto('LOJA*EXEMP12/12'), '12/12');
  assert.equal(C.parcelaDoTexto('LOJA EXEMPLO 07/05'), '');
  assert.equal(C.parcelaDoTexto('LOJA EXEMPLO'), '');
  assert.equal(C.parcelaDoTexto('LOJA EXEMPLO 01/01'), '');
});

test('nome do app e texto do banco: palavra inteira conta, palavra comum colada em outra não', () => {
  const p = (texto, nome) => C.parecido(C.lerTexto(texto), nome);
  assert.equal(p('FARMACIA MODELOSAO PAULOBRA', 'Farmácia Modelo'), 1);
  assert.ok(p('JIM.COM* BICHOFELIZ PET SAO PAULO BRA', 'Bicho Feliz') >= 0.5);
  assert.equal(p('MERCADOLIVRE*EXEMPLOOSASCOBRA', 'Mercado'), 0);
  assert.equal(p('PADARIA MODELOSAO PAULOBRA', 'Combustível'), 0);
});

/* ------------------------------------------------- a mesma compra ou não */

test('mesmo valor, até três dias e na mesma fatura: é a mesma, com qualquer nome', () => {
  const abas = abasBase();
  conta(abas, '2026-12-10', 80, 'Presente da tia');
  cartao(abas, '2026-12-12', 45.9, 'Jantar');
  nada(conferir(abas, [mov('2026-12-13', -80, 'Pix enviado FULANA DE TAL'), noCartao('2026-12-09', 45.9, 'CANTINA MODELOSAO PAULOBRA')]));
});

test('de quatro a dez dias: a mesma compra, com a data diferente, e as duas datas aparecem', () => {
  const abas = abasBase(), l = conta(abas, '2026-12-10', 80, 'Fulana');
  const r = conferir(abas, [mov('2026-12-15', -80, 'Pix enviado FULANA DE TAL')]);
  assert.equal(resumo(r), 'diferente 1');
  assert.equal(r.diferente[0].como, 'outra data');
  const c = C.corrigir(r, r.diferente[0]);
  assert.deepEqual([c.oque, c.de, c.para], ['data', '2026-12-10', '2026-12-15']);
  assert.deepEqual(c.linhas.map(x => [x.linha.codigo, x.dados]), [[l.codigo, { data: '2026-12-15' }]]);
});

test('mais de dez dias: são duas coisas, uma que falta no app e outra que o banco não mostrou', () => {
  const abas = abasBase();
  conta(abas, '2026-12-02', 80, 'Fulana');
  assert.equal(resumo(conferir(abas, [mov('2026-12-15', -80, 'Pix enviado FULANA DE TAL')])), 'falta 1, sumiu 1');
});

test('o sinal conta: dinheiro que entrou não é o que saiu', () => {
  const abas = abasBase();
  conta(abas, '2026-12-10', 80, 'Fulana', { tipo: 'receita', categoria: 'Salário', deQuem: 'Eduardo' });
  assert.equal(resumo(conferir(abas, [mov('2026-12-10', -80, 'Pix enviado FULANA DE TAL')])), 'falta 1, sumiu 1');
});

test('perto do fechamento a fatura não é erro, até o banco dizer em qual caiu', () => {
  const abas = abasBase(), l = cartao(abas, '2026-12-27', 60, 'Loja Exemplo'), o = { hoje: '2026-12-30' };
  assert.equal(l.fatura, '2027-01');
  nada(conferir(abas, [noCartao('2026-12-28', 60, 'LOJA EXEMPLOSAO PAULOBRA')], o));
  const r = conferir(abas, [noCartao('2026-12-28', 60, 'LOJA EXEMPLOSAO PAULOBRA', { fatura: '2027-02' })], o);
  assert.equal(r.diferente[0].como, 'outra fatura');
  const c = C.corrigir(r, r.diferente[0]);
  assert.deepEqual([c.oque, c.de, c.para], ['fatura', '2027-01', '2027-02']);
  // A data errada por um dia é o que jogou a compra na outra fatura: ela vai junto.
  assert.deepEqual(c.linhas[0].dados, { fatura: '2027-02', data: '2026-12-28' });
});

test('fatura diferente, com a data certa: só a fatura muda', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-27', 60, 'Loja Exemplo');
  const r = conferir(abas, [noCartao('2026-12-27', 60, 'LOJA EXEMPLOSAO PAULOBRA', { fatura: '2027-02' })], { hoje: '2026-12-30' });
  assert.deepEqual(C.corrigir(r, r.diferente[0]).linhas[0].dados, { fatura: '2027-02' });
});

test('de dois lançamentos iguais, cada um fica com o do dia mais perto', () => {
  const abas = abasBase(), a = cartao(abas, '2026-12-08', 20, 'Corrida'), b = cartao(abas, '2026-12-10', 20, 'Corrida');
  const r = conferir(abas, [noCartao('2026-12-10', 20, 'UBER *TRIPSAO PAULOBRA'), noCartao('2026-12-07', 20, 'UBER *TRIPSAO PAULOBRA')]);
  nada(r);
  const par = r.estado.pares.map(p => p.movs[0].data + ' ' + p.itens[0].codigo).sort();
  assert.deepEqual(par, ['2026-12-07 ' + a.codigo, '2026-12-10 ' + b.codigo]);
});

/* --------------------------------------------------------- falta no app */

test('o que está no banco e não está no app aparece no mesmo dia', () => {
  const r = conferir(abasBase(), [mov(HOJE, -136.08, 'PAGTO BOLETO CIA DE ENERGIA')]);
  assert.equal(resumo(r), 'falta 1');
  assert.equal(r.falta[0].c, -13608);
});

test('cartão que ninguém usa no app fica fora, e entra no dia do primeiro lançamento', () => {
  const abas = abasBase(), antes = noCartao('2026-12-05', 50, 'LOJA EXEMPLOSAO PAULOBRA'), depois = noCartao('2026-12-11', 70, 'OUTRA LOJASAO PAULOBRA');
  nada(conferir(abas, [antes, depois]));
  cartao(abas, '2026-12-10', 10, 'Café', {});
  const r = conferir(abas, [antes, depois, noCartao('2026-12-10', 10, 'CAFE MODELOSAO PAULOBRA')]);
  assert.deepEqual(r.falta.map(f => f.data), ['2026-12-11']);
});

test('nada de antes do dia em que a conferência começou', () => {
  const abas = abasBase();
  conta(abas, '2026-12-09', 15, 'Lanche');
  conta(abas, '2026-12-12', 250, 'Almoço');
  const r = conferir(abas, [mov('2026-12-08', -99, 'Pix enviado FULANA DE TAL'), mov('2026-12-11', -33, 'Pix enviado BELTRANA')], { desde: '2026-12-10' });
  assert.deepEqual([r.falta.map(f => f.data), r.sumiu.map(s => s.data)], [['2026-12-11'], ['2026-12-12']]);
});

test('três ou mais vezes no mesmo lugar e no mesmo dia viram uma linha, com a soma', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  const vez = v => noCartao('2026-12-15', v, 'PAYU *PATINETESAO PAULOBRA');
  const r = conferir(abas, [vez(3.5), vez(4.2), vez(6), noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA')]);
  assert.equal(resumo(r), 'falta 1');
  assert.deepEqual([r.falta[0].vezes, r.falta[0].c], [3, 1370]);
  assert.equal(C.sugerir(r, r.falta[0]).valorCent, 1370);
});

test('pagamento recebido no cartão, aplicação automática e valor zero não são compra', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  nada(conferir(abas, [
    noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), noCartao('2026-12-05', -900, 'PAGAMENTO COM SALDO'), noCartao('2026-12-05', -10, 'QUALQUER TEXTO', { op: 'PAGAMENTO_FATURA' }),
    mov('2026-12-06', -500, 'APLICACAO AUTOMATICA'), mov('2026-12-07', 500, 'RESGATE AUTOMATICO'), mov('2026-12-07', 0, 'SALDO DO DIA')
  ]));
});

test('compra e cancelamento que se anulam não faltam no app', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  nada(conferir(abas, [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), noCartao('2026-12-10', 200, 'LOJA EXEMPLOSAO PAULOBRA'), noCartao('2026-12-12', -200, 'CANCELAMENTO DE COMPRA - LOJA EXEMPLOSAO PAULOBRA')]));
});

/* ------------------------------------------------------- falta no banco */

test('o que está no app espera três dias para o banco mostrar, ou cinco na parcelada', () => {
  const abas = abasBase();
  conta(abas, '2026-12-10', 80, 'Fulana');
  parcelada(abas, { data: '2026-12-10', valor: 300, n: 3, conta: CARTAO, nome: 'Tênis' });
  const em = hoje => conferir(abas, [], { hoje }).sumiu.map(s => s.item.nome).sort();
  assert.deepEqual(em('2026-12-12'), []);
  assert.deepEqual(em('2026-12-13'), ['Fulana']);
  assert.deepEqual(em('2026-12-14'), ['Fulana']);
  assert.deepEqual(em('2026-12-15'), ['Fulana', 'Tênis']);
});

test('com a conexão parada, a espera conta até o último dia que o banco mandou', () => {
  const abas = abasBase();
  conta(abas, '2026-12-10', 80, 'Fulana');
  assert.equal(conferir(abas, [], { ate: { [CONTA]: '2026-12-11' } }).sumiu.length, 0);
  assert.equal(conferir(abas, [], { ate: { [CONTA]: '2026-12-13' } }).sumiu.length, 1);
});

test('previsto, ajuste e lançamento com data futura não são cobrados do banco', () => {
  const abas = abasBase();
  conta(abas, '2026-12-05', 80, 'Conta de luz', { situacao: 'previsto' });
  conta(abas, '2026-12-05', 12, 'Ajuste', { tipo: 'ajuste' });
  parcelada(abas, { data: '2026-12-25', valor: 300, n: 3, conta: CARTAO });
  nada(conferir(abas, []));
});

test('lançado duas vezes: a repetida aponta para a que o banco tem', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-10', 80, 'Loja Exemplo');
  cartao(abas, '2026-12-10', 80, 'Loja Exemplo');
  const r = conferir(abas, [noCartao('2026-12-10', 80, 'LOJA EXEMPLOSAO PAULOBRA')]);
  assert.equal(resumo(r), 'sumiu 1');
  assert.equal(r.sumiu[0].gemeo.nome, 'Loja Exemplo');
});

test('cobrado duas vezes pela loja: a cobrança a mais aponta para a que já casou', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-10', 80, 'Loja Exemplo');
  const r = conferir(abas, [noCartao('2026-12-10', 80, 'LOJA EXEMPLOSAO PAULOBRA'), noCartao('2026-12-10', 80, 'LOJA EXEMPLOSAO PAULOBRA')]);
  assert.equal(resumo(r), 'falta 1');
  assert.ok(r.falta[0].gemeo);
});

/* --------------------------------------------------------- outro valor */

test('mesmo lugar e valor perto: está diferente, e a correção leva o valor do banco', () => {
  const abas = abasBase(), l = cartao(abas, '2026-12-10', 154, 'Mercado Modelo');
  const r = conferir(abas, [noCartao('2026-12-10', 145, 'MERCADO MODELOSAO PAULOBRA')]);
  assert.equal(r.diferente[0].como, 'outro valor');
  assert.equal(r.diferente[0].dif, -900);
  const c = C.corrigir(r, r.diferente[0]);
  assert.deepEqual([c.oque, c.de, c.para, c.linhas[0].linha.codigo, c.linhas[0].dados], ['valor', 15400, 14500, l.codigo, { valor: 145 }]);
});

test('a corrida de hoje, que o banco ainda não mostrou, não é a de ontem com o valor errado', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  cartao(abas, HOJE, 24.9, 'Uber');
  const r = conferir(abas, [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), noCartao('2026-12-19', 17.4, 'UBER *TRIPSAO PAULOBRA')]);
  assert.equal(resumo(r), 'falta 1');
  assert.equal(r.falta[0].parecido.nome, 'Uber');
});

test('nomes que não combinam e valor parecido, no mesmo dia: pergunta', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-10', 52, 'Presente');
  const r = conferir(abas, [noCartao('2026-12-10', 49.9, 'BAZAR MODELOSAO PAULOBRA')]);
  assert.equal(resumo(r), 'perguntas 1');
  assert.equal(r.perguntas[0].dif, -210);
});

test('o pagamento da fatura é um por mês: se o valor não bate, é o mesmo', () => {
  const abas = abasBase();
  conta(abas, '2026-12-05', 900, 'Pagamento da fatura', { tipo: 'pagamento de fatura', destino: CARTAO, fatura: '2026-12' });
  const r = conferir(abas, [mov('2026-12-07', -950.25, 'Fatura paga CARTAO EXEMPLO')]);
  assert.equal(r.diferente[0].como, 'outro valor');
  assert.deepEqual(C.corrigir(r, r.diferente[0]).linhas[0].dados, { valor: 950.25 });
});

/* ---------------------------------------------------------- outra conta */

test('mais de um sem par no dia: pergunta pelo de valor mais parecido, e não pela soma de todos', () => {
  const abas = abasBase();
  conta(abas, '2026-12-10', 98.9, 'Remédio'); conta(abas, '2026-12-10', 20, 'Doce'); conta(abas, '2026-12-10', 300, 'Presente');
  const r = conferir(abas, [mov('2026-12-10', -89.9, 'DROGARIA EXEMPLO'), mov('2026-12-10', -55, 'LOJA EXEMPLO')]);
  assert.deepEqual(r.perguntas.map(p => [p.movs.map(b => b.texto), p.itens.map(a => a.nome)]), [[['DROGARIA EXEMPLO'], ['Remédio']]]);
  assert.deepEqual(r.sumiu.map(s => s.item.nome).sort(), ['Doce', 'Presente']);
});

test('lançado em outra conta: com o nome combinando, está diferente, e sem ele, pergunta', () => {
  const abas = abasBase();
  lanc(abas, { data: '2026-12-10', valor: 63.4, nome: 'Farmácia Modelo', conta: 'VR Eduardo' });
  lanc(abas, { data: '2026-12-12', valor: 41.7, nome: 'Almoço', conta: 'VR Eduardo' });
  const r = conferir(abas, [mov('2026-12-10', -63.4, 'COMPRA CARTAO DEB FARMACIA MODELO'), mov('2026-12-12', -41.7, 'COMPRA CARTAO DEB CANTINA')]);
  assert.equal(resumo(r), 'diferente 1, perguntas 1');
  const c = C.corrigir(r, r.diferente[0]);
  assert.deepEqual([c.oque, c.de, c.para], ['conta', 'VR Eduardo', CONTA]);
  assert.deepEqual(c.linhas[0].dados, { conta: CONTA, fatura: '', situacao: 'efetivado' });
});

test('da conta para o cartão, a correção já leva a fatura', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  conta(abas, '2026-12-10', 63.4, 'Farmácia Modelo');
  const r = conferir(abas, [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), noCartao('2026-12-10', 63.4, 'FARMACIA MODELOSAO PAULOBRA')]);
  assert.deepEqual(C.corrigir(r, r.diferente[0]).linhas[0].dados, { conta: CARTAO, fatura: '2027-01', situacao: 'efetivado' });
});

/* ------------------------------------------------------------- as somas */

test('compras do dia lançadas numa só: junta sozinho, com qualquer nome, e mostra o que juntou', () => {
  const abas = abasBase(), l = cartao(abas, '2026-12-18', 97.4, 'Passeio');
  const ms = [noCartao('2026-12-18', 52.9, 'CANTINA MODELOSAO PAULOBRA'), noCartao('2026-12-18', 30, 'POSTO EXEMPLOSAO PAULOBRA'), noCartao('2026-12-18', 14.5, 'SORVETE MODELOSAO PAULOBRA')];
  const r = conferir(abas, ms);
  assert.equal(resumo(r), 'juntei 1');
  assert.equal(r.total, 0);
  assert.deepEqual([r.juntei[0].movs.length, r.juntei[0].itens[0].codigo], [3, l.codigo]);
  // Depois de uns dias, sai da tela.
  nada(conferir(abas, ms, { hoje: '2026-12-29' }));
});

test('uma compra do banco lançada em pedaços também se junta', () => {
  const abas = abasBase();
  conta(abas, '2026-12-18', 120, 'Mercado');
  conta(abas, '2026-12-18', 35.5, 'Ração');
  assert.equal(resumo(conferir(abas, [mov('2026-12-18', -155.5, 'COMPRA CARTAO DEB ATACADO MODELO')])), 'juntei 1');
});

test('dois jeitos de fechar a mesma soma: pergunta em vez de escolher', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-18', 50, 'Passeio');
  const ms = [[20, 'LOJA UMSAO PAULOBRA'], [30, 'LOJA DOISSAO PAULOBRA'], [15, 'LOJA TRESSAO PAULOBRA'], [35, 'LOJA QUATROSAO PAULOBRA']].map(([v, t]) => noCartao('2026-12-18', v, t));
  const r = conferir(abas, ms);
  assert.equal(r.juntei.length, 0);
  assert.equal(r.perguntas.length, 1);
  assert.equal(r.perguntas[0].dif, 0);
});

test('dois jeitos, mas um com tudo do mesmo lugar: fica com ele', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-18', 50, 'Patinete');
  const ms = [[20, 'PAYU *PATINETESAO PAULOBRA'], [30, 'PAYU *PATINETESAO PAULOBRA'], [15, 'LOJA TRESSAO PAULOBRA'], [35, 'LOJA QUATROSAO PAULOBRA']].map(([v, t]) => noCartao('2026-12-18', v, t));
  const r = conferir(abas, ms);
  assert.equal(r.juntei.length, 1);
  assert.deepEqual(r.juntei[0].movs.map(b => b.c).sort(), [2000, 3000]);
  assert.equal(r.falta.length, 2);
});

test('valor de um dia não entra na soma de outro dia, e o que casa um a um não vira pedaço', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-10', 50, 'Passeio');
  cartao(abas, '2026-12-14', 20, 'Borracharia');
  const r = conferir(abas, [noCartao('2026-12-10', 30, 'LOJA UMSAO PAULOBRA'), noCartao('2026-12-14', 20, 'LOJA DOISSAO PAULOBRA')]);
  assert.equal(r.juntei.length, 0);
  assert.deepEqual(r.falta.map(f => f.c), [3000]);
});

test('três compras de um lugar em dias seguidos, lançadas juntas no último', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-13', 24, 'Café da semana');
  const r = conferir(abas, ['2026-12-11', '2026-12-12', '2026-12-13'].map(d => noCartao(d, 8, 'CAFE MODELOSAO PAULOBRA')));
  assert.equal(r.total, 0);
});

/* --------------------------------------------------- compras parceladas */

test('as parcelas do banco viram uma compra, e a mesma do app bate inteira', () => {
  const abas = abasBase();
  parcelada(abas, { data: '2026-12-10', valor: 1000, n: 3, conta: CARTAO, nome: 'Geladeira' });
  nada(conferir(abas, parcelas('2026-12-10', 1000, 3, 'LOJA*EXEMP', 1)));
  nada(conferir(abas, parcelas('2026-12-10', 1000, 3, 'LOJA*EXEMP', 3)));
});

test('sem a data da compra nem a fatura, a parcela ainda acha a compra dela', () => {
  const abas = abasBase('2026-10-01');
  parcelada(abas, { data: '2026-10-10', valor: 1000, n: 5, conta: CARTAO, nome: 'Geladeira' });
  const ms = [1, 2, 3].map(k => noCartao(R.somaMeses('2026-10-28', k - 1).replace('2026-10-28', '2026-10-10'), 200, 'LOJA*EXEMP0' + k + '/05'));
  nada(conferir(abas, ms, { desde: '2026-10-01' }));
});

test('duas compras no mesmo lugar, com o mesmo número de parcelas, não se misturam', () => {
  const abas = abasBase();
  parcelada(abas, { data: '2026-12-10', valor: 300, n: 3, conta: CARTAO, nome: 'Tênis' });
  parcelada(abas, { data: '2026-12-12', valor: 450, n: 3, conta: CARTAO, nome: 'Mochila' });
  nada(conferir(abas, parcelas('2026-12-10', 300, 3, 'LOJA*EXEMP').concat(parcelas('2026-12-12', 450, 3, 'LOJA*EXEMP'))));
});

test('parcelada que falta no app aparece uma vez só, com o total e as parcelas', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  const r = conferir(abas, parcelas('2026-12-10', 1000, 3, 'LOJA*EXEMP', 2).concat(noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA')));
  assert.equal(resumo(r), 'falta 1');
  const s = C.sugerir(r, r.falta[0]);
  assert.deepEqual([r.falta[0].c, s.parcelas, s.valorCent, s.data], [100000, 3, 100000, '2026-12-10']);
});

test('parcela de compra de antes da conferência não aparece', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  nada(conferir(abas, [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), noCartao('2026-12-15', 99, 'LOJA ANTIGA', { parcela: '4/10', comprada: '2026-09-15' })]));
});

test('compra parcelada lançada item por item se junta pela soma', () => {
  const abas = abasBase();
  [['Livros', 125.7], ['Jogos', 184.9], ['Mala', 333.2]].forEach(([nome, valor]) => parcelada(abas, { data: '2026-12-15', valor, n: 6, conta: CARTAO, nome }));
  const r = conferir(abas, parcelas('2026-12-15', 643.8, 6, 'LOJA*EXEMP'));
  assert.equal(resumo(r), 'juntei 1');
  assert.equal(r.juntei[0].itens.length, 3);
});

test('faltou lançar um item da compra: mostra quanto falta para fechar', () => {
  const abas = abasBase();
  [['Livros', 125.7], ['Jogos', 184.9], ['Mala', 333.2]].forEach(([nome, valor]) => parcelada(abas, { data: '2026-12-15', valor, n: 6, conta: CARTAO, nome, categoria: 'Lazer' }));
  const r = conferir(abas, parcelas('2026-12-15', 690, 6, 'LOJA*EXEMP'));
  assert.equal(resumo(r), 'diferente 1');
  assert.deepEqual([r.diferente[0].como, r.diferente[0].dif], ['incompleta', 4620]);
  const c = C.corrigir(r, r.diferente[0]);
  assert.equal(c.oque, 'falta');
  assert.deepEqual([c.lancar.valorCent, c.lancar.parcelas, c.lancar.data, c.lancar.categoria, c.lancar.conta], [4620, 6, '2026-12-15', 'Lazer', CARTAO]);
});

test('o cartão mostra a parcelada inteira antes de dividir: não é erro', () => {
  const abas = abasBase();
  parcelada(abas, { data: '2026-12-18', valor: 600, n: 3, conta: CARTAO, nome: 'Tênis' });
  nada(conferir(abas, [noCartao('2026-12-18', 600, 'LOJA EXEMPLOSAO PAULOBRA')]));
});

test('número de parcelas diferente: a correção refaz a compra', () => {
  const abas = abasBase(), l = cartao(abas, '2026-12-10', 600, 'Tênis');
  const r = conferir(abas, parcelas('2026-12-10', 600, 3, 'LOJA*EXEMP'));
  assert.equal(r.diferente[0].como, 'outras parcelas');
  const c = C.corrigir(r, r.diferente[0]);
  assert.deepEqual([c.oque, c.de, c.para], ['parcelas', 1, 3]);
  assert.deepEqual([c.refazer.codigo, c.refazer.modo, c.refazer.parcelas, c.refazer.valorCent], [l.codigo, 'linha', 3, 60000]);
});

test('só uma parcela lançada, como se fosse à vista: falta dizer que é parcelada', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-10', 200, 'Tênis');
  const r = conferir(abas, parcelas('2026-12-10', 600, 3, 'LOJA*EXEMP'));
  assert.equal(r.diferente[0].como, 'outras parcelas');
  assert.equal(C.corrigir(r, r.diferente[0]).refazer.valorCent, 60000);
});

test('corrigir a data ou a fatura da parcelada leva todas as parcelas, e mantém a que foi acertada à mão', () => {
  const abas = abasBase(), ls = parcelada(abas, { data: '2026-12-05', valor: 300, n: 3, conta: CARTAO, nome: 'Tênis' });
  ls[1].fatura = '2027-03';
  let r = conferir(abas, parcelas('2026-12-10', 300, 3, 'LOJA*EXEMP'));
  assert.equal(r.diferente[0].como, 'outra data');
  assert.deepEqual(C.corrigir(r, r.diferente[0]).linhas.map(x => x.dados), [{ data: '2026-12-10' }, { data: '2027-01-10' }, { data: '2027-02-10' }]);
  r = conferir(abas, parcelas('2026-12-05', 300, 3, 'LOJA*EXEMP').map(m => Object.assign(m, { fatura: '2027-02' })));
  assert.equal(r.diferente[0].como, 'outra fatura');
  assert.deepEqual(C.corrigir(r, r.diferente[0]).linhas.map(x => x.dados), [{ fatura: '2027-02' }, { fatura: '2027-04' }, { fatura: '2027-04' }]);
});

test('corrigir o valor da parcelada refaz cada parcela, com o centavo que sobra na primeira', () => {
  const abas = abasBase();
  parcelada(abas, { data: '2026-12-05', valor: 1000, n: 3, conta: CARTAO, nome: 'Loja Exemplo' });
  const r = conferir(abas, parcelas('2026-12-05', 1010, 3, 'LOJA EXEMPLO', 3));
  assert.equal(r.diferente[0].como, 'outro valor');
  assert.deepEqual(C.corrigir(r, r.diferente[0]).linhas.map(x => x.dados.valor), [336.68, 336.66, 336.66]);
});

/* ----------------------------------------------- IOF, rendimento e contas do mês */

test('compra no exterior com o IOF dela casa com o lançamento que soma os dois', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-10', 103.5, 'Assinatura');
  nada(conferir(abas, [noCartao('2026-12-10', 100, 'SITE EXEMPLOSAN FRANCISCOUSA'), noCartao('2026-12-10', 3.5, 'IOF INTERNACIONAL - SITE EXEMPLOSAN FRANCISCOUSA')]));
});

test('rendimento de centavos não aparece todo dia: vira uma linha só, depois que o mês acaba', () => {
  const abas = abasBase(), ms = [['2026-12-04', 0.02], ['2026-12-11', 0.05], ['2026-12-29', 0.11]].map(([d, v]) => mov(d, v, 'REND PAGO APLIC AUT MAIS'));
  nada(conferir(abas, ms, { hoje: '2026-12-31' }));
  const r = conferir(abas, ms, { hoje: '2027-01-01' });
  assert.deepEqual(r.falta.map(f => f.c), [18]);
  assert.deepEqual([C.sugerir(r, r.falta[0]).tipo, C.sugerir(r, r.falta[0]).nome], ['receita', 'Rendimento']);
  conta(abas, '2026-12-31', 0.18, 'Rendimento do mês', { tipo: 'receita', categoria: 'Salário', deQuem: 'Eduardo' });
  nada(conferir(abas, ms, { hoje: '2027-01-02' }));
});

test('conta do mês que espera o Paguei: falta confirmar, e não lançar outra', () => {
  const abas = abasBase();
  const r0 = rec(abas, { nome: 'Companhia de Energia', conta: CONTA, inicio: '2026-12-15', valor: 120, valorE: 'estimado' });
  const r = conferir(abas, [mov('2026-12-16', -136.08, 'PAGTO BOLETO COMPANHIA DE ENERGIA')]);
  assert.equal(resumo(r), 'falta 1');
  assert.equal(r.falta[0].pendencia.recorrencia, r0.codigo);
  const s = C.sugerir(r, r.falta[0]);
  assert.deepEqual([s.confirma.nome, s.valorCent, s.data, s.categoria], ['Companhia de Energia', 13608, '2026-12-16', 'Moradia']);
});

test('conta do mês com um nome que ninguém conhece: vale o valor quase igual ou, na estimada, o tipo de empresa', () => {
  const abas = abasBase();
  rec(abas, { nome: 'Internet', categoria: 'Moradia', valor: 120, conta: CONTA, inicio: '2026-12-10' });
  rec(abas, { nome: 'Luz', categoria: 'Moradia', valor: 210, valorE: 'estimado', conta: CONTA, inicio: '2026-12-12' });
  const nomes = (...movs) => conferir(abas, movs).falta.map(f => f.pendencia && f.pendencia.nome);
  assert.deepEqual(nomes(mov('2026-12-11', -119.9, 'FIBRA RAPIDA')), ['Internet']);
  assert.deepEqual(nomes(mov('2026-12-14', -187.35, 'COMPANHIA DE ENERGIA')), ['Luz']);
  // Outro valor, outro tipo de empresa ou longe do dia: é um gasto como outro qualquer.
  assert.deepEqual(nomes(mov('2026-12-11', -110, 'FIBRA RAPIDA')), [null]);
  assert.deepEqual(nomes(mov('2026-12-14', -187.35, 'LOJA DE TINTAS')), [null]);
  assert.deepEqual(nomes(mov('2026-12-18', -119.9, 'FIBRA RAPIDA')), [null]);
  // O lugar que já tem nome no app não vira a conta do mês.
  conta(abas, '2026-12-01', 80, 'Presente'); conta(abas, '2026-12-04', 95, 'Presente');
  const visto = [mov('2026-12-01', -80, 'LOJA DE BRINQUEDOS'), mov('2026-12-04', -95, 'LOJA DE BRINQUEDOS')];
  assert.deepEqual(nomes(...visto, mov('2026-12-11', -119.9, 'LOJA DE BRINQUEDOS')), [null]);
});

test('pago no mês seguinte: a confirmação fica no mês da conta', () => {
  const abas = abasBase();
  rec(abas, { nome: 'Companhia de Energia', conta: CONTA, inicio: '2026-12-29', valor: 136.08 });
  const r = conferir(abas, [mov('2027-01-04', -136.08, 'PAGTO BOLETO COMPANHIA DE ENERGIA')], { hoje: '2027-01-05' });
  assert.equal(C.sugerir(r, r.falta[0]).data, '2026-12-31');
});

test('a recorrência que entra sozinha ainda vai entrar: não falta nada', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  rec(abas, { nome: 'Assinatura Modelo', conta: CARTAO, inicio: '2026-12-21', valor: 39.9, categoria: 'Assinaturas' });
  nada(conferir(abas, [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), noCartao('2026-12-20', 39.9, 'ASSINATURA MODELOSAO PAULOBRA')]));
});

test('o que o app lançou sozinho tem a data combinada, e a cobrança pode vir dias depois', () => {
  const abas = abasBase(), r0 = rec(abas, { nome: 'Assinatura Modelo', conta: CARTAO, inicio: '2026-12-10', valor: 39.9, lancadaAte: '2026-12-10' });
  cartao(abas, '2026-12-10', 39.9, 'Assinatura Modelo', { recorrencia: r0.codigo, criadoPor: 'automático' });
  nada(conferir(abas, [noCartao('2026-12-17', 39.9, 'ASSINATURA MODELOSAO PAULOBRA')]));
});

test('planejado ligado que virou compra: falta confirmar o planejado', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  plan(abas, { nome: 'Sofá', valor: 1200, data: '2026-12-18', conta: CARTAO, parcelas: 3, ligado: 'sim' });
  const r = conferir(abas, parcelas('2026-12-17', 1200, 3, 'LOJA*MOVEIS').concat(noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA')));
  assert.equal(r.falta[0].pendencia.nome, 'Sofá');
});

test('gasto de um plano que só tem o mês: qualquer dia dele serve, com o nome ou com o valor exato', () => {
  const abas = abasBase(), p = plano(abas, { nome: 'Mudança', situacao: 'valendo', mes: '2026-12' });
  cartao(abas, '2026-12-01', 5, 'Café');
  gasto(abas, p, { nome: 'Frete Exemplo', valor: 800, conta: CONTA }); gasto(abas, p, { nome: 'Pintura', valor: 1234.56, conta: CONTA }); gasto(abas, p, { nome: 'Sem conta', valor: 77, conta: '' });
  const achou = (...m) => conferir(abas, [noCartao('2026-12-01', 5, 'CAFE MODELOSAO PAULOBRA')].concat(m)).falta.map(f => f.pendencia && f.pendencia.nome).sort();
  assert.deepEqual(achou(mov('2026-12-04', -820, 'PAGTO FRETE EXEMPLO'), mov('2026-12-09', -1234.56, 'FULANO DE TAL')), ['Frete Exemplo', 'Pintura']);
  assert.deepEqual(achou(mov('2026-12-09', -1200, 'FULANO DE TAL')), [null], 'com outro nome e outro valor, é outro gasto');
  assert.deepEqual(achou(mov('2026-12-09', -77, 'FULANO DE TAL')), [null], 'o que ainda não tem conta não é procurado em nenhuma');
  const r = conferir(abas, [noCartao('2026-12-01', 5, 'CAFE MODELOSAO PAULOBRA'), mov('2026-12-04', -820, 'PAGTO FRETE EXEMPLO')]), s = C.sugerir(r, r.falta[0]);
  assert.deepEqual([s.confirma.planejado, s.valorCent, s.data], [true, 82000, '2026-12-04']);
});

test('gasto de todo mês de um plano: a confirmação e a correção da data ficam no mês dele', () => {
  const abas = abasBase(), p = plano(abas, { nome: 'Curso', situacao: 'valendo', mes: '2026-12' }), g = gasto(abas, p, { nome: 'Escola Exemplo', categoria: 'Lazer', valor: 150, conta: CONTA, data: '2026-12-30', meses: '', jeito: 'todo mês', parcelas: 2 });
  let r = conferir(abas, [mov('2027-01-02', -150, 'ESCOLA EXEMPLO')], { hoje: '2027-01-05' });
  assert.equal(r.falta[0].pendencia.nome, 'Escola Exemplo');
  assert.equal(C.sugerir(r, r.falta[0]).data, '2026-12-31');
  // Já lançado no dia combinado, e o banco cobrou no mês seguinte: a data não vai para lá.
  conta(abas, '2026-12-30', 150, 'Escola Exemplo', { categoria: 'Lazer', plano: g.codigo });
  r = conferir(abas, [mov('2027-01-04', -150, 'ESCOLA EXEMPLO')], { hoje: '2027-01-05' });
  assert.ok(!r.diferente.some(d => (C.corrigir(r, d) || { linhas: [] }).linhas.some(l => 'data' in l.dados)), 'não sugere levar para janeiro');
  // Um gasto que não é de todo mês pode mudar de mês à vontade.
  g.jeito = 'uma vez'; g.lancamento = abas.lancamentos[0].codigo;
  r = conferir(abas, [mov('2027-01-04', -150, 'ESCOLA EXEMPLO')], { hoje: '2027-01-05' });
  assert.deepEqual(r.diferente.map(d => C.corrigir(r, d).linhas[0].dados.data), ['2027-01-04']);
});

/* -------------------------------------------------- o que ele sugere */

// Um histórico curto: a farmácia com o nome que a pessoa dá, a corrida e o mercado.
function comHistorico() {
  const abas = abasBase('2026-11-01'), ms = [];
  [['2026-11-05', 60, 'Remédio', 'Saúde', 'Eduardo', 'DROGARIA MODELOSAO PAULOBRA'], ['2026-11-15', 45, 'Remédio', 'Saúde', 'Eduardo', 'DROGARIA MODELOSAO PAULOBRA'],
    ['2026-11-08', 210, 'Compras do mês', 'Alimentação', 'Casal', 'ATACADO EXEMPLOSAO PAULOBRA'], ['2026-11-22', 190, 'Compras do mês', 'Alimentação', 'Casal', 'ATACADO EXEMPLOSAO PAULOBRA']
  ].forEach(([d, v, nome, categoria, deQuem, texto]) => { cartao(abas, d, v, nome, { categoria, deQuem }); ms.push(noCartao(d, v, texto)); });
  return { abas, ms };
}
const sugestao = (abas, ms, o) => { const r = conferir(abas, ms, Object.assign({ desde: '2026-12-01' }, o)); assert.equal(r.falta.length, 1, resumo(r)); return C.sugerir(r, r.falta[0]); };

test('aprende o nome, a categoria e de quem é com o que já foi lançado naquele lugar', () => {
  const { abas, ms } = comHistorico(), s = sugestao(abas, ms.concat(noCartao('2026-12-18', 72.3, 'DROGARIA MODELOSAO PAULOBRA')));
  assert.deepEqual([s.tipo, s.nome, s.categoria, s.deQuem, s.valorCent, s.data, s.conta], ['despesa', 'Remédio', 'Saúde', 'Eduardo', 7230, '2026-12-18', CARTAO]);
});

test('lugar novo: o nome do extrato e a categoria do tipo de loja', () => {
  const { abas, ms } = comHistorico();
  const s = sugestao(abas, ms.concat(noCartao('2026-12-18', 18.4, 'UBER *TRIPSAO PAULOBRA')));
  assert.deepEqual([s.nome, s.categoria, s.deQuem], ['Uber', 'Transporte', 'Casal']);
  // Com a categoria da Pluggy, nem precisa reconhecer o nome.
  assert.equal(sugestao(abas, ms.concat(noCartao('2026-12-18', 18.4, 'XPTO 123SAO PAULOBRA', { cat: '18020000' }))).categoria, 'Saúde');
  assert.equal(sugestao(abas, ms.concat(noCartao('2026-12-18', 18.4, 'XPTO 123SAO PAULOBRA'))).categoria, '');
});

test('visto uma vez só, o nome da lista é o do extrato, e a categoria já vem', () => {
  const { abas, ms } = comHistorico();
  cartao(abas, '2026-12-05', 90, 'Presente da mãe', { categoria: 'Compras', deQuem: 'Eduardo' });
  const s = sugestao(abas, ms.concat(noCartao('2026-12-05', 90, 'BAZAR MODELOSAO PAULOBRA'), noCartao('2026-12-18', 33, 'BAZAR MODELOSAO PAULOBRA')));
  assert.deepEqual([s.nome, s.categoria, s.deQuem], ['Bazar Modelo', 'Compras', 'Eduardo']);
});

test('a divisão que não é a de sempre vai junto na sugestão', () => {
  const { abas, ms } = comHistorico();
  abas.lancamentos.filter(l => l.nome === 'Compras do mês').forEach(l => { l.parteE = R.real(Math.round(l.valor * 70)); l.parteG = R.real(Math.round(l.valor * 100) - Math.round(l.valor * 70)); });
  assert.equal(sugestao(abas, ms.concat(noCartao('2026-12-18', 230, 'ATACADO EXEMPLOSAO PAULOBRA'))).fracE, 0.7);
  assert.equal(sugestao(comHistorico().abas, ms.concat(noCartao('2026-12-18', 230, 'ATACADO EXEMPLOSAO PAULOBRA'))).fracE, null);
});

test('estorno no cartão: despesa negativa, com a cara da compra de onde veio', () => {
  const { abas, ms } = comHistorico(), s = sugestao(abas, ms.concat(noCartao('2026-12-18', -45, 'CANCELAMENTO DE COMPRA - DROGARIA MODELOSAO PAULOBRA')), {});
  assert.deepEqual([s.tipo, s.negativo, s.nome, s.valorCent, s.categoria, s.obs], ['despesa', true, 'Remédio', 4500, 'Saúde', 'estorno']);
});

test('Pix devolvido na conta: o gasto que ele desfaz, com o nome dele', () => {
  const abas = abasBase(), l = conta(abas, '2026-12-08', 50, 'Presente', { categoria: 'Lazer', deQuem: 'Eduardo' });
  ['DEVOLUCAO PIX LOJA DE FLORES', 'PIX DEVOLVIDO LOJA DE FLORES', 'ESTORNO PIX LOJA DE FLORES'].forEach(texto => {
    const r = conferir(abas, [mov('2026-12-08', -50, 'PIX ENVIADO LOJA DE FLORES'), mov('2026-12-10', 50, texto)]), s = C.sugerir(r, r.falta[0]);
    assert.deepEqual([s.tipo, s.nome, s.negativo, s.valorCent, s.categoria, s.deQuem, s.nomeNovo], ['despesa', l.nome, true, 5000, 'Lazer', 'Eduardo', false], texto);
  });
});

test('na conta: fatura paga, transferência, acerto e salário vêm com o tipo certo', () => {
  const abas = abasBase();
  abas.contas.push({ nome: 'Caixinha', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' });
  cartao(abas, '2026-12-02', 5, 'Café');
  const base = [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA')];
  let s = sugestao(abas, base.concat(mov('2026-12-04', -900, 'Fatura paga CARTAO EXEMPLO')));
  assert.deepEqual([s.tipo, s.destino, s.fatura, s.nome], ['pagamento de fatura', CARTAO, '2026-12', 'Pagamento da fatura']);
  s = sugestao(abas, base.concat(mov('2026-12-10', -300, 'Pix enviado EDUARDO DA SILVA', { cat: '04020000' })));
  assert.deepEqual([s.tipo, s.conta, s.destino, s.deQuem], ['transferência', CONTA, 'Caixinha', '']);
  s = sugestao(abas, base.concat(mov('2026-12-10', 300, 'RESGATE CAIXINHA')));
  assert.deepEqual([s.tipo, s.conta, s.destino], ['transferência', 'Caixinha', CONTA]);
  s = sugestao(abas, base.concat(mov('2026-12-10', -80, 'Pix enviado GEOVANA DA SILVA')));
  assert.deepEqual([s.tipo, s.conta, s.destino], ['acerto', CONTA, 'Nubank Geovana']);
  s = sugestao(abas, base.concat(mov('2026-12-10', 80, 'Pix recebido GEOVANA DA SILVA')));
  assert.deepEqual([s.tipo, s.conta, s.destino], ['acerto', 'Nubank Geovana', CONTA]);
  s = sugestao(abas, base.concat(mov('2026-12-05', 5000, 'PAGAMENTO DE SALARIO EMPRESA MODELO')));
  assert.deepEqual([s.tipo, s.nome, s.categoria, s.deQuem], ['receita', 'Salário', 'Salário', 'Eduardo']);
});

test('quem não usa o cartão no app lança a fatura como despesa, e a sugestão segue isso', () => {
  const abas = abasBase('2026-11-01');
  conta(abas, '2026-11-05', 700, 'Cartão da loja', { categoria: 'Compras' });
  conta(abas, '2026-12-05', 710, 'Cartão da loja', { categoria: 'Compras' });
  const s = sugestao(abas, [mov('2026-11-05', -700, 'Fatura paga CARTAO EXEMPLO'), mov('2026-12-05', -710, 'Fatura paga CARTAO EXEMPLO'), mov('2026-12-19', -650, 'Fatura paga CARTAO EXEMPLO')]);
  assert.deepEqual([s.tipo, s.nome, s.categoria], ['despesa', 'Cartão da loja', 'Compras']);
});

test('a fatura que o banco diz vai junto quando não é a da data', () => {
  const { abas, ms } = comHistorico();
  assert.equal(sugestao(abas, ms.concat(noCartao('2026-12-18', 40, 'LOJA EXEMPLOSAO PAULOBRA', { fatura: '2027-01' }))).fatura, '');
  assert.equal(sugestao(abas, ms.concat(noCartao('2026-12-18', 40, 'LOJA EXEMPLOSAO PAULOBRA', { fatura: '2027-02' }))).fatura, '2027-02');
});

test('o que a sugestão lança bate com o banco na conferência seguinte', () => {
  const { abas, ms } = comHistorico();
  const novos = [noCartao('2026-12-18', 72.3, 'DROGARIA MODELOSAO PAULOBRA'), noCartao('2026-12-19', 40, 'LOJA EXEMPLOSAO PAULOBRA', { fatura: '2027-02' }), mov('2026-12-19', -55, 'Pix enviado BELTRANO')]
    .concat(parcelas('2026-12-17', 1000, 3, 'LOJA*EXEMP', 2));
  const r = conferir(abas, ms.concat(novos));
  assert.equal(r.falta.length, 4);
  r.falta.map(f => C.sugerir(r, f)).forEach(s => {
    if (s.parcelas > 1) parcelada(abas, { data: s.data, valor: R.real(s.valorCent), n: s.parcelas, conta: s.conta, nome: s.nome });
    else lanc(abas, { data: s.data, valor: R.real(s.valorCent), nome: s.nome, conta: s.conta, fatura: s.fatura });
  });
  nada(conferir(abas, ms.concat(novos)));
});

/* ------------------------------------------------------- as decisões */

test('"Não lançar" tira da lista, e a parcelada inteira some mesmo com as parcelas seguintes', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  const ms = [noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), mov('2026-12-10', -80, 'Pix enviado FULANA DE TAL')].concat(parcelas('2026-12-10', 300, 3, 'LOJA*EXEMP', 3));
  let r = conferir(abas, ms.slice(0, 3));
  assert.equal(r.falta.length, 2);
  const decisoes = r.falta.map(f => C.decidir('ignora', f.movs));
  nada(conferir(abas, ms, { decisoes }));
});

test('"Está certo assim" vale para aquele lançamento, e para a compra inteira na parcelada', () => {
  const abas = abasBase();
  conta(abas, '2026-12-05', 80, 'Fulana');
  parcelada(abas, { data: '2026-12-05', valor: 300, n: 3, conta: CARTAO, nome: 'Tênis' });
  const r = conferir(abas, []);
  assert.equal(r.sumiu.length, 2);
  nada(conferir(abas, [], { decisoes: r.sumiu.map(s => C.decidir('certo', [], [s.item])) }));
});

test('"Não é a mesma compra" separa aquele conjunto, e só ele', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-18', 97.4, 'Passeio');
  const ms = [noCartao('2026-12-18', 52.9, 'CANTINA MODELOSAO PAULOBRA'), noCartao('2026-12-18', 44.5, 'POSTO EXEMPLOSAO PAULOBRA')];
  const r = conferir(abas, ms, { hoje: '2026-12-21' });
  const separa = C.decidir('separa', r.juntei[0].movs, r.juntei[0].itens);
  assert.equal(resumo(conferir(abas, ms, { hoje: '2026-12-21', decisoes: [separa] })), 'falta 2, sumiu 1');
  // Juntar depois, à mão, desfaz a separação. E o contrário também.
  const junta = C.decidir('junta', r.juntei[0].movs, r.juntei[0].itens, { dif: 0 });
  nada(conferir(abas, ms, { hoje: '2026-12-21', decisoes: [separa, junta] }));
  assert.equal(conferir(abas, ms, { hoje: '2026-12-21', decisoes: [junta, separa] }).falta.length, 2);
});

test('depois de um não, a outra soma possível vira pergunta, e depois de dois ninguém insiste', () => {
  const abas = abasBase();
  ['Papelaria', 'Doce', 'Pão'].forEach(nome => conta(abas, '2026-12-10', 20, nome));
  conta(abas, '2026-12-10', 30, 'Presente');
  const ms = [mov('2026-12-10', -50, 'LOJA CENTRAL')], decisoes = [], ver = () => conferir(abas, ms, { decisoes });
  for (let i = 0; i < 2; i++) {
    const r = ver();
    assert.deepEqual([r.juntei.length, r.perguntas.length], [0, 1]);
    decisoes.push(C.decidir('separa', r.perguntas[0].movs, r.perguntas[0].itens));
  }
  assert.equal(resumo(ver()), 'falta 1, sumiu 4');
});

test('dizer não para uma pergunta de valor parecido não vira outra pergunta com o resto do dia', () => {
  const abas = abasBase();
  conta(abas, '2026-12-10', 98.9, 'Remédio'); conta(abas, '2026-12-10', 20, 'Doce');
  const ms = [mov('2026-12-10', -89.9, 'DROGARIA EXEMPLO')], r = conferir(abas, ms);
  assert.equal(resumo(r), 'sumiu 1, perguntas 1');
  assert.equal(resumo(conferir(abas, ms, { decisoes: [C.decidir('separa', r.perguntas[0].movs, r.perguntas[0].itens)] })), 'falta 1, sumiu 2');
});

test('juntar à mão com valor diferente mostra o que falta, até a pessoa dizer que está certo', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-05', 100, 'Passeio');
  const ms = [noCartao('2026-12-12', 60, 'CANTINA MODELOSAO PAULOBRA'), noCartao('2026-12-13', 45, 'POSTO EXEMPLOSAO PAULOBRA')];
  let r = conferir(abas, ms);
  assert.equal(resumo(r), 'falta 2, sumiu 1');
  assert.deepEqual(C.candidatos(r, r.falta[0]).map(a => a.nome), ['Passeio']);
  assert.equal(C.candidatos(r, r.sumiu[0]).length, 2);
  const movs = r.falta.map(f => f.mov), itens = [r.sumiu[0].item];
  r = conferir(abas, ms, { decisoes: [C.decidir('junta', movs, itens, { dif: 0 })] });
  assert.deepEqual([resumo(r), r.diferente[0].como, r.diferente[0].dif], ['diferente 1', 'incompleta', 500]);
  const aceita = C.decidir('junta', r.diferente[0].movs, r.diferente[0].itens, { dif: 500, aceita: true });
  nada(conferir(abas, ms, { decisoes: [aceita] }));
  // Se alguém mudar o valor depois, volta a aparecer.
  abas.lancamentos[0].valor = 90;
  abas.lancamentos[0].parteE = 45; abas.lancamentos[0].parteG = 45;
  assert.equal(resumo(conferir(abas, ms, { decisoes: [aceita] })), 'diferente 1');
});

test('"Está certo assim" numa conta diferente não faz o movimento voltar como falta', () => {
  const abas = abasBase();
  lanc(abas, { data: '2026-12-10', valor: 63.4, nome: 'Farmácia Modelo', conta: 'VR Eduardo' });
  const ms = [mov('2026-12-10', -63.4, 'COMPRA CARTAO DEB FARMACIA MODELO')], r = conferir(abas, ms), d = r.diferente[0];
  nada(conferir(abas, ms, { decisoes: [C.decidir('junta', d.movs, d.itens, { dif: d.dif, aceita: true })] }));
});

test('lançamento apagado depois de juntado: a decisão deixa de valer e o movimento volta', () => {
  const abas = abasBase(), l = conta(abas, '2026-12-05', 100, 'Fulana'), ms = [mov('2026-12-19', -100, 'Pix enviado BELTRANO')];
  const r = conferir(abas, ms), decisoes = [C.decidir('junta', r.falta[0].movs, [r.sumiu[0].item], { dif: 0 })];
  nada(conferir(abas, ms, { decisoes }));
  abas.lancamentos = abas.lancamentos.filter(x => x !== l);
  assert.equal(resumo(conferir(abas, ms, { decisoes })), 'falta 1');
});

test('banco reconectado, com códigos novos: as decisões acham os movimentos pelo retrato', () => {
  const abas = abasBase();
  const ms = [mov('2026-12-10', -80, 'Pix enviado FULANA DE TAL'), mov('2026-12-10', -80, 'Pix enviado FULANA DE TAL'), mov('2026-12-11', -35, 'Pix enviado BELTRANO')];
  const r = conferir(abas, ms), decisoes = r.falta.filter(f => f.c === -8000).slice(0, 1).map(f => C.decidir('ignora', f.movs));
  const outros = ms.map(m => Object.assign({}, m, { id: 'novo' + m.id }));
  assert.deepEqual(conferir(abas, outros, { decisoes }).falta.map(f => f.c).sort(), [-3500, -8000].sort());
});

/* --------------------------------------------------- o aviso do celular */

test('o aviso conta tudo e mostra a novidade mais importante', () => {
  const abas = abasBase();
  conta(abas, '2026-12-05', 20, 'Padaria');
  const ms = [mov('2026-12-18', -136.08, 'PAGTO BOLETO CIA ENERGIA'), mov('2026-12-18', -40, 'Pix enviado FULANA DE TAL')];
  const r = conferir(abas, ms), a = C.aviso(r, 'Banco Modelo', []);
  assert.deepEqual([a.titulo, a.texto], ['3 diferenças no Banco Modelo', 'Falta no app: Cia Energia, R$ 136,08. E mais 2 para conferir.']);
  assert.equal(a.novas, 3);
  // Já avisadas, ficam quietas. Uma nova volta a avisar, com ela na frente.
  assert.equal(C.aviso(r, 'Banco Modelo', a.refs).texto, '');
  const depois = conferir(abas, ms.concat(mov('2026-12-19', -12.5, 'Pix enviado BELTRANO')));
  assert.equal(C.aviso(depois, 'Banco Modelo', a.refs).texto, 'Falta no app: Beltrano, R$ 12,50. E mais 3 para conferir.');
});

test('uma diferença só, no singular, e a parcelada com o número de vezes', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  const a = C.aviso(conferir(abas, parcelas('2026-12-10', 1200, 12, 'LOJA MODELO').concat(noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'))), 'Banco Modelo');
  assert.deepEqual([a.titulo, a.texto], ['1 diferença no Banco Modelo', 'Falta no app: Loja Modelo, R$ 1.200,00 em 12x.']);
});

test('a parcela do mês seguinte não vira novidade', () => {
  const abas = abasBase();
  cartao(abas, '2026-12-02', 5, 'Café');
  const cafe = noCartao('2026-12-02', 5, 'CAFE MODELOSAO PAULOBRA'), ps = parcelas('2026-12-10', 1200, 12, 'LOJA MODELO', 2);
  const a = C.aviso(conferir(abas, [cafe, ps[0]]), 'Banco Modelo');
  assert.equal(C.aviso(conferir(abas, [cafe].concat(ps), { hoje: '2027-01-15' }), 'Banco Modelo', a.refs).novas, 0);
});

/* --------------------------------------------------------------- o resto */

test('não muda nada do que recebe, e aguenta movimento estranho', () => {
  const abas = abasBase();
  conta(abas, '2026-12-05', 20, 'Padaria');
  const ms = [mov('2026-12-05', -20, 'PADARIA MODELO'), mov('2026-12-05', NaN, 'X'), mov('sem data', -20, 'X'), mov('2026-12-05', -20, null, { conta: 'Conta que não existe' }), mov('2026-12-06', -7, undefined)];
  const antes = JSON.stringify([abas, ms]), r = conferir(abas, ms, { contas: [CONTA, 'Cartão que não existe'] });
  assert.equal(JSON.stringify([abas, ms]), antes);
  assert.deepEqual(r.falta.map(f => f.c), [-700]);
  assert.equal(C.sugerir(r, r.falta[0]).valorCent, 700);
  nada(C.comparar(ctx(abasBase(), HOJE), [], {}));
});

test('um mês cheio é comparado num instante', () => {
  const abas = abasBase('2026-06-01'), ms = [];
  for (let i = 0; i < 1500; i++) {
    const d = R.somaDias('2026-06-02', i % 200), v = 5 + (i * 37 % 4000) / 10;
    cartao(abas, d, v, 'Compra ' + (i % 40));
    ms.push(noCartao(d, v, 'LOJA NUMERO ' + (i % 40) + 'SAO PAULOBRA'));
  }
  const c = ctx(abas, HOJE), t0 = process.hrtime.bigint();
  const r = C.comparar(c, ms, { contas: [CARTAO], desde: '2026-06-01' });
  const seg = Number(process.hrtime.bigint() - t0) / 1e9;
  assert.equal(r.falta.length + r.sumiu.length, 0);
  assert.ok(seg < 3, 'levou ' + seg.toFixed(2) + ' s');
});
