// A conferência com o banco, da Pluggy ao celular: a planilha falsa faz o papel do Google e a
// Pluggy de mentira responde como a API de verdade. Todos os dados são inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { execSync } from 'child_process';
import * as S from '../js/sincronia.js';

const require = createRequire(import.meta.url);
execSync('node ferramentas/montar-script.js', { cwd: new URL('..', import.meta.url).pathname });
globalThis.Regras = require('../js/regras.js');
const R = globalThis.Regras, C = require('../js/conferir.js');
const { criarAmbiente } = require('./planilha-falsa.js');
const { criarPluggy } = require('./pluggy-falsa.js');
const { novoCelular } = require('./abre-aviso.js');

const CHAVE = 'Chave De Teste Local', APP = 'https://exemplo.com/financas/';
const n = s => String(s).replace(/\u00a0/g, ' ');

function montar(opcoes = {}) {
  const amb = criarAmbiente({ respostasUI: [CHAVE], agora: opcoes.agora || '2026-12-29T08:00:00' });
  amb.contexto.preparar();
  amb.contexto.definirChave();
  amb.contexto.prepararAvisos();
  const respostas = amb.respostasUI, m = { amb, pluggy: {} };
  m.pedir = corpo => amb.pedir(Object.assign({ chave: CHAVE }, corpo));
  m.gravar = (quem, ...ops) => {
    const r = m.pedir({ quem, acao: 'gravar', ops: ops.map(o => Object.assign({ aba: 'lancamentos', grupo: 'G' + Math.random() }, o)), grupos: {} });
    assert.ok(r.ok, r.mensagem);
    assert.deepEqual(r.conflitos, []);
    return r;
  };
  m.por = (quem, ...ls) => m.gravar(quem, ...ls.map(l => ({ tipo: 'inserir', chave: l.codigo, dados: l })));
  m.gravar('Eduardo', ...[
    ['contas', { nome: 'Banco Azul', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 5000, dataSaldo: '2026-11-01', ativa: 'sim' }],
    ['contas', { nome: 'Cofre', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-11-01', ativa: 'sim' }],
    ['contas', { nome: 'Banco Verde', tipo: 'conta corrente', dono: 'Geovana', saldoInicial: 3000, dataSaldo: '2026-11-01', ativa: 'sim' }],
    ['cartoes', { nome: 'Azul Black', dono: 'Eduardo', limite: 12000, fechamento: 3, vencimento: 10, contaPaga: 'Banco Azul', ativo: 'sim' }],
    ['cartoes', { nome: 'Verde Visa', dono: 'Geovana', limite: 6000, fechamento: 5, vencimento: 10, contaPaga: 'Banco Verde', ativo: 'sim' }]
  ].map(([aba, dados]) => ({ aba, tipo: 'inserir', chave: dados.nome, dados })));
  const cfg = amb.aba('configurações'), linha = cfg.dados.findIndex(l => l[0] === 'data do ponto de partida') + 1;
  amb.editar('configurações', linha, 2, [[amb.contexto.dataLocal('2026-11-01')]]);
  // A Pluggy de cada um, com a conta e o cartão, e o celular que recebe os avisos.
  amb.rede.responder = (url, o) => { for (const p of Object.values(m.pluggy)) { const r = (o.payload && /auth$/.test(url) ? JSON.parse(o.payload).clientId === p.cliente : (o.headers || {})['X-API-KEY'] === p.chave) && p.responder(url, o); if (r) return r; } return /pluggy/.test(url) ? { codigo: 401, texto: '{"codeDescription":"CLIENT_KEYS_UNAUTHORIZED"}' } : null; };
  m.novaPluggy = (quem, o) => { const p = m.pluggy[quem] = criarPluggy(o); p.cc = p.conta(); p.card = p.cartao(); return p; };
  m.celular = quem => {
    const cel = novoCelular('https://fcm.googleapis.com/fcm/send/' + quem.toLowerCase());
    cel.nome = quem; amb.rede.celulares[cel.endereco] = cel;
    assert.equal(m.pedir({ quem, acao: 'avisos', fazer: 'ligar', aparelho: { id: 'A' + quem.toUpperCase(), endereco: cel.endereco, chave: cel.p256dh, segredo: cel.segredo, app: APP } }).chegou, true);
    amb.rede.avisos.length = 0;
  };
  m.ligar = (quem, ...extra) => {
    const p = m.pluggy[quem];
    respostas.push(p.cliente, p.segredo, p.item.id, ...extra);
    amb.ui.alertas.length = 0;
    amb.contexto[quem === 'Eduardo' ? 'ligarBancoDoEduardo' : 'ligarBancoDaGeovana']();
    return amb.ui.alertas.map(a => n(a.join(' | ')));
  };
  m.manha = dia => { amb.definirAgora(dia + 'T09:20:00'); Object.values(m.pluggy).forEach(p => p.atualizar(dia)); amb.rede.avisos.length = 0; amb.contexto.rotinaDaManha(); return amb.rede.avisos.map(a => [a.para, n(a.titulo), n(a.texto), a.abre.replace(APP, '')]); };
  // O celular de uma pessoa, com a cópia dela.
  m.app = quem => {
    const estado = S.estadoVazio(), a = { estado };
    a.ler = () => { const r = m.pedir({ quem, acao: 'ler', grupos: S.somasConhecidas(estado) }); assert.ok(r.ok, r.mensagem); S.aplicarDiferenca(estado, r.abas); return r; };
    a.fazer = ops => S.adicionar(estado, ops);
    a.enviar = () => { const r = m.pedir({ quem, acao: 'gravar', ops: S.loteParaEnviar(estado), grupos: S.somasConhecidas(estado) }); assert.ok(r.ok, r.mensagem); a.conflitos = S.concluirEnvio(estado, r); return r; };
    a.conferir = () => { const v = S.vista(estado), g = C.lerGuardado(v.conferencia); return g && { g, res: C.comparar(R.criarContexto(S.abasParaRegras(v), estado.hoje || amb.contexto.hojeSP()), g.movimentos, g) }; };
    a.ler();
    return a;
  };
  m.registro = () => (amb.aba('registro') ? amb.aba('registro').dados.slice(1).map(l => l.join(' ')) : []);
  return m;
}

function gasto(o) {
  const v = o.valor || 100, e = Math.round(v * 50) / 100;
  return Object.assign({ codigo: R.novoCodigo('L'), data: '2026-12-29', tipo: 'despesa', nome: 'Mercado', categoria: 'Alimentação', valor: v, conta: 'Banco Azul', destino: '', fatura: '',
    deQuem: 'Casal', parteE: e, parteG: R.real(R.cent(v) - R.cent(e)), situacao: 'efetivado', parcela: '', compra: '', recorrencia: '', obs: '' }, o);
}

test('ligar pelo menu: três perguntas, o extrato cifrado numa aba escondida e as chaves fora da planilha', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-10', -136.08, 'DEBITO AUTOMATICO LUZFORTE 00012345');
  p.mov(p.card, '2026-12-11', 41, 'PADARIA EXEMPLO       SAO PAULO    BRA');
  const [alerta] = m.ligar('Eduardo'), aba = m.amb.aba('conferência');
  assert.match(alerta, /^Banco ligado \| Banco Azul\nBanco Azul: 1 movimento desde 10\/12, último dia do banco 29\/12\nAzul Black: 1 movimento desde 11\/12, último dia do banco 29\/12\n\nNenhuma diferença para conferir desde 29\/12\./);
  assert.equal(aba.escondida, true);
  assert.deepEqual(aba.cabecalho(), ['código', 'dono', 'o que é', 'conta ou cartão', 'dados', 'alterado em']);
  const tudo = JSON.stringify(m.amb.planilha.getSheets().map(a => a.dados));
  for (const s of ['LUZFORTE', 'PADARIA', p.cliente, p.segredo, p.item.id, '136.08', '13608']) assert.equal(tudo.includes(s), false, s + ' não pode aparecer na planilha');
  assert.ok(aba.dados.slice(1).every(l => l[4].startsWith('cifrado.')));
  assert.deepEqual(Object.keys(JSON.parse(m.amb.props.BANCO_Eduardo)), ['id', 'segredo', 'item']);
  assert.deepEqual(m.registro(), []);
  assert.ok(p.pedidos.every(x => x.metodo === 'get' || x.caminho === '/auth'), 'só lê');
});

test('cada celular recebe só o banco do dono, aberto, e a tela antiga nem fica sabendo da aba', () => {
  const m = montar(), e = m.novaPluggy('Eduardo'), g = m.novaPluggy('Geovana', { banco: 'Banco Verde' });
  e.mov(e.cc, '2026-12-20', -50, 'PIX ENVIADO FULANO DE TAL');
  g.mov(g.cc, '2026-12-21', -70, 'PIX ENVIADO BELTRANA');
  m.ligar('Eduardo'); m.ligar('Geovana');
  const textos = a => a.conferir().g.movimentos.map(x => x.texto);
  assert.deepEqual(textos(m.app('Eduardo')), ['PIX ENVIADO FULANO DE TAL']);
  assert.deepEqual(textos(m.app('Geovana')), ['PIX ENVIADO BELTRANA']);
  assert.equal(m.app('Geovana').conferir().g.banco.nome, 'Banco Verde');
  const velha = S.somasConhecidas(S.estadoVazio());
  delete velha.conferencia;
  const r = m.pedir({ quem: 'Eduardo', acao: 'ler', grupos: velha });
  assert.equal('conferencia' in r.abas, false);
  assert.equal(JSON.stringify(r).includes('FULANO'), false);
});

test('quem não ligou o banco: a aba nem nasce, e nada é lido a mais', () => {
  const m = montar(), a = m.app('Geovana');
  assert.equal(m.amb.aba('conferência'), null);
  assert.equal(a.conferir(), null);
  assert.equal(S.scriptConhece(a.estado, 'conferencia'), true, 'mas o app sabe que o script já conhece a aba');
  assert.deepEqual(m.manha('2026-12-30'), []);
  assert.equal(m.amb.rede.pedidos.filter(x => /pluggy/.test(x.url)).length, 0);
});

/* ---------------------------------------------------------- toda manhã */

test('toda manhã: diferença nova vira um aviso só, para o dono do banco, e o que já foi avisado não volta', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.card, '2026-12-05', 30, 'POSTO EXEMPLO         CAMPINAS     BRA');
  m.por('Eduardo', gasto({ data: '2026-12-05', valor: 30, nome: 'Posto', conta: 'Azul Black' }));
  m.ligar('Eduardo');
  m.celular('Eduardo'); m.celular('Geovana');
  p.mov(p.cc, '2026-12-29', -136.08, 'DEBITO AUTOMATICO LUZFORTE 00012345');
  p.mov(p.card, '2026-12-29', 41, 'PADARIA EXEMPLO       SAO PAULO    BRA');
  p.mov(p.card, '2026-12-29', 10.99, 'FARMACIA EXEMPLO      SAO PAULO    BRA');
  assert.deepEqual(m.manha('2026-12-30'), [['Eduardo', '3 diferenças no Banco Azul', 'Falta no app: Luzforte, R$ 136,08. E mais 2 para conferir.', '#/conferir']]);
  // No dia seguinte nada mudou: silêncio, mesmo com três ainda abertas.
  assert.deepEqual(m.manha('2026-12-31'), []);
  assert.equal(m.app('Eduardo').conferir().res.total, 3);
  // Uma nova entra: avisa dela, com o total.
  p.mov(p.card, '2026-12-31', 55, 'LOJA EXEMPLO          SAO PAULO    BRA');
  assert.deepEqual(m.manha('2027-01-01'), [['Eduardo', '4 diferenças no Banco Azul', 'Falta no app: Loja Exemplo, R$ 55,00. E mais 3 para conferir.', '#/conferir']]);
  // Resolveu tudo: fica quieto.
  m.por('Eduardo', gasto({ valor: 136.08, nome: 'Luz' }), ...[41, 10.99].map(valor => gasto({ valor, conta: 'Azul Black' })), gasto({ data: '2026-12-31', valor: 55, conta: 'Azul Black' }));
  assert.deepEqual(m.manha('2027-01-02'), []);
  assert.equal(m.app('Eduardo').conferir().res.total, 0);
  assert.deepEqual(m.registro(), []);
});

