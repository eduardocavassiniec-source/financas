/*
  Conferência com o banco: ligar, ler e avisar.

  Como anda:
  - cada pessoa liga o banco dela uma vez, pelo menu da planilha. O Client ID, o Client
    Secret e o itemId vêm do Pluggy Passport e ficam nas propriedades do script, fora da
    planilha e fora deste código (ligarBanco);
  - toda manhã, o script pede à Pluggy os movimentos da conta e do cartão e guarda o que
    mudou na aba "conferência", que fica escondida e cifrada (conferirBanco);
  - compara com os lançamentos pelas mesmas contas do app (js/conferir.js) e avisa o dono do
    banco quando aparece diferença nova;
  - o app de cada um recebe só as linhas dele, e é lá que as diferenças são mostradas e
    corrigidas.

  Daqui só se lê: nenhum pedido muda nada no banco nem na Pluggy. Ela é lida sempre antes de
  prender a planilha, para a espera não travar quem está lançando.
*/

var PLUGGY = 'https://api.pluggy.ai';
// O que veio antes deste dia não vira diferença: só ensina os nomes.
var INICIO_DA_CONFERENCIA = '2026-12-29';
var DIAS_DE_EXTRATO = 120;          // quanto do extrato fica guardado, em meses inteiros
var FOLGA_DO_COMECO = 15;           // no começo do extrato, a compra do app pode ter ficado sem o par dela
var DIAS_ADIANTE = 5;               // parcela e pagamento marcados para depois disso ainda não aconteceram
var MAIOR_CELULA = 30000;           // letras por linha, cifradas: a célula aceita 50 mil

/* ------------------------------------------------------- guardar cifrado */

// Quem abre a aba não lê o extrato de ninguém. A chave nasce aqui e só existe nas
// propriedades do script; se ela sumir, o extrato vem de novo do banco no dia seguinte.
var MARCA_DO_SEGREDO = 'cifrado.';
var CHAVE_DO_SEGREDO = null;

function chaveDoSegredo() {
  if (CHAVE_DO_SEGREDO) return CHAVE_DO_SEGREDO;
  var props = PropertiesService.getScriptProperties(), c = props.getProperty('CONFERENCIA_CHAVE');
  if (!c) { c = Cifra.paraB64(sortear(32)); props.setProperty('CONFERENCIA_CHAVE', c); }
  CHAVE_DO_SEGREDO = Cifra.deB64(c);
  return CHAVE_DO_SEGREDO;
}

// Soma aos bytes uma sequência que só sai de novo com a mesma chave e o mesmo sal. A volta é
// a mesma conta.
function misturar(bytes, sal) {
  var base = chaveDoSegredo().concat(sal), res = [], fluxo;
  for (var i = 0; i < bytes.length; i++) {
    if (i % 32 === 0) { var n = i / 32; fluxo = Cifra.sha256(base.concat([(n >> 16) & 255, (n >> 8) & 255, n & 255])); }
    res.push(bytes[i] ^ fluxo[i % 32]);
  }
  return res;
}

function fecharSegredo(texto) {
  var s = String(texto === undefined || texto === null ? '' : texto);
  if (!s || s.indexOf(MARCA_DO_SEGREDO) === 0) return s;
  var letras = soLetrasSimples(s), bytes = [], sal = sortear(12);
  for (var i = 0; i < letras.length; i++) bytes.push(letras.charCodeAt(i));
  return MARCA_DO_SEGREDO + Cifra.paraB64(sal) + '.' + Cifra.paraB64(misturar(bytes, sal));
}

// Acento vira código: cada letra cabe num byte, e o JSON lê do mesmo jeito.
function soLetrasSimples(s) {
  return s.replace(/[\u007f-\uffff]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); });
}

function abrirSegredo(valor) {
  var p = String(valor || '').split('.');
  if (p[0] + '.' !== MARCA_DO_SEGREDO) return String(valor || '');
  try {
    var texto = misturar(Cifra.deB64(p[2]), Cifra.deB64(p[1])).map(function (b) { return String.fromCharCode(b); }).join('');
    JSON.parse(texto);
    return texto;
  } catch (e) {
    return '';
  }
}

/* ------------------------------------------------------ falar com a Pluggy */

