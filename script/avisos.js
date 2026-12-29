/*
  Avisos no celular.

  Como anda:
  - o celular que ligou os avisos manda o endereço e as chaves dele, que ficam nas
    propriedades do script, fora da planilha (pedidoDeAvisos);
  - cada gravação do app anota como o lançamento estava antes e marca um gatilho para
    dois minutos depois (anotarParaAviso);
  - o gatilho compara o que foi anotado com o que está na planilha naquela hora, escreve
    um aviso só e manda para os celulares da outra pessoa (enviarAvisos);
  - de manhã, quem tem conta para pagar recebe um lembrete (rotinaDaManha).

  Para outra rotina mandar um aviso, a porta é avisar(pessoa, aviso).

  Nada daqui pode atrapalhar uma gravação: todo erro vai para a aba registro, e o resto
  do script segue. A chave que assina os envios nasce em prepararAvisos e nunca sai das
  propriedades do script.
*/

var ESPERA_DO_AVISO = 120000;       // dois minutos depois do último lançamento
var TETO_DA_ESPERA = 600000;        // quem lança sem parar não segura o aviso por mais de dez
var FOLGA_DO_AVISO = 15000;         // faltando menos que isto, não vale marcar outro gatilho
var GATILHO_PERDIDO = 180000;       // gatilho três minutos atrasado não vem mais
var VALIDADE_DO_AVISO = 172800;     // dois dias, em segundos: celular desligado recebe quando ligar

/* ------------------------------------------------------ deixar tudo pronto */

// Rode esta função uma vez no editor, depois de colar o script. O Google pede a
// autorização para o script falar com os servidores de aviso, e ela cria a chave, ensaia
// um envio e instala os gatilhos. Pode rodar de novo: a chave que já existe continua.
function prepararAvisos() {
  // Se alguma caixa da autorização ficou sem marcar, o Google pergunta de novo aqui.
  if (ScriptApp.requireAllScopes) ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  criarChaveDosAvisos();
  instalarGatilhos(SpreadsheetApp.getActiveSpreadsheet());
  PropertiesService.getScriptProperties().setProperty('GATILHOS', GATILHOS_VERSAO);
  console.log('Pronto, os avisos estão autorizados. Agora publique a versão nova: Implantar, Gerenciar implantações, o lápis, Nova versão, Implantar.');
}

// A chave só fica depois de um ensaio com o servidor de avisos do Google: enquanto falta
// autorização, ela não existe, e o app nem oferece os avisos.
function criarChaveDosAvisos() {
  var props = PropertiesService.getScriptProperties(), nova = !props.getProperty('AVISOS_CHAVES'), par = sortearPar();
  if (nova) props.setProperty('AVISOS_CHAVES', JSON.stringify({ privada: Cifra.paraB64(par.privada), publica: Cifra.paraB64(par.publica) }));
  // O celular do ensaio não existe. O servidor confere a assinatura e só então diz que não
  // conhece o endereço, e é essa a resposta certa.
  var origem = 'https://fcm.googleapis.com', cel = { endereco: origem + '/fcm/send/ensaio', chave: Cifra.paraB64(par.publica), segredo: Cifra.paraB64(sortear(16)), app: 'https://example.com/' };
  var r = mandarPara(cel, { titulo: 'Ensaio', texto: 'Ensaio' }, 1);
  CacheService.getScriptCache().remove('CARTAO ' + origem);
  if (r.ok || r.sumiu || r.codigo === 429 || r.codigo >= 500) return;
  if (nova) props.deleteProperty('AVISOS_CHAVES');
  throw new Error('O ensaio dos avisos não passou. ' + r.motivo);
}

// Na primeira conversa com um celular depois de colar o script, e uma vez por dia
// enquanto faltar: se a autorização já foi dada, os avisos ficam prontos sozinhos.
function tentarPrepararAvisos(props) {
  if (props.getProperty('AVISOS_CHAVES') || props.getProperty('AVISOS_TENTOU') === hojeSP()) return;
  props.setProperty('AVISOS_TENTOU', hojeSP());
  try { criarChaveDosAvisos(); } catch (e) { registrar('avisos: rode prepararAvisos no editor', e, 'automático'); }
}

// A chave pública, que o celular usa para ligar os avisos. Vazia enquanto não dá para avisar.
function chaveDosAvisos(todas) {
  var s = todas ? todas.AVISOS_CHAVES : PropertiesService.getScriptProperties().getProperty('AVISOS_CHAVES');
  return s ? JSON.parse(s).publica : '';
}