test('o que não apareceu no banco espera três dias da última atualização, e não do calendário', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-28', -5, 'TARIFA');
  m.ligar('Eduardo'); m.celular('Eduardo');
  m.por('Eduardo', gasto({ data: '2026-12-29', valor: 88, nome: 'Presente' }));
  assert.deepEqual(m.manha('2026-12-30'), []);
  assert.deepEqual(m.manha('2026-12-31'), []);
  // A Pluggy parou de atualizar em 31/12: em 03/01 ainda não dá para dizer que falta no banco.
  m.amb.definirAgora('2027-01-03T09:20:00'); m.amb.contexto.rotinaDaManha();
  assert.deepEqual(m.amb.rede.avisos, []);
  assert.deepEqual(m.manha('2027-01-01'), [['Eduardo', '1 diferença no Banco Azul', 'Não achei no banco: Presente, R$ 88,00.', '#/conferir']]);
});

test('o que entra sozinho no dia é lançado antes de comparar, para não virar diferença', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  m.por('Eduardo', gasto({ data: '2026-12-04', valor: 20, conta: 'Azul Black' }));
  p.mov(p.card, '2026-12-04', 20, 'MERCADO');
  m.gravar('Eduardo', { aba: 'recorrencias', tipo: 'inserir', chave: 'RSTREAM', dados: { codigo: 'RSTREAM', nome: 'Streaming', tipo: 'despesa', categoria: 'Assinaturas', conta: 'Azul Black', deQuem: 'Casal', pctE: 50, frequencia: 'mensal', inicio: '2026-12-30', fim: '', valor: 39.9, valorE: 'fixo', anterior: '', lancadaAte: '', automatica: '', obs: '' } });
  m.ligar('Eduardo'); m.celular('Eduardo');
  p.mov(p.card, '2026-12-30', 39.9, 'STREAMING BR          SAO PAULO    BRA');
  assert.deepEqual(m.manha('2026-12-30'), []);
  assert.equal(m.app('Eduardo').conferir().res.total, 0);
});

