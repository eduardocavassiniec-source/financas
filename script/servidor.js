/*
  Script da planilha do app financeiro do casal.

  Ele fica dentro da planilha (Extensões > Apps Script) e é publicado como
  app da web que roda como o Eduardo. O app dos celulares conversa só com ele:
  pede as linhas que mudaram e manda as gravações. A planilha guarda só fatos;
  todas as contas são feitas no app, com as mesmas Regras deste arquivo.

  O que ele faz:
  - recusa qualquer pedido sem a chave do casal;
  - grava um pedido por vez e avisa, em vez de sobrescrever, quando a linha
    mudou depois que o celular leu;
  - percebe correções feitas à mão comparando o conteúdo de cada linha;
  - ao editar à mão: carimba quem alterou, dá código a linha nova, refaz as
    partes quando o valor ou "de quem" muda e refaz a fatura quando a data ou
    o cartão muda;
  - uma vez por dia, cria as linhas das recorrências no cartão;
  - avisa no celular de um o que o outro lançou e mexe com ele, e lembra as contas do
    dia (script/avisos.js);
  - toda manhã, confere com o banco de cada um o que está lançado (script/banco.js);
  - cria sozinho as abas novas numa planilha que ainda não tem.
*/

/** @OnlyCurrentDoc */

var FUSO = 'America/Sao_Paulo';
var DONO_DA_PLANILHA = 'Eduardo';
var VERSAO_DO_SCRIPT = '2026-12-29.6';
var CAMPOS_CARIMBO = ['criadoPor', 'criadoEm', 'alteradoPor', 'alteradoEm'];

var DEF = {
  lancamentos: { aba: 'lançamentos', chave: 'codigo', prefixo: 'L', colunas: [
    ['codigo', 'código', 'texto', 95], ['data', 'data', 'data', 90], ['tipo', 'tipo', 'texto', 140],
    ['nome', 'nome', 'texto', 160], ['categoria', 'categoria', 'texto', 115], ['valor', 'valor', 'numero', 95],
    ['conta', 'conta ou cartão', 'texto', 145], ['destino', 'destino', 'texto', 145], ['fatura', 'fatura', 'mes', 85],
    ['deQuem', 'de quem', 'texto', 85], ['parteE', 'parte Eduardo', 'numero', 100], ['parteG', 'parte Geovana', 'numero', 100],
    ['situacao', 'situação', 'texto', 85], ['parcela', 'parcela', 'texto', 70], ['compra', 'compra', 'texto', 95],
    ['recorrencia', 'recorrência', 'texto', 95], ['plano', 'plano', 'texto', 95, 'opcional', 'depois'], ['obs', 'observação', 'texto', 180],
    ['criadoPor', 'criado por', 'texto', 90], ['criadoEm', 'criado em', 'momento', 135],
    ['alteradoPor', 'alterado por', 'texto', 90], ['alteradoEm', 'alterado em', 'momento', 135]
  ] },
  recorrencias: { aba: 'recorrências', chave: 'codigo', prefixo: 'R', colunas: [
    ['codigo', 'código', 'texto', 95], ['nome', 'nome', 'texto', 160], ['tipo', 'tipo', 'texto', 85],
    ['categoria', 'categoria', 'texto', 115], ['conta', 'conta ou cartão', 'texto', 145], ['deQuem', 'de quem', 'texto', 85],
    ['pctE', '% Eduardo', 'numero', 85], ['frequencia', 'frequência', 'texto', 90], ['inicio', 'início', 'data', 90],
    ['fim', 'fim', 'data', 90], ['valor', 'valor', 'numero', 95], ['valorE', 'valor é', 'texto', 85],
    ['anterior', 'anterior', 'texto', 95], ['lancadaAte', 'lançada até', 'data', 95], ['automatica', 'entra sozinha', 'texto', 110, 'opcional'],
    ['obs', 'observação', 'texto', 180],
    ['criadoPor', 'criado por', 'texto', 90], ['criadoEm', 'criado em', 'momento', 135],
    ['alteradoPor', 'alterado por', 'texto', 90], ['alteradoEm', 'alterado em', 'momento', 135]
  ] },
  contas: { aba: 'contas', chave: 'nome', colunas: [
    ['nome', 'nome', 'texto', 170], ['tipo', 'tipo', 'texto', 120], ['dono', 'dono', 'texto', 90],
    ['saldoInicial', 'saldo inicial', 'numero', 115], ['dataSaldo', 'data do saldo inicial', 'data', 150], ['ativa', 'ativa', 'texto', 60]
  ] },
  cartoes: { aba: 'cartões', chave: 'nome', colunas: [
    ['nome', 'nome', 'texto', 170], ['dono', 'dono', 'texto', 90], ['limite', 'limite', 'numero', 110],
    ['fechamento', 'dia de fechamento', 'numero', 135], ['vencimento', 'dia de vencimento', 'numero', 135],
    ['contaPaga', 'conta que paga a fatura', 'texto', 180], ['ativo', 'ativo', 'texto', 60]
  ] },
  categorias: { aba: 'categorias', chave: 'nome', colunas: [
    ['nome', 'nome', 'texto', 170], ['tipo', 'tipo', 'texto', 90], ['ativa', 'ativa', 'texto', 60]
  ] },
  // Aba da segunda etapa: "nova" quer dizer que o script cria sozinho onde ela faltar.
  orcamentos: { aba: 'orçamentos', chave: 'codigo', prefixo: 'O', nova: true, colunas: [
    ['codigo', 'código', 'texto', 95], ['categoria', 'categoria', 'texto', 130], ['dono', 'dono', 'texto', 90],
    ['limite', 'limite mensal', 'numero', 115], ['desde', 'desde', 'mes', 85], ['ate', 'até', 'mes', 85],
    ['criadoPor', 'criado por', 'texto', 90], ['criadoEm', 'criado em', 'momento', 135],
    ['alteradoPor', 'alterado por', 'texto', 90], ['alteradoEm', 'alterado em', 'momento', 135]
  ] },
  // Cada gasto dos planos. "lançamento" guarda o código do que foi lançado quando ele se confirmou.
  // Com "plano" vazio, o gasto é um plano sozinho, e "ligado" diz se ele já vale: é como os
  // Planejados de antes, que continuam nas linhas deles, sem mudança nenhuma.
  planejados: { aba: 'planejados', chave: 'codigo', prefixo: 'P', nova: true, colunas: [
    ['codigo', 'código', 'texto', 95], ['nome', 'nome', 'texto', 160], ['categoria', 'categoria', 'texto', 115],
    ['valor', 'valor estimado', 'numero', 110], ['data', 'data', 'data', 90], ['conta', 'conta ou cartão', 'texto', 145],
    ['parcelas', 'parcelas', 'numero', 75], ['deQuem', 'de quem', 'texto', 85], ['pctE', '% Eduardo', 'numero', 85],
    ['obs', 'observação', 'texto', 180], ['ligado', 'ligado', 'texto', 70], ['lancamento', 'lançamento', 'texto', 105],
    ['plano', 'plano', 'texto', 95, 'opcional', 'depois'], ['jeito', 'como vai ser', 'texto', 95, 'opcional', 'depois'],
    ['sentido', 'sai ou entra', 'texto', 90, 'opcional', 'depois'], ['meses', 'meses depois do plano', 'numero', 150, 'opcional', 'depois'],
    ['troca', 'no lugar de', 'texto', 95, 'opcional', 'depois'], ['encerrada', 'encerrada', 'texto', 80, 'opcional', 'depois'],
    ['criadoPor', 'criado por', 'texto', 90], ['criadoEm', 'criado em', 'momento', 135],
    ['alteradoPor', 'alterado por', 'texto', 90], ['alteradoEm', 'alterado em', 'momento', 135]
  ] },
  // Os planos: juntam os gastos de uma decisão. A opção de um plano de escolher também é uma
  // linha daqui, com o código dele em "plano". "Total", "data" e "já guardado" são do plano de juntar.
  planos: { aba: 'planos', chave: 'codigo', prefixo: 'N', nova: true, colunas: [
    ['codigo', 'código', 'texto', 95], ['nome', 'nome', 'texto', 180], ['tipo', 'tipo', 'texto', 85], ['plano', 'plano', 'texto', 95],
    ['situacao', 'situação', 'texto', 90], ['mes', 'mês', 'mes', 85], ['categoria', 'categoria', 'texto', 115],
    ['opcao', 'opção ligada', 'texto', 105], ['valor', 'total', 'numero', 110], ['data', 'data', 'data', 90],
    ['guardado', 'já guardado', 'numero', 110], ['deQuem', 'de quem', 'texto', 85], ['pctE', '% Eduardo', 'numero', 85],
    ['obs', 'observação', 'texto', 220],
    ['criadoPor', 'criado por', 'texto', 90], ['criadoEm', 'criado em', 'momento', 135],
    ['alteradoPor', 'alterado por', 'texto', 90], ['alteradoEm', 'alterado em', 'momento', 135]
  ] },
  configuracoes: { aba: 'configurações', chave: 'chave', colunas: [
    ['chave', 'configuração', 'texto', 260], ['valor', 'valor', 'livre', 120], ['explicacao', 'explicação', 'texto', 520]
  ] },
  // O extrato do banco e o que cada um já resolveu nele (script/banco.js). Fica escondida, a
  // coluna "segredo" vai cifrada para a célula, e cada celular só recebe as linhas do dono.
  conferencia: { aba: 'conferência', chave: 'codigo', prefixo: 'D', nova: true, soDoDono: true, colunas: [
    ['codigo', 'código', 'texto', 170], ['dono', 'dono', 'texto', 90], ['tipo', 'o que é', 'texto', 85],
    ['conta', 'conta ou cartão', 'texto', 145], ['dados', 'dados', 'segredo', 400], ['alteradoEm', 'alterado em', 'momento', 135]
  ] }
};
var ORDEM_ABAS = ['lancamentos', 'recorrencias', 'contas', 'cartoes', 'categorias', 'orcamentos', 'planejados', 'planos', 'configuracoes', 'conferencia'];
var CATEGORIAS_INICIAIS = [
  ['Moradia', 'despesa'], ['Alimentação', 'despesa'], ['Transporte', 'despesa'], ['Saúde', 'despesa'],
  ['Lazer', 'despesa'], ['Compras', 'despesa'], ['Assinaturas', 'despesa'], ['Salário', 'receita'], ['VR', 'receita']
];