// Um pedido. Servidor fora do ar ou ocupado: tenta de novo duas vezes. O erro leva o código e
// o que a Pluggy respondeu, e nunca as chaves.
function pedirPluggy(caminho, chave, corpo) {
  var o = { method: corpo ? 'post' : 'get', contentType: 'application/json', muteHttpExceptions: true, headers: chave ? { 'X-API-KEY': chave } : {} }, erro;
  if (corpo) o.payload = JSON.stringify(corpo);
  for (var vez = 0; vez < 3; vez++) {
    if (vez) Utilities.sleep(vez * 3000);
    var codigo = 0, texto = '';
    try {
      var r = UrlFetchApp.fetch(PLUGGY + caminho, o);
      codigo = r.getResponseCode();
      texto = r.getContentText() || '';
      if (codigo >= 200 && codigo < 300) return JSON.parse(texto);
    } catch (e) {
      texto = String((e && e.message) || e).replace(/https?:\S+/g, 'a Pluggy');
      codigo = 0;
    }
    erro = new Error('A Pluggy respondeu ' + (codigo || 'com falha') + ' em ' + caminho.split(/[?\/]/)[1] + ': ' + texto.slice(0, 200));
    erro.codigo = codigo;
    erro.vencida = /SECRET_EXPIRED/.test(texto);
    erro.onde = caminho.split(/[?\/]/)[1];
    if (codigo && codigo !== 429 && codigo < 500) break;
  }
  throw erro;
}

// Por que parou, no que a pessoa pode resolver. Vazio é problema de momento: tenta amanhã.
function motivoDaPluggy(e) {
  if (e.codigo === 401 || e.codigo === 403) return e.onde === 'auth' ? (e.vencida ? 'chave vencida' : 'chave recusada') : '';
  return e.onde === 'items' && (e.codigo === 400 || e.codigo === 404) ? 'conexão sumiu' : '';
}

// O dia no Brasil. Meia-noite certa é data sem hora, e vale o dia que está escrito.
function diaDe(s) {
  var m = /^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d:?\d\d)?)?$/.exec(String(s || ''));
  if (!m) return '';
  if (!m[2] || !m[3] || /^[0:.]+$/.test(m[2])) return m[1];
  return new Date(Date.parse(s) - 10800000).toISOString().slice(0, 10);
}

function curto(id) { return String(id).replace(/-/g, '').slice(0, 12); }

// O que o banco escreveu. No Pix e na transferência, às vezes o nome só vem no campo ao lado.
function textoDoMovimento(t, valor) {
  var s = String(t.descriptionRaw || t.description || '').replace(/\s+/g, ' ').trim(), p = t.paymentData || {};
  var outro = (valor < 0 ? p.receiver : p.payer) || {}, nome = String(outro.name || '').replace(/\s+/g, ' ').trim();
  if (nome && s.toLowerCase().indexOf(nome.split(' ')[0].toLowerCase()) < 0) s += ' ' + nome;
  return s.slice(0, 120);
}

function movimentoDaPluggy(t, cartao, faturas) {
  var c = t.creditCardMetadata || {}, vezes = +c.totalInstallments || 0, valor = +t.amount;
  // Compra em outra moeda: vale o que pesou em reais, com o mesmo sinal.
  if (typeof t.amountInAccountCurrency === 'number') valor = Math.abs(t.amountInAccountCurrency) * (valor < 0 ? -1 : 1);
  if (!cartao && (t.type === 'DEBIT' || t.type === 'CREDIT')) valor = Math.abs(valor) * (t.type === 'DEBIT' ? -1 : 1);
  var parcela = vezes > 1 && +c.installmentNumber > 0 ? +c.installmentNumber + '/' + vezes : '';
  return {
    id: curto(t.id), data: diaDe(t.date), valor: valor, texto: textoDoMovimento(t, valor), parcela: parcela, comprada: parcela ? diaDe(c.purchaseDate) : '',
    fatura: (cartao && faturas[c.billId]) || '', pendente: t.status === 'PENDING', op: t.operationType || '', cat: t.categoryId || ''
  };
}

// O mês em que vence cada fatura. Se o banco não oferece isso, vale a conta do dia do
// fechamento, e a leitura segue.
function faturasDoCartao(conta, chave) {
  var faturas = {};
  try {
    (pedirPluggy('/bills?accountId=' + conta.id, chave).results || []).forEach(function (f) { faturas[f.id] = Regras.mesDe(diaDe(f.dueDate)); });
  } catch (e) {
    if (!(e.codigo >= 400 && e.codigo < 500 && e.codigo !== 429)) throw e;
    registrar('ler as faturas do cartão', e, 'automático');
  }
  return faturas;
}