// O Apps Script não tem um sorteio próprio para chave. O getUuid tem: 122 bits sorteados
// pelo Google em cada um. Três deles, embaralhados, dão 32 bytes de sobra.
function sortear(n) {
  var b = [];
  while (b.length < n) b = b.concat(Cifra.sha256(Cifra.utf8([Utilities.getUuid(), Utilities.getUuid(), Utilities.getUuid()].join('|'))));
  return b.slice(0, n);
}

function sortearPar() {
  var par = null;
  while (!par) par = Cifra.parDeChaves(sortear(32));
  return par;
}

/* ---------------------------------------- propriedades maiores que o limite */

// Cada propriedade guarda até 9 KB. O que pode passar disso vai em pedaços, e só com
// letras simples, para o tamanho em bytes ser o que se conta aqui.
var PEDACO = 8000;

function guardarGrande(props, nome, obj) {
  var velhos = +(props.getProperty(nome) || 0), n = 0;
  if (obj) {
    var texto = JSON.stringify(obj).replace(/[\u007f-\uffff]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); });
    for (; n * PEDACO < texto.length; n++) props.setProperty(nome + '_' + n, texto.substr(n * PEDACO, PEDACO));
    props.setProperty(nome, String(n));
  } else {
    props.deleteProperty(nome);
  }
  for (var i = n; i < velhos; i++) props.deleteProperty(nome + '_' + i);
}

function lerGrande(todas, nome) {
  var n = +(todas[nome] || 0), texto = '';
  for (var i = 0; i < n; i++) texto += todas[nome + '_' + i] || '';
  try { return texto ? JSON.parse(texto) : null; } catch (e) { return null; }
}

/* ------------------------------------------------------------- os celulares */

// Os celulares de uma pessoa com os avisos ligados. Lista vazia: ela não ligou, ou desligou.
function celularesDe(pessoa, todas) {
  todas = todas || PropertiesService.getScriptProperties().getProperties();
  return Object.keys(todas).filter(function (k) { return k.indexOf('CELULAR_') === 0; }).map(function (k) {
    try { return Object.assign(JSON.parse(todas[k]), { id: k.slice(8) }); } catch (e) { return {}; }
  }).filter(function (c) { return c.quem === pessoa && c.endereco; });
}

// O pedido que vem do app: ligar, conferir (o endereço mudou, ou o celular mudou de
// pessoa) ou desligar. Ao ligar, o primeiro aviso sai na hora, e a resposta diz se chegou
// ao servidor de avisos.
function pedidoDeAvisos(req) {
  var a = req.aparelho || {}, id = String(a.id || ''), props = PropertiesService.getScriptProperties();
  if (!/^[A-Z0-9]{6,20}$/.test(id)) return { ok: false, erro: 'aparelho', mensagem: 'Celular sem identificação.' };
  if (req.fazer === 'desligar') { props.deleteProperty('CELULAR_' + id); return { ok: true }; }
  if (!chaveDosAvisos()) return { ok: false, erro: 'aparelho', mensagem: 'Os avisos ainda não foram preparados no script.' };
  if (Regras.PESSOAS.indexOf(req.quem) < 0 || !/^https:\/\/[^\s\/]+\/\S+$/.test(a.endereco) || a.endereco.length > 2000 || !/^https?:\/\/\S+\/$/.test(a.app) || a.app.length > 300) {
    return { ok: false, erro: 'aparelho', mensagem: 'O celular não mandou os dados dos avisos.' };
  }
  try {
    Cifra.pontoDeBytes(Cifra.deB64(a.chave));
    if (Cifra.deB64(a.segredo).length !== 16) throw new Error('Segredo do celular em formato desconhecido.');
  } catch (e) {
    return { ok: false, erro: 'aparelho', mensagem: String(e.message || e) };
  }
  // O mesmo endereço com outra identificação é o mesmo celular, que perdeu a memória.
  var todas = props.getProperties();
  Regras.PESSOAS.forEach(function (p) {
    celularesDe(p, todas).forEach(function (c) { if (c.endereco === a.endereco && c.id !== id) props.deleteProperty('CELULAR_' + c.id); });
  });
  var cel = { quem: req.quem, endereco: a.endereco, chave: a.chave, segredo: a.segredo, app: a.app, desde: agoraSP() };
  props.setProperty('CELULAR_' + id, JSON.stringify(cel));
  if (req.fazer !== 'ligar') return { ok: true };
  var r = mandarPara(Object.assign({ id: id }, cel), Frases.boasVindas(req.quem));
  if (!r.ok) registrar('avisos: o primeiro não saiu', r.motivo, req.quem);
  return { ok: true, chegou: r.ok, motivo: r.motivo };
}