/* ---------------------------------------------------------------- tempo */

function agoraReal() { return new Date(); }
function hojeSP() { return Utilities.formatDate(agoraReal(), FUSO, 'yyyy-MM-dd'); }
function agoraSP() { return Utilities.formatDate(agoraReal(), FUSO, "yyyy-MM-dd'T'HH:mm:ss"); }
function dataLocal(s) { return Utilities.parseDate(s, FUSO, 'yyyy-MM-dd'); }

/* ------------------------------------------------- conversão de valores */

function textoParaData(s) {
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (m) {
    var d = m[3] + '-' + Regras.pad(+m[2]) + '-' + Regras.pad(+m[1]);
    return Regras.ehData(d) ? d : '';
  }
  return Regras.ehData(s.trim()) ? s.trim() : '';
}

function textoParaMes(s) {
  var t = s.trim().toLowerCase().replace('.', '');
  var m = /^(\d{1,2})\/(\d{4})$/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 12) return m[2] + '-' + Regras.pad(+m[1]);
  m = /^([a-zç]{3})\/(\d{4})$/.exec(t);
  if (m && Regras.MESES_CURTOS.indexOf(m[1]) >= 0) return m[2] + '-' + Regras.pad(Regras.MESES_CURTOS.indexOf(m[1]) + 1);
  return Regras.ehMes(t) ? t : '';
}

// Valor da célula para o formato que viaja até o app.
function paraTransporte(v, tipo, campo) {
  if (v === '' || v === null || v === undefined) return '';
  var ehDataObj = Object.prototype.toString.call(v) === '[object Date]';
  switch (tipo) {
    case 'data':
      if (ehDataObj) return Utilities.formatDate(v, FUSO, 'yyyy-MM-dd');
      return textoParaData(String(v)) || String(v).trim();
    case 'mes':
      if (ehDataObj) return Utilities.formatDate(v, FUSO, 'yyyy-MM');
      return textoParaMes(String(v)) || String(v).trim();
    case 'momento':
      if (ehDataObj) return Utilities.formatDate(v, FUSO, "yyyy-MM-dd'T'HH:mm:ss");
      return String(v).trim();
    case 'numero':
      if (typeof v === 'number') return Math.round(v * 10000) / 10000;
      var n = Regras.num(String(v), null);
      return n === null ? String(v).trim() : n;
    case 'livre':
      if (ehDataObj) return Utilities.formatDate(v, FUSO, 'yyyy-MM-dd');
      if (typeof v === 'number') return Math.round(v * 10000) / 10000;
      return String(v).trim();
    default:
      // "3/10" digitado numa coluna que não estava como texto vira data na planilha.
      if (ehDataObj) return campo === 'parcela' ? Utilities.formatDate(v, FUSO, 'd/M') : Utilities.formatDate(v, FUSO, 'dd/MM/yyyy');
      return String(v).trim();
  }
}

// Valor que viaja do app para o formato da célula.
function paraCelula(v, tipo, campo) {
  if (v === '' || v === null || v === undefined) return '';
  switch (tipo) {
    case 'data': return Regras.ehData(v) ? dataLocal(v) : String(v);
    case 'mes': return Regras.ehMes(v) ? dataLocal(v + '-01') : String(v);
    case 'momento':
      return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(String(v)) ? Utilities.parseDate(String(v), FUSO, "yyyy-MM-dd'T'HH:mm:ss") : String(v);
    case 'numero':
      if (typeof v === 'number') return v;
      var n = Regras.num(String(v), null);
      return n === null ? String(v) : n;
    case 'livre':
      if (typeof v === 'number') return v;
      return Regras.ehData(String(v)) ? dataLocal(String(v)) : String(v);
    case 'segredo': return fecharSegredo(v);
    default:
      // O apóstrofo segura "3/10" como texto, sem virar data.
      if (campo === 'parcela') return "'" + String(v);
      return String(v);
  }
}

/* ------------------------------------------------------- ler as abas */

function normalizarCabecalho(s) { return String(s || '').trim().toLowerCase(); }

function mapearCabecalho(cab, def) {
  var porTexto = {};
  for (var i = 0; i < cab.length; i++) {
    var k = normalizarCabecalho(cab[i]);
    if (k && porTexto[k] === undefined) porTexto[k] = i;
  }
  var mapa = {}, faltando = [];
  def.colunas.forEach(function (c) {
    var idx = porTexto[normalizarCabecalho(c[1])];
    // Coluna nova de uma versão mais recente: se ainda não existe, vale vazia.
    if (idx === undefined) { if (c[4] !== 'opcional') faltando.push(c[1]); } else mapa[c[0]] = idx;
  });
  return { mapa: mapa, faltando: faltando };
}

function linhaVazia(arr, mapa, def) {
  for (var i = 0; i < def.colunas.length; i++) {
    var campo = def.colunas[i][0];
    if (CAMPOS_CARIMBO.indexOf(campo) >= 0) continue;
    var idx = mapa[campo];
    if (idx === undefined) continue;
    var v = arr[idx];
    if (v !== '' && v !== null && v !== undefined && String(v).trim() !== '') return false;
  }
  return true;
}

// A impressão da linha não muda por causa de uma coluna "depois" vazia: assim, a coluna que
// uma versão nova traz não faz as gravações na fila dos celulares virarem conflito.
function objetoDaLinha(arr, mapa, def) {
  var obj = {}, vals = [], depois = [];
  def.colunas.forEach(function (c) {
    var idx = mapa[c[0]];
    var v = idx === undefined ? '' : paraTransporte(arr[idx], c[2], c[0]);
    obj[c[0]] = v;
    if (c[5] !== 'depois') vals.push(v);
    else if (v !== '') depois.push(c[0] + '=' + v);
  });
  vals = vals.concat(depois);
  obj._fp = Regras.impressao(vals);
  return obj;
}

function lerAba(ss, nome) {
  var def = DEF[nome];
  var sh = ss.getSheetByName(def.aba);
  if (!sh && def.nova) sh = criarAbaNova(ss, nome);
  if (!sh) throw new Error('A aba "' + def.aba + '" não existe. Rode o menu App financeiro > Preparar a planilha.');
  var valores = sh.getDataRange().getValues();
  var cab = valores.length ? valores[0] : [];
  var m = mapearCabecalho(cab, def);
  if (m.faltando.length) throw new Error('Na aba "' + def.aba + '" sumiu a coluna: ' + m.faltando.join(', ') + '.');
  var linhas = [];
  for (var i = 1; i < valores.length; i++) {
    if (linhaVazia(valores[i], m.mapa, def)) continue;
    var obj = objetoDaLinha(valores[i], m.mapa, def);
    obj._linha = i + 1;
    linhas.push(obj);
  }
  return { nome: nome, def: def, sh: sh, valores: valores, mapa: m.mapa, largura: Math.max(cab.length, 1), linhas: linhas };
}

function lerTodas(ss) {
  var t = {};
  ORDEM_ABAS.forEach(function (n) {
    if (!DEF[n].soDoDono) { t[n] = lerAba(ss, n); return; }
    // A aba da conferência só é lida quando alguém precisa dela: o resto não fica mais lento.
    var lida = null;
    Object.defineProperty(t, n, { get: function () { return lida || (lida = lerAba(ss, n)); } });
  });
  return t;
}

function abasParaRegras(t) {
  return {
    config: Regras.configDasLinhas(t.configuracoes.linhas),
    categorias: t.categorias.linhas, contas: t.contas.linhas, cartoes: t.cartoes.linhas,
    recorrencias: t.recorrencias.linhas, lancamentos: t.lancamentos.linhas, orcamentos: t.orcamentos.linhas,
    planejados: t.planejados.linhas, planos: t.planos.linhas
  };
}

function mapaContas(t) {
  var donos = {}, cartoes = {};
  t.contas.linhas.forEach(function (c) { if (c.nome) donos[c.nome] = c.dono; });
  t.cartoes.linhas.forEach(function (c) {
    if (!c.nome) return;
    donos[c.nome] = c.dono;
    if (Regras.ehNumero(c.fechamento) && Regras.ehNumero(c.vencimento)) cartoes[c.nome] = { fechamento: c.fechamento, vencimento: c.vencimento };
  });
  return { donos: donos, cartoes: cartoes };
}

/* ------------------------------------------- escrever células escolhidas */