function movimentosDaConta(conta, cartao, chave, desde, hoje) {
  var faturas = cartao ? faturasDoCartao(conta, chave) : {}, movs = [], ultimo = Regras.somaDias(hoje, DIAS_ADIANTE), depois = '';
  for (var n = 0; n < 40; n++) {
    var r = pedirPluggy('/v2/transactions?accountId=' + conta.id + '&dateFrom=' + desde + depois, chave);
    (r.results || []).forEach(function (t) {
      var m = movimentoDaPluggy(t, cartao, faturas);
      if (m.data >= desde && m.data <= ultimo && Regras.cent(m.valor)) movs.push(m);
    });
    // Quando há mais, vem o endereço da página seguinte: dele só interessa de onde continuar.
    var segue = /[?&]after=[^&]+/.exec(r.next || '');
    if (!segue) break;
    depois = '&' + segue[0].slice(1);
  }
  return movs;
}

// Até que dia o banco já contou. Se só uma parte falhou na última atualização, vale a data dela.
function ateQuando(item, cartao, movs) {
  var ate = diaDe(item.lastUpdatedAt), partes = item.statusDetail || {}, ultimo = movs.reduce(function (m, x) { return x.data > m ? x.data : m; }, '');
  [partes.transactions, cartao ? partes.creditCards : partes.accounts].forEach(function (p) {
    if (p && p.isUpdated === false) ate = [ate, diaDe(p.lastUpdatedAt) || ultimo].sort()[0];
  });
  return ate || ultimo;
}

// "Banco Azul", e não "Banco Azul Pessoa Física". Pelo Passport, o nome pode vir como o da
// própria Pluggy: aí vale o da conta no app, sem o dono no fim (nomeDaConta).
function nomeDoBanco(item) {
  var n = String((item.connector || {}).name || '').replace(/\s*(?:[-\u2013(].*|open finance|pessoa f[ií]sica|empresas|pf)\s*$/i, '').trim();
  return /pluggy/i.test(n) ? '' : n;
}

function nomeDaConta(conta, pessoa) { return conta.replace(new RegExp('\\s+(?:d[aeo]\\s+)?' + pessoa + '$', 'i'), '') || conta; }

// Tudo o que interessa da conexão de uma pessoa: a conta corrente e os cartões, com os
// movimentos. Poupança e investimento ficam fora.
function lerDaPluggy(ligacao, hoje) {
  var chave = pedirPluggy('/auth', '', { clientId: ligacao.id, clientSecret: ligacao.segredo }).apiKey;
  var item = pedirPluggy('/items/' + ligacao.item, chave), desde = Regras.mesDe(Regras.somaDias(hoje, -DIAS_DE_EXTRATO)) + '-01';
  var vence = diaDe(item.consentExpiresAt);
  var parou = item.status === 'LOGIN_ERROR' || /^USER_AUTHORIZATION|^ACCOUNT_NEEDS/.test(item.executionStatus || '') || (vence && vence < hoje);
  var contas = pedirPluggy('/accounts?itemId=' + ligacao.item, chave).results.filter(function (c) { return c.type === 'CREDIT' || c.subtype !== 'SAVINGS_ACCOUNT'; });
  return {
    nome: nomeDoBanco(item), desde: desde, vence: vence, estado: parou ? 'autorizar' : '',
    contas: contas.map(function (c) {
      var cartao = c.type === 'CREDIT', movs = movimentosDaConta(c, cartao, chave, desde, hoje);
      return { id: curto(c.id), cartao: cartao, nome: String(c.marketingName || c.name || ''), numero: String(c.number || ''), ate: ateQuando(item, cartao, movs), movimentos: movs };
    })
  };
}

/* ------------------------------------------------------ guardar o extrato */

function ligacaoDe(pessoa, todas) {
  var s = todas ? todas['BANCO_' + pessoa] : PropertiesService.getScriptProperties().getProperty('BANCO_' + pessoa);
  return s ? JSON.parse(s) : null;
}

function comPlanilha(fazer) {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try { return fazer(SpreadsheetApp.getActiveSpreadsheet()); } finally { lock.releaseLock(); }
}

// As linhas da aba que são de uma pessoa, já com os dados abertos.
function conferenciaDe(t, pessoa) {
  return t.conferencia.linhas.filter(function (l) { return l.dono === pessoa; }).map(abrirLinha);
}

function abrirLinha(l) { return Object.assign({}, l, { dados: abrirSegredo(l.dados) }); }

// O que a leitura de agora pede que esteja na aba: uma linha do banco, uma por conta e uma
// por conta e mês. "qual" diz, para cada conta do banco, o nome dela no app.
function linhasDaLeitura(pessoa, lido, qual, ponto) {
  var linhas = [], comeco = Regras.maior(lido.desde, ponto || lido.desde), primeira = '';
  function por(codigo, tipo, conta, dados) { linhas.push({ codigo: codigo, dono: pessoa, tipo: tipo, conta: conta, dados: soLetrasSimples(dados) }); }
  lido.contas.forEach(function (c) {
    var nome = qual[c.id], meses = {};
    if (!nome) return;
    if (!primeira || !c.cartao) primeira = nome;
    por('conta ' + c.id, 'conta', nome, JSON.stringify({ ate: c.ate }));
    c.movimentos.slice().sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : a.id < b.id ? -1 : 1; }).forEach(function (m) {
      if (m.data < comeco) return;
      var mes = Regras.mesDe(m.data);
      (meses[mes] = meses[mes] || []).push(soLetrasSimples(JSON.stringify(Conferir.guardarMovimento(m))));
    });
    Object.keys(meses).forEach(function (mes) {
      emCelulas(meses[mes]).forEach(function (dados, i) { por(c.id + ' ' + mes + (i ? ' ' + (i + 1) : ''), 'extrato', nome, dados); });
    });
  });
  var banco = { nome: lido.nome || nomeDaConta(primeira, pessoa), lido: agoraSP(), desde: Regras.maior(INICIO_DA_CONFERENCIA, Regras.somaDias(lido.desde, FOLGA_DO_COMECO)), vence: lido.vence, estado: lido.estado };
  por('banco ' + pessoa, 'banco', '', JSON.stringify(banco));
  return linhas;
}

