// Os avisos no celular, do lançamento ao que aparece na tela: a planilha falsa faz o
// papel do Google, e o aviso é aberto com as chaves do celular, como na vida real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { execSync } from 'child_process';

const require = createRequire(import.meta.url);
execSync('node ferramentas/montar-script.js', { cwd: new URL('..', import.meta.url).pathname });
globalThis.Regras = require('../js/regras.js');
const R = globalThis.Regras;
const { criarAmbiente } = require('./planilha-falsa.js');
const { novoCelular } = require('./abre-aviso.js');

const CHAVE = 'Chave De Teste Local';
const APP = 'https://exemplo.com/financas/';
// Nos avisos o cifrão é colado ao número por um espaço que não quebra.
const n = s => String(s).replace(/\u00a0/g, ' ');

function montar(opcoes = {}) {
  const amb = criarAmbiente(Object.assign({ respostasUI: [CHAVE], agora: '2026-12-04T10:00:00' }, opcoes));
  amb.contexto.onOpen();
  amb.contexto.preparar();
  amb.contexto.definirChave();
  if (opcoes.preparar !== false) amb.contexto.prepararAvisos();
  const c = {
    amb,
    pedir: corpo => amb.pedir(Object.assign({ chave: CHAVE }, corpo)),
    gravar(quem, ...ops) {
      const r = c.pedir({ quem, acao: 'gravar', ops: ops.map(o => Object.assign({ aba: 'lancamentos', grupo: 'G' + Math.random() }, o)), grupos: {} });
      assert.ok(r.ok, r.mensagem);
      assert.deepEqual(r.conflitos, []);
      return r;
    },
    por: (quem, ...ls) => c.gravar(quem, ...ls.map(l => ({ tipo: 'inserir', chave: l.codigo, dados: l }))),
    muda: (quem, l, o) => { Object.assign(l, o); return c.gravar(quem, { tipo: 'alterar', chave: l.codigo, dados: l }); },
    apaga: (quem, ...ls) => c.gravar(quem, ...ls.map(l => ({ tipo: 'apagar', chave: l.codigo }))),
    regra: (quem, rec, ...ls) => c.gravar(quem, { aba: 'recorrencias', tipo: 'inserir', chave: rec.codigo, dados: rec }, ...ls.map(l => ({ tipo: 'inserir', chave: l.codigo, dados: l }))),
    celular(quem, id = quem === 'Eduardo' ? 'AEDUARDO' : 'AGEOVANA') {
      const cel = novoCelular('https://fcm.googleapis.com/fcm/send/' + id.toLowerCase() + ':abc');
      cel.nome = quem;
      cel.id = id;
      amb.rede.celulares[cel.endereco] = cel;
      cel.pedido = fazer => ({ quem, acao: 'avisos', fazer, aparelho: { id, endereco: cel.endereco, chave: cel.p256dh, segredo: cel.segredo, app: APP } });
      cel.ligar = () => c.pedir(cel.pedido('ligar'));
      return cel;
    },
    // O que chegou desde a última vez que alguém olhou, sem o espaço que não quebra.
    chegou() { return amb.rede.avisos.splice(0).map(a => Object.assign(a, { titulo: n(a.titulo), texto: n(a.texto), abre: a.abre.replace(APP, '') })); },
    doisMinutos() { amb.passar(150); return c.chegou(); }
  };
  const e = c.pedir({ quem: 'Eduardo', acao: 'gravar', grupos: {}, ops: [
    ['contas', { nome: 'Inter', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 5000, dataSaldo: '2026-12-01', ativa: 'sim' }],
    ['contas', { nome: 'Bradesco', tipo: 'conta corrente', dono: 'Geovana', saldoInicial: 3000, dataSaldo: '2026-12-01', ativa: 'sim' }],
    ['cartoes', { nome: 'Nubank', dono: 'Eduardo', limite: 12000, fechamento: 28, vencimento: 5, contaPaga: 'Inter', ativo: 'sim' }],
    ['cartoes', { nome: 'C6', dono: 'Geovana', limite: 6000, fechamento: 25, vencimento: 4, contaPaga: 'Bradesco', ativo: 'sim' }]
  ].map(([aba, dados]) => ({ aba, tipo: 'inserir', chave: dados.nome, dados, grupo: 'G' })) });
  assert.ok(e.ok && !e.conflitos.length, JSON.stringify(e.conflitos));
  const cfg = amb.aba('configurações'), linha = cfg.dados.findIndex(l => l[0] === 'data do ponto de partida') + 1;
  amb.editar('configurações', linha, 2, [[amb.contexto.dataLocal('2026-12-01')]]);
  if (opcoes.ligar !== false && opcoes.preparar !== false) {
    c.edu = c.celular('Eduardo'); c.geo = c.celular('Geovana');
    assert.equal(c.edu.ligar().chegou, true); assert.equal(c.geo.ligar().chegou, true);
    if (!opcoes.comBoasVindas) c.chegou();
  }
  return c;
}

function gasto(o) {
  const v = o.valor || 200, e = o.deQuem === 'Eduardo' ? v : o.deQuem === 'Geovana' ? 0 : v / 2;
  return Object.assign({ codigo: R.novoCodigo('L'), data: '2026-12-04', tipo: 'despesa', nome: 'Combustível', categoria: 'Transporte', valor: v, conta: 'Inter', destino: '', fatura: '',
    deQuem: 'Casal', parteE: e, parteG: v - e, situacao: 'efetivado', parcela: '', compra: '', recorrencia: '', obs: '' }, o);
}
function regra(o) {
  return Object.assign({ codigo: R.novoCodigo('R'), nome: 'Internet', tipo: 'despesa', categoria: 'Moradia', conta: 'Inter', deQuem: 'Casal', pctE: 50, frequencia: 'mensal', inicio: '2026-12-04', fim: '',
    valor: 110, valorE: 'fixo', anterior: '', lancadaAte: '', automatica: 'não', obs: '' }, o);
}
const parcelas = (o, vezes) => {
  const compra = R.novoCodigo('C'), v = o.valor;
  return R.gerarParcelas({ data: o.data || '2026-12-04', valor: v, n: vezes, cartao: { fechamento: 28, vencimento: 5 }, fracE: 0.5, pagador: 'Eduardo' })
    .map(p => gasto(Object.assign({ conta: 'Nubank' }, o, { data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG, fatura: p.fatura, parcela: p.parcela, compra })));
};
const so = (avisos, para, titulo, texto, abre) => {
  assert.equal(avisos.length, 1, 'era para chegar um aviso, chegaram ' + avisos.length + ': ' + avisos.map(a => a.titulo).join(' | '));
  assert.deepEqual([avisos[0].para, avisos[0].titulo, avisos[0].texto], [para, titulo, texto]);
  if (abre !== undefined) assert.equal(avisos[0].abre, abre);
};

/* ------------------------------------------------------------------ ligar */

test('ligar: a primeira notificação chega na hora, e a chave do script só aparece quando está pronta', () => {
  const c = montar({ comBoasVindas: true });
  const [e, g] = c.chegou();
  assert.deepEqual([e.para, e.titulo, e.texto, e.abre], ['Eduardo', 'Avisos ligados', 'Você vai saber quando a Geovana lançar algo que mexe com você.', '#/inicio']);
  assert.deepEqual([g.para, g.texto], ['Geovana', 'Você vai saber quando o Eduardo lançar algo que mexe com você.']);
  assert.equal(e.bruto.web_push, 8030);
  assert.equal(e.contato, APP);
  const r = c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {} });
  assert.equal(r.avisos, e.chave, 'a chave que o celular recebe é a que assina os envios');
  assert.equal(c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {}, versaoDados: r.versaoDados }).avisos, e.chave, 'no caminho rápido também');
  assert.equal(c.por('Eduardo', gasto({})).avisos, e.chave, 'e na resposta de uma gravação');
});