// mudancas: [{linha, campo, valor}] em valores de transporte.
function escreverCampos(t, mudancas) {
  if (!mudancas.length) return;
  var porColuna = {};
  mudancas.forEach(function (m) { (porColuna[m.campo] = porColuna[m.campo] || []).push(m); });
  Object.keys(porColuna).forEach(function (campo) {
    var col = t.mapa[campo], tipo = tipoDoCampo(t.def, campo), lista = porColuna[campo];
    if (col === undefined) return;
    if (lista.length <= 8) {
      lista.forEach(function (m) { t.sh.getRange(m.linha, col + 1).setValue(paraCelula(m.valor, tipo, campo)); });
      return;
    }
    var min = Infinity, max = 0;
    lista.forEach(function (m) { min = Math.min(min, m.linha); max = Math.max(max, m.linha); });
    var bloco = t.sh.getRange(min, col + 1, max - min + 1, 1).getValues();
    lista.forEach(function (m) { bloco[m.linha - min][0] = paraCelula(m.valor, tipo, campo); });
    t.sh.getRange(min, col + 1, max - min + 1, 1).setValues(bloco);
  });
}

function tipoDoCampo(def, campo) {
  for (var i = 0; i < def.colunas.length; i++) if (def.colunas[i][0] === campo) return def.colunas[i][2];
  return 'texto';
}

function codigoNovo(prefixo, usados) {
  var c;
  do { c = Regras.novoCodigo(prefixo); } while (usados[c]);
  usados[c] = true;
  return c;
}

/* -------------------------------- completar o que falta nas linhas coladas */

// Linha colada sem código ganha um; sem as partes, ganha a divisão padrão.
function preencherLancamentos(t, cfg, contas, hoje, agora) {
  var usados = {}, vistos = {}, mud = [];
  t.lancamentos.linhas.forEach(function (l) { if (l.codigo) usados[l.codigo] = true; });
  t.lancamentos.linhas.forEach(function (l) {
    function por(campo, valor) { l[campo] = valor; mud.push({ linha: l._linha, campo: campo, valor: valor }); }
    if (!l.codigo || vistos[l.codigo]) por('codigo', codigoNovo('L', usados));
    vistos[l.codigo] = true;
    var cartao = contas.cartoes[l.conta];
    var dm = l.tipo === 'despesa' || l.tipo === 'receita';
    if (dm && (l.parteE === '' || l.parteG === '') && Regras.ehNumero(l.valor) &&
        (l.deQuem === 'Casal' || l.deQuem === 'Eduardo' || l.deQuem === 'Geovana')) {
      var p = Regras.partesPadrao(l.valor, l.deQuem, Regras.num(cfg.divisaoPadrao, 50), contas.donos[l.conta]);
      por('parteE', p.parteE);
      por('parteG', p.parteG);
    }
    if (cartao && !l.fatura && Regras.ehData(l.data)) por('fatura', Regras.faturaDaData(cartao, l.data));
    if (!l.situacao) por('situacao', (cartao || !Regras.ehData(l.data) || l.data <= hoje) ? 'efetivado' : 'previsto');
    if (!l.criadoPor) { por('criadoPor', DONO_DA_PLANILHA); por('criadoEm', agora); }
    if (!l.alteradoPor) { por('alteradoPor', DONO_DA_PLANILHA); por('alteradoEm', agora); }
  });
  escreverCampos(t.lancamentos, mud);
  return mud.length > 0;
}

function preencherRecorrencias(t, agora) {
  var usados = {}, vistos = {}, mud = [];
  t.recorrencias.linhas.forEach(function (r) { if (r.codigo) usados[r.codigo] = true; });
  t.recorrencias.linhas.forEach(function (r) {
    function por(campo, valor) { r[campo] = valor; mud.push({ linha: r._linha, campo: campo, valor: valor }); }
    if (!r.codigo || vistos[r.codigo]) por('codigo', codigoNovo('R', usados));
    vistos[r.codigo] = true;
    if (!r.frequencia) por('frequencia', 'mensal');
    if (!r.valorE) por('valorE', 'fixo');
    if (!r.criadoPor) { por('criadoPor', DONO_DA_PLANILHA); por('criadoEm', agora); }
    if (!r.alteradoPor) { por('alteradoPor', DONO_DA_PLANILHA); por('alteradoEm', agora); }
  });
  escreverCampos(t.recorrencias, mud);
  return mud.length > 0;
}

// Orçamento colado sem código ganha um, e todo orçamento ganha o carimbo de quem fez.
function preencherOrcamentos(t, agora) {
  var usados = {}, vistos = {}, mud = [];
  t.orcamentos.linhas.forEach(function (o) { if (o.codigo) usados[o.codigo] = true; });
  t.orcamentos.linhas.forEach(function (o) {
    function por(campo, valor) { o[campo] = valor; mud.push({ linha: o._linha, campo: campo, valor: valor }); }
    if (!o.codigo || vistos[o.codigo]) por('codigo', codigoNovo('O', usados));
    vistos[o.codigo] = true;
    if (!o.criadoPor) { por('criadoPor', DONO_DA_PLANILHA); por('criadoEm', agora); }
    if (!o.alteradoPor) { por('alteradoPor', DONO_DA_PLANILHA); por('alteradoEm', agora); }
  });
  escreverCampos(t.orcamentos, mud);
  return mud.length > 0;
}

// Planejado colado sem código ganha um; sem "ligado", nasce desligado.
function preencherPlanejados(t, agora) {
  var usados = {}, vistos = {}, mud = [];
  t.planejados.linhas.forEach(function (p) { if (p.codigo) usados[p.codigo] = true; });
  t.planejados.linhas.forEach(function (p) {
    function por(campo, valor) { p[campo] = valor; mud.push({ linha: p._linha, campo: campo, valor: valor }); }
    if (!p.codigo || vistos[p.codigo]) por('codigo', codigoNovo('P', usados));
    vistos[p.codigo] = true;
    if (!p.ligado) por('ligado', 'não');
    if (!p.criadoPor) { por('criadoPor', DONO_DA_PLANILHA); por('criadoEm', agora); }
    if (!p.alteradoPor) { por('alteradoPor', DONO_DA_PLANILHA); por('alteradoEm', agora); }
  });
  escreverCampos(t.planejados, mud);
  return mud.length > 0;
}

// Plano colado sem código ganha um; sem "situação", nasce como simulação.
function preencherPlanos(t, agora) {
  var usados = {}, vistos = {}, mud = [];
  t.planos.linhas.forEach(function (p) { if (p.codigo) usados[p.codigo] = true; });
  t.planos.linhas.forEach(function (p) {
    function por(campo, valor) { p[campo] = valor; mud.push({ linha: p._linha, campo: campo, valor: valor }); }
    if (!p.codigo || vistos[p.codigo]) por('codigo', codigoNovo('N', usados));
    vistos[p.codigo] = true;
    if (!p.situacao && p.tipo !== 'opção') por('situacao', 'simulação');
    if (!p.criadoPor) { por('criadoPor', DONO_DA_PLANILHA); por('criadoEm', agora); }
    if (!p.alteradoPor) { por('alteradoPor', DONO_DA_PLANILHA); por('alteradoEm', agora); }
  });
  escreverCampos(t.planos, mud);
  return mud.length > 0;
}

function preencherCadastros(t) {
  var mudou = false;
  [['contas', 'ativa'], ['cartoes', 'ativo'], ['categorias', 'ativa']].forEach(function (par) {
    var mud = [];
    t[par[0]].linhas.forEach(function (l) {
      if (l.nome && !l[par[1]]) { l[par[1]] = 'sim'; mud.push({ linha: l._linha, campo: par[1], valor: 'sim' }); }
    });
    escreverCampos(t[par[0]], mud);
    if (mud.length) mudou = true;
  });
  return mudou;
}

function preencherTudo(t, hoje, agora) {
  var cfg = Regras.configDasLinhas(t.configuracoes.linhas);
  var contas = mapaContas(t);
  var a = preencherCadastros(t);
  var b = preencherRecorrencias(t, agora);
  var c = preencherLancamentos(t, cfg, contas, hoje, agora);
  var d = preencherOrcamentos(t, agora);
  var e = preencherPlanejados(t, agora);
  var f = preencherPlanos(t, agora);
  return a || b || c || d || e || f;
}

/* ------------------------------- recorrências que entram sozinhas, por dia */

// Cria as linhas das recorrências no cartão, e das marcadas "entra sozinha" na
// conta, que chegaram na data, e marca "lançada até". Uma linha apagada de
// propósito não volta.
function criarOcorrenciasAutomaticas(t, hoje, agora) {
  var ctx = Regras.criarContexto(abasParaRegras(t), hoje);
  if (!ctx.config.ponto) return 0;
  var usados = {}, novas = [], marcas = [];
  t.lancamentos.linhas.forEach(function (l) { if (l.codigo) usados[l.codigo] = true; });
  ctx.recs.forEach(function (rec) {
    if (rec._ehCartao ? !rec._conta.ativo : (!rec._auto || !rec._conta.ativa)) return;
    var desde = Regras.ehData(rec.lancadaAte) ? Regras.somaDias(rec.lancadaAte, 1) : rec.inicio;
    desde = Regras.maior(desde, ctx.config.ponto);
    if (!rec._ehCartao && rec._conta.dataSaldo) desde = Regras.maior(desde, rec._conta.dataSaldo);
    var datas = Regras.ocorrencias(rec, desde, hoje);
    if (!datas.length) return;
    datas.forEach(function (d) {
      if (Regras.temLinhaNoPeriodo(ctx, rec, Regras.periodo(rec, d))) return;
      var v = Regras.valorEstimado(ctx, rec);
      var p = Regras.dividir(v, rec._fracE, rec._dono);
      novas.push({
        codigo: codigoNovo('L', usados), data: d, tipo: rec.tipo, nome: rec.nome, categoria: rec.categoria,
        valor: Regras.real(v), conta: rec.conta, destino: '', fatura: rec._ehCartao ? Regras.faturaDaData(rec._conta, d) : '',
        deQuem: rec.deQuem, parteE: Regras.real(p.e), parteG: Regras.real(p.g), situacao: 'efetivado',
        parcela: '', compra: '', recorrencia: rec.codigo, obs: '',
        criadoPor: 'automático', criadoEm: agora, alteradoPor: 'automático', alteradoEm: agora
      });
    });
    marcas.push({ linha: rec._linha, campo: 'lancadaAte', valor: datas[datas.length - 1] });
    marcas.push({ linha: rec._linha, campo: 'alteradoPor', valor: 'automático' });
    marcas.push({ linha: rec._linha, campo: 'alteradoEm', valor: agora });
  });
  if (novas.length) acrescentarLinhas(t.lancamentos, novas);
  escreverCampos(t.recorrencias, marcas);
  return novas.length + marcas.length;
}