// Uma lista comprida vai em mais de uma linha, para nenhuma célula passar do limite.
function emCelulas(itens) {
  var res = [], atual = [], tamanho = 0;
  itens.forEach(function (x) {
    if (atual.length && tamanho + x.length > MAIOR_CELULA) { res.push(atual); atual = []; tamanho = 0; }
    atual.push(x);
    tamanho += x.length + 1;
  });
  return res.concat([atual]).map(function (l) { return '[' + l.join(',') + ']'; });
}

// Escreve só o que mudou e tira o que saiu do extrato. A conta que não veio nesta leitura
// fica, a não ser que o banco esteja sendo ligado agora. O que a pessoa já decidiu fica até o
// extrato, que começa no dia "desde", não alcançar mais o que ela decidiu.
function guardarLeitura(t, pessoa, linhas, ligando, desde) {
  var tab = t.conferencia, agora = agoraSP(), quero = {}, lidas = {}, mud = [], tirar = [], antiga = desde ? Regras.somaDias(desde, -DIAS_ADIANTE) : '';
  linhas.forEach(function (l) { quero[l.codigo] = l; if (l.tipo === 'conta') lidas[l.codigo.slice(6)] = true; });
  conferenciaDe(t, pessoa).forEach(function (l) {
    var q = quero[l.codigo];
    if (l.tipo === 'decisão') { if (l.alteradoEm && String(l.alteradoEm).slice(0, 10) < antiga) tirar.push(l._linha); return; }
    if (!q) { if (ligando || (l.tipo === 'extrato' && lidas[l.codigo.split(' ')[0]])) tirar.push(l._linha); return; }
    delete quero[l.codigo];
    ['conta', 'dados'].forEach(function (campo) { if (l[campo] !== q[campo]) mud.push({ linha: l._linha, campo: campo, valor: q[campo] }); });
    if (mud.length && mud[mud.length - 1].linha === l._linha) mud.push({ linha: l._linha, campo: 'alteradoEm', valor: agora });
  });
  escreverCampos(tab, mud);
  acrescentarLinhas(tab, Object.keys(quero).map(function (k) { return Object.assign(quero[k], { alteradoEm: agora }); }));
  tirar.sort(function (a, b) { return b - a; }).forEach(function (linha) { tab.sh.deleteRow(linha); });
}

/* ------------------------------------------------------- ler e comparar */