test('sem autorização: nada quebra, o app não oferece os avisos e o registro diz o que fazer', () => {
  const c = montar({ autorizada: false, preparar: false });
  assert.equal(c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {} }).avisos, '');
  c.por('Eduardo', gasto({}));
  const reg = c.amb.aba('registro').dados.slice(1);
  assert.equal(reg.length, 1, 'uma linha por dia, e não uma por pedido');
  assert.match(reg[0].join(' '), /avisos: rode prepararAvisos no editor.*O ensaio dos avisos não passou.*external_request/);
  assert.throws(() => c.amb.contexto.prepararAvisos(), /Faltou marcar.*external_request/, 'o Google pergunta outra vez, antes de qualquer envio');
  assert.equal(c.celular('Eduardo').ligar().ok, false);
  // Autorizou no editor: a chave nasce e os gatilhos ficam prontos.
  c.amb.rede.autorizada = true;
  c.amb.contexto.prepararAvisos();
  assert.ok(c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {} }).avisos);
});

test('o ensaio: um envio assinado para um celular que não existe, e a chave só fica se ele passar', () => {
  const c = montar({ autorizada: false, preparar: false }), { rede, props, contexto } = c.amb;
  rede.autorizada = true;
  for (const [codigo, texto] of [[403, 'invalid JWT provided'], [400, 'a TTL header must be provided']]) {
    rede.responder = () => ({ codigo, texto });
    assert.throws(() => contexto.prepararAvisos(), new RegExp('O ensaio dos avisos não passou.*' + codigo + '.*' + texto));
    assert.equal(props.AVISOS_CHAVES, undefined);
  }
  rede.pedidos.length = 0; rede.responder = null;
  contexto.prepararAvisos();
  const [p] = rede.pedidos;
  assert.equal(rede.pedidos.length, 1, 'um pedido só');
  assert.equal(p.url, 'https://fcm.googleapis.com/fcm/send/ensaio');
  assert.equal(require('./abre-aviso.js').lerCartao(p.o.headers.Authorization).corpo.aud, 'https://fcm.googleapis.com');
  assert.equal(c.amb.cache['CARTAO https://fcm.googleapis.com'], undefined, 'a assinatura do ensaio não vale para os outros');
  // Servidor fora do ar não impede: a assinatura já foi conferida em casa, e o ensaio é só um ensaio.
  const antes = props.AVISOS_CHAVES;
  rede.responder = () => ({ codigo: 503, texto: 'ocupado' }); contexto.prepararAvisos();
  rede.responder = () => ({ codigo: 403, texto: 'não' }); assert.throws(() => contexto.prepararAvisos(), /403/);
  assert.equal(props.AVISOS_CHAVES, antes, 'a chave que já estava em uso não some por causa de um ensaio');
});

test('autorizado sem rodar nada: a primeira conversa com um celular deixa tudo pronto', () => {
  const c = montar({ preparar: false });
  assert.ok(c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {} }).avisos);
  assert.deepEqual(c.amb.gatilhos.map(g => g.f).sort(), ['aoEditar', 'aoMudar', 'rotinaDaManha', 'rotinaDiaria']);
  assert.equal(c.amb.gatilhos.find(g => g.f === 'rotinaDaManha').hora, 9);
});

test('rodar prepararAvisos de novo não troca a chave: os celulares ligados continuam valendo', () => {
  const c = montar(), antes = c.amb.props.AVISOS_CHAVES;
  c.amb.contexto.prepararAvisos();
  assert.equal(c.amb.props.AVISOS_CHAVES, antes);
  assert.equal(c.amb.gatilhos.length, 4);
});

test('a chave que assina não sai do script: nem para o app, nem para a planilha', () => {
  const c = montar(), privada = JSON.parse(c.amb.props.AVISOS_CHAVES).privada;
  const respostas = JSON.stringify([c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {} }), c.por('Eduardo', gasto({})), c.geo.ligar()]);
  assert.ok(privada.length === 43 && !respostas.includes(privada));
  assert.ok(!JSON.stringify(c.amb.planilha.getSheets().map(a => a.dados)).includes(privada));
});

test('pedido de aviso estranho é recusado, sem guardar nada', () => {
  const c = montar(), cel = c.celular('Eduardo', 'AOUTRO12'), antes = Object.keys(c.amb.props).length;
  const tenta = (muda, topo) => { const p = cel.pedido('ligar'); Object.assign(p.aparelho, muda); Object.assign(p, topo); const r = c.pedir(p); assert.equal(r.ok, false, JSON.stringify(muda || topo)); };
  tenta({ id: '../CHAVE' }); tenta({ endereco: 'http://sem-seguranca.com/x' }); tenta({ endereco: '' }); tenta({ chave: 'abc' }); tenta({ segredo: 'abc' });
  tenta({ app: 'javascript:alert(1)' }); tenta({}, { quem: 'Fulano' });
  const torta = Buffer.from(cel.p256dh, 'base64url'); torta[40] ^= 1; tenta({ chave: torta.toString('base64url') });
  assert.equal(Object.keys(c.amb.props).length, antes);
  assert.equal(c.pedir(Object.assign(cel.pedido('ligar'), { chave: 'errada' })).erro, 'chave');
});

/* ------------------------------------------------- um lançamento, um aviso */

test('do casal: o outro recebe, dois minutos depois, com a parte dele e quem deve a quem', () => {
  const c = montar(), l = gasto({});
  c.por('Eduardo', l);
  assert.deepEqual(c.chegou(), [], 'na hora, nada');
  c.amb.passar(115);
  assert.deepEqual(c.chegou(), []);
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Combustível, R$ 200,00', 'Do casal, sua parte é R$ 100,00. Agora você deve R$ 100,00 a ele.', '#/aviso/' + l.codigo);
  assert.deepEqual(c.doisMinutos(), [], 'e não repete');
  assert.equal(c.amb.gatilhos.filter(g => g.f === 'enviarAvisos').length, 0, 'o gatilho usado foi embora');
});

test('da Geovana para o Eduardo, tudo no feminino', () => {
  const c = montar();
  c.por('Geovana', gasto({ nome: 'Feira', categoria: 'Alimentação', valor: 80, conta: 'Bradesco' }));
  so(c.doisMinutos(), 'Eduardo', 'Geovana lançou Feira, R$ 80,00', 'Do casal, sua parte é R$ 40,00. Agora você deve R$ 40,00 a ela.');
  c.por('Geovana', gasto({ nome: 'Remédio', categoria: 'Saúde', valor: 30, conta: 'Nubank', deQuem: 'Geovana', fatura: '2027-01' }));
  so(c.doisMinutos(), 'Eduardo', 'Geovana lançou Remédio, R$ 30,00', 'No seu cartão, e o gasto é só dela. Agora você deve R$ 10,00 a ela.');
});

test('só de quem lançou, na conta dele: ninguém é avisado, nem gatilho nasce', () => {
  const c = montar();
  c.por('Eduardo', gasto({ deQuem: 'Eduardo' }));
  assert.equal(c.amb.gatilhos.some(g => g.f === 'enviarAvisos'), false);
  assert.equal(c.amb.props.AVISOS_FILA, undefined);
  assert.deepEqual(c.doisMinutos(), []);
});