test('só vai para a planilha e para o celular o que mudou', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  for (let d = 1; d <= 28; d++) p.mov(p.card, '2026-11-' + String(d).padStart(2, '0'), 10 + d, 'LOJA ' + d);
  p.mov(p.card, '2026-12-02', 9, 'LOJA DE DEZEMBRO');
  m.ligar('Eduardo');
  const a = m.app('Eduardo'), aba = m.amb.aba('conferência'), antes = JSON.parse(JSON.stringify(aba.dados));
  p.mov(p.card, '2026-12-30', 12, 'OUTRA LOJA');
  m.manha('2026-12-30');
  const mudaram = aba.dados.filter((l, i) => JSON.stringify(l) !== JSON.stringify(antes[i])).map(l => l[0].replace(/[0-9a-f]{12}/, 'ID'));
  assert.deepEqual(mudaram.sort(), ['ID 2026-12', 'banco Eduardo', 'conta ID', 'conta ID']);
  const r = a.ler(), linhas = r.abas.conferencia.linhas.map(l => l.codigo.replace(/[0-9a-f]{12}/, 'ID')).sort();
  assert.ok(linhas.includes('ID 2026-12') && !linhas.includes('ID 2026-11'), 'novembro não viaja de novo: ' + linhas);
  assert.equal(a.conferir().g.movimentos.length, 30);
  assert.equal(a.ler().abas.conferencia.linhas.length, 0);
});

test('extrato comprido: várias páginas na Pluggy e nenhuma célula perto do limite', () => {
  const m = montar(), p = m.novaPluggy('Eduardo', { porPagina: 300 });
  for (let i = 0; i < 1230; i++) p.mov(p.card, '2026-12-' + String(1 + i % 28).padStart(2, '0'), 1 + i / 100, 'ESTABELECIMENTO COMPRIDO É Ç ' + i + ' SAO PAULOBRA');
  m.ligar('Eduardo');
  const g = m.app('Eduardo').conferir().g;
  assert.equal(g.movimentos.length, 1230);
  assert.equal(new Set(g.movimentos.map(x => x.id)).size, 1230);
  const celulas = m.amb.aba('conferência').dados.slice(1).map(l => l[4].length);
  assert.ok(Math.max(...celulas) < 45000, 'maior célula: ' + Math.max(...celulas));
  const paginas = p.pedidos.map(x => x.caminho).filter(c => c.startsWith('/v2/transactions'));
  assert.equal(paginas.length, 6, 'uma página da conta e cinco do cartão');
  assert.ok(paginas.every(c => /\?accountId=[0-9a-f-]{36}&dateFrom=2026-08-01/.test(c)), 'toda página repete o que se quer: ' + paginas[2]);
  // Um mês depois, o dia que ainda muda continua do mesmo tamanho e sem sobra.
  p.movimentos[p.card.id].length = 100;
  m.manha('2026-12-30');
  assert.equal(m.app('Eduardo').conferir().g.movimentos.length, 100, 'o que saiu do banco sai daqui');
});