/* ------------------------------------------------------------------- enviar */

// Manda um aviso para os celulares de uma pessoa. É a porta para qualquer rotina.
//   pessoa: 'Eduardo' ou 'Geovana'
//   aviso: {
//     titulo, texto: o que aparece no celular;
//     rota: a tela que abre no toque, como no endereço do app ('inicio', 'divida', 'aviso/L123');
//     topico: até 32 letras, sem espaço nem acento. O aviso novo toma o lugar do que tem o
//       mesmo tópico: do que ainda não chegou e, no Android, do que está na tela;
//     validade: por quantos segundos ele ainda serve, se o celular estiver desligado.
//   }
// Devolve para quantos celulares saiu. Quem desligou os avisos não recebe, e dá zero.
function avisar(pessoa, aviso) {
  var saiu = 0;
  celularesDe(pessoa).forEach(function (cel) {
    var r = mandarPara(cel, aviso);
    if (r.ok) { saiu++; return; }
    if (r.sumiu) PropertiesService.getScriptProperties().deleteProperty('CELULAR_' + cel.id);
    registrar(r.sumiu ? 'avisos: um celular saiu da lista' : 'avisos: não saiu', { message: r.motivo, detalhe: aviso.titulo }, pessoa);
  });
  return saiu;
}

// Um celular, um aviso. Servidor fora do ar ou ocupado: tenta de novo duas vezes. Devolve
// se saiu, a resposta do servidor (0 quando ele nem respondeu) e o motivo de não ter saído.
function mandarPara(cel, aviso, vezes) {
  var motivo = '', codigo = 0;
  try {
    var corpo = lacrarPara(cel, aviso), origem = /^https:\/\/[^\/]+/.exec(cel.endereco)[0], renovou = false;
    for (var vez = 0; vez < (vezes || 3); vez++) {
      if (vez) Utilities.sleep(vez * 2500);
      var r;
      try {
        r = UrlFetchApp.fetch(cel.endereco, {
          method: 'post', contentType: 'application/octet-stream', muteHttpExceptions: true, payload: corpo,
          headers: cabecalhos(origem, cel.app, aviso)
        });
      } catch (e) {
        codigo = 0;
        motivo = String((e && e.message) || e);
        continue;
      }
      codigo = r.getResponseCode();
      if (codigo >= 200 && codigo < 300) return { ok: true, codigo: codigo, motivo: '' };
      motivo = 'resposta ' + codigo + ' de ' + origem + ': ' + String(r.getContentText() || '').slice(0, 200);
      // O endereço não vale mais: a pessoa tirou o app da tela ou bloqueou os avisos.
      if (codigo === 404 || codigo === 410) return { ok: false, sumiu: true, codigo: codigo, motivo: motivo };
      if (codigo === 401 || codigo === 403) {
        if (renovou) break;
        renovou = true;
        CacheService.getScriptCache().remove('CARTAO ' + origem);
      } else if (codigo !== 429 && codigo < 500) break;
    }
  } catch (e) {
    motivo = String((e && e.message) || e);
  }
  return { ok: false, sumiu: false, codigo: codigo, motivo: motivo };
}

// O formato é o do aviso declarativo: o iPhone novo mostra sozinho e abre "navigate" no
// toque. Nos outros, quem lê o mesmo texto e mostra é o sw.js.
function lacrarPara(cel, aviso) {
  var n = { title: aviso.titulo, body: aviso.texto, navigate: cel.app + '#/' + (aviso.rota || 'inicio'), lang: 'pt-BR', dir: 'ltr' };
  if (aviso.topico) n.tag = aviso.topico;
  var corpo = Cifra.lacrar(JSON.stringify({ web_push: 8030, notification: n }), Cifra.deB64(cel.chave), Cifra.deB64(cel.segredo), sortearPar(), sortear(16));
  // O Google conta bytes de -128 a 127, e o blob garante que eles vão como bytes, sem virar texto.
  return Utilities.newBlob(corpo.map(function (b) { return b > 127 ? b - 256 : b; })).getBytes();
}