function acrescentarLinhas(t, objs) {
  if (!objs.length) return;
  var sh = t.sh, ultima = Math.max(sh.getLastRow(), 1);
  var precisa = ultima + objs.length - sh.getMaxRows();
  if (precisa > 0) sh.insertRowsAfter(sh.getMaxRows(), precisa + 200);
  var largura = Math.max(t.largura, sh.getLastColumn());
  var linhas = objs.map(function (o) {
    var arr = [];
    for (var i = 0; i < largura; i++) arr.push('');
    t.def.colunas.forEach(function (c) {
      var idx = t.mapa[c[0]];
      if (idx !== undefined) arr[idx] = paraCelula(o[c[0]], c[2], c[0]);
    });
    return arr;
  });
  sh.getRange(ultima + 1, 1, linhas.length, largura).setValues(linhas);
}

/* -------------------------------------------------------------- resposta */

function semInternos(l) {
  var o = {};
  Object.keys(l).forEach(function (k) { if (k.charAt(0) !== '_' || k === '_fp' || k === '_linha') o[k] = l[k]; });
  return o;
}

// Compara com as somas que o celular conhece e manda só os grupos que mudaram. "quem" é a
// pessoa do celular: a conferência com o banco vai só para o dono dela, e só para a tela que
// já conhece essa aba. A tela de antes dos planos também não recebe os gastos deles: ela
// mostraria cada um como um planejado solto, e o que ainda não tem conta como problema.
function montarDiferenca(t, conhecidos, quem) {
  var abas = {}, semPlanos = !(conhecidos && conhecidos.planos);
  ORDEM_ABAS.forEach(function (nome) {
    var grupos = {}, doDono = DEF[nome].soDoDono, linhasDaAba;
    if (doDono && !(conhecidos && conhecidos[nome])) return;
    if (semPlanos && nome === 'planos') return;
    if (semPlanos && nome === 'planejados') linhasDaAba = t.planejados.linhas.filter(function (l) { return !l.plano; });
    // Quem ainda não ligou o banco não faz a aba ser lida.
    if (doDono) linhasDaAba = ligacaoDe(quem) ? t[nome].linhas.filter(function (l) { return l.dono === quem; }) : [];
    (linhasDaAba || t[nome].linhas).forEach(function (l) {
      var g = Regras.grupoDaChave(nome, l[DEF[nome].chave]);
      (grupos[g] = grupos[g] || []).push(l);
    });
    var somas = {};
    Object.keys(grupos).forEach(function (g) { somas[g] = Regras.somaDoGrupo(grupos[g].map(function (l) { return l._fp; })); });
    var cli = (conhecidos && conhecidos[nome]) || {}, trocados = [], linhas = [], todos = {};
    Object.keys(somas).forEach(function (g) { todos[g] = true; });
    Object.keys(cli).forEach(function (g) { todos[g] = true; });
    Object.keys(todos).forEach(function (g) {
      if (somas[g] === cli[g]) return;
      trocados.push(+g);
      (grupos[g] || []).forEach(function (l) { linhas.push(semInternos(doDono ? abrirLinha(l) : l)); });
    });
    abas[nome] = { somas: somas, trocados: trocados, linhas: linhas };
  });
  return abas;
}

/* ----------------------------------------------------------------- chave */

function normalizarChave(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function chaveConfere(chave) {
  var cache = CacheService.getScriptCache();
  var falhas = +(cache.get('falhas') || 0);
  if (falhas >= 30) return 'bloqueado';
  var certa = PropertiesService.getScriptProperties().getProperty('CHAVE_DO_CASAL');
  if (certa && normalizarChave(chave) === certa) return 'ok';
  cache.put('falhas', String(falhas + 1), 600);
  Utilities.sleep(800);
  return certa ? 'errada' : 'sem chave';
}

/* ------------------------------------------------- contador de mudanças */

// Cada mudança na planilha troca este valor. O celular guarda o último que viu:
// se continua igual, nada mudou, e o script responde sem abrir a planilha.
function marcarMudanca() {
  var v = String(new Date().getTime()) + '.' + Math.floor(Math.random() * 1000000);
  PropertiesService.getScriptProperties().setProperty('VERSAO_DADOS', v);
  return v;
}

function versaoDosDados() {
  return PropertiesService.getScriptProperties().getProperty('VERSAO_DADOS') || marcarMudanca();
}

/* ---------------------------------------------------- registro de erros */

var ABA_REGISTRO = 'registro';

// Anota uma falha na aba "registro", para descobrir depois o que aconteceu.
// Fica com as 300 mais recentes. Nunca deixa um erro daqui derrubar o resto.
function registrar(onde, erro, quem) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(ABA_REGISTRO) || criarAbaRegistro(ss);
    var msg = String((erro && erro.message) || erro || '').slice(0, 500);
    var det = String((erro && erro.stack) || (erro && erro.detalhe) || '').slice(0, 1500);
    sh.appendRow([Utilities.formatDate(agoraReal(), FUSO, 'dd/MM/yyyy HH:mm:ss'), String(onde || ''), String(quem || ''), msg, det]);
    var n = sh.getLastRow();
    if (n > 401) sh.deleteRows(2, n - 301);
  } catch (e) { /* sem registro, segue */ }
}

function criarAbaRegistro(ss) {
  var sh = ss.insertSheet(ABA_REGISTRO);
  sh.getRange(1, 1, 1, 5).setValues([['quando', 'onde', 'quem', 'o que aconteceu', 'detalhe']]);
  sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#E3EFEC').setFontColor('#17191C');
  sh.setFrozenRows(1);
  [150, 160, 90, 360, 420].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  return sh;
}

/* ------------------------------------------------------- app da web (API) */

function doGet() {
  return ContentService.createTextOutput('O app financeiro está no ar.');
}

function doPost(e) {
  var resp, req, props;
  try {
    req = JSON.parse(e.postData.contents);
    var ok = chaveConfere(req.chave);
    if (ok !== 'ok') {
      resp = { ok: false, erro: ok === 'bloqueado' ? 'bloqueado' : 'chave', mensagem: ok === 'sem chave' ? 'A chave do casal ainda não foi definida na planilha.' : 'Chave do casal não confere.' };
    } else if (req.acao === 'registrar') {
      registrar('celular: ' + String(req.onde || '').slice(0, 60), { message: req.mensagem, detalhe: req.detalhe }, req.quem);
      resp = { ok: true };
    } else if (req.acao === 'avisos') {
      resp = pedidoDeAvisos(req);
    } else if (req.acao === 'ler' && req.versaoDados && (props = semMudancaDesde(req.versaoDados))) {
      resp = { ok: true, hoje: hojeSP(), agora: agoraSP(), versao: VERSAO_DO_SCRIPT, versaoDados: req.versaoDados, semMudanca: true, avisos: chaveDosAvisos(props) };
      // O gatilho do aviso se perdeu: sai agora, que é quando há tempo sobrando.
      if (avisoAtrasado(props)) enviarAvisos();
    } else {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(28000)) {
        resp = { ok: false, erro: 'ocupado', mensagem: 'A planilha está ocupada. Tente de novo em instantes.' };
      } else {
        try {
          if (req.acao === 'ler') resp = ler(req);
          else if (req.acao === 'gravar') resp = gravar(req);
          else resp = { ok: false, erro: 'acao', mensagem: 'Pedido desconhecido.' };
        } finally {
          lock.releaseLock();
        }
      }
    }
  } catch (err) {
    resp = { ok: false, erro: 'falha', mensagem: String((err && err.message) || err) };
    registrar('app: ' + ((req && req.acao) || '?'), err, req && req.quem);
  }
  return ContentService.createTextOutput(JSON.stringify(resp)).setMimeType(ContentService.MimeType.JSON);
}

// Caminho rápido: nada mudou desde a última vez que o celular olhou, e a rotina
// do dia já rodou. Não abre a planilha nem espera a vez. Devolve as propriedades do
// script, já lidas, ou null quando é preciso olhar a planilha.
function semMudancaDesde(versao) {
  var props = PropertiesService.getScriptProperties().getProperties();
  return props.VERSAO_DADOS && props.VERSAO_DADOS === String(versao) && props.ULTIMA_ROTINA === hojeSP() ? props : null;
}