test('só do outro, e só de quem lançou no cartão do outro', () => {
  const c = montar();
  c.por('Eduardo', gasto({ nome: 'Creme', categoria: 'Saúde', valor: 50, deQuem: 'Geovana' }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Creme, R$ 50,00', 'O gasto é só seu. Agora você deve R$ 50,00 a ele.');
  c.por('Eduardo', gasto({ nome: 'Tênis', categoria: 'Compras', valor: 300, conta: 'C6', deQuem: 'Eduardo', fatura: '2027-01' }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Tênis, R$ 300,00', 'No seu cartão, e o gasto é só dele. Agora ele deve R$ 250,00 a você.');
  c.por('Eduardo', gasto({ valor: 200 }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Combustível, R$ 200,00', 'Do casal, sua parte é R$ 100,00. Ele ainda te deve R$ 150,00.');
  c.por('Eduardo', gasto({ valor: 300 }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Combustível, R$ 300,00', 'Do casal, sua parte é R$ 150,00. Agora ninguém deve nada a ninguém.');
});

test('no cartão do outro, do casal; divisão 70/30; divisão que deixa o outro sem parte', () => {
  const c = montar();
  c.por('Eduardo', gasto({ nome: 'Pizza', categoria: 'Lazer', valor: 100, conta: 'C6', fatura: '2027-01' }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Pizza, R$ 100,00', 'Do casal, no seu cartão. Sua parte é R$ 50,00. Agora ele deve R$ 50,00 a você.');
  c.por('Eduardo', gasto({ nome: 'Hotel', categoria: 'Lazer', valor: 100, parteE: 70, parteG: 30 }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Hotel, R$ 100,00', 'Do casal, sua parte é R$ 30,00. Ele ainda te deve R$ 20,00.');
  c.por('Eduardo', gasto({ nome: 'Jantar', categoria: 'Lazer', valor: 100, parteE: 100, parteG: 0 }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Jantar, R$ 100,00', 'Do casal, e a sua parte é zero.');
});

test('compra parcelada é uma compra só, com o valor inteiro', () => {
  const c = montar(), ls = parcelas({ nome: 'Geladeira', categoria: 'Compras', valor: 500 }, 10);
  c.por('Eduardo', ...ls);
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Geladeira, R$ 500,00', 'Em 10x, do casal. Sua parte é R$ 250,00. Agora você deve R$ 250,00 a ele.', '#/aviso/' + ls[0].codigo);
});

test('receita, estorno, transferência, pagamento de fatura e ajuste', () => {
  const c = montar();
  c.por('Eduardo', gasto({ nome: 'Venda do sofá', tipo: 'receita', categoria: 'Salário', valor: 500 }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Venda do sofá, R$ 500,00', 'Entrada do casal, sua parte é R$ 250,00. Agora ele deve R$ 250,00 a você.');
  c.por('Eduardo', gasto({ nome: 'Tapete', categoria: 'Compras', valor: -100, parteE: -50, parteG: -50, obs: 'estorno' }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou o estorno de Tapete, R$ 100,00', 'Do casal, sua parte é R$ 50,00. Agora ele deve R$ 300,00 a você.');
  const seco = { categoria: '', deQuem: '', parteE: '', parteG: '' };
  c.por('Eduardo', gasto(Object.assign({ nome: 'Pagamento da fatura', tipo: 'pagamento de fatura', valor: 900, conta: 'Bradesco', destino: 'C6', fatura: '2026-12' }, seco)));
  so(c.doisMinutos(), 'Geovana', 'Eduardo pagou a fatura C6, R$ 900,00', 'Saiu da sua conta Bradesco.');
  c.por('Eduardo', gasto(Object.assign({ nome: 'Ajuste de saldo', tipo: 'ajuste', valor: -35, conta: 'Bradesco' }, seco)));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Ajuste de saldo, -R$ 35,00', 'Na sua conta Bradesco.');
});

test('acerto fica de fora, sozinho ou junto, mas o saldo conta com ele', () => {
  const c = montar(), pix = o => gasto(Object.assign({ nome: 'Acerto (Pix)', tipo: 'acerto', categoria: '', deQuem: '', parteE: '', parteG: '', conta: 'Bradesco', destino: 'Inter', valor: 40 }, o));
  c.por('Geovana', pix({}));
  assert.deepEqual(c.doisMinutos(), []);
  c.por('Eduardo', gasto({}), pix({ conta: 'Inter', destino: 'Bradesco', valor: 60 }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Combustível, R$ 200,00', 'Do casal, sua parte é R$ 100,00. Agora você deve R$ 120,00 a ele.');
});

test('previsto para a frente diz o dia, e não mexe no saldo de hoje', () => {
  const c = montar(), l = gasto({ nome: 'Conserto do carro', valor: 600, data: '2027-01-05', situacao: 'previsto' });
  c.por('Eduardo', l);
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Conserto do carro, R$ 600,00', 'Do casal, sua parte é R$ 300,00. Previsto para 05/01.');
  c.muda('Eduardo', l, { situacao: 'efetivado', data: '2026-12-04', valor: 620, parteE: 310, parteG: 310 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo pagou Conserto do carro, R$ 620,00', 'Do casal, sua parte é R$ 310,00. Agora você deve R$ 310,00 a ele.');
});

/* ------------------------------------------------------------ recorrências */

test('recorrência: o lançamento que a inaugura, o mês confirmado e o que voltou atrás', () => {
  const c = montar(), rec = regra({}), l = gasto({ nome: 'Internet', categoria: 'Moradia', valor: 110, recorrencia: rec.codigo });
  c.regra('Eduardo', rec, l);
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Internet, R$ 110,00', 'Do casal, e repete todo mês. Sua parte é R$ 55,00. Agora você deve R$ 55,00 a ele.');
  c.amb.definirAgora('2027-01-04T09:00:00');
  const jan = gasto({ nome: 'Internet', categoria: 'Moradia', valor: 110, recorrencia: rec.codigo, data: '2027-01-04' });
  c.por('Eduardo', jan);
  so(c.doisMinutos(), 'Geovana', 'Eduardo pagou Internet, R$ 110,00', 'Do casal, sua parte é R$ 55,00. Agora você deve R$ 110,00 a ele.');
  c.apaga('Eduardo', jan);
  so(c.doisMinutos(), 'Geovana', 'Eduardo apagou Internet, R$ 110,00', 'O mês voltou a esperar confirmação. Sua parte era R$ 55,00. Agora você deve R$ 55,00 a ele.', '#/divida');
  // Paga pela Geovana, no nome dela, uma conta que sai da conta dele.
  c.por('Geovana', Object.assign({}, jan, { codigo: R.novoCodigo('L') }));
  so(c.doisMinutos(), 'Eduardo', 'Geovana confirmou o pagamento de Internet, R$ 110,00', 'Do casal, na sua conta. Sua parte é R$ 55,00. Agora ela deve R$ 110,00 a você.');
});

test('recorrência que só foi cadastrada, mês que ainda vem e a que entra sozinha não avisam', () => {
  const c = montar(), rec = regra({ inicio: '2026-12-20' });
  c.regra('Eduardo', rec);
  assert.deepEqual(c.doisMinutos(), []);
  c.por('Eduardo', gasto({ nome: 'Internet', categoria: 'Moradia', valor: 130, data: '2026-12-20', situacao: 'previsto', recorrencia: rec.codigo }));
  assert.deepEqual(c.doisMinutos(), [], 'mudar só um mês que ainda não chegou');
  c.regra('Eduardo', regra({ nome: 'Netflix', categoria: 'Assinaturas', conta: 'Nubank', valor: 55, inicio: '2026-12-05' }));
  c.amb.definirAgora('2026-12-06T04:10:00');
  c.amb.contexto.rotinaDiaria();
  c.pedir({ quem: 'Geovana', acao: 'ler', grupos: {} });
  assert.ok(c.amb.aba('lançamentos').dados.some(l => l.includes('Netflix')), 'a Netflix entrou sozinha');
  assert.deepEqual(c.doisMinutos(), []);
});

test('a conta que não vem num mês não é avisada como paga', () => {
  const c = montar(), rec = regra({ inicio: '2026-11-04' }), zero = gasto({ nome: 'Internet', categoria: 'Moradia', valor: 0, parteE: 0, parteG: 0, recorrencia: rec.codigo });
  c.regra('Eduardo', rec); c.doisMinutos();
  c.por('Eduardo', zero);
  assert.deepEqual(c.doisMinutos(), [], 'marcada com Não tem este mês');
  c.muda('Eduardo', zero, { valor: 110, parteE: 55, parteG: 55 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo pagou Internet, R$ 110,00', 'Do casal, sua parte é R$ 55,00. Agora você deve R$ 55,00 a ele.');
  c.muda('Eduardo', zero, { valor: 0, parteE: 0, parteG: 0 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo apagou Internet, R$ 110,00', 'Sua parte era R$ 55,00. Agora ninguém deve nada a ninguém.');
  c.apaga('Eduardo', zero);
  assert.deepEqual(c.doisMinutos(), [], 'desfeita, o mês só volta a esperar');
});

test('mexer direto na planilha não avisa', () => {
  const c = montar(), l = gasto({});
  c.por('Eduardo', l); c.doisMinutos();
  const aba = c.amb.aba('lançamentos'), linha = aba.dados.findIndex(x => x[0] === l.codigo) + 1;
  c.amb.editar('lançamentos', linha, aba.cabecalho().indexOf('valor') + 1, [[500]]);
  assert.deepEqual(c.doisMinutos(), []);
});

/* ------------------------------------------------------- vários de uma vez */

test('quatro lançamentos em quatro minutos viram um aviso, dois minutos depois do último', () => {
  const c = montar(), ls = [['Mercado', 150], ['Combustível', 200], ['Farmácia', 32], ['Padaria', 30]].map(([nome, valor]) => gasto({ nome, valor, categoria: 'Alimentação' }));
  ls.forEach((l, i) => { if (i) c.amb.passar(75); c.por('Eduardo', l); });
  assert.deepEqual(c.chegou(), []);
  const as = c.doisMinutos();
  so(as, 'Geovana', 'Eduardo lançou 4 gastos, R$ 412,00', 'Mercado, Combustível, Farmácia e mais 1. Sua parte é R$ 206,00. Agora você deve R$ 206,00 a ele.', '#/aviso/' + ls.map(l => l.codigo).join('.') + '/lancou');
});

test('quem lança sem parar não segura o aviso por mais de dez minutos e pouco', () => {
  const c = montar();
  let quando = 0;
  for (let i = 0; i < 20 && !quando; i++) { c.por('Eduardo', gasto({ nome: 'Item ' + i, valor: 10 })); c.amb.passar(60); if (c.amb.rede.avisos.length) quando = i + 1; }
  assert.ok(quando >= 9 && quando <= 13, 'saiu depois de ' + quando + ' minutos');
});

test('mudar ou apagar dentro da espera: vale como ficou no fim', () => {
  const c = montar(), l = gasto({}), some = gasto({ nome: 'Engano' });
  c.por('Eduardo', l, some);
  c.amb.passar(30);
  c.muda('Eduardo', l, { nome: 'Posto', valor: 220, parteE: 110, parteG: 110 });
  c.apaga('Eduardo', some);
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Posto, R$ 220,00', 'Do casal, sua parte é R$ 110,00. Agora você deve R$ 110,00 a ele.');
  const outro = gasto({ nome: 'Outro engano' });
  c.por('Eduardo', outro); c.amb.passar(20); c.apaga('Eduardo', outro);
  assert.deepEqual(c.doisMinutos(), [], 'lançou e apagou: não aconteceu');
});

test('os dois lançam ao mesmo tempo: cada um recebe o do outro, com o mesmo saldo', () => {
  const c = montar();
  c.por('Eduardo', gasto({ valor: 100 }));
  c.por('Geovana', gasto({ nome: 'Feira', valor: 40, conta: 'Bradesco' }));
  const as = c.doisMinutos().sort((a, b) => (a.para < b.para ? -1 : 1));
  assert.equal(as.length, 2);
  assert.equal(as[0].titulo + ' / ' + as[0].texto, 'Geovana lançou Feira, R$ 40,00 / Do casal, sua parte é R$ 20,00. Ela ainda te deve R$ 30,00.');
  assert.equal(as[1].titulo + ' / ' + as[1].texto, 'Eduardo lançou Combustível, R$ 100,00 / Do casal, sua parte é R$ 50,00. Agora você deve R$ 30,00 a ele.');
});

test('vários meses confirmados de uma vez: contas pagas, ou pagamentos na conta do outro', () => {
  const c = montar(), a = regra({ inicio: '2026-11-04' }), b = regra({ nome: 'Luz', valor: 90, inicio: '2026-11-04' });
  c.regra('Eduardo', a); c.regra('Eduardo', b); c.doisMinutos(); c.amb.passar(3600);
  const mes = r => gasto({ nome: r.nome, categoria: 'Moradia', valor: r.valor, recorrencia: r.codigo });
  const ls = [mes(a), mes(b)];
  c.por('Eduardo', ...ls);
  so(c.doisMinutos(), 'Geovana', 'Eduardo pagou 2 contas, R$ 200,00', 'Internet e Luz. Sua parte é R$ 100,00. Agora você deve R$ 100,00 a ele.', '#/aviso/' + ls.map(l => l.codigo).join('.') + '/pagou');
  c.apaga('Eduardo', ...ls); c.doisMinutos();
  c.por('Geovana', ...ls);
  so(c.doisMinutos(), 'Eduardo', 'Geovana confirmou 2 pagamentos, R$ 200,00', 'Internet e Luz. Sua parte é R$ 100,00. Agora ela deve R$ 100,00 a você.', '#/aviso/' + ls.map(l => l.codigo).join('.') + '/confirmou');
});

test('nome repetido, coisas de tipos diferentes e tudo junto', () => {
  const c = montar(), a = gasto({ nome: 'Uber', valor: 20 }), b = gasto({ nome: 'Uber', valor: 30 }), d = gasto({ nome: 'Padaria', valor: 18, categoria: 'Alimentação' });
  c.por('Eduardo', a, b, d);
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou 3 gastos, R$ 68,00', 'Uber (2) e Padaria. Sua parte é R$ 34,00. Agora você deve R$ 34,00 a ele.');
  const novo = gasto({ nome: 'Mercado', valor: 100 });
  c.por('Eduardo', novo);
  c.muda('Eduardo', a, { valor: 40, parteE: 20, parteG: 20 });
  c.apaga('Eduardo', d);
  so(c.doisMinutos(), 'Geovana', 'Eduardo mexeu em 3 lançamentos', 'Lançou Mercado. Mudou Uber. Apagou Padaria. Agora você deve R$ 85,00 a ele.', '#/aviso/' + novo.codigo + '.' + a.codigo + '/mexeu');
  c.por('Eduardo', gasto({ nome: 'Reembolso', tipo: 'receita', categoria: 'Salário', valor: 50 }), gasto({ nome: 'Farmácia', valor: 50, categoria: 'Saúde' }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo fez 2 lançamentos', 'Reembolso e Farmácia.');
  c.apaga('Eduardo', a, b);
  so(c.doisMinutos(), 'Geovana', 'Eduardo apagou 2 lançamentos, R$ 70,00', 'Uber (2). Sua parte era R$ 35,00. Agora você deve R$ 50,00 a ele.', '#/divida');
  c.por('Eduardo', gasto({ nome: 'Meia', valor: 10, conta: 'C6', deQuem: 'Eduardo', fatura: '2027-01' }), gasto({ nome: 'Boné', valor: 20, conta: 'C6', deQuem: 'Eduardo', fatura: '2027-01' }));
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou 2 gastos, R$ 30,00', 'Meia e Boné. São só dele, no seu cartão. Agora você deve R$ 20,00 a ele.');
});

/* -------------------------------------------------- mudou depois do aviso */

test('mudou o valor, a divisão ou a conta: avisa de novo e diz como era', () => {
  const c = montar(), l = gasto({});
  c.por('Eduardo', l); c.doisMinutos();
  c.muda('Eduardo', l, { valor: 220, parteE: 110, parteG: 110 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Combustível, R$ 220,00', 'Era R$ 200,00. Sua parte passou a R$ 110,00. Agora você deve R$ 110,00 a ele.', '#/aviso/' + l.codigo);
  c.muda('Eduardo', l, { parteE: 154, parteG: 66 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Combustível, R$ 220,00', 'Sua parte era R$ 110,00 e agora é R$ 66,00. Agora você deve R$ 66,00 a ele.');
  c.muda('Eduardo', l, { conta: 'Nubank', fatura: '2027-01' });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Combustível, R$ 220,00', 'Agora é no cartão Nubank.');
  c.muda('Eduardo', l, { conta: 'C6' });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Combustível, R$ 220,00', 'Agora é no seu cartão C6. Agora ele deve R$ 154,00 a você.');
  c.muda('Eduardo', l, { conta: 'Inter', fatura: '', deQuem: 'Eduardo', parteE: 220, parteG: 0 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Combustível, R$ 220,00', 'Não é mais no seu cartão C6. Agora é só dele. A sua parte era R$ 66,00. Agora ninguém deve nada a ninguém.');
});

test('o que era só dele e virou do casal é novidade para ela', () => {
  const c = montar(), l = gasto({ deQuem: 'Eduardo' });
  c.por('Eduardo', l);
  assert.deepEqual(c.doisMinutos(), []);
  c.muda('Eduardo', l, { deQuem: 'Casal', parteE: 100, parteG: 100 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo lançou Combustível, R$ 200,00', 'Do casal, sua parte é R$ 100,00. Agora você deve R$ 100,00 a ele.');
});

test('mudou nome, categoria, data ou observação: não avisa', () => {
  const c = montar(), l = gasto({});
  c.por('Eduardo', l); c.doisMinutos();
  c.muda('Eduardo', l, { nome: 'Posto', categoria: 'Lazer', data: '2026-12-03', obs: 'na estrada' });
  assert.equal(c.amb.gatilhos.some(g => g.f === 'enviarAvisos'), false);
  assert.deepEqual(c.doisMinutos(), []);
});

test('foi e voltou dentro da espera, ou desfez o apagar: não avisa', () => {
  const c = montar(), l = gasto({});
  c.por('Eduardo', l); c.doisMinutos();
  c.muda('Eduardo', l, { valor: 300, parteE: 150, parteG: 150 });
  c.muda('Eduardo', l, { valor: 200, parteE: 100, parteG: 100 });
  c.apaga('Eduardo', l); c.por('Eduardo', l);
  assert.deepEqual(c.doisMinutos(), []);
});

test('apagou depois do aviso', () => {
  const c = montar(), l = gasto({ nome: 'Padaria', valor: 18, categoria: 'Alimentação' });
  c.por('Eduardo', gasto({}), l); c.doisMinutos();
  c.apaga('Eduardo', l);
  so(c.doisMinutos(), 'Geovana', 'Eduardo apagou Padaria, R$ 18,00', 'Sua parte era R$ 9,00. Agora você deve R$ 100,00 a ele.', '#/divida');
  const t = gasto({ nome: 'Tênis', categoria: 'Compras', valor: 100, conta: 'C6', deQuem: 'Eduardo', fatura: '2027-01' });
  c.por('Eduardo', t); c.doisMinutos();
  c.apaga('Eduardo', t);
  so(c.doisMinutos(), 'Geovana', 'Eduardo apagou Tênis, R$ 100,00', 'Estava no seu cartão C6. Agora você deve R$ 100,00 a ele.');
});

test('compra parcelada: mudar uma parcela, o número de vezes e voltar a 1x', () => {
  const c = montar(), ls = parcelas({ nome: 'Geladeira', categoria: 'Compras', valor: 500 }, 5);
  c.por('Eduardo', ...ls); c.doisMinutos();
  c.muda('Eduardo', ls[2], { valor: 120, parteE: 60, parteG: 60 });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Geladeira, R$ 520,00', 'Era R$ 500,00. Sua parte passou a R$ 260,00. Agora você deve R$ 260,00 a ele.', '#/aviso/' + ls[0].codigo);
  // De 5x para 10x, como o app faz: apaga as parcelas e grava outras com o mesmo código de compra.
  const outras = parcelas({ nome: 'Geladeira', categoria: 'Compras', valor: 520 }, 10).map(l => Object.assign(l, { compra: ls[0].compra }));
  c.gravar('Eduardo', ...ls.map(l => ({ tipo: 'apagar', chave: l.codigo })), ...outras.map(l => ({ tipo: 'inserir', chave: l.codigo, dados: l })));
  assert.deepEqual(c.doisMinutos(), [], 'só o número de vezes mudou');
  // De volta a 1x, com outro valor: um lançamento novo no lugar das parcelas.
  const uma = gasto({ nome: 'Geladeira', categoria: 'Compras', valor: 480, conta: 'Nubank', fatura: '2027-01' });
  c.gravar('Eduardo', ...outras.map(l => ({ tipo: 'apagar', chave: l.codigo })), { tipo: 'inserir', chave: uma.codigo, dados: uma });
  so(c.doisMinutos(), 'Geovana', 'Eduardo mudou Geladeira, R$ 480,00', 'Era R$ 520,00. Sua parte passou a R$ 240,00. Agora você deve R$ 240,00 a ele.', '#/aviso/' + uma.codigo);
});

test('compra à vista que vira parcelada com o mesmo valor não avisa', () => {
  const c = montar(), l = gasto({ nome: 'Tapete', categoria: 'Compras', valor: 300, conta: 'Nubank', fatura: '2027-01' });
  c.por('Eduardo', l); c.doisMinutos();
  const ls = parcelas({ nome: 'Tapete', categoria: 'Compras', valor: 300 }, 3);
  Object.assign(ls[0], { codigo: l.codigo });
  c.gravar('Eduardo', { tipo: 'alterar', chave: l.codigo, dados: ls[0] }, ...ls.slice(1).map(x => ({ tipo: 'inserir', chave: x.codigo, dados: x })));
  assert.deepEqual(c.doisMinutos(), []);
});

test('apagar uma recorrência com um ano de lançamentos cabe na fila e vira um aviso só', () => {
  const c = montar(), nome = 'Academia do bairro com nome comprido é assim 🏋️', rec = regra({ nome }), ls = [];
  for (let i = 0; i < 60; i++) ls.push(gasto({ nome, categoria: 'Saúde', valor: 100, recorrencia: rec.codigo, data: '2026-12-0' + (i % 4 + 1), obs: 'x'.repeat(300) }));
  c.regra('Eduardo', rec, ...ls); c.doisMinutos();
  c.gravar('Eduardo', { aba: 'recorrencias', tipo: 'apagar', chave: rec.codigo }, ...ls.map(l => ({ tipo: 'apagar', chave: l.codigo })));
  assert.ok(+c.amb.props.AVISOS_FILA > 1, 'passou do limite de uma propriedade e foi em pedaços');
  so(c.doisMinutos(), 'Geovana', 'Eduardo apagou 60 lançamentos, R$ 6.000,00', 'Academia do bairro com nome c… (60). Sua parte era R$ 3.000,00. Agora ninguém deve nada a ninguém.');
  assert.deepEqual(Object.keys(c.amb.props).filter(k => /^AVISOS_FILA|GATILHO$/.test(k)), [], 'e não sobra nada guardado');
});

/* ------------------------------------------------------------------ enviar */

test('desligou: não recebe mais. O outro celular da mesma pessoa continua', () => {
  const c = montar(), tablet = c.celular('Geovana', 'ATABLET1');
  tablet.ligar(); c.chegou();
  c.por('Eduardo', gasto({}));
  assert.equal(c.doisMinutos().length, 2, 'um em cada celular');
  assert.equal(c.pedir(c.geo.pedido('desligar')).ok, true);
  c.por('Eduardo', gasto({}));
  const as = c.doisMinutos();
  assert.equal(as.length, 1);
  c.pedir(tablet.pedido('desligar'));
  c.por('Eduardo', gasto({}));
  assert.equal(c.amb.gatilhos.some(g => g.f === 'enviarAvisos'), false, 'sem ninguém para avisar, nem anota');
});

test('o celular trocou de pessoa: passa a receber o que é da outra', () => {
  const c = montar(), p = c.geo.pedido('conferir');
  p.quem = 'Eduardo';
  assert.equal(c.pedir(p).ok, true);
  assert.deepEqual(c.chegou(), [], 'conferir não manda a primeira notificação de novo');
  c.por('Eduardo', gasto({}));
  assert.deepEqual(c.doisMinutos(), []);
  c.por('Geovana', gasto({ conta: 'Bradesco' }));
  assert.equal(c.doisMinutos().length, 2);
});

test('o mesmo celular com outra identificação não recebe em dobro', () => {
  const c = montar(), p = c.geo.pedido('ligar');
  p.aparelho.id = 'ANOVOID9';
  c.pedir(p); c.chegou();
  c.por('Eduardo', gasto({}));
  assert.equal(c.doisMinutos().length, 1);
});

test('servidor ocupado: tenta três vezes. Endereço que não existe mais: sai da lista', () => {
  const c = montar(); let vezes = 0;
  c.amb.rede.responder = () => (++vezes < 3 ? { codigo: 503, texto: 'ocupado' } : null);
  c.por('Eduardo', gasto({}));
  assert.equal(c.doisMinutos().length, 1); assert.equal(vezes, 3);
  vezes = 0; c.amb.rede.responder = () => { vezes++; return new Error('Address unavailable'); };
  c.por('Eduardo', gasto({}));
  assert.equal(c.doisMinutos().length, 0); assert.equal(vezes, 3);
  assert.match(c.amb.aba('registro').dados.at(-1).join(' '), /avisos: não saiu Geovana Address unavailable/);
  c.amb.rede.responder = () => ({ codigo: 410, texto: 'push subscription has unsubscribed or expired.' });
  c.por('Eduardo', gasto({})); c.doisMinutos();
  assert.match(c.amb.aba('registro').dados.at(-1).join(' '), /um celular saiu da lista Geovana resposta 410/);
  assert.equal(c.amb.props.CELULAR_AGEOVANA, undefined);
  assert.ok(c.amb.props.CELULAR_AEDUARDO);
});

test('assinatura recusada: faz outra na hora. Pedido errado: não insiste', () => {
  const c = montar(); let vezes = 0;
  c.amb.cache['CARTAO https://fcm.googleapis.com'] = c.amb.cache['CARTAO https://fcm.googleapis.com'].replace(/t=(.)/, (m, x) => 't=' + (x === 'e' ? 'f' : 'e'));
  c.amb.rede.responder = (u, o) => { vezes++; try { require('./abre-aviso.js').lerCartao(o.headers.Authorization); return null; } catch (e) { return { codigo: 403, texto: 'invalid JWT' }; } };
  c.por('Eduardo', gasto({}));
  assert.equal(c.doisMinutos().length, 1); assert.equal(vezes, 2);
  vezes = 0; c.amb.rede.responder = () => { vezes++; return { codigo: 400, texto: 'bad request' }; };
  c.por('Eduardo', gasto({})); c.doisMinutos();
  assert.equal(vezes, 1);
});

test('a primeira notificação não saiu: o celular fica ligado e o app fica sabendo por quê', () => {
  const c = montar(); c.amb.rede.responder = () => ({ codigo: 500, texto: 'fora do ar' });
  const r = c.geo.ligar();
  assert.deepEqual([r.ok, r.chegou], [true, false]);
  assert.match(r.motivo, /500.*fora do ar/);
  c.amb.rede.responder = null;
  c.por('Eduardo', gasto({}));
  assert.equal(c.doisMinutos().length, 1);
});

test('a assinatura é guardada e vale por muitos envios, e é refeita quando vence', () => {
  const c = montar(), { rede, cache } = c.amb, usadas = () => new Set(rede.pedidos.map(p => p.o.headers.Authorization));
  rede.pedidos.length = 0;
  for (let i = 0; i < 4; i++) { c.por('Eduardo', gasto({})); assert.equal(c.doisMinutos().length, 1); }
  assert.equal(usadas().size, 1);
  // Seis horas depois o Google esquece a guardada, e a nova vale do mesmo jeito.
  c.amb.passar(6 * 3600); delete cache['CARTAO https://fcm.googleapis.com'];
  c.por('Eduardo', gasto({})); assert.equal(c.doisMinutos().length, 1);
  assert.equal(usadas().size, 2);
  // Se a guardada venceu antes da hora, o servidor recusa, e o aviso sai com outra.
  c.amb.passar(13 * 3600);
  c.por('Eduardo', gasto({})); assert.equal(c.doisMinutos().length, 1);
  assert.equal(usadas().size, 3);
});

test('o gatilho se perdeu: o próximo celular que abrir o app faz o aviso sair', () => {
  const c = montar(), v = c.por('Eduardo', gasto({})).versaoDados;
  c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: {} });
  c.amb.gatilhos.splice(c.amb.gatilhos.findIndex(g => g.f === 'enviarAvisos'), 1);
  c.amb.passar(240);
  assert.deepEqual(c.chegou(), []);
  c.pedir({ quem: 'Geovana', acao: 'ler', grupos: {}, versaoDados: v });
  c.amb.passar(120);
  c.pedir({ quem: 'Geovana', acao: 'ler', grupos: {}, versaoDados: v });
  assert.equal(c.chegou().length, 1);
});

test('erro no aviso nunca derruba a gravação', () => {
  const c = montar();
  c.amb.contexto.ScriptApp.newTrigger = () => { throw new Error('This script has too many triggers.'); };
  const l = gasto({}), r = c.por('Eduardo', l);
  assert.equal(r.aplicados.length, 1);
  assert.ok(c.amb.aba('lançamentos').dados.some(x => x[0] === l.codigo));
  assert.match(c.amb.aba('registro').dados.at(-1).join(' '), /anotar para o aviso.*too many triggers/);
});

test('reenvio do mesmo lançamento, porque a resposta se perdeu: um aviso só', () => {
  const c = montar(), l = gasto({});
  c.por('Eduardo', l); c.por('Eduardo', l);
  assert.equal(c.doisMinutos().length, 1);
  c.por('Eduardo', l);
  assert.deepEqual(c.doisMinutos(), []);
});

test('avisar serve para qualquer rotina: a tela que abre, o tópico e a validade são de quem chama', () => {
  const c = montar();
  assert.equal(c.amb.contexto.avisar('Eduardo', { titulo: 'Conferência do Inter', texto: '2 diferenças.', rota: 'conferir', topico: 'conferencia', validade: 3600 }), 1);
  const [a] = c.chegou();
  assert.deepEqual([a.para, a.titulo, a.texto, a.abre, a.topico, a.ttl, a.bruto.notification.tag], ['Eduardo', 'Conferência do Inter', '2 diferenças.', '#/conferir', 'conferencia', 3600, 'conferencia']);
  c.pedir(c.edu.pedido('desligar'));
  assert.equal(c.amb.contexto.avisar('Eduardo', { titulo: 'x', texto: 'y' }), 0);
  assert.equal(c.amb.contexto.celularesDe('Eduardo').length, 0);
  assert.equal(c.amb.contexto.celularesDe('Geovana').length, 1);
});

/* ------------------------------------------------------------ contas do dia */

const manha = (c, dia) => { c.amb.definirAgora(dia + 'T09:20:00'); c.amb.contexto.rotinaDaManha(); return c.chegou(); };

test('conta que vence hoje: lembra o dono da conta, abre nela e repete até pagar', () => {
  const c = montar(), rec = regra({ inicio: '2026-12-10' });
  c.regra('Eduardo', rec); c.doisMinutos();
  assert.deepEqual(manha(c, '2026-12-09'), [], 'na véspera, nada');
  let as = manha(c, '2026-12-10');
  so(as, 'Eduardo', 'Hoje vence Internet, R$ 110,00', 'Sai da sua conta Inter. Depois de pagar, toque aqui para marcar como paga.', '#/pagar/~' + rec.codigo + '~2026-12-10');
  assert.equal(as[0].topico, 'lembrete');
  assert.ok(as[0].ttl > 50000 && as[0].ttl < 54000, 'vale até meia-noite');
  c.amb.contexto.rotinaDaManha();
  assert.deepEqual(c.chegou(), [], 'uma vez por dia');
  so(manha(c, '2026-12-11'), 'Eduardo', 'Internet venceu ontem, R$ 110,00', 'Sai da sua conta Inter. Se já pagou, toque aqui para marcar como paga.');
  so(manha(c, '2026-12-15'), 'Eduardo', 'Internet venceu em 10/12, R$ 110,00', 'Sai da sua conta Inter. Se já pagou, toque aqui para marcar como paga.');
  c.por('Eduardo', gasto({ nome: 'Internet', categoria: 'Moradia', valor: 110, recorrencia: rec.codigo, data: '2026-12-15' })); c.doisMinutos();
  assert.deepEqual(manha(c, '2026-12-16'), []);
});

test('a que ficou sem pagar continua sendo lembrada depois que o mês vira', () => {
  const c = montar(), rec = regra({ inicio: '2026-12-30' });
  c.regra('Eduardo', rec);
  so(manha(c, '2027-01-02'), 'Eduardo', 'Internet venceu em 30/12, R$ 110,00', 'Sai da sua conta Inter. Se já pagou, toque aqui para marcar como paga.', '#/pagar/~' + rec.codigo + '~2026-12-30');
  so(manha(c, '2027-01-30'), 'Eduardo', '2 contas para pagar, R$ 220,00', 'Hoje vence Internet. Já venceu Internet. Toque para ver e marcar as pagas.', '#/pagar');
});

test('despesa só da pessoa também é lembrada, e o valor que varia vem com cerca de', () => {
  const c = montar();
  c.regra('Geovana', regra({ nome: 'Pilates', categoria: 'Saúde', conta: 'Bradesco', deQuem: 'Geovana', valor: 180, valorE: 'estimado', inicio: '2026-12-10' }));
  so(manha(c, '2026-12-10'), 'Geovana', 'Hoje vence Pilates, cerca de R$ 180,00', 'Sai da sua conta Bradesco. Depois de pagar, toque aqui para marcar como paga.');
});

test('várias no mesmo dia vão num aviso só, cada um com as suas', () => {
  const c = montar();
  c.regra('Eduardo', regra({ inicio: '2026-12-10' }));
  c.regra('Eduardo', regra({ nome: 'Luz', valor: 90, inicio: '2026-12-10' }));
  c.regra('Eduardo', regra({ nome: 'Seguro', valor: 40, conta: 'Bradesco', inicio: '2026-12-10' }));
  const as = manha(c, '2026-12-10');
  assert.equal(as.length, 2);
  assert.deepEqual([as[0].para, as[0].titulo, as[0].texto, as[0].abre], ['Eduardo', 'Hoje vencem 2 contas, R$ 200,00', 'Internet e Luz. Toque para ver e marcar as pagas.', '#/pagar']);
  assert.equal(as[1].titulo, 'Hoje vence Seguro, R$ 40,00');
  c.regra('Eduardo', regra({ nome: 'Água', valor: 60, inicio: '2026-12-12' }));
  const ds = manha(c, '2026-12-12').filter(a => a.para === 'Eduardo');
  so(ds, 'Eduardo', '3 contas para pagar, R$ 260,00', 'Hoje vence Água. Já venceram Internet e Luz. Toque para ver e marcar as pagas.');
  so(manha(c, '2026-12-13').filter(a => a.para === 'Eduardo'), 'Eduardo', '3 contas já venceram, R$ 260,00', 'Internet, Luz e Água. Toque para ver e marcar as pagas.');
});

test('fatura fechada: lembra no vencimento o que falta pagar, e abre o pagamento dela', () => {
  const c = montar();
  c.por('Eduardo', gasto({ nome: 'Mercado', valor: 700, conta: 'Nubank', data: '2026-12-02', fatura: '2027-01', deQuem: 'Eduardo' }));
  assert.deepEqual(manha(c, '2026-12-28'), [], 'fechou, mas ainda não venceu');
  so(manha(c, '2027-01-05'), 'Eduardo', 'Hoje vence Fatura Nubank, R$ 700,00', 'Sai da sua conta Inter. Depois de pagar, toque aqui para marcar como paga.', '#/pagar/Nubank/2027-01');
  const pago = gasto({ nome: 'Pagamento da fatura', tipo: 'pagamento de fatura', categoria: '', deQuem: '', parteE: '', parteG: '', valor: 700, conta: 'Inter', destino: 'Nubank', fatura: '2027-01', data: '2027-01-05' });
  c.por('Eduardo', pago);
  assert.deepEqual(manha(c, '2027-01-06'), []);
});

test('fatura do cartão de um que sai da conta do outro: quem paga é quem é lembrado', () => {
  const c = montar(), cart = c.amb.aba('cartões'), linha = cart.dados.findIndex(l => l[0] === 'C6') + 1;
  c.amb.editar('cartões', linha, cart.cabecalho().indexOf('conta que paga a fatura') + 1 || cart.cabecalho().findIndex(x => /conta/.test(x)) + 1, [['Inter']]);
  c.por('Geovana', gasto({ nome: 'Roupa', categoria: 'Compras', valor: 90, conta: 'C6', data: '2026-12-02', fatura: '2027-01', deQuem: 'Geovana' }));
  so(manha(c, '2027-01-04'), 'Eduardo', 'Hoje vence Fatura C6, R$ 90,00', 'Sai da sua conta Inter. Depois de pagar, toque aqui para marcar como paga.');
});

test('o que entra sozinho, o que vai receber e o planejado desligado não são lembrados; o planejado ligado, sim', () => {
  const c = montar(), plano = (o) => Object.assign({ codigo: R.novoCodigo('P'), nome: 'Sofá', categoria: 'Compras', valor: 4500, data: '2026-12-10', conta: 'Nubank', parcelas: 6, deQuem: 'Casal', pctE: '', obs: '', ligado: 'não', lancamento: '' }, o);
  c.regra('Eduardo', regra({ nome: 'Condomínio', automatica: 'sim', inicio: '2026-12-10' }));
  c.regra('Eduardo', regra({ nome: 'Salário', tipo: 'receita', categoria: 'Salário', deQuem: 'Eduardo', valor: 9000, inicio: '2026-12-10' }));
  c.gravar('Eduardo', { aba: 'planejados', tipo: 'inserir', chave: 'P1', dados: plano({ codigo: 'P1' }) });
  assert.deepEqual(manha(c, '2026-12-10'), []);
  c.gravar('Eduardo', { aba: 'planejados', tipo: 'inserir', chave: 'P2', dados: plano({ codigo: 'P2', nome: 'Viagem', valor: 800, parcelas: 1, data: '2026-12-11', ligado: 'sim' }) });
  so(manha(c, '2026-12-11'), 'Eduardo', 'Viagem, planejado para hoje, R$ 800,00', 'Sai do seu cartão Nubank. Se já comprou, toque aqui para confirmar.', '#/pagar/~p~P2~1');
});

test('gasto de um plano: sem conta lembra os dois ou só o dono dele, e sem dia lembra no fim do mês', () => {
  const c = montar(), g = (codigo, o) => ({ aba: 'planejados', tipo: 'inserir', chave: codigo, dados: Object.assign({ codigo, nome: 'Frete', categoria: 'Compras', valor: 800, data: '', conta: '', parcelas: 1, deQuem: 'Casal', pctE: '', obs: '', ligado: 'não', lancamento: '', plano: 'NMUDANCA0', jeito: 'uma vez', sentido: 'sai', meses: '' }, o) });
  c.gravar('Eduardo', { aba: 'planos', tipo: 'inserir', chave: 'NMUDANCA0', dados: { codigo: 'NMUDANCA0', nome: 'Mudança', tipo: 'organizar', situacao: 'simulação', mes: '2026-12', deQuem: 'Casal' } }, g('PFRETE000', { data: '2026-12-10' }));
  assert.deepEqual(manha(c, '2026-12-10'), [], 'na simulação, ninguém é lembrado');
  const plano = c.pedir({ quem: 'Eduardo', acao: 'ler', grupos: { planos: {} } }).abas.planos.linhas[0];
  c.gravar('Eduardo', { aba: 'planos', tipo: 'alterar', chave: 'NMUDANCA0', dados: Object.assign({}, plano, { situacao: 'valendo' }) });
  c.amb.definirAgora('2026-12-10T10:20:00');
  const as = manha(c, '2026-12-11');
  assert.deepEqual(as.map(a => [a.para, a.titulo, a.texto, a.abre]), ['Eduardo', 'Geovana'].map(q => [q, 'Frete, planejado para ontem, R$ 800,00', 'Se já pagou, toque aqui para confirmar.', '#/pagar/~p~PFRETE000~1']));
  c.gravar('Eduardo', { aba: 'planejados', tipo: 'apagar', chave: 'PFRETE000' }, g('PLIMPEZA0', { nome: 'Limpeza', valor: 300, data: '2026-12-12', deQuem: 'Geovana' }));
  so(manha(c, '2026-12-12'), 'Geovana', 'Limpeza, planejado para hoje, R$ 300,00', 'Se já pagou, toque aqui para confirmar.');
  // A verba não é lembrada: as compras é que vão abatendo.
  c.gravar('Eduardo', { aba: 'planejados', tipo: 'apagar', chave: 'PLIMPEZA0' }, g('PMOVEIS00', { nome: 'Móveis', valor: 2000, conta: 'Nubank', meses: 0 }), g('PTINTA000', { nome: 'Tinta', valor: 90, jeito: 'verba', meses: 0 }));
  assert.deepEqual(manha(c, '2026-12-30'), [], 'só com o mês, espera ele acabar');
  so(manha(c, '2026-12-31'), 'Eduardo', 'Móveis, planejado para este mês, R$ 2.000,00', 'Sai do seu cartão Nubank. Se já comprou, toque aqui para confirmar.', '#/pagar/~p~PMOVEIS00~1');
  so(manha(c, '2027-01-02'), 'Eduardo', 'Móveis, planejado para dezembro, R$ 2.000,00', 'Sai do seu cartão Nubank. Se já comprou, toque aqui para confirmar.');
});

test('juntar para um plano: no fim do mês, cada um é lembrado do que falta guardar da parte dele', () => {
  const c = montar(), dados = { codigo: 'NFESTA000', nome: 'Festa de junho', tipo: 'juntar', situacao: 'valendo', mes: '2026-12', valor: 6000, data: '2027-06-10', deQuem: 'Casal', pctE: 60 };
  c.gravar('Geovana', { aba: 'planos', tipo: 'inserir', chave: 'NFESTA000', dados });
  assert.deepEqual(manha(c, '2026-12-30'), []);
  const as = manha(c, '2026-12-31'), texto = 'É o que o plano pede para este mês. Toque aqui para lançar a transferência.';
  assert.deepEqual(as.map(a => [a.para, a.titulo, a.texto, a.abre]), [['Eduardo', 'Falta guardar para Festa de junho, R$ 600,00', texto, '#/pagar/~g~NFESTA000'], ['Geovana', 'Falta guardar para Festa de junho, R$ 400,00', texto, '#/pagar/~g~NFESTA000']]);
  c.gravar('Eduardo', { aba: 'contas', tipo: 'inserir', chave: 'Reserva E', dados: { nome: 'Reserva E', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' } });
  c.por('Eduardo', gasto({ tipo: 'transferência', nome: 'Transferência', categoria: '', deQuem: '', parteE: '', parteG: '', valor: 600, conta: 'Inter', destino: 'Reserva E', data: '2026-12-31', plano: 'NFESTA000' }));
  c.amb.definirAgora('2027-01-30T09:20:00'); c.chegou();
  assert.deepEqual(manha(c, '2027-01-30'), []);
  // O que faltou guardar em dezembro se divide pelos meses que restam.
  assert.deepEqual(manha(c, '2027-01-31').map(a => [a.para, a.titulo]), [['Eduardo', 'Falta guardar para Festa de junho, R$ 648,00'], ['Geovana', 'Falta guardar para Festa de junho, R$ 432,00']]);
});

test('quem não ligou os avisos não é lembrado, e sem ninguém ligado a rotina nem lê a planilha', () => {
  const c = montar();
  c.regra('Eduardo', regra({ inicio: '2026-12-10' }));
  c.pedir(c.edu.pedido('desligar'));
  assert.deepEqual(manha(c, '2026-12-10'), []);
  c.pedir(c.geo.pedido('desligar'));
  c.amb.aba('contas').dados = [];
  assert.deepEqual(manha(c, '2026-12-11'), []);
  assert.ok(!c.amb.planilha.getSheetByName('registro').dados.some(l => /lembrete/.test(l.join(' '))));
});