function cabecalhos(origem, contato, aviso) {
  var h = { TTL: String(aviso.validade || VALIDADE_DO_AVISO), Urgency: 'high', 'Content-Encoding': 'aes128gcm', Authorization: cartaoDeEnvio(origem, contato) };
  if (aviso.topico) h.Topic = aviso.topico;
  return h;
}

// A assinatura vale doze horas e é guardada por seis: a Apple não gosta de uma nova a cada envio.
function cartaoDeEnvio(origem, contato) {
  var cache = CacheService.getScriptCache(), pronto = cache.get('CARTAO ' + origem);
  if (pronto) return pronto;
  var c = JSON.parse(PropertiesService.getScriptProperties().getProperty('AVISOS_CHAVES'));
  var chaves = { privada: Cifra.deB64(c.privada) };
  pronto = 'vapid t=' + Cifra.cartao(origem, contato, Math.floor(agoraReal().getTime() / 1000) + 43200, chaves) + ', k=' + c.publica;
  cache.put('CARTAO ' + origem, pronto, 21600);
  return pronto;
}

/* --------------------------------------------------- anotar o que foi mexido */

// O que o aviso precisa saber de como o lançamento era. Vai em ordem, sem os nomes dos
// campos, para caber.
var CAMPOS_DA_FOTO = ['codigo', 'data', 'tipo', 'nome', 'categoria', 'valor', 'conta', 'destino', 'fatura', 'deQuem', 'parteE', 'parteG', 'situacao', 'parcela', 'compra', 'recorrencia', 'criadoEm'];
var CAMPOS_QUE_AVISAM = ['tipo', 'valor', 'conta', 'destino', 'deQuem', 'parteE', 'parteG', 'situacao', 'compra'];

function tirarFoto(l) { return CAMPOS_DA_FOTO.map(function (c) { return l[c] === undefined ? '' : l[c]; }); }
function revelarFoto(f) { var l = {}; CAMPOS_DA_FOTO.forEach(function (c, i) { l[c] = f[i]; }); return l; }

// Chamada no fim de cada gravação. "antes" tem, por código, como cada lançamento tocado
// estava (null se não existia), e "t" é a planilha já gravada. Vale a primeira anotação
// de cada lançamento: o aviso compara o começo com o fim, e o que foi e voltou não conta.
function anotarParaAviso(quem, antes, t) {
  try {
    var codigos = Object.keys(antes);
    if (!codigos.length || Regras.PESSOAS.indexOf(quem) < 0) return;
    var props = PropertiesService.getScriptProperties(), todas = props.getProperties(), outro = Frases.outraPessoa(quem);
    if (!celularesDe(outro, todas).length) return;
    var donos = mapaContas(t).donos, depois = {}, anotado = {}, mexeu = false;
    t.lancamentos.linhas.forEach(function (l) { depois[l.codigo] = l; });
    var fila = lerGrande(todas, 'AVISOS_FILA') || { itens: [] };
    fila.itens.forEach(function (i) { anotado[i[0] + ' ' + i[1]] = true; });
    function mexeCom(l) { return !!l && Frases.mexeCom({ tipo: l.tipo, deQuem: l.deQuem, _dono: donos[l.conta], _destDono: donos[l.destino] }, outro); }
    codigos.forEach(function (c) {
      var a = antes[c], d = depois[c] || null;
      if (a && d && CAMPOS_QUE_AVISAM.every(function (k) { return String(a[k]) === String(d[k]); })) return;
      if (!a && !d) return;
      if (!anotado[quem + ' ' + c]) {
        if (!mexeCom(a) && !mexeCom(d)) return;
        fila.itens.push([quem, c, a ? tirarFoto(a) : null]);
      }
      mexeu = true;
    });
    if (!mexeu) return;
    var agora = agoraReal().getTime();
    fila.primeiro = fila.primeiro || agora;
    fila.ultimo = agora;
    guardarGrande(props, 'AVISOS_FILA', fila);
    marcarEnvio(props, todas, agora, ESPERA_DO_AVISO);
  } catch (e) {
    registrar('anotar para o aviso', e, quem);
  }
}

// Um gatilho por vez. O que passou da hora e não veio é trocado por outro.
function marcarEnvio(props, todas, agora, espera) {
  if (+(todas.AVISOS_GATILHO || 0) > agora - GATILHO_PERDIDO) return;
  apagarGatilhosDe('enviarAvisos');
  ScriptApp.newTrigger('enviarAvisos').timeBased().after(espera).create();
  props.setProperty('AVISOS_GATILHO', String(agora + espera));
}