test('o extrato guarda uns quatro meses, e o que saiu da janela não vira diferença', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-30', -10, 'ANTIGO');
  m.ligar('Eduardo'); m.celular('Eduardo');
  assert.equal(m.manha('2026-12-31').length, 1);
  m.por('Eduardo', gasto({ data: '2027-01-05', valor: 77, nome: 'Sem par' }));
  assert.equal(m.app('Eduardo').conferir().g.desde, '2026-12-29');
  m.manha('2027-06-10');
  const { g, res } = m.app('Eduardo').conferir();
  assert.equal(g.desde, '2027-02-16');
  assert.deepEqual([g.movimentos.length, res.total], [0, 0]);
  assert.deepEqual(m.amb.aba('conferência').dados.slice(1).map(l => l[2]).sort(), ['banco', 'conta', 'conta']);
});

test('a decisão sai junto com o extrato que ela resolvia, e não antes', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO');
  m.ligar('Eduardo');
  const a = m.app('Eduardo'), d = C.guardarDecisao(C.decidir('ignora', a.conferir().res.falta[0].movs));
  a.fazer([S.opInserir('conferencia', Object.assign({ codigo: 'DABC2345', dono: 'Eduardo', tipo: 'decisão' }, d), 'g1')]);
  a.enviar();
  const naPlanilha = () => m.amb.aba('conferência').dados.filter(l => l[2] === 'decisão').length;
  m.manha('2027-04-15');
  assert.equal(naPlanilha(), 1, 'dezembro ainda está no extrato');
  assert.deepEqual([a.ler().ok, a.conferir().g.decisoes.length, a.conferir().res.total], [true, 1, 0]);
  m.manha('2027-05-31');
  assert.equal(naPlanilha(), 1, 'a folga: a decisão pode ser de alguns dias depois do movimento');
  m.manha('2027-06-01');
  assert.equal(naPlanilha(), 0);
  a.ler();
  assert.deepEqual([a.conferir().g.decisoes.length, Object.keys(a.estado.servidor.conferencia).includes('DABC2345')], [0, false]);
});

/* ------------------------------------------------------ o que vem da Pluggy */

test('o movimento da Pluggy: dia do Brasil, sinal, moeda, parcela, fatura e o nome que vem ao lado', () => {
  const m = montar(), p = m.novaPluggy('Eduardo'), c = m.amb.contexto;
  assert.deepEqual(['2026-12-29T01:30:00.000Z', '2026-12-29T03:00:00.000Z', '2026-12-29T00:00:00.000Z', '2026-12-10T00:00:00', '2026-12-10', '2026-12-29T23:10:00-03:00', '', null].map(c.diaDe),
    ['2026-12-28', '2026-12-29', '2026-12-29', '2026-12-10', '2026-12-10', '2026-12-29', '', '']);
  p.mov(p.cc, '2026-12-28', 200, 'TRANSFERENCIA PIX', { type: 'DEBIT', paymentData: { payer: { name: 'Eu Mesmo' }, receiver: { name: 'Fulana  de Tal', documentNumber: { value: '000.000.000-00' } } } });
  p.mov(p.cc, '2026-12-28', 55, 'PIX RECEBIDO BELTRANO', { hora: '23:40', paymentData: { payer: { name: 'BELTRANO SILVA' }, receiver: null } });
  p.mov(p.card, '2026-12-20', 10, 'LOJA DE FORA', { currencyCode: 'USD', amountInAccountCurrency: 56.3 });
  p.mov(p.card, '2026-12-20', -10, 'LOJA DE FORA', { currencyCode: 'USD', amountInAccountCurrency: 56.3 });
  p.faturas[p.card.id].push({ id: 'fat-dez', dueDate: '2026-12-10T00:00:00', totalAmount: 1 });
  p.mov(p.card, '2026-12-03', 33.34, 'LOJA PARCELADA 02/03', { creditCardMetadata: { installmentNumber: 2, totalInstallments: 3, purchaseDate: '2026-11-05T15:00:00.000Z', billId: 'fat-dez', cardNumber: '4321' } });
  p.mov(p.card, '2026-12-04', 5, 'LOJA A VISTA', { status: 'POSTED', descriptionRaw: 'LOJA À VISTA', creditCardMetadata: { installmentNumber: 1, totalInstallments: 1, billId: 'fat-aberta' }, operationType: 'OUTROS', categoryId: '08000000' });
  p.mov(p.card, '2027-02-03', 33.33, 'LOJA PARCELADA 03/03');
  m.ligar('Eduardo');
  const movs = m.app('Eduardo').conferir().g.movimentos.map(({ id, ...x }) => x);
  const acha = (texto, valor) => movs.filter(x => x.texto.startsWith(texto) && (valor === undefined || x.valor === valor));
  const base = { parcela: '', comprada: '', fatura: '', pendente: false, op: '', cat: '' };
  assert.deepEqual(acha('TRANSFERENCIA'), [{ conta: 'Banco Azul', data: '2026-12-28', valor: -200, texto: 'TRANSFERENCIA PIX Fulana de Tal', ...base }]);
  assert.deepEqual(acha('PIX RECEBIDO'), [{ conta: 'Banco Azul', data: '2026-12-28', valor: 55, texto: 'PIX RECEBIDO BELTRANO', ...base }]);
  assert.deepEqual(acha('LOJA DE FORA').map(x => x.valor).sort(), [-56.3, 56.3]);
  assert.deepEqual(acha('LOJA PARCELADA'), [{ conta: 'Azul Black', data: '2026-12-03', valor: 33.34, texto: 'LOJA PARCELADA 02/03', ...base, parcela: '2/3', comprada: '2026-11-05', fatura: '2026-12', pendente: true }], 'a parcela que ainda vem não é guardada');
  assert.deepEqual(acha('LOJA À VISTA'), [{ conta: 'Azul Black', data: '2026-12-04', valor: 5, texto: 'LOJA À VISTA', ...base, op: 'OUTROS', cat: '08000000' }]);
});

