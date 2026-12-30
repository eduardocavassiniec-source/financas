// Servidor local para testar o app no navegador: serve os arquivos do site e
// imita o script da planilha com a planilha falsa. Só para testes.
// Rodar com: node testes/servidor-local.js  (porta 8787)
// Com TELAS=/pasta, serve as telas dessa pasta (por exemplo, as da versão
// publicada) com o script desta: é assim que se confere tela antiga com script novo.
// Com CODIGO=/pasta/Codigo.gs, começa com esse script (por exemplo, o que está no ar), e
// __teste/colar-script troca por outro, na mesma planilha, como quem publica uma versão.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const raizTelas = process.env.TELAS ? path.resolve(process.env.TELAS) : raiz;
execSync('node ferramentas/montar-script.js', { cwd: raiz });
global.Regras = require('../js/regras.js');
const R = global.Regras;
const { criarAmbiente } = require('./planilha-falsa.js');
const { celularCom } = require('./abre-aviso.js');
const { criarPluggy } = require('./pluggy-falsa.js');

const CHAVE = 'chave de teste local';
let amb, bancos = {};

function pedir(corpo) { return JSON.parse(amb.contexto.doPost({ postData: { contents: JSON.stringify(corpo) } }).getContent()); }

function semear() {
  amb = criarAmbiente({ respostasUI: [CHAVE], agora: process.env.AGORA || '2026-12-04T09:00:00', codigo: process.env.CODIGO });
  bancos = {};
  amb.contexto.preparar();
  amb.contexto.definirChave();
  if (process.env.VAZIO) return;
  const g = 'semente';
  const L = o => Object.assign({ codigo: R.novoCodigo('L'), tipo: 'despesa', destino: '', fatura: '', deQuem: 'Casal', situacao: 'efetivado', parcela: '', compra: '', recorrencia: '', obs: '', categoria: '' }, o);
  const ops = [];
  const ins = (aba, dados) => ops.push({ aba, tipo: 'inserir', chave: dados.codigo || dados.nome, dados, grupo: g });
  const cfg = pedir({ chave: CHAVE, acao: 'ler', grupos: {} }).abas.configuracoes.linhas;
  cfg.forEach(l => {
    if (l.chave === 'data do ponto de partida') ops.push({ aba: 'configuracoes', tipo: 'alterar', chave: l.chave, dados: Object.assign({}, l, { valor: '2026-12-01' }), fp: l._fp, grupo: g });
    // As conferências antigas somam o saldo sem o que cada um guarda; GUARDA=20 liga.
    if (/^quanto .* guarda /.test(l.chave)) ops.push({ aba: 'configuracoes', tipo: 'alterar', chave: l.chave, dados: Object.assign({}, l, { valor: +(process.env.GUARDA || 0) }), fp: l._fp, grupo: g });
    if (l.chave === 'dívida no ponto de partida') ops.push({ aba: 'configuracoes', tipo: 'alterar', chave: l.chave, dados: Object.assign({}, l, { valor: 626.25 }), fp: l._fp, grupo: g });
  });
  [['Inter Eduardo', 'conta corrente', 'Eduardo', 6920.10], ['Nubank Geovana', 'conta corrente', 'Geovana', 4712.40], ['Carteira', 'conta corrente', 'Eduardo', 80],
    ['VR Eduardo', 'VR', 'Eduardo', 150], ['VR Geovana', 'VR', 'Geovana', 210]].forEach(([nome, tipo, dono, s]) =>
    ins('contas', { nome, tipo, dono, saldoInicial: s, dataSaldo: '2026-12-01', ativa: 'sim' }));
  ins('cartoes', { nome: 'Nubank Eduardo', dono: 'Eduardo', limite: 12000, fechamento: 28, vencimento: 5, contaPaga: 'Inter Eduardo', ativo: 'sim' });
  ins('cartoes', { nome: 'C6 Geovana', dono: 'Geovana', limite: 6000, fechamento: 5, vencimento: 12, contaPaga: 'Nubank Geovana', ativo: 'sim' });
  const rec = (o) => { const r = Object.assign({ codigo: R.novoCodigo('R'), tipo: 'despesa', deQuem: 'Casal', pctE: 50, frequencia: 'mensal', fim: '', valorE: 'fixo', anterior: '', lancadaAte: '', obs: '' }, o); ins('recorrencias', r); return r; };
  rec({ nome: 'Aluguel', categoria: 'Moradia', conta: 'Inter Eduardo', pctE: 60, inicio: '2026-12-10', valor: 2500 });
  rec({ nome: 'Internet', categoria: 'Moradia', conta: 'Inter Eduardo', inicio: '2026-12-01', valor: 120 });
  rec({ nome: 'Luz', categoria: 'Moradia', conta: 'Nubank Geovana', inicio: '2026-12-15', valor: 210, valorE: 'estimado' });
  const nf = rec({ nome: 'Netflix', categoria: 'Assinaturas', conta: 'Nubank Eduardo', inicio: '2026-12-02', valor: 44.9 });
  rec({ nome: 'Spotify', categoria: 'Assinaturas', conta: 'C6 Geovana', inicio: '2026-12-08', valor: 34.9 });
  rec({ nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Inter Eduardo', deQuem: 'Eduardo', pctE: '', inicio: '2026-12-05', valor: 8000 });
  rec({ nome: 'Salário', tipo: 'receita', categoria: 'Salário', conta: 'Nubank Geovana', deQuem: 'Geovana', pctE: '', inicio: '2026-12-05', valor: 5800 });
  const vrE = rec({ nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', pctE: '', inicio: '2026-12-02', valor: 900 });
  const vrG = rec({ nome: 'VR', tipo: 'receita', categoria: 'VR', conta: 'VR Geovana', deQuem: 'Geovana', pctE: '', inicio: '2026-12-02', valor: 900 });
  const lanc = o => { const l = L(o); if (l.tipo === 'despesa' || l.tipo === 'receita') { const dono = ['Nubank Geovana', 'VR Geovana', 'C6 Geovana'].includes(l.conta) ? 'Geovana' : 'Eduardo'; const p = R.partesPadrao(l.valor, l.deQuem, 50, dono); if (l.parteE === undefined) { l.parteE = p.parteE; l.parteG = p.parteG; } } else { l.parteE = ''; l.parteG = ''; } ins('lancamentos', l); return l; };
  lanc({ data: '2026-12-01', tipo: 'ajuste', nome: 'Ajuste do ponto de partida', valor: 1840.2, conta: 'Nubank Eduardo', fatura: '2026-12', deQuem: '' });
  lanc({ data: '2026-12-01', tipo: 'ajuste', nome: 'Ajuste do ponto de partida', valor: 828, conta: 'C6 Geovana', fatura: '2026-12', deQuem: '' });
  lanc({ data: '2026-12-01', tipo: 'ajuste', nome: 'Ajuste do ponto de partida', valor: 870.8, conta: 'Nubank Eduardo', fatura: '2027-01', deQuem: '' });
  lanc({ data: '2026-12-02', nome: 'VR', tipo: 'receita', categoria: 'VR', valor: 900, conta: 'VR Eduardo', deQuem: 'Eduardo', recorrencia: vrE.codigo });
  lanc({ data: '2026-12-02', nome: 'VR', tipo: 'receita', categoria: 'VR', valor: 900, conta: 'VR Geovana', deQuem: 'Geovana', recorrencia: vrG.codigo });
  lanc({ data: '2026-12-02', nome: 'Uber', categoria: 'Transporte', valor: 32.4, conta: 'C6 Geovana', fatura: '2026-12' });
  lanc({ data: '2026-12-02', nome: 'Mercado do bairro', categoria: 'Alimentação', valor: 563.1, conta: 'VR Eduardo' });
  lanc({ data: '2026-12-03', nome: 'Acerto (Pix)', tipo: 'acerto', valor: 500, conta: 'Nubank Geovana', destino: 'Inter Eduardo', deQuem: '', categoria: '' });
  lanc({ data: '2026-12-03', nome: 'iFood', categoria: 'Alimentação', valor: 46.9, conta: 'VR Geovana', deQuem: 'Geovana' });
  lanc({ data: '2026-12-03', nome: 'Feira', categoria: 'Alimentação', valor: 493.1, conta: 'VR Geovana' });
  lanc({ data: '2026-12-03', nome: 'Farmácia', categoria: 'Saúde', valor: 87.5, conta: 'Nubank Eduardo', deQuem: 'Eduardo', fatura: '2027-01' });
  lanc({ data: '2026-12-04', nome: 'Carrefour', categoria: 'Alimentação', valor: 400, conta: 'Inter Eduardo' });
  const compra = R.novoCodigo('C');
  R.gerarParcelas({ data: '2026-12-04', valor: 3000, n: 10, cartao: { fechamento: 28, vencimento: 5 }, fracE: 0.5, pagador: 'Eduardo' }).forEach(p =>
    lanc({ data: p.data, nome: 'Magazine Luiza', categoria: 'Compras', valor: p.valor, parteE: p.parteE, parteG: p.parteG, conta: 'Nubank Eduardo', fatura: p.fatura, parcela: p.parcela, compra, obs: 'TV da sala' }));
  const r = pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops });
  if (!r.ok || r.conflitos.length) console.error('Falha ao semear', r);
  // A rotina do dia cria a Netflix de 02/12 no cartão.
  pedir({ chave: CHAVE, acao: 'ler', grupos: {} });
  void nf;
}

semear();

// O banco de mentira de uma pessoa: na primeira vez, é ligado pelo menu da planilha. Cada
// movimento é [conta ou cartão, dia, valor, texto, o que mais a Pluggy diria].
function banco(o) {
  const p = bancos[o.quem] || (bancos[o.quem] = criarPluggy({ banco: o.nome })), novo = !p.contas.length;
  if (novo) { p.conta(); p.cartao(); }
  (o.movimentos || []).forEach(([qual, dia, valor, texto, mais]) => p.mov(p.contas[qual === 'conta' ? 0 : 1], dia, valor, texto, mais));
  (o.faturas || []).forEach(([id, vence]) => p.faturas[p.contas[1].id].push({ id, dueDate: vence + 'T00:00:00.000Z' }));
  if (o.item) Object.assign(p.item, o.item);
  if (o.vencida !== undefined) p.vencida = o.vencida;
  if (o.semAba) amb.planilha.deleteSheet(amb.aba('conferência'));
  if (!novo) return;
  const outros = amb.rede.responder;
  amb.rede.responder = (url, x) => (/^https:\/\/api\.pluggy\.ai/.test(url) ? ((x.payload ? JSON.parse(x.payload).clientId === p.cliente : (x.headers || {})['X-API-KEY'] === p.chave) ? p.responder(url, x) : outros && outros(url, x)) : null);
  if (o.sem) return;
  amb.respostasUI.push(p.cliente, p.segredo, p.item.id);
  amb.contexto[o.quem === 'Eduardo' ? 'ligarBancoDoEduardo' : 'ligarBancoDaGeovana']();
}

// Tempo que o script imitado leva para responder. Dá para mudar nos testes.
let atrasoAtual = +(process.env.ATRASO || 300);

// Imita um script antigo, que não conhece as abas de "sem": ele não manda essas
// abas e devolve como conflito qualquer gravação nelas, como o script antigo faz.
// Sem orçamentos nem planejados é o 2026-12-06.3; só sem planejados, o 2026-12-06.4.
let scriptAntigo = false, abasQueFaltam = ['orcamentos', 'planejados'];
function comoScriptAntigo(corpo) {
  const req = JSON.parse(corpo);
  if (req.grupos) abasQueFaltam.forEach(a => { delete req.grupos[a]; });
  const conflitos = [];
  if (Array.isArray(req.ops)) {
    const ruins = new Set(req.ops.filter(o => abasQueFaltam.includes(o.aba)).map(o => o.grupo));
    req.ops.filter(o => ruins.has(o.grupo)).forEach(o => conflitos.push({ grupo: o.grupo, aba: o.aba, chave: o.chave, motivo: 'aba', atual: null }));
    req.ops = req.ops.filter(o => !ruins.has(o.grupo));
  }
  const out = JSON.parse(amb.contexto.doPost({ postData: { contents: JSON.stringify(req) } }).getContent());
  if (out.abas) abasQueFaltam.forEach(a => { delete out.abas[a]; });
  delete out.avisos;
  if (out.versao) out.versao = abasQueFaltam.includes('orcamentos') ? '2026-12-06.3' : '2026-12-06.4';
  if (out.conflitos) out.conflitos = out.conflitos.concat(conflitos);
  return JSON.stringify(out);
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.gs': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/exec') {
    let corpo = '';
    req.on('data', c => { corpo += c; });
    req.on('end', () => {
      setTimeout(() => {
        const out = scriptAntigo ? comoScriptAntigo(corpo) : amb.contexto.doPost({ postData: { contents: corpo } }).getContent();
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(out);
      }, atrasoAtual);
    });
    return;
  }
  if (url.pathname.startsWith('/__teste/')) {
    let corpo = '';
    req.on('data', c => { corpo += c; });
    req.on('end', () => {
      let out = { ok: true };
      try {
        const o = corpo ? JSON.parse(corpo) : {};
        if (url.pathname === '/__teste/agora') amb.definirAgora(o.agora);
        if (url.pathname === '/__teste/atraso') atrasoAtual = +o.ms;
        if (url.pathname === '/__teste/script-antigo') { scriptAntigo = !!o.ligado; abasQueFaltam = o.sem || ['orcamentos', 'planejados']; }
        if (url.pathname === '/__teste/semear') semear();
        if (url.pathname === '/__teste/colar-script') amb.colarScript(o.caminho);
        // Avisos no celular: o celular do navegador, com as chaves que o teste conhece, a
        // internet do Google (com ou sem autorização) e o tempo que passa até o envio.
        if (url.pathname === '/__teste/celular') amb.rede.celulares[o.endereco] = Object.assign(celularCom(o.privada, o.segredo, o.endereco), { nome: o.nome });
        if (url.pathname === '/__teste/rede') { amb.rede.autorizada = o.autorizada !== false; amb.rede.responder = o.codigo ? () => ({ codigo: o.codigo, texto: o.texto }) : null; }
        if (url.pathname === '/__teste/passar') amb.passar(+o.segundos);
        if (url.pathname === '/__teste/manha') { if (o.agora) { amb.definirAgora(o.agora); if (!o.parado) Object.values(bancos).forEach(p => p.atualizar(o.agora.slice(0, 10))); } amb.contexto.rotinaDaManha(); }
        if (url.pathname === '/__teste/banco') { banco(o); out.alertas = amb.ui.alertas.splice(0).map(a => a.join(' | ')); }
        if (url.pathname === '/__teste/preparar') amb.contexto.prepararAvisos();
        if (url.pathname === '/__teste/avisos') { out.avisos = amb.rede.avisos.splice(0); out.celulares = Object.keys(amb.props).filter(k => /^CELULAR_/.test(k)).map(k => JSON.parse(amb.props[k])); }
        if (url.pathname === '/__teste/editar') {
          const aba = amb.aba(o.aba);
          const linha = o.codigo ? aba.dados.findIndex(r => r[0] === o.codigo) + 1 : o.linha;
          const col = aba.cabecalho().indexOf(o.coluna) + 1;
          let v = o.valor;
          if (o.data) v = amb.contexto.dataLocal(o.valor);
          amb.editar(o.aba, linha, col, [[v]], o.gatilho !== false);
          out.linha = linha;
        }
        if (url.pathname === '/__teste/apagar-linha') {
          const aba = amb.aba(o.aba);
          aba.deleteRow(aba.dados.findIndex(r => r[0] === o.codigo) + 1);
        }
        if (url.pathname === '/__teste/planilha') out.abas = Object.fromEntries(amb.planilha.getSheets().map(a => [a.getName(), a.dados.map(r => r.map(v => (v instanceof Date ? v.toISOString() : v)))]));
      } catch (e) { out = { ok: false, erro: String(e.stack || e) }; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  let arquivo = path.join(raizTelas, decodeURIComponent(url.pathname));
  if (arquivo.endsWith('/')) arquivo += 'index.html';
  if (!arquivo.startsWith(raizTelas) || !fs.existsSync(arquivo)) { res.writeHead(404); res.end('não achei'); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(arquivo).pipe(res);
}).listen(+(process.env.PORTA || 8787), () => console.log('Servidor local em http://localhost:' + (process.env.PORTA || 8787)));