function apagarGatilhosDe(funcao) {
  ScriptApp.getProjectTriggers().forEach(function (g) { if (g.getHandlerFunction() === funcao) ScriptApp.deleteTrigger(g); });
}

function avisoAtrasado(todas) {
  return !!todas.AVISOS_FILA && +(todas.AVISOS_GATILHO || 0) < agoraReal().getTime() - GATILHO_PERDIDO;
}

/* --------------------------------------------------------- a hora de avisar */

// Gatilho de dois minutos depois. Se alguém lançou há pouco, espera mais um tanto.
function enviarAvisos() {
  var lock = LockService.getScriptLock(), avisos = [];
  if (!lock.tryLock(60000)) return;
  try {
    var props = PropertiesService.getScriptProperties(), todas = props.getProperties(), agora = agoraReal().getTime();
    apagarGatilhosDe('enviarAvisos');
    props.deleteProperty('AVISOS_GATILHO');
    delete todas.AVISOS_GATILHO;
    var fila = lerGrande(todas, 'AVISOS_FILA');
    if (fila) {
      var falta = fila.ultimo + ESPERA_DO_AVISO - agora;
      if (falta > FOLGA_DO_AVISO && agora - fila.primeiro < TETO_DA_ESPERA) {
        marcarEnvio(props, todas, agora, falta);
      } else {
        // Sai da fila antes de escrever: um erro aqui perde um aviso, e não prende os próximos.
        guardarGrande(props, 'AVISOS_FILA', null);
        avisos = escreverAvisos(fila, lerTodas(SpreadsheetApp.getActiveSpreadsheet()), hojeSP());
      }
    }
  } catch (e) {
    registrar('escrever o aviso', e, 'automático');
  } finally {
    lock.releaseLock();
  }
  avisos.forEach(function (a) { avisar(a.para, a.aviso); });
}

function escreverAvisos(fila, t, hoje) {
  var abas = abasParaRegras(t), depois = Regras.criarContexto(abas, hoje), res = [];
  Regras.PESSOAS.forEach(function (autor) {
    var itens = fila.itens.filter(function (i) { return i[0] === autor; }), tocados = {};
    if (!itens.length) return;
    itens.forEach(function (i) { tocados[i[1]] = true; });
    var linhas = t.lancamentos.linhas.filter(function (l) { return !tocados[l.codigo]; })
      .concat(itens.filter(function (i) { return i[2]; }).map(function (i) { return revelarFoto(i[2]); }));
    var antes = Regras.criarContexto(Object.assign({}, abas, { lancamentos: linhas }), hoje);
    var aviso = Frases.doOutro(autor, itens.map(function (i) { return i[1]; }), antes, depois);
    if (aviso) res.push({ para: Frases.outraPessoa(autor), aviso: aviso });
  });
  return res;
}

/* ---------------------------------------------------------- toda manhã */

// Gatilho de todo dia, entre 9h e 10h. Outra rotina da manhã entra aqui, numa linha.
function rotinaDaManha() {
  try { lembrarContas(); } catch (e) { registrar('lembrete de contas', e, 'automático'); }
  try { conferirBancos(); } catch (e) { registrar('conferir com o banco', e, 'automático'); }
}

// Um lembrete por dia para cada pessoa com conta para pagar, até ela marcar como paga.
function lembrarContas() {
  var props = PropertiesService.getScriptProperties(), hoje = hojeSP();
  var pessoas = Regras.PESSOAS.filter(function (p) { return celularesDe(p).length; });
  if (!pessoas.length || props.getProperty('LEMBRETE') === hoje) return;
  if (props.getProperty('ULTIMA_ROTINA') !== hoje) rotinaDiaria();
  var ctx = Regras.criarContexto(abasParaRegras(lerSozinho()), hoje);
  props.setProperty('LEMBRETE', hoje);
  pessoas.forEach(function (p) {
    var aviso = Frases.lembrete(Frases.contasParaPagar(ctx, p), hoje);
    // Vale até o fim do dia: amanhã vem outro.
    if (aviso) avisar(p, Object.assign(aviso, { topico: 'lembrete', validade: ateMeiaNoite() }));
  });
}

function lerSozinho() {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try { return lerTodas(SpreadsheetApp.getActiveSpreadsheet()); } finally { lock.releaseLock(); }
}

function ateMeiaNoite() {
  var h = agoraSP().slice(11).split(':');
  return Math.max(600, 86400 - (+h[0] * 3600 + +h[1] * 60 + +h[2]));
}