test('pelo Passport a conexão pode vir com o nome da Pluggy: vale o da conta no app, sem o dono no fim', () => {
  const m = montar();
  m.gravar('Geovana', { aba: 'contas', tipo: 'renomear', chave: 'Banco Verde', para: 'Banco Verde da Geovana' });
  const p = m.novaPluggy('Geovana', { banco: 'MeuPluggy' });
  p.mov(p.cc, '2026-12-29', -70, 'PIX ENVIADO BELTRANA');
  assert.match(m.ligar('Geovana')[0], /^Banco ligado \| Banco Verde\nBanco Verde da Geovana: 1 movimento/);
  m.celular('Geovana');
  assert.equal(m.manha('2026-12-30')[0][1], '1 diferença no Banco Verde');
  const nome = m.amb.contexto.nomeDaConta;
  assert.deepEqual([['Banco Verde geovana', 'Geovana'], ['Geovana', 'Geovana'], ['Conta do Eduardo', 'Eduardo'], ['Banco Azul', 'Eduardo'], ['Eduardo Banco', 'Eduardo']].map(x => nome(...x)),
    ['Banco Verde', 'Geovana', 'Conta', 'Banco Azul', 'Eduardo Banco']);
  assert.deepEqual(['Banco Azul', 'Banco Azul Pessoa Física', 'Banco Azul - PF', 'Banco Azul (Open Finance)', 'MeuPluggy', 'Pluggy Passport', ''].map(name => m.amb.contexto.nomeDoBanco({ connector: { name } })),
    ['Banco Azul', 'Banco Azul', 'Banco Azul', 'Banco Azul', '', '', '']);
});

test('poupança fica fora, e dois cartões do banco podem ser um só no app', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  const poupanca = p.conta({ subtype: 'SAVINGS_ACCOUNT', name: 'Poupança' }), outro = p.cartao({ name: 'Cartão Virtual', number: '9999' });
  p.mov(poupanca, '2026-12-20', 1, 'RENDIMENTO POUPANCA');
  p.mov(p.card, '2026-12-20', 2, 'LOJA A'); p.mov(outro, '2026-12-21', 3, 'LOJA B');
  // Com dois cartões no banco e um no app, ele pergunta de cada um: o segundo não vale na primeira vez.
  const [alerta] = m.ligar('Eduardo', '1', '7', '1');
  assert.match(alerta, /Azul Black: 2 movimentos desde 20\/12/);
  const g = m.app('Eduardo').conferir().g;
  assert.deepEqual(g.contas, ['Banco Azul', 'Azul Black']);
  assert.deepEqual(g.movimentos.map(x => x.texto).sort(), ['LOJA A', 'LOJA B']);
  // Deixar um de fora também vale.
  assert.match(m.ligar('Eduardo', '1', '0')[0], /Azul Black: 1 movimento desde 20\/12/);
  assert.deepEqual(m.app('Eduardo').conferir().g.movimentos.map(x => x.texto), ['LOJA A']);
});

/* ------------------------------------------------------- quando dá errado */

test('ao ligar: pergunta de novo o que não serve, desiste em branco e explica o que a Pluggy recusou', () => {
  const m = montar(), p = m.novaPluggy('Eduardo'), { respostasUI, contexto, ui, props } = m.amb;
  respostasUI.push('abc', p.cliente, 'com espaço no meio', p.cliente, '');
  contexto.ligarBancoDoEduardo();
  assert.deepEqual([ui.alertas.length, props.BANCO_Eduardo, respostasUI.length], [1, undefined, 0], 'só o alerta da chave do casal');
  const com = (...r) => { ui.alertas.length = 0; respostasUI.push(...r); contexto.ligarBancoDoEduardo(); return ui.alertas.map(a => a.join(' ')).join('\n'); };
  assert.match(com(p.cliente, 'pluggy_sk_errado_mesmo', p.item.id), /Ainda não ligou A Pluggy não aceitou esse Client ID.*respondeu 401 em auth/s);
  assert.match(com(p.cliente, p.segredo, '00000000-0000-4000-8000-000000000000'), /A Pluggy não achou essa conexão.*404 em items/s);
  p.vencida = true;
  assert.match(com(p.cliente, p.segredo, p.item.id), /O Client Secret venceu/);
  p.vencida = false; p.item.status = 'LOGIN_ERROR'; p.item.executionStatus = 'USER_AUTHORIZATION_EXPIRED';
  assert.match(com(p.cliente, p.segredo, p.item.id), /O banco está pedindo autorização de novo/);
  p.item.status = 'UPDATED'; p.item.executionStatus = 'SUCCESS'; p.fora = 9;
  assert.match(com(p.cliente, p.segredo, p.item.id), /Não consegui falar com a Pluggy agora/);
  assert.equal(props.BANCO_Eduardo, undefined);
  assert.equal(m.amb.aba('conferência'), null, 'nada é gravado enquanto não liga');
  p.fora = 0;
  assert.equal(m.registro().some(l => l.includes(p.segredo) || l.includes('pluggy_sk')), false, 'o registro não guarda a chave');
  assert.match(com(p.cliente, p.segredo, p.item.id), /^Banco ligado/);
});

test('servidor fora do ar: tenta de novo, guarda o que tinha e não avisa nada; amanhã volta sozinho', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -10, 'TARIFA');
  m.ligar('Eduardo'); m.celular('Eduardo');
  p.fora = 2;
  assert.equal(m.manha('2026-12-30').length, 1, 'duas falhas seguidas não atrapalham');
  p.fora = 99; p.mov(p.cc, '2026-12-30', -20, 'OUTRA TARIFA');
  assert.deepEqual(m.manha('2026-12-31'), []);
  const { g } = m.app('Eduardo').conferir();
  assert.deepEqual([g.movimentos.length, g.banco.estado, g.banco.lido.slice(0, 10)], [1, '', '2026-12-30']);
  assert.match(m.registro()[0], /ler o banco Eduardo A Pluggy respondeu 503 em auth/);
  p.fora = 0;
  assert.equal(m.manha('2027-01-01')[0][1], '2 diferenças no Banco Azul');
});