// Lê, guarda e compara o banco de uma pessoa. Devolve { ok, motivo, res, guardado }: "motivo"
// é o que a pessoa tem de resolver, e "res", o resultado de Conferir.comparar.
function conferirBanco(pessoa) {
  var ligacao = ligacaoDe(pessoa), hoje = hojeSP(), lido = null, motivo = '';
  if (!ligacao) return null;
  try {
    lido = lerDaPluggy(ligacao, hoje);
  } catch (e) {
    motivo = motivoDaPluggy(e);
    registrar('ler o banco', e, pessoa);
    if (!motivo) return { ok: false, motivo: 'fora do ar' };
  }
  return comPlanilha(function (ss) {
    var t = lerTodas(ss), linhas = conferenciaDe(t, pessoa);
    if (lido && !lido.estado) {
      // Conta que tinha movimento nestes meses e veio sem nenhum não foi lida: fica como estava.
      lido.contas = lido.contas.filter(function (c) {
        return c.movimentos.length || !linhas.some(function (l) { return l.tipo === 'extrato' && l.codigo.slice(0, 12) === c.id && l.codigo.slice(13, 20) >= Regras.mesDe(lido.desde); });
      });
      var qual = {}, ctx = Regras.criarContexto(abasParaRegras(t), hoje);
      linhas.forEach(function (l) { if (l.tipo === 'conta') qual[l.codigo.slice(6)] = l.conta; });
      // Se alguém apagou a aba, foi-se também qual conta é qual: acha de novo quando não há dúvida.
      var perdida = lido.contas.length > 0 && !lido.contas.some(function (c) { return qual[c.id]; });
      if (perdida) qual = escolherContas(null, '', pessoa, lido.contas, ctx);
      if (perdida && !Object.keys(qual).length) motivo = lido.estado = 'sem conta';
      guardarLeitura(t, pessoa, linhasDaLeitura(pessoa, lido, qual, ctx.config.ponto), perdida, lido.desde);
    } else {
      // O extrato fica como estava, e o app passa a dizer por que parou. Com a autorização
      // vencida, a Pluggy responde como se não houvesse movimento nenhum.
      if (lido) motivo = lido.estado;
      var velha = linhas.filter(function (l) { return l.tipo === 'banco'; })[0], dados = velha && JSON.parse(velha.dados || '{}');
      if (velha && dados.estado !== motivo) escreverCampos(t.conferencia, [{ linha: velha._linha, campo: 'dados', valor: JSON.stringify(Object.assign(dados, { estado: motivo })) }]);
    }
    SpreadsheetApp.flush();
    marcarMudanca();
    if (motivo) return { ok: false, motivo: motivo };
    return Object.assign({ ok: true, motivo: '' }, compararBanco(lerTodas(ss), pessoa, hoje));
  });
}

function compararBanco(t, pessoa, hoje) {
  var g = Conferir.lerGuardado(conferenciaDe(t, pessoa));
  return { guardado: g, res: g && Conferir.comparar(Regras.criarContexto(abasParaRegras(t), hoje), g.movimentos, g) };
}

// Toda manhã, para cada banco ligado. Um aviso só, e só quando há diferença que ainda não foi
// avisada: o que continua aberto espera na tela Conferir.
function conferirBancos() {
  var props = PropertiesService.getScriptProperties(), todas = props.getProperties();
  var pessoas = Regras.PESSOAS.filter(function (p) { return !!ligacaoDe(p, todas); });
  // O que entra sozinho hoje tem de estar lançado antes, senão viraria diferença.
  if (pessoas.length && todas.ULTIMA_ROTINA !== hojeSP()) rotinaDiaria();
  pessoas.forEach(function (p) {
    try {
      var c = conferirBanco(p);
      if (!c || !c.ok || !c.res) return;
      var vistas = JSON.parse(props.getProperty('BANCO_AVISADO_' + p) || '[]'), a = Conferir.aviso(c.res, c.guardado.banco.nome, vistas), guardar = a.refs.slice();
      while (JSON.stringify(guardar).length > PEDACO) guardar.pop();
      props.setProperty('BANCO_AVISADO_' + p, JSON.stringify(guardar));
      if (a.texto) avisar(p, { titulo: a.titulo, texto: a.texto.replace(/R\$ /g, 'R$\u00a0'), rota: 'conferir', topico: 'conferir', validade: 86400 });
    } catch (e) {
      registrar('conferir o banco', e, p);
    }
  });
}