function ler(req) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), hoje = hojeSP(), agora = agoraSP();
  manterAtualizado(ss);
  // A versão é lida antes dos dados: mudança que chegar depois troca a versão de novo.
  var versao = versaoDosDados();
  var t = lerTodas(ss);
  if (faltaColuna(t)) { garantirColunas(ss); SpreadsheetApp.flush(); t = lerTodas(ss); }
  var mudou = preencherTudo(t, hoje, agora);
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ULTIMA_ROTINA') !== hoje) {
    if (mudou) { SpreadsheetApp.flush(); t = lerTodas(ss); }
    if (criarOcorrenciasAutomaticas(t, hoje, agora)) mudou = true;
    props.setProperty('ULTIMA_ROTINA', hoje);
  }
  if (mudou) { SpreadsheetApp.flush(); versao = marcarMudanca(); t = lerTodas(ss); destacarProblemas(ss, t); }
  return { ok: true, hoje: hoje, agora: agora, versao: VERSAO_DO_SCRIPT, versaoDados: versao, avisos: chaveDosAvisos(), abas: montarDiferenca(t, req.grupos, req.quem) };
}

// Depois de colar um script novo: instala o gatilho que faltar, cria a coluna
// nova e completa listas e configurações, sem precisar rodar nada no menu. Cada
// parte roda uma vez por versão.
var GATILHOS_VERSAO = '3';
var CADASTROS_VERSAO = '1';
function manterAtualizado(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('GATILHOS') !== GATILHOS_VERSAO) {
    try {
      instalarGatilhos(ss);
      if (!ss.getSheetByName(ABA_REGISTRO)) criarAbaRegistro(ss);
      props.setProperty('GATILHOS', GATILHOS_VERSAO);
    } catch (e) {
      registrar('instalar gatilhos', e);
    }
  }
  if (props.getProperty('CADASTROS') !== CADASTROS_VERSAO) {
    try {
      listasFixasDaAba(ss, 'contas');
      if (completarConfiguracoes(lerAba(ss, 'configuracoes'))) { SpreadsheetApp.flush(); marcarMudanca(); }
      props.setProperty('CADASTROS', CADASTROS_VERSAO);
    } catch (e) {
      registrar('completar os cadastros', e);
    }
  }
  tentarPrepararAvisos(props);
}

// Põe de novo as listas fixas de uma aba, quando uma versão nova traz uma opção
// a mais (o tipo "Reserva" das contas).
function listasFixasDaAba(ss, nome) {
  var sh = ss.getSheetByName(DEF[nome].aba);
  if (!sh) return;
  var mapa = mapearCabecalho(sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0], DEF[nome]).mapa;
  Object.keys(LISTAS_FIXAS[nome]).forEach(function (campo) {
    if (mapa[campo] === undefined) return;
    sh.getRange(2, mapa[campo] + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(listaFixa(LISTAS_FIXAS[nome][campo]));
  });
}

// Configuração que a planilha ainda não tem entra no fim da aba, com o valor padrão.
function completarConfiguracoes(t) {
  var tem = {};
  t.linhas.forEach(function (l) { tem[normalizarCabecalho(l.chave)] = true; });
  var faltam = Regras.CONFIGS.filter(function (c) { return !tem[normalizarCabecalho(c.rotulo)]; });
  acrescentarLinhas(t, faltam.map(function (c) { return { chave: c.rotulo, valor: c.padrao, explicacao: c.explicacao }; }));
  return faltam.length;
}

// Alguma coluna nova ainda não está na planilha?
function faltaColuna(t) {
  return ORDEM_ABAS.some(function (n) {
    return DEF[n].colunas.some(function (c) { return c[4] === 'opcional' && t[n].mapa[c[0]] === undefined; });
  });
}