test('chave vencida, autorização vencida e conexão apagada chegam ao celular, sem aviso e sem perder o extrato', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -10, 'TARIFA');
  m.ligar('Eduardo'); m.celular('Eduardo');
  const estado = dia => { assert.deepEqual(m.manha(dia), []); const { g } = m.app('Eduardo').conferir(); return [g.banco.estado, g.movimentos.length]; };
  p.vencida = true;
  assert.deepEqual(estado('2026-12-30'), ['chave vencida', 1]);
  p.vencida = false; p.segredo = 'pluggy_sk_trocado_no_site';
  assert.deepEqual(estado('2026-12-31'), ['chave recusada', 1]);
  m.ligar('Eduardo');
  p.item.consentExpiresAt = '2027-01-01T12:00:00.000Z';
  assert.deepEqual(estado('2027-01-02'), ['autorizar', 1]);
  p.item.id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(estado('2027-01-03'), ['conexão sumiu', 1]);
  // Ligou de novo, com outra conexão: os códigos mudam, e o extrato velho sai inteiro.
  p.item.consentExpiresAt = '2028-01-01T12:00:00.000Z';
  const [cc, card] = [p.cc, p.card].map(c => c.id);
  [p.cc, p.card].forEach((c, i) => { const novo = '2222222' + i + '-2222-4222-8222-222222222222'; p.movimentos[novo] = p.movimentos[c.id].map(t => Object.assign({}, t, { id: '3333333' + i + t.id.slice(8) })); p.faturas[novo] = []; c.id = novo; });
  assert.match(m.ligar('Eduardo')[0], /^Banco ligado/);
  assert.equal(m.app('Eduardo').conferir().g.movimentos.length, 1);
  assert.equal(JSON.stringify(m.amb.aba('conferência').dados).includes(cc.replace(/-/g, '').slice(0, 12)), false);
  assert.ok(card);
});

test('só uma parte atualizou: o cartão espera pelo dia dele, e a conta segue', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  m.por('Eduardo', gasto({ data: '2026-12-04', valor: 7, conta: 'Azul Black' }), gasto({ data: '2026-12-29', valor: 60, conta: 'Azul Black', nome: 'No cartão' }), gasto({ data: '2026-12-29', valor: 61, nome: 'Na conta' }));
  p.mov(p.card, '2026-12-04', 7, 'LOJA');
  m.ligar('Eduardo'); m.celular('Eduardo');
  p.item.executionStatus = 'PARTIAL_SUCCESS';
  p.item.statusDetail = { accounts: { isUpdated: true, lastUpdatedAt: '2027-01-02T09:30:00.000Z' }, creditCards: { isUpdated: false, lastUpdatedAt: '2026-12-30T09:30:00.000Z' }, transactions: { isUpdated: true } };
  assert.deepEqual(m.manha('2027-01-02'), [['Eduardo', '1 diferença no Banco Azul', 'Não achei no banco: Na conta, R$ 61,00.', '#/conferir']]);
  assert.deepEqual(m.app('Eduardo').conferir().g.ate, { 'Banco Azul': '2027-01-02', 'Azul Black': '2026-12-30' });
});

/* ------------------------------------------------- o que a pessoa decide */

test('a decisão tomada no celular vai cifrada para a planilha, volta aberta e só o dono escreve a dele', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO PRESENTE SURPRESA');
  m.ligar('Eduardo');
  const a = m.app('Eduardo'), { res } = a.conferir();
  assert.equal(res.falta.length, 1);
  const d = C.guardarDecisao(C.decidir('ignora', res.falta[0].movs)), codigo = R.novoCodigo('D');
  const op = S.opInserir('conferencia', Object.assign({ codigo, dono: 'Eduardo', tipo: 'decisão' }, d), 'g1');
  a.fazer([op]);
  assert.equal(a.conferir().res.total, 0, 'vale na hora, antes de chegar à planilha');
  a.enviar();
  assert.deepEqual(a.conflitos, []);
  assert.equal(a.conferir().res.total, 0);
  const linha = m.amb.aba('conferência').dados.find(l => l[0] === codigo);
  assert.deepEqual(linha.slice(0, 4), [codigo, 'Eduardo', 'decisão', 'Banco Azul']);
  assert.equal(JSON.stringify(m.amb.aba('conferência').dados).includes('SURPRESA'), false);
  // A resposta se perdeu no caminho e o celular manda de novo: não é conflito nem vira duas.
  const de_novo = m.pedir({ quem: 'Eduardo', acao: 'gravar', grupos: S.somasConhecidas(a.estado), ops: [op] });
  assert.deepEqual([de_novo.conflitos.length, de_novo.aplicados], [0, ['g1']]);
  assert.equal(m.amb.aba('conferência').dados.filter(l => l[0] === codigo).length, 1);
  // Outro celular dele recebe; o dela, não.
  assert.equal(m.app('Eduardo').conferir().res.total, 0);
  assert.equal(Object.keys(m.app('Geovana').estado.servidor.conferencia).length, 0);
  // Pelo app ninguém escreve no extrato nem em nome do outro.
  const r = m.pedir({ quem: 'Geovana', acao: 'gravar', grupos: {}, ops: [S.opInserir('conferencia', { codigo: 'banco Eduardo', dono: 'Eduardo', tipo: 'banco', dados: '{}' }, 'g2'), S.opInserir('conferencia', { codigo: 'DFALSA22', dono: 'Eduardo', tipo: 'banco', dados: '{"tipo":"ignora"}' }, 'g3')] });
  assert.deepEqual(r.conflitos.map(c => [c.grupo, c.motivo]), [['g2', 'tipo']]);
  assert.deepEqual(m.amb.aba('conferência').dados.find(l => l[0] === 'DFALSA22').slice(1, 3), ['Geovana', 'decisão']);
  // Desfazer: a linha sai, e a diferença volta.
  a.fazer([S.opApagar(a.estado, 'conferencia', codigo, 'g4')]);
  a.enviar();
  assert.deepEqual(a.conflitos, []);
  assert.equal(a.conferir().res.falta.length, 1);
  // A leitura do dia seguinte não mexe nas decisões que ficaram.
  a.fazer([S.opInserir('conferencia', Object.assign({ codigo: R.novoCodigo('D'), dono: 'Eduardo', tipo: 'decisão' }, d), 'g5')]);
  a.enviar();
  m.manha('2026-12-30');
  assert.equal(m.app('Eduardo').conferir().res.total, 0);
});

