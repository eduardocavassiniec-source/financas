// Uma Pluggy de mentira, com dados inventados: responde como a API de verdade no pedaço que a
// conferência com o banco usa (docs.pluggy.ai, lido em 28/12/2026).
const crypto = require('crypto');

const DIA = 86400000;

function criarPluggy({ cliente, segredo, item, porPagina = 500, banco = 'Banco Azul' } = {}) {
  const p = {
    cliente: cliente || crypto.randomUUID(), segredo: segredo || 'pluggy_sk_' + crypto.randomBytes(12).toString('hex'), chave: '', vencida: false, fora: 0, semFaturas: 0,
    item: {
      id: item || crypto.randomUUID(), connector: { id: 601, name: banco }, status: 'UPDATED', executionStatus: 'SUCCESS',
      lastUpdatedAt: '2026-12-29T09:30:00.000Z', nextAutoSyncAt: '2026-12-30T09:30:00.000Z', consentExpiresAt: '2027-12-28T20:00:00.000Z', statusDetail: null, error: null
    },
    contas: [], movimentos: {}, faturas: {}, pedidos: [],
    // A página seguinte pode vir como endereço inteiro, como caminho ou só com a pergunta.
    enderecos: ['', '/v2/transactions', 'https://api.pluggy.ai/v2/transactions']
  };

  p.conta = (extra = {}) => {
    const c = Object.assign({ id: crypto.randomUUID(), itemId: p.item.id, type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Corrente', marketingName: null, number: '0001/12345-6', balance: 1000, currencyCode: 'BRL' }, extra);
    p.contas.push(c); p.movimentos[c.id] = []; p.faturas[c.id] = [];
    return c;
  };
  p.cartao = (extra = {}) => p.conta(Object.assign({ type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Cartão Black', number: '4321', creditData: { status: 'ACTIVE' } }, extra));

  // Um movimento: dia do Brasil, valor com o sinal da Pluggy e o texto do banco.
  p.mov = (conta, dia, valor, texto, extra = {}) => {
    const hora = extra.hora || '15:00', { hora: _, ...resto } = extra;
    const t = Object.assign({
      id: crypto.randomUUID(), accountId: conta.id, date: new Date(Date.parse(dia + 'T' + hora + ':00-03:00')).toISOString(), description: texto, descriptionRaw: null,
      amount: valor, amountInAccountCurrency: null, currencyCode: 'BRL', type: conta.type === 'CREDIT' ? (valor < 0 ? 'CREDIT' : 'DEBIT') : (valor < 0 ? 'DEBIT' : 'CREDIT'),
      status: conta.type === 'CREDIT' ? 'PENDING' : 'POSTED', category: null, categoryId: null, operationType: null, paymentData: null, creditCardMetadata: null
    }, resto);
    p.movimentos[conta.id].push(t);
    return t;
  };

  // O que a API responde: { codigo, texto }.
  p.responder = (url, o = {}) => {
    const u = new URL(url), corpo = o.payload ? JSON.parse(o.payload) : null, ok = x => ({ codigo: 200, texto: JSON.stringify(x) }), nao = (codigo, x) => ({ codigo, texto: JSON.stringify(Object.assign({ code: codigo }, x)) });
    if (u.origin !== 'https://api.pluggy.ai') return null;
    p.pedidos.push({ metodo: o.method || 'get', caminho: u.pathname + u.search });
    if (p.fora > 0) { p.fora--; return nao(503, { message: 'Service Unavailable' }); }
    if (!o.muteHttpExceptions) throw new Error('sem muteHttpExceptions');
    if (u.pathname === '/auth') {
      if (o.method !== 'post' || !corpo) return nao(400, { message: 'bad request' });
      if (corpo.clientId !== p.cliente || corpo.clientSecret !== p.segredo) return nao(401, { message: 'Client keys are invalid', codeDescription: 'CLIENT_KEYS_UNAUTHORIZED' });
      if (p.vencida) return nao(401, { message: 'Client secret expired', codeDescription: 'CLIENT_SECRET_EXPIRED' });
      p.chave = crypto.randomBytes(16).toString('hex');
      return ok({ apiKey: p.chave });
    }
    if ((o.method || 'get') !== 'get') throw new Error('a conferência só pode ler: ' + o.method + ' ' + url);
    if (!p.chave || (o.headers || {})['X-API-KEY'] !== p.chave) return nao(403, { message: 'Missing or invalid authorization token' });
    const so = (...nomes) => { const outro = [...u.searchParams.keys()].find(k => !nomes.includes(k)); return outro ? nao(400, { message: 'property ' + outro + ' should not exist' }) : null; };
    if (u.pathname === '/items/' + p.item.id) return ok(p.item);
    if (u.pathname.startsWith('/items/')) return nao(404, { message: 'item not found' });
    if (u.pathname === '/accounts') {
      if (so('itemId', 'type', 'page', 'pageSize')) return so('itemId', 'type', 'page', 'pageSize');
      return u.searchParams.get('itemId') === p.item.id ? ok({ page: 1, total: p.contas.length, totalPages: 1, results: p.contas }) : nao(404, { message: 'item not found' });
    }
    const conta = u.searchParams.get('accountId');
    if (u.pathname === '/bills' && p.semFaturas) return nao(p.semFaturas, { message: 'Bills not available' });
    if (u.pathname === '/bills') return so('accountId', 'page', 'pageSize') || ok({ page: 1, total: p.faturas[conta].length, totalPages: 1, results: p.faturas[conta] });
    if (u.pathname === '/v2/transactions') {
      if (so('accountId', 'dateFrom', 'dateTo', 'after')) return so('accountId', 'dateFrom', 'dateTo', 'after');
      if (!p.movimentos[conta]) return nao(404, { message: 'account not found' });
      const de = u.searchParams.get('dateFrom') || '0000', ini = +(u.searchParams.get('after') || 0);
      if (!/^\d{4}-\d\d-\d\d$/.test(de)) return nao(400, { message: 'dateFrom must be a valid date' });
      // Com a autorização vencida, ela responde certo, e vazio.
      const todos = (p.item.status === 'LOGIN_ERROR' ? [] : p.movimentos[conta]).filter(t => t.date.slice(0, 10) >= de).sort((a, b) => (a.date < b.date ? 1 : -1)), fim = ini + porPagina;
      return ok({ results: todos.slice(ini, fim), next: fim < todos.length ? p.enderecos[(fim / porPagina - 1) % p.enderecos.length] + '?after=' + fim + '&accountId=' + conta + '&dateFrom=' + de : null });
    }
    return nao(404, { message: 'Cannot GET ' + u.pathname });
  };

  // Passa um dia: a Pluggy atualiza a conexão de manhã.
  p.atualizar = dia => { p.item.lastUpdatedAt = dia + 'T09:30:00.000Z'; p.item.nextAutoSyncAt = new Date(Date.parse(dia + 'T09:30:00.000Z') + DIA).toISOString(); };
  return p;
}

module.exports = { criarPluggy };