// Coluna que uma versão nova trouxe e a planilha ainda não tem: entra no fim.
function garantirColunas(ss) {
  ORDEM_ABAS.forEach(function (nome) {
    var def = DEF[nome];
    if (!def.colunas.some(function (c) { return c[4] === 'opcional'; })) return;
    var sh = ss.getSheetByName(def.aba);
    if (!sh) return;
    var largura = Math.max(sh.getLastColumn(), 1);
    var cab = sh.getRange(1, 1, 1, largura).getValues()[0];
    var existe = {};
    cab.forEach(function (h) { existe[normalizarCabecalho(h)] = true; });
    def.colunas.forEach(function (c) {
      if (c[4] !== 'opcional' || existe[normalizarCabecalho(c[1])]) return;
      var col = sh.getLastColumn() + 1;
      if (col > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
      sh.getRange(1, col).setValue(c[1]).setFontWeight('bold').setBackground('#E3EFEC').setFontColor('#17191C');
      sh.setColumnWidth(col, c[3]);
      var faixa = sh.getRange(2, col, Math.max(sh.getMaxRows() - 1, 1), 1);
      var f = formatoDoCampo(c[0], c[2]);
      if (f) faixa.setNumberFormat(f);
      var lista = LISTAS_FIXAS[nome] && LISTAS_FIXAS[nome][c[0]];
      if (lista) faixa.setDataValidation(listaFixa(lista));
      existe[normalizarCabecalho(c[1])] = true;
    });
  });
}

function mesmoConteudo(atual, dados, def) {
  for (var i = 0; i < def.colunas.length; i++) {
    var campo = def.colunas[i][0];
    if (CAMPOS_CARIMBO.indexOf(campo) >= 0) continue;
    var a = atual[campo], b = dados[campo];
    // A tela antiga não sabe desta coluna: não é ela que diz se a linha mudou.
    if (b === undefined && def.colunas[i][5] === 'depois') continue;
    if (def.colunas[i][2] === 'segredo') { a = abrirSegredo(a); b = abrirSegredo(b); }
    if ((a === '' || a === undefined || a === null) && (b === '' || b === undefined || b === null)) continue;
    if (typeof a === 'number' || typeof b === 'number') { if (Math.abs(Regras.num(a, NaN) - Regras.num(b, NaN)) > 0.0001) return false; continue; }
    if (String(a).trim() !== String(b).trim()) return false;
  }
  return true;
}

// Completa uma linha vinda do app: carimbo, fatura e partes, se faltarem.
function completarLinha(nome, dados, quem, agora, atual, t) {
  var def = DEF[nome], obj = {};
  def.colunas.forEach(function (c) {
    var v = dados[c[0]];
    if (v === undefined) v = atual ? atual[c[0]] : '';
    obj[c[0]] = v === undefined || v === null ? '' : v;
  });
  obj.criadoPor = atual ? atual.criadoPor : quem;
  obj.criadoEm = atual ? atual.criadoEm : agora;
  obj.alteradoPor = quem;
  obj.alteradoEm = agora;
  if (nome === 'lancamentos') {
    var contas = mapaContas(t), cartao = contas.cartoes[obj.conta];
    if (cartao && !obj.fatura && Regras.ehData(obj.data)) obj.fatura = Regras.faturaDaData(cartao, obj.data);
    var dm = obj.tipo === 'despesa' || obj.tipo === 'receita';
    if (dm && (obj.parteE === '' || obj.parteG === '') && Regras.ehNumero(obj.valor)) {
      var cfg = Regras.configDasLinhas(t.configuracoes.linhas);
      var p = Regras.partesPadrao(obj.valor, obj.deQuem, Regras.num(cfg.divisaoPadrao, 50), contas.donos[obj.conta]);
      obj.parteE = p.parteE; obj.parteG = p.parteG;
    }
    if (!obj.situacao) obj.situacao = 'efetivado';
  }
  // Pelo app, cada um só escreve nesta aba o que decidiu, e em nome próprio.
  if (nome === 'conferencia') { obj.dono = quem; obj.tipo = 'decisão'; }
  return obj;
}

// Troca um nome de conta, cartão ou categoria em todas as linhas que o usam.
function renomearReferencias(ss, abaOrigem, de, para, quem, agora) {
  var alvos = abaOrigem === 'categorias'
    ? [['lancamentos', ['categoria']], ['recorrencias', ['categoria']], ['orcamentos', ['categoria']], ['planejados', ['categoria']], ['planos', ['categoria']]]
    : [['lancamentos', ['conta', 'destino']], ['recorrencias', ['conta']], ['cartoes', ['contaPaga']], ['planejados', ['conta']], ['conferencia', ['conta']]];
  alvos.forEach(function (alvo) {
    if (DEF[alvo[0]].soDoDono && !ss.getSheetByName(DEF[alvo[0]].aba)) return;
    var t = lerAba(ss, alvo[0]), mud = [];
    t.linhas.forEach(function (l) {
      var mexeu = false;
      alvo[1].forEach(function (campo) {
        if (l[campo] === de) { mud.push({ linha: l._linha, campo: campo, valor: para }); mexeu = true; }
      });
      if (mexeu && t.mapa.alteradoPor !== undefined) {
        mud.push({ linha: l._linha, campo: 'alteradoPor', valor: quem });
        mud.push({ linha: l._linha, campo: 'alteradoEm', valor: agora });
      }
    });
    escreverCampos(t, mud);
  });
}

function nomeEmUso(idx, aba, nome) {
  if (aba === 'categorias') return !!idx.categorias[nome];
  return !!(idx.contas[nome] || idx.cartoes[nome]);
}

function gravar(req) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), hoje = hojeSP(), agora = agoraSP();
  var quem = Regras.PESSOAS.indexOf(req.quem) >= 0 ? req.quem : 'app';
  manterAtualizado(ss);
  var versaoAntes = versaoDosDados();
  var t = lerTodas(ss);
  if (faltaColuna(t)) { garantirColunas(ss); SpreadsheetApp.flush(); t = lerTodas(ss); }
  if (preencherTudo(t, hoje, agora)) { SpreadsheetApp.flush(); versaoAntes = marcarMudanca(); t = lerTodas(ss); }
  var idx = {};
  ORDEM_ABAS.forEach(function (n) {
    idx[n] = {};
    if (DEF[n].soDoDono && !(req.ops || []).some(function (op) { return op.aba === n; })) return;
    t[n].linhas.forEach(function (l) { var k = l[DEF[n].chave]; if (k !== '' && !idx[n][k]) idx[n][k] = l; });
  });
  var ordem = [], porGrupo = {};
  (req.ops || []).forEach(function (op, i) {
    var g = op.grupo || ('op' + i);
    if (!porGrupo[g]) { porGrupo[g] = []; ordem.push(g); }
    porGrupo[g].push(op);
  });
  var conflitos = [], aplicados = [], insercoes = {}, alteracoes = {}, remocoes = {}, renomes = [];
  var mexeuRec = false, mexeuListas = false;
  // Como cada lançamento tocado estava antes deste pedido, para o aviso do outro celular.
  var antes = {};

  ordem.forEach(function (g) {
    var ops = porGrupo[g], prob = [];
    ops.forEach(function (op) {
      if (!DEF[op.aba]) { prob.push({ op: op, motivo: 'aba' }); return; }
      if (op.aba === 'conferencia' && !/^D[0-9A-Z]{4,16}$/.test(op.chave)) { prob.push({ op: op, motivo: 'tipo' }); return; }
      var atual = idx[op.aba][op.chave];
      if (atual && atual._removida) atual = null;
      if (op.tipo === 'inserir') {
        if (atual && !mesmoConteudo(atual, op.dados || {}, DEF[op.aba])) prob.push({ op: op, motivo: 'existe', atual: atual });
      } else if (op.tipo === 'alterar') {
        // Se a linha já está como o pedido quer (um reenvio), não é conflito.
        if (!atual) prob.push({ op: op, motivo: 'sumiu' });
        else if (op.fp && atual._fp !== op.fp && !mesmoConteudo(atual, op.dados || {}, DEF[op.aba])) prob.push({ op: op, motivo: 'mudou', atual: atual });
        else if (op.fp && atual._fp !== op.fp) op._jaFeito = true;
      } else if (op.tipo === 'apagar') {
        if (atual && op.fp && atual._fp !== op.fp) prob.push({ op: op, motivo: 'mudou', atual: atual });
      } else if (op.tipo === 'renomear') {
        if (!atual) prob.push({ op: op, motivo: 'sumiu' });
        else if (!op.para || nomeEmUso(idx, op.aba, op.para)) prob.push({ op: op, motivo: 'nome em uso' });
      } else {
        prob.push({ op: op, motivo: 'tipo' });
      }
    });
    if (prob.length) {
      prob.forEach(function (p) {
        conflitos.push({ grupo: g, aba: p.op.aba, chave: p.op.chave, motivo: p.motivo, atual: p.atual ? semInternos(p.atual) : null });
      });
      return;
    }
    ops.forEach(function (op) {
      var atual = idx[op.aba][op.chave];
      if (atual && atual._removida) atual = null;
      if (op.aba === 'lancamentos' && antes[op.chave] === undefined) antes[op.chave] = atual ? semInternos(atual) : null;
      if (op.tipo === 'inserir') {
        if (atual) return;
        var nova = completarLinha(op.aba, op.dados || {}, quem, agora, null, t);
        nova[DEF[op.aba].chave] = op.chave;
        nova._nova = true;
        idx[op.aba][op.chave] = nova;
        (insercoes[op.aba] = insercoes[op.aba] || []).push(nova);
      } else if (op.tipo === 'alterar') {
        if (op._jaFeito) return;
        var obj = completarLinha(op.aba, op.dados || {}, quem, agora, atual, t);
        obj[DEF[op.aba].chave] = op.chave;
        Object.keys(obj).forEach(function (k) { atual[k] = obj[k]; });
        if (!atual._nova && !atual._alterada) { atual._alterada = true; (alteracoes[op.aba] = alteracoes[op.aba] || []).push(atual); }
      } else if (op.tipo === 'apagar') {
        if (!atual) return;
        atual._removida = true;
        if (atual._nova) insercoes[op.aba] = insercoes[op.aba].filter(function (x) { return x !== atual; });
        else (remocoes[op.aba] = remocoes[op.aba] || []).push(atual._linha);
      } else if (op.tipo === 'renomear') {
        delete idx[op.aba][op.chave];
        atual.nome = op.para;
        idx[op.aba][op.para] = atual;
        if (!atual._nova && !atual._alterada) { atual._alterada = true; (alteracoes[op.aba] = alteracoes[op.aba] || []).push(atual); }
        renomes.push(op);
      }
      if (op.aba === 'recorrencias') mexeuRec = true;
      if (op.aba === 'contas' || op.aba === 'cartoes' || op.aba === 'categorias') mexeuListas = true;
    });
    aplicados.push(g);
  });

  // Escreve: alterações e inserções primeiro, remoções por último, de baixo para cima.
  ORDEM_ABAS.forEach(function (n) {
    if (!alteracoes[n] && !insercoes[n]) return;
    var tab = t[n];
    (alteracoes[n] || []).forEach(function (l) {
      if (l._removida) return;
      var arr = tab.valores[l._linha - 1].slice();
      while (arr.length < tab.largura) arr.push('');
      tab.def.colunas.forEach(function (c) {
        var i = tab.mapa[c[0]];
        if (i !== undefined) arr[i] = paraCelula(l[c[0]], c[2], c[0]);
      });
      tab.sh.getRange(l._linha, 1, 1, arr.length).setValues([arr]);
    });
    acrescentarLinhas(tab, insercoes[n] || []);
  });
  renomes.forEach(function (op) { renomearReferencias(ss, op.aba, op.chave, op.para, quem, agora); });
  ORDEM_ABAS.forEach(function (n) {
    var ls = (remocoes[n] || []).sort(function (a, b) { return b - a; });
    ls.forEach(function (linha) { t[n].sh.deleteRow(linha); });
  });
  SpreadsheetApp.flush();
  if (mexeuListas) atualizarListas(ss);
  if (mexeuRec) PropertiesService.getScriptProperties().deleteProperty('ULTIMA_ROTINA');
  var versao = aplicados.length ? marcarMudanca() : versaoAntes;
  var depois = lerTodas(ss);
  if (aplicados.length) destacarProblemas(ss, depois);
  anotarParaAviso(quem, antes, depois);
  return { ok: true, hoje: hoje, agora: agora, versao: VERSAO_DO_SCRIPT, versaoDados: versao, avisos: chaveDosAvisos(), aplicados: aplicados, conflitos: conflitos, abas: montarDiferenca(depois, req.grupos, req.quem) };
}

/* ------------------------------------------------- edição feita à mão */

function abaPeloNome(nomeDaAba) {
  for (var i = 0; i < ORDEM_ABAS.length; i++) if (DEF[ORDEM_ABAS[i]].aba === nomeDaAba) return ORDEM_ABAS[i];
  return null;
}

// Gatilho instalável de edição. Só roda para quem edita direto na planilha.
function aoEditar(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), nome = abaPeloNome(sh.getName());
  if (!nome) return;
  if (nome === 'configuracoes' || nome === 'conferencia') { marcarMudanca(); return; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { marcarMudanca(); return; }
  try {
    editarAMao(e, sh, nome);
  } catch (err) {
    registrar('edição à mão na aba ' + sh.getName(), err, DONO_DA_PLANILHA);
  } finally {
    marcarMudanca();
    lock.releaseLock();
  }
}

// Linha apagada, inserida ou outra mudança feita à mão: os celulares precisam
// olhar de novo. Mudança só de cor ou de formato não conta.
function aoMudar(e) {
  if (e && e.changeType === 'FORMAT') return;
  marcarMudanca();
}