test('trocar o nome da conta leva junto o extrato e as decisões', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO');
  p.mov(p.cc, '2026-12-29', -33, 'PIX ENVIADO OUTRO');
  m.ligar('Eduardo');
  const a = m.app('Eduardo'), falta = a.conferir().res.falta.find(f => f.c === -12000);
  a.fazer([S.opInserir('conferencia', Object.assign({ codigo: 'DABC2345', dono: 'Eduardo', tipo: 'decisão' }, C.guardarDecisao(C.decidir('ignora', falta.movs))), 'g1')]);
  a.enviar();
  a.fazer([S.opRenomear(a.estado, 'contas', 'Banco Azul', 'Banco Azul novo', 'g2')]);
  const olhar = () => { const { g, res } = a.conferir(); return [g.contas, res.falta.map(f => f.c), g.decisoes[0].retratos[0].conta]; };
  const certo = [['Banco Azul novo', 'Azul Black'], [-3300], 'Banco Azul novo'];
  assert.deepEqual(olhar(), certo, 'na hora, no celular');
  a.enviar();
  assert.deepEqual(olhar(), certo, 'e depois que a planilha trocou também');
  // Mesmo que o banco troque os códigos, a decisão acha o movimento pelo retrato.
  p.movimentos[p.cc.id].forEach(t => { t.id = '9' + t.id.slice(1, 7) + 'f' + t.id.slice(8); });
  m.manha('2026-12-30');
  a.ler();
  assert.deepEqual(a.conferir().res.falta.map(f => f.c), [-3300]);
  assert.equal(m.amb.aba('conferência').dados.some(l => l[3] === 'Banco Azul'), false);
});

test('desligar o banco tira o extrato da planilha e do celular, e guarda as decisões', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO');
  m.ligar('Eduardo');
  const a = m.app('Eduardo'), { res } = a.conferir();
  a.fazer([S.opInserir('conferencia', Object.assign({ codigo: 'DABC2345', dono: 'Eduardo', tipo: 'decisão' }, C.guardarDecisao(C.decidir('ignora', res.falta[0].movs))), 'g1')]);
  a.enviar();
  m.amb.respostasUI.push('Desligar');
  m.amb.contexto.ligarBancoDoEduardo();
  assert.match(m.amb.ui.alertas.pop().join(' '), /O banco do Eduardo foi desligado/);
  assert.equal(m.amb.props.BANCO_Eduardo, undefined);
  a.ler();
  assert.equal(a.conferir(), null);
  assert.deepEqual(m.amb.aba('conferência').dados.slice(1).map(l => l[0]), ['DABC2345']);
  const antes = p.pedidos.length;
  m.manha('2026-12-30');
  assert.equal(p.pedidos.length, antes);
  assert.match(m.ligar('Eduardo')[0], /Nenhuma diferença para conferir/);
});