/* ------------------------------------------------ ligar, pelo menu da planilha */

var DE_QUEM_E = { Eduardo: 'do Eduardo', Geovana: 'da Geovana' };
var POR_QUE_PAROU = {
  'chave vencida': 'O Client Secret venceu. Gere outro no Pluggy Passport, em Acesso à API, e ligue o banco de novo por este menu.',
  'chave recusada': 'A Pluggy não aceitou esse Client ID com esse Client Secret. Confira os dois no Passport, em Acesso à API.',
  'conexão sumiu': 'A Pluggy não achou essa conexão. Confira o itemId no Passport, em Acesso à API.',
  autorizar: 'O banco está pedindo autorização de novo. Renove a conexão no Pluggy Passport e tente outra vez.',
  'sem conta': 'Não sei mais qual conta do app é a desse banco. Ligue o banco de novo por este menu.',
  'fora do ar': 'Não consegui falar com a Pluggy agora. Tente de novo daqui a pouco.'
};

function ligarBancoDoEduardo() { ligarBanco('Eduardo'); }
function ligarBancoDaGeovana() { ligarBanco('Geovana'); }

function ligarBanco(pessoa) {
  var ui = SpreadsheetApp.getUi(), titulo = 'Banco ' + DE_QUEM_E[pessoa], formato = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, dica = 'Ele tem 36 letras, números e traços.';
  function desligar(s) { return /^desligar$/i.test(s); }
  var id = perguntar(ui, titulo + ', 1 de 3', 'Entre em meu.pluggy.ai com a conta ' + DE_QUEM_E[pessoa] + ', abra Acesso à API e cole aqui o Client ID.\n\nPara desligar o banco, escreva desligar.', function (s) { return formato.test(s) || desligar(s); }, dica);
  if (!id) return;
  if (desligar(id)) { desligarBanco(pessoa); ui.alert('O banco ' + DE_QUEM_E[pessoa] + ' foi desligado, e o extrato saiu da planilha.'); return; }
  var segredo = perguntar(ui, titulo + ', 2 de 3', 'Agora cole o Client Secret. Ele fica guardado no script, fora da planilha.', function (s) { return /^\S{12,300}$/.test(s) && s !== id; }, 'Ele não tem espaço no meio e é diferente do Client ID.');
  if (!segredo) return;
  var item = perguntar(ui, titulo + ', 3 de 3', 'Por último, cole o itemId da conexão com o banco.', function (s) { return formato.test(s) && s !== id; }, dica + ' É diferente do Client ID.');
  if (!item) return;
  SpreadsheetApp.getActiveSpreadsheet().toast('Lendo o banco. Leva alguns segundos.', 'App financeiro', 30);

  var ligacao = { id: id, segredo: segredo, item: item }, lido;
  try {
    lido = lerDaPluggy(ligacao, hojeSP());
  } catch (e) {
    registrar('ligar o banco', e, pessoa);
    ui.alert('Ainda não ligou', POR_QUE_PAROU[motivoDaPluggy(e) || 'fora do ar'] + '\n\n' + e.message, ui.ButtonSet.OK);
    return;
  }
  if (lido.estado) { ui.alert('Ainda não ligou', POR_QUE_PAROU[lido.estado], ui.ButtonSet.OK); return; }
  var ctx = Regras.criarContexto(abasParaRegras(comPlanilha(lerTodas)), hojeSP()), qual = escolherContas(ui, titulo, pessoa, lido.contas, ctx);
  if (!qual) return;
  if (!Object.keys(qual).length) {
    ui.alert('Ainda não ligou', 'Não achei no app uma conta corrente nem um cartão ' + DE_QUEM_E[pessoa] + ' para esse banco. Confira em Mais, Contas e cartões.', ui.ButtonSet.OK);
    return;
  }
  PropertiesService.getScriptProperties().setProperty('BANCO_' + pessoa, JSON.stringify(ligacao));
  var c = comPlanilha(function (ss) {
    var t = lerTodas(ss);
    guardarLeitura(t, pessoa, linhasDaLeitura(pessoa, lido, qual, ctx.config.ponto), true, lido.desde);
    SpreadsheetApp.flush();
    marcarMudanca();
    return compararBanco(lerTodas(ss), pessoa, hojeSP());
  });
  ui.alert('Banco ligado', resumoDoBanco(c) + '\n\nDaqui em diante ele confere sozinho toda manhã, entre 9h e 10h.', ui.ButtonSet.OK);
}