function editarAMao(e, sh, nome) {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var agora = agoraSP(), hoje = hojeSP();
    var r0 = e.range.getRow(), n = e.range.getNumRows(), c0 = e.range.getColumn(), nc = e.range.getNumColumns();
    var t = lerTodas(ss);
    var tab = t[nome];
    var editadas = {};
    for (var c = c0; c < c0 + nc; c++) editadas[c - 1] = true;
    function foi(campo) { return tab.mapa[campo] !== undefined && !!editadas[tab.mapa[campo]]; }
    var ini = Math.max(2, r0), fim = r0 + n - 1;
    var mud = [];

    if (nome === 'lancamentos' || nome === 'recorrencias' || nome === 'orcamentos' || nome === 'planejados' || nome === 'planos') {
      var cfg = Regras.configDasLinhas(t.configuracoes.linhas), contas = mapaContas(t);
      var contagem = {}, usados = {};
      tab.linhas.forEach(function (l) { var k = l.codigo; if (k) { contagem[k] = (contagem[k] || 0) + 1; usados[k] = true; } });
      for (var linha = ini; linha <= fim; linha++) {
        var arr = tab.valores[linha - 1];
        if (!arr) continue;
        if (linhaVazia(arr, tab.mapa, tab.def)) {
          CAMPOS_CARIMBO.forEach(function (campo) {
            var idxc = tab.mapa[campo];
            if (idxc !== undefined && arr[idxc] !== '') mud.push({ linha: linha, campo: campo, valor: '' });
          });
          continue;
        }
        var l = objetoDaLinha(arr, tab.mapa, tab.def);
        var por = function (campo, valor) { l[campo] = valor; mud.push({ linha: linha, campo: campo, valor: valor }); };
        if (!l.codigo || contagem[l.codigo] > 1) { if (l.codigo) contagem[l.codigo]--; por('codigo', codigoNovo(tab.def.prefixo, usados)); }
        if (!l.criadoPor) { por('criadoPor', DONO_DA_PLANILHA); por('criadoEm', agora); }
        por('alteradoPor', DONO_DA_PLANILHA);
        por('alteradoEm', agora);
        // Planejado colado sem "ligado" nasce desligado, como no app.
        if (nome === 'planejados' && !l.ligado) por('ligado', 'não');
        if (nome === 'planos' && !l.situacao && l.tipo !== 'opção') por('situacao', 'simulação');
        if (nome === 'lancamentos') {
          var dm = l.tipo === 'despesa' || l.tipo === 'receita';
          var pagador = contas.donos[l.conta] || 'Eduardo', div = Regras.num(cfg.divisaoPadrao, 50);
          var mexeuPartes = foi('parteE') || foi('parteG');
          if (dm && Regras.ehNumero(l.valor) && !mexeuPartes) {
            var p = null;
            if (foi('deQuem')) p = Regras.partesPadrao(l.valor, l.deQuem, div, pagador);
            else if (foi('valor') && Regras.ehNumero(l.parteE) && Regras.ehNumero(l.parteG)) p = Regras.partesProporcionais(l.valor, l.parteE, l.parteG, l.deQuem, div, pagador);
            else if (l.parteE === '' || l.parteG === '') p = Regras.partesPadrao(l.valor, l.deQuem, div, pagador);
            if (p) { por('parteE', p.parteE); por('parteG', p.parteG); }
          }
          var cartao = contas.cartoes[l.conta];
          if ((foi('data') || foi('conta')) && !foi('fatura')) {
            if (cartao && Regras.ehData(l.data)) por('fatura', Regras.faturaDaData(cartao, l.data));
            else if (!cartao && l.tipo !== 'pagamento de fatura' && l.fatura) por('fatura', '');
          } else if (cartao && !l.fatura && Regras.ehData(l.data)) {
            por('fatura', Regras.faturaDaData(cartao, l.data));
          }
          if (!l.situacao) por('situacao', (cartao || !Regras.ehData(l.data) || l.data <= hoje) ? 'efetivado' : 'previsto');
        }
      }
      escreverCampos(tab, mud);
      destacarProblemas(ss);
      return;
    }

    // Contas, cartões e categorias: renomear uma célula troca o nome em todas as linhas.
    var umaCelula = n === 1 && nc === 1;
    if (umaCelula && foi('nome') && e.oldValue !== undefined && e.value !== undefined) {
      var de = String(e.oldValue).trim(), para = String(e.value).trim();
      if (de && para && de !== para) renomearReferencias(ss, nome, de, para, DONO_DA_PLANILHA, agora);
    }
    atualizarListas(ss);
    destacarProblemas(ss);
}

/* ------------------------------------------------------- rotina diária */

function rotinaDiaria() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), hoje = hojeSP(), agora = agoraSP();
    manterAtualizado(ss);
    var t = lerTodas(ss);
    if (faltaColuna(t)) { garantirColunas(ss); SpreadsheetApp.flush(); t = lerTodas(ss); }
    var mudou = preencherTudo(t, hoje, agora);
    if (mudou) { SpreadsheetApp.flush(); t = lerTodas(ss); }
    if (criarOcorrenciasAutomaticas(t, hoje, agora)) mudou = true;
    PropertiesService.getScriptProperties().setProperty('ULTIMA_ROTINA', hoje);
    if (mudou) marcarMudanca();
    destacarProblemas(ss);
  } catch (err) {
    registrar('rotina do dia', err, 'automático');
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------- planilha */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('App financeiro')
    .addItem('Preparar a planilha', 'preparar')
    .addItem('Definir a chave do casal', 'definirChave')
    .addItem('Ver problemas', 'verProblemas')
    .addSeparator()
    .addItem('Ligar o banco do Eduardo', 'ligarBancoDoEduardo')
    .addItem('Ligar o banco da Geovana', 'ligarBancoDaGeovana')
    .addItem('Conferir com o banco agora', 'conferirAgora')
    .addSeparator()
    .addItem('Apagar dados de teste', 'apagarDadosDeTeste')
    .addToUi();
}

function letraDaColuna(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function formatoDoCampo(campo, tipo) {
  if (tipo === 'data') return 'dd/mm/yyyy';
  if (tipo === 'mes') return 'mmm/yyyy';
  if (tipo === 'momento') return 'dd/mm/yyyy hh:mm';
  if (tipo === 'numero') return (campo === 'pctE' || campo === 'fechamento' || campo === 'vencimento' || campo === 'parcelas' || campo === 'meses') ? '0' : '#,##0.00';
  if (tipo === 'texto' || tipo === 'segredo') return '@';
  return null;
}

function listaFixa(valores) {
  return SpreadsheetApp.newDataValidation().requireValueInList(valores, true).setAllowInvalid(true).build();
}

var LISTAS_FIXAS = {
  lancamentos: { tipo: Regras.TIPOS, deQuem: ['Casal', 'Eduardo', 'Geovana'], situacao: Regras.SITUACOES },
  recorrencias: { tipo: ['despesa', 'receita'], deQuem: ['Casal', 'Eduardo', 'Geovana'], frequencia: ['mensal', 'anual'], valorE: ['fixo', 'estimado'], automatica: ['sim', 'não'] },
  contas: { tipo: Regras.TIPOS_CONTA, dono: Regras.PESSOAS, ativa: ['sim', 'não'] },
  cartoes: { dono: Regras.PESSOAS, ativo: ['sim', 'não'] },
  categorias: { tipo: ['despesa', 'receita'], ativa: ['sim', 'não'] },
  orcamentos: { dono: Regras.DONOS_ORCAMENTO },
  planejados: { deQuem: ['Casal', 'Eduardo', 'Geovana'], ligado: ['sim', 'não'], jeito: Regras.JEITOS, sentido: ['sai', 'entra'], encerrada: ['sim', 'não'] },
  planos: { tipo: Regras.TIPOS_PLANO.concat('opção'), situacao: Regras.SITUACOES_PLANO, deQuem: ['Casal', 'Eduardo', 'Geovana'] }
};

// Cabeçalho, formatos, larguras e listas fixas de uma aba. Cria a aba na
// posição pedida se ela não existe; coluna que falta entra no fim.
function montarAba(ss, nome, posicao) {
  var def = DEF[nome], sh = ss.getSheetByName(def.aba);
  if (!sh) sh = ss.insertSheet(def.aba, posicao);
  if (sh.getMaxRows() < 1000) sh.insertRowsAfter(sh.getMaxRows(), 1000 - sh.getMaxRows());
  var largura = Math.max(sh.getLastColumn(), 1);
  var cab = sh.getRange(1, 1, 1, largura).getValues()[0];
  var existentes = {};
  cab.forEach(function (h) { if (String(h).trim()) existentes[normalizarCabecalho(h)] = true; });
  var vazio = !Object.keys(existentes).length;
  var proxima = vazio ? 1 : sh.getLastColumn() + 1;
  def.colunas.forEach(function (c) {
    if (existentes[normalizarCabecalho(c[1])]) return;
    if (proxima > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
    sh.getRange(1, proxima).setValue(c[1]);
    proxima++;
  });
  var mapa = mapearCabecalho(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], def).mapa;
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#E3EFEC').setFontColor('#17191C');
  var linhas = sh.getMaxRows() - 1;
  def.colunas.forEach(function (c) {
    var col = mapa[c[0]] + 1, faixa = sh.getRange(2, col, linhas, 1);
    var f = formatoDoCampo(c[0], c[2]);
    if (f) faixa.setNumberFormat(f);
    sh.setColumnWidth(col, c[3]);
    var lista = LISTAS_FIXAS[nome] && LISTAS_FIXAS[nome][c[0]];
    if (lista) faixa.setDataValidation(listaFixa(lista));
  });
  if (def.soDoDono) sh.hideSheet();
  return sh;
}

// Aba que uma versão nova do script trouxe e a planilha ainda não tem: entra
// no lugar dela na ordem das abas (antes da primeira que vem depois dela), já
// com cabeçalho, formatos e listas. As outras abas não mudam.
function criarAbaNova(ss, nome) {
  var nomes = ss.getSheets().map(function (s) { return s.getName(); });
  var depois = ORDEM_ABAS.slice(ORDEM_ABAS.indexOf(nome) + 1).map(function (n) { return DEF[n].aba; });
  var pos = nomes.length;
  for (var i = 0; i < nomes.length; i++) if (depois.indexOf(nomes[i]) >= 0) { pos = i; break; }
  var sh = montarAba(ss, nome, pos);
  try { atualizarListas(ss); } catch (e) { registrar('listas da aba ' + DEF[nome].aba, e); }
  return sh;
}

function preparar() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(FUSO);
  ss.setSpreadsheetLocale('pt_BR');
  // A da conferência só nasce quando alguém liga o banco.
  var abas = ORDEM_ABAS.filter(function (nome) { return !DEF[nome].soDoDono; });
  abas.forEach(function (nome, i) { montarAba(ss, nome, i); });
  var semUso = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (semUso && semUso.getLastRow() === 0 && ss.getSheets().length > abas.length) ss.deleteSheet(semUso);

  var t = lerTodas(ss);
  if (!t.categorias.linhas.length) {
    acrescentarLinhas(t.categorias, CATEGORIAS_INICIAIS.map(function (c) { return { nome: c[0], tipo: c[1], ativa: 'sim' }; }));
  }
  completarConfiguracoes(t.configuracoes);
  t.configuracoes.sh.getRange(2, 3, Math.max(1, t.configuracoes.sh.getMaxRows() - 1), 1).setWrap(true);
  atualizarListas(ss);
  destacarProblemas(ss, null, true);
  instalarGatilhos(ss);
  PropertiesService.getScriptProperties().setProperty('GATILHOS', GATILHOS_VERSAO);
  PropertiesService.getScriptProperties().setProperty('CADASTROS', CADASTROS_VERSAO);
  if (!ss.getSheetByName(ABA_REGISTRO)) criarAbaRegistro(ss);
  marcarMudanca();
  ss.toast('Planilha pronta. Falta definir a chave do casal, no mesmo menu.', 'App financeiro', 8);
}