test('a aba apagada volta na manhã seguinte, inteira; com mais de uma conta, ele pede para ligar de novo', () => {
  const m = montar(), p = m.novaPluggy('Eduardo'), aba = () => m.amb.aba('conferência');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO');
  m.ligar('Eduardo'); m.celular('Eduardo');
  m.manha('2026-12-30');
  m.amb.planilha.deleteSheet(aba());
  assert.equal(m.app('Eduardo').conferir(), null);
  assert.deepEqual(m.manha('2026-12-31'), [], 'o que já foi avisado não volta');
  let { g, res } = m.app('Eduardo').conferir();
  assert.deepEqual([g.contas, g.movimentos.length, res.falta.length, g.banco.estado], [['Banco Azul', 'Azul Black'], 1, 1, '']);
  assert.equal(aba().escondida, true);
  // Sem saber qual é qual, ele para e diz, em vez de dizer que está tudo certo.
  m.gravar('Eduardo', ...['conta corrente', 'conta corrente'].map((tipo, i) => ({ aba: 'contas', tipo: 'inserir', chave: 'Outra ' + i, dados: { nome: 'Outra ' + i, tipo, dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-11-01', ativa: 'sim' } })));
  m.gravar('Eduardo', { aba: 'cartoes', tipo: 'inserir', chave: 'Outro', dados: { nome: 'Outro', dono: 'Eduardo', limite: 1, fechamento: 3, vencimento: 10, contaPaga: 'Banco Azul', ativo: 'sim' } });
  m.amb.planilha.deleteSheet(aba());
  p.mov(p.cc, '2026-12-31', -50, 'PIX ENVIADO OUTRO');
  assert.deepEqual(m.manha('2027-01-01'), []);
  ({ g } = m.app('Eduardo').conferir());
  assert.deepEqual([g.contas, g.movimentos, g.banco.estado], [[], [], 'sem conta']);
  m.amb.ui.alertas.length = 0;
  m.amb.contexto.conferirAgora();
  assert.match(m.amb.ui.alertas.pop().join(' '), /Banco do Eduardo: Não sei mais qual conta do app é a desse banco/);
  assert.match(m.ligar('Eduardo', '1', '1')[0], /Banco Azul: 2 movimentos desde 29\/12/);
  assert.equal(m.app('Eduardo').conferir().g.banco.estado, '');
});

test('a Pluggy responde sem conta nenhuma: o extrato fica como estava, e o dia do banco não anda', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO');
  m.ligar('Eduardo');
  const contas = p.contas.splice(0);
  m.manha('2026-12-30');
  const { g } = m.app('Eduardo').conferir();
  assert.deepEqual([g.contas.length, g.movimentos.length, g.ate['Banco Azul'], g.banco.lido.slice(0, 10), g.banco.estado], [2, 1, '2026-12-29', '2026-12-30', '']);
  p.contas.push(...contas);
  m.manha('2026-12-31');
  assert.equal(m.app('Eduardo').conferir().g.ate['Banco Azul'], '2026-12-31');
});

test('autorização vencida: a Pluggy responde vazio, e o extrato de antes não some', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO'); p.mov(p.card, '2026-12-29', 30, 'LOJA EXEMPLO');
  m.por('Eduardo', gasto({ valor: 120, nome: 'Presente' }));
  m.ligar('Eduardo'); m.celular('Eduardo');
  const olhar = () => { const { g, res } = m.app('Eduardo').conferir(); return [g.banco.estado, g.movimentos.length, res.total, g.ate['Banco Azul'], g.banco.lido.slice(0, 10)]; };
  m.manha('2026-12-30');
  Object.assign(p.item, { status: 'LOGIN_ERROR', executionStatus: 'USER_AUTHORIZATION_EXPIRED' });
  assert.deepEqual(m.manha('2027-01-05'), []);
  assert.deepEqual(olhar(), ['autorizar', 2, 0, '2026-12-30', '2026-12-30'], 'sem inventar que o Presente sumiu do banco');
  Object.assign(p.item, { status: 'UPDATED', executionStatus: 'SUCCESS' });
  m.manha('2027-01-06');
  assert.deepEqual(olhar(), ['', 2, 0, '2027-01-06', '2027-01-06']);
});

test('uma conta que tinha movimento e veio vazia não foi lida: fica como estava, e a outra anda', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO'); p.mov(p.card, '2026-12-29', 30, 'LOJA EXEMPLO');
  m.ligar('Eduardo');
  const guardados = p.movimentos[p.cc.id].splice(0);
  p.mov(p.card, '2026-12-30', 31, 'LOJA EXEMPLO');
  m.manha('2026-12-31');
  let { g } = m.app('Eduardo').conferir();
  assert.deepEqual([g.movimentos.map(x => x.valor).sort(), g.ate], [[-120, 30, 31], { 'Banco Azul': '2026-12-29', 'Azul Black': '2026-12-31' }]);
  p.movimentos[p.cc.id].push(...guardados);
  m.manha('2027-01-01');
  ({ g } = m.app('Eduardo').conferir());
  assert.deepEqual([g.movimentos.length, g.ate['Banco Azul']], [3, '2027-01-01']);
});

test('banco que não oferece as faturas: a leitura segue sem elas; se foi só uma falha, espera o dia seguinte', () => {
  const m = montar(), p = m.novaPluggy('Eduardo');
  p.faturas[p.card.id].push({ id: 'fat-jan', dueDate: '2027-01-10T00:00:00', totalAmount: 1 });
  p.mov(p.card, '2026-12-29', 30, 'LOJA EXEMPLO', { creditCardMetadata: { billId: 'fat-jan' } });
  p.semFaturas = 403;
  assert.match(m.ligar('Eduardo')[0], /^Banco ligado/);
  const fatura = () => m.app('Eduardo').conferir().g.movimentos[0].fatura;
  assert.equal(fatura(), '');
  assert.match(m.registro()[0], /ler as faturas do cartão automático A Pluggy respondeu 403 em bills/);
  p.semFaturas = 0; m.manha('2026-12-30');
  assert.equal(fatura(), '2027-01');
  p.semFaturas = 503; m.manha('2026-12-31');
  assert.equal(fatura(), '2027-01', 'falha de momento não muda o que já se sabia');
  assert.equal(m.app('Eduardo').conferir().g.banco.lido.slice(0, 10), '2026-12-30');
});

test('conferir agora, pelo menu: mostra como está cada banco e não gasta o aviso do dia', () => {
  const m = montar(), p = m.novaPluggy('Eduardo'), { contexto, ui } = m.amb;
  ui.alertas.length = 0;
  contexto.conferirAgora();
  assert.match(ui.alertas.pop().join(' '), /Nenhum banco ligado ainda/);
  m.ligar('Eduardo'); m.celular('Eduardo');
  p.mov(p.cc, '2026-12-29', -120, 'PIX ENVIADO FULANO');
  contexto.conferirAgora();
  assert.match(n(ui.alertas.pop().join(' ')), /Conferência com o banco Banco Azul\nBanco Azul: 1 movimento desde 29\/12.*1 diferença para conferir no app\./s);
  assert.deepEqual(m.amb.rede.avisos, []);
  assert.equal(m.manha('2026-12-30').length, 1);
  p.vencida = true;
  contexto.conferirAgora();
  assert.match(ui.alertas.pop().join(' '), /Banco do Eduardo: O Client Secret venceu/);
});

test('o caminho rápido continua sem abrir a planilha, e a aba nova só é lida quando precisa', () => {
  const m = montar();
  m.novaPluggy('Eduardo');
  m.ligar('Eduardo');
  const Aba = Object.getPrototypeOf(m.amb.aba('contas')).constructor, a = m.app('Eduardo'), r = a.ler();
  let antes = Aba.leituras;
  assert.equal(m.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {}, versaoDados: r.versaoDados }).semMudanca, true);
  assert.equal(Aba.leituras, antes);
  const lidas = f => { antes = Aba.leituras; f(); return Aba.leituras - antes; };
  const dela = m.app('Geovana'), dele = lidas(() => a.ler());
  assert.equal(dele - lidas(() => dela.ler()), 1, 'uma leitura a mais, só para quem ligou o banco');
});