// Pergunta até a resposta servir. Em branco ou cancelada, desiste.
function perguntar(ui, titulo, texto, serve, dica) {
  for (var vez = 0; ; vez++) {
    var r = ui.prompt(titulo, (vez ? 'Isso não parece certo. ' + dica + '\n\n' : '') + texto, ui.ButtonSet.OK_CANCEL);
    var s = r.getSelectedButton() === ui.Button.OK ? String(r.getResponseText() || '').trim() : '';
    if (!s || serve(s)) return s;
  }
}

// Qual conta do app é cada conta do banco. Só pergunta quando há mais de uma resposta, e sem
// "ui", de manhã, deixa essas de fora. Devolve null se a pessoa cancelar.
function escolherContas(ui, titulo, pessoa, contas, ctx) {
  var qual = {};
  function nomes(lista) { return lista.filter(function (c) { return c.dono === pessoa; }).map(function (c) { return c.nome; }); }
  var noApp = {
    conta: nomes(ctx.listaContas.filter(function (c) { return c.tipo === 'conta corrente' && c.ativa; })),
    cartao: nomes(ctx.listaCartoes.filter(function (c) { return c.ativo; }))
  };
  for (var i = 0; i < contas.length; i++) {
    var c = contas[i], opcoes = noApp[c.cartao ? 'cartao' : 'conta'], iguais = contas.filter(function (x) { return x.cartao === c.cartao; }).length;
    if (!opcoes.length) continue;
    if (opcoes.length === 1 && iguais === 1) { qual[c.id] = opcoes[0]; continue; }
    if (!ui) continue;
    var lista = opcoes.map(function (nome, k) { return (k + 1) + '. ' + nome; }).join('\n');
    var r = perguntar(ui, titulo, 'No banco: ' + (c.cartao ? 'cartão ' : 'conta ') + c.nome + (c.numero ? ', número ' + c.numero : '') + '.\n\nQual é no app? Escreva o número.\n' + lista + '\n0. Nenhum, deixar fora',
      function (s) { return /^\d+$/.test(s) && +s <= opcoes.length; }, 'Escreva só o número da lista.');
    if (!r) return null;
    if (+r) qual[c.id] = opcoes[+r - 1];
  }
  return qual;
}

function desligarBanco(pessoa) {
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('BANCO_' + pessoa);
  props.deleteProperty('BANCO_AVISADO_' + pessoa);
  comPlanilha(function (ss) {
    guardarLeitura(lerTodas(ss), pessoa, [], true);
    SpreadsheetApp.flush();
    marcarMudanca();
  });
}

// "Banco Azul / Conta Azul: 118 movimentos desde 01/11, último dia do banco 28/12"
function resumoDoBanco(c) {
  var g = c.guardado, n = c.res.total;
  function dia(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : 'nenhum'; }
  return [g.banco.nome].concat(g.contas.map(function (nome) {
    var movs = g.movimentos.filter(function (m) { return m.conta === nome; });
    return nome + ': ' + movs.length + (movs.length === 1 ? ' movimento' : ' movimentos') + (movs.length ? ' desde ' + dia(movs.map(function (m) { return m.data; }).sort()[0]) : '') + ', último dia do banco ' + dia(g.ate[nome]);
  })).join('\n') + '\n\n' + (n ? (n === 1 ? '1 diferença' : n + ' diferenças') + ' para conferir no app.' : 'Nenhuma diferença para conferir desde ' + dia(g.desde) + '.');
}

function conferirAgora() {
  var ui = SpreadsheetApp.getUi(), pessoas = Regras.PESSOAS.filter(function (p) { return !!ligacaoDe(p); });
  if (!pessoas.length) { ui.alert('Nenhum banco ligado ainda. Comece por "Ligar o banco do Eduardo", neste menu.'); return; }
  SpreadsheetApp.getActiveSpreadsheet().toast('Lendo o banco. Leva alguns segundos.', 'App financeiro', 30);
  ui.alert('Conferência com o banco', pessoas.map(function (p) {
    var c = conferirBanco(p);
    return c.ok ? resumoDoBanco(c) : 'Banco ' + DE_QUEM_E[p] + ': ' + POR_QUE_PAROU[c.motivo];
  }).join('\n\n'), ui.ButtonSet.OK);
}