// Listas suspensas que dependem do que está cadastrado.
function atualizarListas(ss) {
  var t = { contas: lerAba(ss, 'contas'), cartoes: lerAba(ss, 'cartoes'), categorias: lerAba(ss, 'categorias') };
  var contas = t.contas.linhas.filter(function (c) { return c.nome; }).map(function (c) { return c.nome; });
  var cartoes = t.cartoes.linhas.filter(function (c) { return c.nome; }).map(function (c) { return c.nome; });
  var cats = t.categorias.linhas.filter(function (c) { return c.nome; }).map(function (c) { return c.nome; });
  // Orçamento só existe em categoria de despesa.
  var catsDespesa = t.categorias.linhas.filter(function (c) { return c.nome && c.tipo === 'despesa'; }).map(function (c) { return c.nome; });
  var todas = contas.concat(cartoes);
  function aplicar(nome, campo, lista) {
    if (!lista.length) return;
    var sh = ss.getSheetByName(DEF[nome].aba);
    if (!sh) return;
    var mapa = mapearCabecalho(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], DEF[nome]).mapa;
    if (mapa[campo] === undefined) return;
    sh.getRange(2, mapa[campo] + 1, sh.getMaxRows() - 1, 1).setDataValidation(listaFixa(lista));
  }
  aplicar('lancamentos', 'categoria', cats);
  aplicar('lancamentos', 'conta', todas);
  aplicar('lancamentos', 'destino', todas);
  aplicar('recorrencias', 'categoria', cats);
  aplicar('recorrencias', 'conta', todas);
  aplicar('cartoes', 'contaPaga', contas);
  aplicar('orcamentos', 'categoria', catsDespesa);
  aplicar('planejados', 'categoria', catsDespesa);
  aplicar('planejados', 'conta', todas);
  aplicar('planos', 'categoria', catsDespesa);
}

var COR_PROBLEMA = '#fbe3e1';

// Pinta de vermelho claro as linhas que o app deixa fora das contas, com as
// mesmas regras do app, e tira o vermelho das que foram corrigidas. Só pinta
// célula sem cor e só limpa o vermelho que ele mesmo pôs: cor feita à mão fica.
function destacarProblemas(ss, t, sempre) {
  t = t || lerTodas(ss);
  var ctx = Regras.criarContexto(abasParaRegras(t), hojeSP());
  var marcar = {}, algum = false;
  ctx.problemas.forEach(function (p) {
    if (p.linha) { (marcar[p.aba] = marcar[p.aba] || {})[p.linha] = true; algum = true; }
  });
  // Sem problema e sem vermelho da última vez: não precisa olhar as cores.
  var props = PropertiesService.getScriptProperties();
  if (!sempre && !algum && props.getProperty('LINHAS_VERMELHAS') === '0') return;
  var sobrouVermelha = false;
  ['lancamentos', 'recorrencias', 'contas', 'cartoes', 'categorias', 'orcamentos', 'planejados', 'planos'].forEach(function (nome) {
    var sh = t[nome].sh, largura = Math.max(sh.getLastColumn(), 1), total = sh.getMaxRows() - 1;
    if (nome === 'lancamentos') tirarRegraDeCorAntiga(sh);
    if (total < 1) return;
    var quer = marcar[nome] || {};
    var colunaA = sh.getRange(2, 1, total, 1).getBackgrounds();
    for (var i = 0; i < total; i++) {
      var linha = i + 2, vermelha = String(colunaA[i][0]).toLowerCase() === COR_PROBLEMA;
      if (quer[linha]) sobrouVermelha = true;
      if (!!quer[linha] === vermelha) continue;
      var faixa = sh.getRange(linha, 1, 1, largura), cores = faixa.getBackgrounds()[0];
      faixa.setBackgrounds([cores.map(function (c) {
        var cor = String(c).toLowerCase();
        if (quer[linha]) return cor === '#ffffff' ? COR_PROBLEMA : c;
        return cor === COR_PROBLEMA ? '#ffffff' : c;
      })]);
    }
  });
  props.setProperty('LINHAS_VERMELHAS', sobrouVermelha ? '1' : '0');
}

// A primeira versão pintava por formatação condicional, que a planilha em
// português não aceitou. A regra antiga sai na primeira vez que esta roda.
function tirarRegraDeCorAntiga(sh) {
  var regras = sh.getConditionalFormatRules();
  var ficam = regras.filter(function (r) {
    try {
      var c = r.getBooleanCondition();
      if (!c) return true;
      var cor = '';
      try { cor = String(c.getBackground() || '').toLowerCase(); } catch (e) {}
      var formula = String((c.getCriteriaValues() || [])[0] || '');
      return !(cor === COR_PROBLEMA || (formula.indexOf('categorias') >= 0 && formula.indexOf('INDIRE') >= 0));
    } catch (e) {
      return true;
    }
  });
  if (ficam.length !== regras.length) sh.setConditionalFormatRules(ficam);
}

function instalarGatilhos(ss) {
  ScriptApp.getProjectTriggers().forEach(function (g) {
    var f = g.getHandlerFunction();
    if (f === 'aoEditar' || f === 'rotinaDiaria' || f === 'aoMudar' || f === 'rotinaDaManha') ScriptApp.deleteTrigger(g);
  });
  ScriptApp.newTrigger('aoEditar').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('aoMudar').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('rotinaDiaria').timeBased().everyDays(1).atHour(4).inTimezone(FUSO).create();
  ScriptApp.newTrigger('rotinaDaManha').timeBased().everyDays(1).atHour(9).inTimezone(FUSO).create();
}

function definirChave() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Chave do casal', 'Digite a chave que vocês dois vão usar no app. Sugestão: quatro palavras separadas por espaço.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var chave = normalizarChave(r.getResponseText());
  if (chave.length < 12) { ui.alert('A chave ficou curta. Use pelo menos 12 letras, por exemplo quatro palavras.'); return; }
  PropertiesService.getScriptProperties().setProperty('CHAVE_DO_CASAL', chave);
  ui.alert('Chave guardada no script, fora da planilha. Agora é só digitar a mesma chave na primeira abertura do app.');
}

function verProblemas() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getScriptLock(), ctx;
  lock.waitLock(30000);
  try {
    var t = lerTodas(ss);
    ctx = Regras.criarContexto(abasParaRegras(t), hojeSP());
    destacarProblemas(ss, t, true);
  } finally {
    lock.releaseLock();
  }
  var ui = SpreadsheetApp.getUi();
  if (!ctx.problemas.length) { ui.alert('Nenhum problema na planilha.'); return; }
  var texto = ctx.problemas.slice(0, 25).map(function (p) {
    return 'Aba ' + DEF[p.aba].aba + ', linha ' + p.linha + (p.nome ? ' (' + p.nome + ')' : '') + ': ' + p.motivos.join('; ');
  }).join('\n');
  if (ctx.problemas.length > 25) texto += '\n\nE mais ' + (ctx.problemas.length - 25) + '. A lista completa está no app, em Mais.';
  ui.alert('Linhas com problema, fora das contas até serem corrigidas', texto, ui.ButtonSet.OK);
}

function apagarDadosDeTeste() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.alert('Apagar dados de teste', 'Isso apaga todos os lançamentos, recorrências, orçamentos, planos, contas e cartões e zera as configurações. As categorias ficam. Use só antes do ponto de partida. Continuar?', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ['lancamentos', 'recorrencias', 'orcamentos', 'planejados', 'planos', 'contas', 'cartoes', 'conferencia'].forEach(function (n) {
      var sh = ss.getSheetByName(DEF[n].aba);
      if (!sh) return;
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    });
    var t = lerAba(ss, 'configuracoes'), mud = [];
    t.linhas.forEach(function (l) {
      // A mensagem de boas-vindas não é dado de teste: fica.
      Regras.CONFIGS.forEach(function (c) { if (!c.soNaPlanilha && Regras.mesmoRotulo(l.chave, c.rotulo)) mud.push({ linha: l._linha, campo: 'valor', valor: c.padrao }); });
    });
    escreverCampos(t, mud);
    PropertiesService.getScriptProperties().deleteProperty('ULTIMA_ROTINA');
    guardarGrande(PropertiesService.getScriptProperties(), 'AVISOS_FILA', null);
    destacarProblemas(ss);
    marcarMudanca();
  } finally {
    lock.releaseLock();
  }
  ui.alert('Dados de teste apagados. Nos celulares, puxe a tela para atualizar.');
}
