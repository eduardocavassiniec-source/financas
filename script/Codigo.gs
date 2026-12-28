/**
 * @OnlyCurrentDoc
 *
 * Código do script da planilha do app financeiro do casal.
 * Cole este arquivo inteiro no editor do Apps Script (Extensões > Apps Script),
 * no lugar do que estiver lá, e salve.
 *
 * Ele é montado a partir de js/regras.js e dos arquivos da pasta script, no
 * repositório. Para mudar alguma coisa, mude lá e monte de novo.
 */

/*
  Regras do app financeiro do casal.

  O mesmo arquivo roda em três lugares: no app (navegador), no script da
  planilha (Apps Script) e nos testes. Tudo aqui é cálculo puro: recebe as
  linhas da planilha e devolve números. Nada é gravado daqui.

  Dinheiro é tratado em centavos (números inteiros) para a soma não errar.
  Datas são textos no formato aaaa-mm-dd e meses no formato aaaa-mm.
*/
var Regras = (function () {
  'use strict';

  var PESSOAS = ['Eduardo', 'Geovana'];
  var CASAL = 'Casal';
  var DONOS_ORCAMENTO = ['Casal', 'Eduardo', 'Geovana'];
  // O orçamento avisa quando o gasto chega a 80% do limite.
  var AVISO_ORCAMENTO = 80;
  // Categorias que se repetem todo mês sem data nem valor certo: o app prevê o gasto
  // delas pela média dos meses completos, até este número de meses.
  var PELA_MEDIA = ['Mercado'], MESES_DA_MEDIA = 12;
  // Até onde a linha do tempo pode ir, contando do mês atual.
  var MESES_A_FRENTE = 60;
  var TIPOS = ['despesa', 'receita', 'transferência', 'acerto', 'pagamento de fatura', 'ajuste'];
  // Reserva guarda o que sai da conta para economias. Ela fica fora dos saldos e
  // da previsão: dela, o app só mostra a transferência que saiu da conta.
  var TIPOS_CONTA = ['conta corrente', 'VR', 'Reserva'];
  var SITUACOES = ['efetivado', 'previsto'];
  var ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  // Linhas da aba configurações: o rótulo fica na planilha, o campo é o nome usado no código.
  var CONFIGS = [
    { campo: 'divisaoPadrao', rotulo: 'divisão padrão (% do Eduardo)', padrao: 50,
      explicacao: 'Quanto do valor é do Eduardo quando um gasto é dos dois. 50 quer dizer metade para cada.' },
    { campo: 'ponto', rotulo: 'data do ponto de partida', padrao: '',
      explicacao: 'Dia em que vocês trocaram o Balance pelo app. O que aconteceu antes já está nos saldos e na dívida de partida.' },
    { campo: 'dividaInicial', rotulo: 'dívida no ponto de partida', padrao: 0,
      explicacao: 'Quanto um devia ao outro nesse dia. Positivo quando a Geovana deve ao Eduardo, negativo quando o Eduardo deve à Geovana.' },
    { campo: 'guardaE', rotulo: 'quanto o Eduardo guarda (% das receitas)', padrao: 20,
      explicacao: 'Parte das receitas dele no mês, sem o VR, que vai para a reserva. A previsão do saldo já tira esse valor. 0 desliga.' },
    { campo: 'guardaG', rotulo: 'quanto a Geovana guarda (% das receitas)', padrao: 20,
      explicacao: 'Parte das receitas dela no mês, sem o VR, que vai para a reserva. A previsão do saldo já tira esse valor. 0 desliga.' },
    { campo: 'boasVindasGeovana', rotulo: 'mensagem de boas-vindas para a Geovana', padrao: '', soNaPlanilha: true,
      explicacao: 'Frase que aparece para a Geovana na primeira vez que ela abre o app. Pode apagar depois.' }
  ];

  // O rótulo é comparado sem diferença de maiúsculas e espaços nas pontas.
  function mesmoRotulo(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

  function configDasLinhas(linhas) {
    var cfg = {};
    CONFIGS.forEach(function (c) { cfg[c.campo] = c.padrao; });
    (linhas || []).forEach(function (l) {
      CONFIGS.forEach(function (c) {
        if (mesmoRotulo(c.rotulo, l.chave) && l.valor !== '' && l.valor !== null && l.valor !== undefined) cfg[c.campo] = l.valor;
      });
    });
    return cfg;
  }

  /* ------------------------------------------------------------ números */

  function ehNumero(v) { return typeof v === 'number' && isFinite(v); }

  // Lê número vindo da planilha ou de um campo: aceita 1234.5, "1.234,50" e "1234,5".
  function num(v, padrao) {
    if (ehNumero(v)) return v;
    if (typeof v === 'string') {
      var s = v.trim().replace(/^R\$\s*/, '');
      if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(s) || /^-?\d+(,\d+)?$/.test(s)) {
        return parseFloat(s.replace(/\./g, '').replace(',', '.'));
      }
      if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    }
    return padrao;
  }

  function cent(v) {
    var n = num(v, 0);
    return Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7));
  }

  function real(c) { return Math.round(c) / 100; }

  /* -------------------------------------------------------------- datas */

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function ehData(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var m = +s.slice(5, 7), d = +s.slice(8, 10);
    return m >= 1 && m <= 12 && d >= 1 && d <= diasNoMes(+s.slice(0, 4), m);
  }

  function ehMes(s) { return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s); }

  function diasNoMes(a, m) { return new Date(Date.UTC(a, m, 0)).getUTCDate(); }

  function montarData(a, m, d) { return a + '-' + pad(m) + '-' + pad(d); }

  function mesDe(data) { return String(data).slice(0, 7); }

  function somaMesesAoMes(mes, n) {
    var t = (+mes.slice(0, 4)) * 12 + (+mes.slice(5, 7) - 1) + n;
    var a = Math.floor(t / 12), m = t - a * 12 + 1;
    return a + '-' + pad(m);
  }

  // Dia do mês, puxado para o último dia quando o mês não tem aquele dia.
  function dataNoMes(mes, dia) {
    var a = +mes.slice(0, 4), m = +mes.slice(5, 7);
    return montarData(a, m, Math.min(dia, diasNoMes(a, m)));
  }

  function ultimoDiaDoMes(mes) { return dataNoMes(mes, 31); }

  // Soma meses mantendo o dia original (31/01 mais um mês vira 28/02).
  function somaMeses(data, n) { return dataNoMes(somaMesesAoMes(mesDe(data), n), +data.slice(8, 10)); }

  function paraUTC(data) { return Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10)); }

  function somaDias(data, n) {
    var d = new Date(paraUTC(data) + n * 86400000);
    return montarData(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }

  function difDias(de, ate) { return Math.round((paraUTC(ate) - paraUTC(de)) / 86400000); }

  function maior(a, b) { return a > b ? a : b; }
  function menor(a, b) { return a < b ? a : b; }

  function nomeDoMes(mes) { return MESES[+mes.slice(5, 7) - 1] + ' de ' + mes.slice(0, 4); }
  function mesCurto(mes) { return MESES_CURTOS[+mes.slice(5, 7) - 1] + '/' + mes.slice(0, 4); }

  /* ------------------------------------------------------------- códigos */

  function aleatorio() {
    if (typeof crypto !== 'undefined' && crypto && crypto.getRandomValues) {
      var a = new Uint32Array(1);
      crypto.getRandomValues(a);
      return a[0] / 4294967296;
    }
    return Math.random();
  }

  // Letra do tipo (L lançamento, C compra, R recorrência) e oito caracteres sorteados.
  function novoCodigo(prefixo) {
    var s = prefixo;
    for (var i = 0; i < 8; i++) s += ALFABETO.charAt(Math.floor(aleatorio() * ALFABETO.length));
    return s;
  }

  // Impressão digital de uma linha, usada para perceber qualquer mudança.
  function fnv1a(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function impressao(valores) {
    var h = fnv1a(JSON.stringify(valores)).toString(16);
    while (h.length < 8) h = '0' + h;
    return h;
  }

  var GRUPOS_LANCAMENTOS = 256;

  function grupoDaChave(aba, chave) {
    return aba === 'lancamentos' ? fnv1a(String(chave)) % GRUPOS_LANCAMENTOS : 0;
  }

  function somaDoGrupo(impressoes) {
    var s = 0;
    for (var i = 0; i < impressoes.length; i++) s = (s + parseInt(impressoes[i], 16)) % 4294967296;
    return s.toString(16) + '.' + impressoes.length;
  }

  /* ------------------------------------------------------------- cartões */

  // A fatura de um mês vence nesse mês. Ela fecha no mesmo mês quando o dia de
  // fechamento é menor que o de vencimento, e no mês anterior quando é maior.
  function fechamentoDaFatura(cartao, mes) {
    var f = +cartao.fechamento, v = +cartao.vencimento;
    return dataNoMes(f < v ? mes : somaMesesAoMes(mes, -1), f);
  }

  function vencimentoDaFatura(cartao, mes) { return dataNoMes(mes, +cartao.vencimento); }

  // A fatura de uma compra é a primeira que fecha depois da data dela.
  // Compra no próprio dia do fechamento vai para a fatura seguinte.
  function faturaDaData(cartao, data) {
    var mes = somaMesesAoMes(mesDe(data), -1);
    for (var i = 0; i < 8; i++) {
      if (fechamentoDaFatura(cartao, mes) > data) return mes;
      mes = somaMesesAoMes(mes, 1);
    }
    return mes;
  }

  /* ------------------------------------------------------------- divisão */

  // Parte do Eduardo como fração do valor, pela regra de "de quem".
  function fracaoPadrao(deQuem, pctPadrao) {
    if (deQuem === 'Eduardo') return 1;
    if (deQuem === 'Geovana') return 0;
    return num(pctPadrao, 50) / 100;
  }

  // Divide centavos entre os dois. O centavo que sobra fica com quem pagou.
  function dividir(valorCent, fracE, pagador) {
    var s = valorCent < 0 ? -1 : 1, a = Math.abs(valorCent);
    var f = Math.max(0, Math.min(1, fracE));
    var e = Math.floor(a * f + 1e-6), g = Math.floor(a * (1 - f) + 1e-6);
    var resto = a - e - g;
    if (pagador === 'Geovana') g += resto; else e += resto;
    return { e: s * e, g: s * g };
  }

  function partesPadrao(valor, deQuem, pctPadrao, pagador) {
    var p = dividir(cent(valor), fracaoPadrao(deQuem, pctPadrao), pagador);
    return { parteE: real(p.e), parteG: real(p.g) };
  }

  // Valor mudou: as partes seguem a mesma proporção de antes.
  function partesProporcionais(valor, parteEAntes, parteGAntes, deQuem, pctPadrao, pagador) {
    var e = cent(parteEAntes), g = cent(parteGAntes);
    var frac = (e + g) !== 0 ? e / (e + g) : fracaoPadrao(deQuem, pctPadrao);
    var p = dividir(cent(valor), frac, pagador);
    return { parteE: real(p.e), parteG: real(p.g) };
  }

  /* ------------------------------------------------------------ parcelas */

  // Uma linha por parcela: a data é a da compra mais um mês por parcela, e cada
  // parcela cai na fatura seguinte à da anterior. O centavo que sobra da divisão
  // do valor vai para a primeira parcela. "fatura1" vale quando o banco começou a
  // cobrar numa fatura diferente da que a data da compra indica.
  function gerarParcelas(o) {
    var n = Math.max(1, Math.floor(o.n || 1));
    var total = cent(o.valor);
    var base = total >= 0 ? Math.floor(total / n) : -Math.floor(-total / n);
    var resto = total - base * n;
    var fat1 = o.cartao ? (ehMes(o.fatura1) ? o.fatura1 : faturaDaData(o.cartao, o.data)) : '';
    var res = [];
    for (var k = 0; k < n; k++) {
      var v = base + (k === 0 ? resto : 0);
      var p = dividir(v, o.fracE, o.pagador);
      res.push({
        data: somaMeses(o.data, k),
        fatura: fat1 ? somaMesesAoMes(fat1, k) : '',
        valor: real(v),
        parteE: real(p.e),
        parteG: real(p.g),
        parcela: n > 1 ? (k + 1) + '/' + n : ''
      });
    }
    return res;
  }

  /* -------------------------------------------------------- recorrências */

  // Datas em que a recorrência acontece entre "de" e "ate", inclusive.
  function ocorrencias(rec, de, ate) {
    if (!ehData(rec.inicio)) return [];
    var dia = +rec.inicio.slice(8, 10);
    var fim = ehData(rec.fim) ? rec.fim : '9999-12-31';
    var limite = menor(ate, fim);
    var inicio = maior(rec.inicio, de);
    var res = [], d, mes;
    if (inicio > limite) return res;
    if (rec.frequencia === 'anual') {
      var mm = rec.inicio.slice(5, 7);
      for (var a = +inicio.slice(0, 4) - 1; a <= +limite.slice(0, 4); a++) {
        d = dataNoMes(a + '-' + mm, dia);
        if (d >= inicio && d <= limite) res.push(d);
      }
      return res;
    }
    mes = somaMesesAoMes(mesDe(inicio), -1);
    for (var i = 0; i < 2400; i++) {
      d = dataNoMes(mes, dia);
      if (d > limite) break;
      if (d >= inicio) res.push(d);
      mes = somaMesesAoMes(mes, 1);
    }
    return res;
  }

  // Período de uma ocorrência: o mês, na mensal, e o ano, na anual.
  function periodo(rec, data) { return rec.frequencia === 'anual' ? data.slice(0, 4) : mesDe(data); }

  // A regra e as anteriores que ela substituiu, para a média não recomeçar.
  function cadeia(rec, porCodigo) {
    var codigos = [rec.codigo], r = rec;
    for (var i = 0; i < 50 && r && r.anterior; i++) {
      if (codigos.indexOf(r.anterior) >= 0) break;
      codigos.push(r.anterior);
      r = porCodigo[r.anterior];
    }
    return codigos;
  }

  /* ----------------------------------------------------------- validação */

  function vazio(v) { return v === undefined || v === null || v === ''; }

  function problemasDoLancamento(l, ctx) {
    var p = [];
    if (!ehData(l.data)) p.push('data vazia ou inválida');
    if (TIPOS.indexOf(l.tipo) < 0) p.push('tipo vazio ou desconhecido');
    if (!ehNumero(l.valor)) p.push('valor que não é número');
    var conta = buscarContaOuCartao(ctx, l.conta);
    if (vazio(l.conta)) p.push('sem conta ou cartão');
    else if (!conta) p.push('conta ou cartão "' + l.conta + '" que não existe');
    var dm = l.tipo === 'despesa' || l.tipo === 'receita';
    if (dm) {
      var cat = ctx.categorias[l.categoria];
      if (vazio(l.categoria)) p.push('sem categoria');
      else if (!cat) p.push('categoria "' + l.categoria + '" que não existe');
      else if (cat.tipo !== l.tipo) p.push('categoria de ' + cat.tipo + ' num lançamento de ' + l.tipo);
      if (l.deQuem !== CASAL && PESSOAS.indexOf(l.deQuem) < 0) p.push('"de quem" vazio ou desconhecido');
      if (!ehNumero(l.parteE) || !ehNumero(l.parteG)) p.push('partes vazias ou que não são número');
      else if (ehNumero(l.valor) && cent(l.parteE) + cent(l.parteG) !== cent(l.valor)) p.push('soma das partes diferente do valor');
      else if (l.deQuem === 'Eduardo' && cent(l.parteG) !== 0) p.push('é do Eduardo, mas a Geovana tem parte');
      else if (l.deQuem === 'Geovana' && cent(l.parteE) !== 0) p.push('é da Geovana, mas o Eduardo tem parte');
      if (l.tipo === 'receita' && conta && conta.ehCartao) p.push('receita num cartão');
    }
    if (l.tipo === 'transferência' || l.tipo === 'acerto' || l.tipo === 'pagamento de fatura') {
      var dest = buscarContaOuCartao(ctx, l.destino);
      if (vazio(l.destino)) p.push('sem destino');
      else if (!dest) p.push('destino "' + l.destino + '" que não existe');
      if (conta && conta.ehCartao) p.push(l.tipo + ' saindo de um cartão');
      if (conta && dest) {
        if (l.tipo === 'pagamento de fatura') {
          if (!dest.ehCartao) p.push('o destino do pagamento não é um cartão');
          else if (conta.dono !== dest.dono) p.push('conta de uma pessoa pagando o cartão da outra (use um acerto antes)');
          if (!ehMes(l.fatura)) p.push('sem o mês da fatura paga');
        } else {
          if (dest.ehCartao) p.push(l.tipo + ' para um cartão');
          else if (l.tipo === 'transferência' && conta.dono !== dest.dono) p.push('transferência entre os dois (use acerto)');
          else if (l.tipo === 'acerto' && conta.dono === dest.dono) p.push('acerto entre contas da mesma pessoa (use transferência)');
        }
      }
    }
    if (conta && conta.ehCartao) {
      if (!ehMes(l.fatura)) p.push('sem o mês da fatura');
      if (l.situacao === 'previsto') p.push('previsto num cartão');
    }
    if (SITUACOES.indexOf(l.situacao) < 0) p.push('situação vazia ou desconhecida');
    if (!vazio(l.parcela) && !/^\d+\/\d+$/.test(String(l.parcela))) p.push('parcela fora do formato 3/10');
    return p;
  }

  function problemasDaRecorrencia(r, ctx) {
    var p = [];
    if (vazio(r.nome)) p.push('sem nome');
    if (r.tipo !== 'despesa' && r.tipo !== 'receita') p.push('tipo diferente de despesa ou receita');
    var cat = ctx.categorias[r.categoria];
    if (vazio(r.categoria)) p.push('sem categoria');
    else if (!cat) p.push('categoria "' + r.categoria + '" que não existe');
    else if (cat.tipo !== r.tipo) p.push('categoria de ' + cat.tipo + ' numa recorrência de ' + r.tipo);
    var conta = buscarContaOuCartao(ctx, r.conta);
    if (vazio(r.conta)) p.push('sem conta ou cartão');
    else if (!conta) p.push('conta ou cartão "' + r.conta + '" que não existe');
    else if (conta.ehCartao && r.tipo === 'receita') p.push('receita num cartão');
    if (r.deQuem !== CASAL && PESSOAS.indexOf(r.deQuem) < 0) p.push('"de quem" vazio ou desconhecido');
    if (r.deQuem === CASAL && !vazio(r.pctE) && (!ehNumero(r.pctE) || r.pctE < 0 || r.pctE > 100)) p.push('% Eduardo fora de 0 a 100');
    if (r.frequencia !== 'mensal' && r.frequencia !== 'anual') p.push('frequência diferente de mensal ou anual');
    if (!ehData(r.inicio)) p.push('início vazio ou inválido');
    if (!vazio(r.fim) && !ehData(r.fim)) p.push('fim inválido');
    if (!ehNumero(r.valor)) p.push('valor que não é número');
    if (r.valorE !== 'fixo' && r.valorE !== 'estimado') p.push('"valor é" diferente de fixo ou estimado');
    if (!vazio(r.lancadaAte) && !ehData(r.lancadaAte)) p.push('"lançada até" inválida');
    return p;
  }

  function problemasDaConta(c) {
    var p = [];
    if (vazio(c.nome)) p.push('sem nome');
    if (TIPOS_CONTA.indexOf(c.tipo) < 0) p.push('tipo diferente de conta corrente, VR ou Reserva');
    if (PESSOAS.indexOf(c.dono) < 0) p.push('dono vazio ou desconhecido');
    if (!ehNumero(c.saldoInicial)) p.push('saldo inicial que não é número');
    if (!ehData(c.dataSaldo)) p.push('data do saldo inicial vazia ou inválida');
    return p;
  }

  function problemasDoCartao(c, ctx) {
    var p = [];
    if (vazio(c.nome)) p.push('sem nome');
    if (PESSOAS.indexOf(c.dono) < 0) p.push('dono vazio ou desconhecido');
    if (!ehNumero(c.limite)) p.push('limite que não é número');
    if (!ehNumero(c.fechamento) || c.fechamento < 1 || c.fechamento > 31 || c.fechamento % 1) p.push('dia de fechamento fora de 1 a 31');
    if (!ehNumero(c.vencimento) || c.vencimento < 1 || c.vencimento > 31 || c.vencimento % 1) p.push('dia de vencimento fora de 1 a 31');
    if (!vazio(c.contaPaga) && ctx && !ctx.contas[c.contaPaga]) p.push('conta que paga "' + c.contaPaga + '" que não existe');
    return p;
  }

  function problemasDaCategoria(c) {
    var p = [];
    if (vazio(c.nome)) p.push('sem nome');
    if (c.tipo !== 'despesa' && c.tipo !== 'receita') p.push('tipo diferente de despesa ou receita');
    return p;
  }

  // Orçamento: uma linha por categoria e dono, com o limite do mês e os meses
  // em que ele vale. Mudar o limite fecha a linha antiga e abre outra.
  function problemasDoOrcamento(o, ctx) {
    var p = [];
    var cat = ctx.categorias[o.categoria];
    if (vazio(o.categoria)) p.push('sem categoria');
    else if (!cat) p.push('categoria "' + o.categoria + '" que não existe');
    else if (cat.tipo !== 'despesa') p.push('orçamento numa categoria de receita');
    if (DONOS_ORCAMENTO.indexOf(o.dono) < 0) p.push('dono vazio ou desconhecido (use Casal, Eduardo ou Geovana)');
    if (!ehNumero(o.limite) || cent(o.limite) <= 0) p.push('limite que não é um número maior que zero');
    if (!ehMes(o.desde)) p.push('"desde" vazio ou inválido');
    if (!vazio(o.ate) && !ehMes(o.ate)) p.push('"até" inválido');
    else if (ehMes(o.desde) && ehMes(o.ate) && o.ate < o.desde) p.push('"até" antes de "desde"');
    return p;
  }

  function rotuloDoDono(dono) { return dono === CASAL ? 'dos dois' : dono === 'Eduardo' ? 'do Eduardo' : dono === 'Geovana' ? 'da Geovana' : ''; }

  // Gasto planejado: os campos de um lançamento, mais ligado e o código do
  // lançamento que nasceu dele quando foi confirmado.
  function problemasDoPlanejado(p, ctx) {
    var r = [];
    if (vazio(p.nome)) r.push('sem nome');
    var cat = ctx.categorias[p.categoria];
    if (vazio(p.categoria)) r.push('sem categoria');
    else if (!cat) r.push('categoria "' + p.categoria + '" que não existe');
    else if (cat.tipo !== 'despesa') r.push('categoria de receita num gasto planejado');
    if (!ehNumero(p.valor) || cent(p.valor) <= 0) r.push('valor que não é um número maior que zero');
    if (!ehData(p.data)) r.push('data vazia ou inválida');
    var conta = buscarContaOuCartao(ctx, p.conta);
    if (vazio(p.conta)) r.push('sem conta ou cartão');
    else if (!conta) r.push('conta ou cartão "' + p.conta + '" que não existe');
    var n = vazio(p.parcelas) ? 1 : p.parcelas;
    if (!ehNumero(n) || n < 1 || n > 48 || n % 1) r.push('parcelas fora de 1 a 48');
    else if (n > 1 && conta && !conta.ehCartao) r.push('parcelas numa conta (só o cartão parcela)');
    if (p.deQuem !== CASAL && PESSOAS.indexOf(p.deQuem) < 0) r.push('"de quem" vazio ou desconhecido');
    if (p.deQuem === CASAL && !vazio(p.pctE) && (!ehNumero(p.pctE) || p.pctE < 0 || p.pctE > 100)) r.push('% Eduardo fora de 0 a 100');
    if (!vazio(p.ligado) && p.ligado !== 'sim' && p.ligado !== 'não') r.push('"ligado" diferente de sim ou não');
    return r;
  }

  /* ------------------------------------------------------------ contexto */

  function buscarContaOuCartao(ctx, nome) {
    if (vazio(nome)) return null;
    return ctx.contas[nome] || ctx.cartoes[nome] || null;
  }

  function texto(v) { return vazio(v) ? '' : String(v).trim(); }

  function adicionar(mapa, chave, item) { (mapa[chave] = mapa[chave] || []).push(item); }

  // Porcentagem que cada um guarda, de 0 a 100. Valor estranho na planilha vale zero.
  function pctDeGuardar(v) {
    var n = num(v, 0);
    return n >= 0 && n <= 100 ? n : 0;
  }

  // Monta tudo o que as contas precisam a partir das abas da planilha.
  function criarContexto(abas, hoje) {
    var ctx = {
      hoje: hoje, problemas: [], contas: {}, cartoes: {}, categorias: {},
      listaContas: [], listaCartoes: [], listaCategorias: [],
      recs: [], recsPorCodigo: {}, todasRecs: [],
      todas: [], linhas: [], comProblema: [],
      porRecTodas: {}, porRecValidas: {}, porConta: {}, porCartaoFatura: {}, pagamentos: {},
      _estimado: {}
    };
    var cfg = abas.config || {};
    ctx.config = {
      divisaoPadrao: num(cfg.divisaoPadrao, 50),
      ponto: ehData(cfg.ponto) ? cfg.ponto : '',
      dividaInicial: num(cfg.dividaInicial, 0),
      guarda: { Eduardo: pctDeGuardar(cfg.guardaE), Geovana: pctDeGuardar(cfg.guardaG) },
      boasVindasGeovana: cfg.boasVindasGeovana === undefined || cfg.boasVindasGeovana === null ? '' : String(cfg.boasVindasGeovana)
    };

    (abas.categorias || []).forEach(function (c) {
      var nome = texto(c.nome), p = problemasDaCategoria(c);
      if (p.length) ctx.problemas.push({ aba: 'categorias', chave: nome, linha: c._linha, motivos: p });
      if (!nome || ctx.categorias[nome]) return;
      var cat = { nome: nome, tipo: c.tipo === 'receita' ? 'receita' : 'despesa', ativa: c.ativa !== 'não' };
      ctx.categorias[nome] = cat;
      ctx.listaCategorias.push(cat);
    });

    (abas.contas || []).forEach(function (c) {
      var nome = texto(c.nome), p = problemasDaConta(c);
      if (p.length) ctx.problemas.push({ aba: 'contas', chave: nome, linha: c._linha, motivos: p });
      if (!nome || ctx.contas[nome]) return;
      var conta = {
        nome: nome, tipo: TIPOS_CONTA.indexOf(c.tipo) >= 0 ? c.tipo : 'conta corrente', ehVR: c.tipo === 'VR', ehReserva: c.tipo === 'Reserva', ehCartao: false,
        dono: PESSOAS.indexOf(c.dono) >= 0 ? c.dono : 'Eduardo',
        saldoInicial: cent(num(c.saldoInicial, 0)),
        dataSaldo: ehData(c.dataSaldo) ? c.dataSaldo : (ctx.config.ponto || '0000-01-01'),
        ativa: c.ativa !== 'não'
      };
      ctx.contas[nome] = conta;
      ctx.listaContas.push(conta);
    });

    (abas.cartoes || []).forEach(function (c) {
      var nome = texto(c.nome), p = problemasDoCartao(c, ctx);
      if (nome && ctx.contas[nome]) p.push('mesmo nome de uma conta');
      if (p.length) ctx.problemas.push({ aba: 'cartoes', chave: nome, linha: c._linha, motivos: p });
      if (!nome || ctx.cartoes[nome] || ctx.contas[nome]) return;
      var cartao = {
        nome: nome, ehCartao: true, ehVR: false,
        dono: PESSOAS.indexOf(c.dono) >= 0 ? c.dono : 'Eduardo',
        limite: cent(num(c.limite, 0)),
        fechamento: Math.min(31, Math.max(1, Math.floor(num(c.fechamento, 1)))),
        vencimento: Math.min(31, Math.max(1, Math.floor(num(c.vencimento, 10)))),
        contaPaga: texto(c.contaPaga),
        ativo: c.ativo !== 'não'
      };
      ctx.cartoes[nome] = cartao;
      ctx.listaCartoes.push(cartao);
    });

    (abas.recorrencias || []).forEach(function (r) {
      var rec = {
        codigo: texto(r.codigo), nome: texto(r.nome), tipo: r.tipo, categoria: texto(r.categoria),
        conta: texto(r.conta), deQuem: r.deQuem, pctE: r.pctE, frequencia: r.frequencia,
        inicio: r.inicio, fim: r.fim, valor: r.valor, valorE: r.valorE, anterior: texto(r.anterior),
        lancadaAte: r.lancadaAte, automatica: texto(r.automatica), obs: texto(r.obs), _linha: r._linha, _bruta: r
      };
      ctx.todasRecs.push(rec);
      if (rec.codigo) ctx.recsPorCodigo[rec.codigo] = rec;
      var p = problemasDaRecorrencia(rec, ctx);
      if (!rec.codigo) p.push('sem código');
      if (p.length) {
        rec.motivos = p;
        ctx.problemas.push({ aba: 'recorrencias', chave: rec.codigo, linha: r._linha, motivos: p, nome: rec.nome });
        return;
      }
      rec._conta = buscarContaOuCartao(ctx, rec.conta);
      rec._ehCartao = !!rec._conta.ehCartao;
      // Na conta, a recorrência marcada "entra sozinha" vira linha na data, como no
      // cartão. Só vale com valor fixo: valor estimado precisa de alguém conferir.
      rec._auto = !rec._ehCartao && rec.automatica === 'sim' && rec.valorE !== 'estimado';
      rec._dono = rec._conta.dono;
      rec._fracE = rec.deQuem === CASAL ? (vazio(rec.pctE) ? ctx.config.divisaoPadrao : rec.pctE) / 100 : fracaoPadrao(rec.deQuem);
      ctx.recs.push(rec);
    });

    (abas.lancamentos || []).forEach(function (b) {
      var l = {
        codigo: texto(b.codigo), data: b.data, tipo: b.tipo, nome: texto(b.nome), categoria: texto(b.categoria),
        valor: b.valor, conta: texto(b.conta), destino: texto(b.destino), fatura: b.fatura, deQuem: b.deQuem,
        parteE: b.parteE, parteG: b.parteG, situacao: b.situacao, parcela: texto(b.parcela), compra: texto(b.compra),
        recorrencia: texto(b.recorrencia), obs: texto(b.obs), criadoPor: b.criadoPor, criadoEm: b.criadoEm,
        alteradoPor: b.alteradoPor, alteradoEm: b.alteradoEm, _linha: b._linha, _bruta: b
      };
      ctx.todas.push(l);
      if (l.recorrencia && ehData(l.data)) adicionar(ctx.porRecTodas, l.recorrencia, l);
      var p = problemasDoLancamento(l, ctx);
      if (!l.codigo) p.push('sem código');
      if (p.length) {
        l.motivos = p;
        ctx.comProblema.push(l);
        ctx.problemas.push({ aba: 'lancamentos', chave: l.codigo, linha: b._linha, motivos: p, nome: l.nome, data: l.data });
        return;
      }
      prepararItem(ctx, l);
      ctx.linhas.push(l);
      if (l.recorrencia) adicionar(ctx.porRecValidas, l.recorrencia, l);
      adicionar(ctx.porConta, l.conta, l);
      if (l.destino && l.destino !== l.conta) adicionar(ctx.porConta, l.destino, l);
      if (l._ehCartao && (l.tipo === 'despesa' || l.tipo === 'ajuste') && !(ctx.config.ponto && l.data < ctx.config.ponto)) {
        ctx.porCartaoFatura[l.conta] = ctx.porCartaoFatura[l.conta] || {};
        adicionar(ctx.porCartaoFatura[l.conta], l.fatura, l);
      }
      if (l.tipo === 'pagamento de fatura' && !(ctx.config.ponto && l.data < ctx.config.ponto)) {
        ctx.pagamentos[l.destino] = ctx.pagamentos[l.destino] || {};
        adicionar(ctx.pagamentos[l.destino], l.fatura, l);
      }
    });

    lerOrcamentos(ctx, abas.orcamentos || []);
    lerPlanejados(ctx, abas.planejados || []);
    return ctx;
  }

  // Orçamentos válidos vão para a conta. Dois do mesmo dono e da mesma categoria
  // valendo no mesmo mês: fica o que começou antes, e o outro vai para os problemas.
  function lerOrcamentos(ctx, linhas) {
    ctx.orcamentos = []; ctx.todosOrcamentos = [];
    var validos = [];
    linhas.forEach(function (b) {
      var o = {
        codigo: texto(b.codigo), categoria: texto(b.categoria), dono: texto(b.dono), limite: b.limite,
        desde: texto(b.desde), ate: texto(b.ate), _linha: b._linha, _bruta: b
      };
      ctx.todosOrcamentos.push(o);
      var p = problemasDoOrcamento(o, ctx);
      if (!o.codigo) p.push('sem código');
      if (p.length) { marcarOrcamento(ctx, o, p); return; }
      o._limite = cent(o.limite);
      o._ate = ehMes(o.ate) ? o.ate : '9999-12';
      validos.push(o);
    });
    validos.sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : (a._linha || 0) - (b._linha || 0); });
    validos.forEach(function (o) {
      var outro = null;
      ctx.orcamentos.forEach(function (x) {
        if (!outro && x.categoria === o.categoria && x.dono === o.dono && x.desde <= o._ate && o.desde <= x._ate) outro = x;
      });
      if (outro) {
        marcarOrcamento(ctx, o, ['já vale outro orçamento ' + rotuloDoDono(o.dono) + ' em ' + o.categoria + ' nesses meses, desde ' + mesCurto(outro.desde) + (ehMes(outro.ate) ? ' até ' + mesCurto(outro.ate) : ', sem fim')]);
        return;
      }
      ctx.orcamentos.push(o);
    });
  }

  // Planejados válidos vão para a conta; os com problema, para a lista.
  function lerPlanejados(ctx, linhas) {
    ctx.planejados = []; ctx.todosPlanejados = [];
    // O que foi lançado ao confirmar: o código do lançamento ou o da compra parcelada.
    var feitos = {};
    ctx.todas.forEach(function (l) { if (l.codigo) feitos[l.codigo] = true; if (l.compra) feitos[l.compra] = true; });
    linhas.forEach(function (b) {
      var p = {
        codigo: texto(b.codigo), nome: texto(b.nome), categoria: texto(b.categoria), valor: b.valor, data: b.data,
        conta: texto(b.conta), parcelas: b.parcelas, deQuem: b.deQuem, pctE: b.pctE, obs: texto(b.obs),
        ligado: texto(b.ligado), lancamento: texto(b.lancamento), _linha: b._linha, _bruta: b
      };
      ctx.todosPlanejados.push(p);
      var motivos = problemasDoPlanejado(p, ctx);
      if (!p.codigo) motivos.push('sem código');
      if (motivos.length) {
        p.motivos = motivos;
        ctx.problemas.push({ aba: 'planejados', chave: p.codigo, linha: b._linha, motivos: motivos, nome: p.nome || 'Planejado', data: p.data });
        return;
      }
      p._conta = buscarContaOuCartao(ctx, p.conta);
      p._ehCartao = !!p._conta.ehCartao;
      p._dono = p._conta.dono;
      p._n = vazio(p.parcelas) ? 1 : p.parcelas;
      p._c = cent(p.valor);
      // Nasce desligado: só "sim" liga.
      p._ligado = p.ligado === 'sim';
      // Se o lançamento for apagado, o planejado volta a esperar confirmação.
      p._lancado = !!p.lancamento && !!feitos[p.lancamento];
      p._fracE = p.deQuem === CASAL ? (vazio(p.pctE) ? ctx.config.divisaoPadrao : p.pctE) / 100 : fracaoPadrao(p.deQuem);
      ctx.planejados.push(p);
    });
  }

  function marcarOrcamento(ctx, o, motivos) {
    o.motivos = motivos;
    ctx.problemas.push({ aba: 'orcamentos', chave: o.codigo, linha: o._linha, motivos: motivos, nome: ((o.categoria || 'Orçamento') + ' ' + rotuloDoDono(o.dono)).trim() });
  }

  function prepararItem(ctx, l) {
    l._conta = buscarContaOuCartao(ctx, l.conta);
    l._destino = buscarContaOuCartao(ctx, l.destino);
    l._dono = l._conta ? l._conta.dono : '';
    l._destDono = l._destino ? l._destino.dono : '';
    l._ehCartao = !!(l._conta && l._conta.ehCartao);
    l._ehVR = !!(l._conta && l._conta.ehVR);
    l._c = cent(l.valor);
    var dm = l.tipo === 'despesa' || l.tipo === 'receita';
    l._e = dm ? cent(l.parteE) : 0;
    l._g = dm ? cent(l.parteG) : 0;
    return l;
  }

  /* --------------------------------------------- ocorrências calculadas */

  function linhaEfetivada(l) { return l.situacao === 'efetivado'; }

  // Média simples dos valores confirmados nos últimos 12 meses, contando os da
  // regra anterior. Antes da primeira confirmação vale o valor digitado.
  function valorEstimado(ctx, rec) {
    if (ctx._estimado[rec.codigo] !== undefined) return ctx._estimado[rec.codigo];
    var v = cent(rec.valor);
    if (rec.valorE === 'estimado') {
      var desde = somaMeses(ctx.hoje, -12), soma = 0, n = 0;
      cadeia(rec, ctx.recsPorCodigo).forEach(function (cod) {
        (ctx.porRecValidas[cod] || []).forEach(function (l) {
          if (l.data > desde && l.data <= ctx.hoje && (l._ehCartao || linhaEfetivada(l))) { soma += l._c; n++; }
        });
      });
      if (n) v = Math.round(soma / n);
    }
    ctx._estimado[rec.codigo] = v;
    return v;
  }

  function temLinhaNoPeriodo(ctx, rec, per) {
    var ls = ctx.porRecTodas[rec.codigo] || [];
    for (var i = 0; i < ls.length; i++) if (periodo(rec, ls[i].data) === per) return true;
    return false;
  }

  // Ocorrências das recorrências que ainda não viraram linha, entre "de" e "ate".
  // Antes do ponto de partida nada é calculado: já está nos números de partida.
  function ocorrenciasVirtuais(ctx, de, ate, filtro) {
    var res = [];
    ctx.recs.forEach(function (rec) {
      if (filtro && !filtro(rec)) return;
      var desde = de;
      if (ctx.config.ponto) desde = maior(desde, ctx.config.ponto);
      if ((rec._ehCartao || rec._auto) && ehData(rec.lancadaAte)) desde = maior(desde, somaDias(rec.lancadaAte, 1));
      if (!rec._ehCartao && rec._conta.dataSaldo) desde = maior(desde, rec._conta.dataSaldo);
      ocorrencias(rec, desde, ate).forEach(function (d) {
        if (temLinhaNoPeriodo(ctx, rec, periodo(rec, d))) return;
        var v = valorEstimado(ctx, rec);
        var p = dividir(v, rec._fracE, rec._dono);
        var item = {
          virtual: true, codigo: '~' + rec.codigo + '~' + d, recorrencia: rec.codigo, data: d,
          tipo: rec.tipo, nome: rec.nome, categoria: rec.categoria, valor: real(v), conta: rec.conta,
          destino: '', deQuem: rec.deQuem, parteE: real(p.e), parteG: real(p.g),
          situacao: rec._ehCartao || rec._auto ? 'efetivado' : 'previsto', parcela: '', compra: '', obs: rec.obs,
          fatura: rec._ehCartao ? faturaDaData(rec._conta, d) : '', estimado: rec.valorE === 'estimado', auto: rec._auto, _rec: rec
        };
        res.push(prepararItem(ctx, item));
      });
    });
    return res;
  }

  /* ------------------------------------------------------ gasto planejado */

  // Itens previstos de um planejado: um na conta; no cartão, uma parcela por
  // mês, cada uma na sua fatura, como uma compra parcelada.
  function itensDoPlanejado(ctx, p) {
    if (p._itens) return p._itens;
    var parcelas = gerarParcelas({ data: p.data, valor: real(p._c), n: p._n, cartao: p._ehCartao ? p._conta : null, fracE: p._fracE, pagador: p._dono });
    p._itens = parcelas.map(function (q, k) {
      return prepararItem(ctx, {
        virtual: true, planejado: true, codigo: '~p~' + p.codigo + '~' + (k + 1), data: q.data, tipo: 'despesa',
        nome: p.nome, categoria: p.categoria, valor: q.valor, conta: p.conta, destino: '', deQuem: p.deQuem,
        parteE: q.parteE, parteG: q.parteG, situacao: 'previsto', parcela: q.parcela, compra: '', recorrencia: '',
        obs: p.obs, fatura: q.fatura, _plano: p
      });
    });
    return p._itens;
  }

  // O planejado inteiro, para confirmar: na conta é o próprio item; no cartão,
  // a compra toda, com o valor total e o número de parcelas.
  function itemDoPlanejado(ctx, p) {
    var itens = itensDoPlanejado(ctx, p);
    if (p._n === 1) return itens[0];
    var d = dividir(p._c, p._fracE, p._dono);
    return prepararItem(ctx, {
      virtual: true, planejado: true, inteiro: true, codigo: '~p~' + p.codigo + '~0', data: p.data, tipo: 'despesa',
      nome: p.nome, categoria: p.categoria, valor: real(p._c), conta: p.conta, destino: '', deQuem: p.deQuem,
      parteE: real(d.e), parteG: real(d.g), situacao: 'previsto', parcela: '', compra: '', recorrencia: '',
      obs: p.obs, fatura: itens[0].fatura, parcelas: p._n, _plano: p
    });
  }

  // Planejados que contam: ligados e que ainda não viraram lançamento.
  function planejadosQueContam(ctx, filtro) {
    return ctx.planejados.filter(function (p) { return p._ligado && !p._lancado && (!filtro || filtro(p)); });
  }

  // Parcelas previstas dos planejados ligados entre "de" e "ate".
  function planejadosVirtuais(ctx, de, ate, filtro) {
    var res = [];
    planejadosQueContam(ctx, filtro).forEach(function (p) {
      itensDoPlanejado(ctx, p).forEach(function (it) { if (it.data >= de && it.data <= ate) res.push(it); });
    });
    return res;
  }

  // Efetivado: já aconteceu. Previsto: ainda vai acontecer ou espera confirmação.
  // Planejado só deixa de ser previsto quando vira lançamento de verdade.
  function statusDoItem(item, hoje) {
    if (item.planejado) return 'previsto';
    if (item._ehCartao) return item.data <= hoje ? 'efetivado' : 'previsto';
    if (item.situacao === 'previsto') return 'previsto';
    return item.data <= hoje ? 'efetivado' : 'previsto';
  }

  function itensDoMes(ctx, mes) {
    var ini = mes + '-01', fim = ultimoDiaDoMes(mes);
    var res = ctx.linhas.filter(function (l) { return l.data >= ini && l.data <= fim; });
    return res.concat(ocorrenciasVirtuais(ctx, ini, fim), planejadosVirtuais(ctx, ini, fim));
  }

  /* --------------------------------------------------------- visão do mês */

  // Quanto do item conta para a visão: o valor inteiro no casal, a parte da pessoa no individual.
  function quantoConta(item, visao) {
    if (visao === 'Eduardo') return item._e;
    if (visao === 'Geovana') return item._g;
    return item._c;
  }

  function somador() { return { efetivado: 0, previsto: 0, total: 0 }; }
  function somar(s, status, v) { s[status] += v; s.total += v; }

  function resumoDoMes(ctx, mes, visao) {
    var r = { mes: mes, receitas: somador(), gastos: somador(), gastosVR: somador(), creditosVR: somador(), sobra: somador(), categorias: [] };
    var cats = {};
    itensDoMes(ctx, mes).forEach(function (it) {
      if (it.tipo !== 'despesa' && it.tipo !== 'receita') return;
      var v = quantoConta(it, visao);
      if (!v) return;
      var st = statusDoItem(it, ctx.hoje);
      if (it.tipo === 'despesa') {
        somar(r.gastos, st, v);
        if (it._ehVR) somar(r.gastosVR, st, v);
        var c = cats[it.categoria] = cats[it.categoria] || { nome: it.categoria, efetivado: 0, previsto: 0, total: 0, nomes: {} };
        somar(c, st, v);
        var n = c.nomes[it.nome] = c.nomes[it.nome] || { nome: it.nome, efetivado: 0, previsto: 0, total: 0, itens: [] };
        somar(n, st, v);
        n.itens.push(it);
      } else {
        somar(r.receitas, st, v);
        if (it._ehVR) somar(r.creditosVR, st, v);
      }
    });
    // O que falta para a média entra como previsto, por inteiro, saia do VR ou não.
    PELA_MEDIA.forEach(function (nome) {
      var p = previsaoPelaMedia(ctx, nome, mes, visao);
      if (!p || !p.falta) return;
      var c = cats[nome] = cats[nome] || { nome: nome, efetivado: 0, previsto: 0, total: 0, nomes: {} };
      somar(c, 'previsto', p.falta);
      somar(r.gastos, 'previsto', p.falta);
      somar(r.gastosVR, 'previsto', p.falta - p.doSaldo);
    });
    // Receitas contam o crédito do VR, porque os gastos pagos com ele contam em
    // Gastos. A sobra continua sem o VR dos dois lados, para a linha do tempo.
    ['efetivado', 'previsto', 'total'].forEach(function (k) {
      r.sobra[k] = (r.receitas[k] - r.creditosVR[k]) - (r.gastos[k] - r.gastosVR[k]);
    });
    r.categorias = Object.keys(cats).map(function (k) {
      var c = cats[k];
      c.nomes = Object.keys(c.nomes).map(function (n) { return c.nomes[n]; }).sort(function (a, b) { return b.total - a.total; });
      return c;
    }).sort(function (a, b) { return b.total - a.total; });
    return r;
  }

  /* ------------------------------------------------- orçamento por dono */

  // O orçamento que vale para a categoria e o dono naquele mês, se houver.
  function orcamentoNoMes(ctx, categoria, dono, mes) {
    for (var i = 0; i < ctx.orcamentos.length; i++) {
      var o = ctx.orcamentos[i];
      if (o.categoria === categoria && o.dono === dono && o.desde <= mes && mes <= o._ate) return o;
    }
    return null;
  }

  // Gastos do mês por categoria e por dono do gasto, pelo valor inteiro: é o que
  // cada orçamento recebe. O de um dono não recebe nada do outro.
  function gastosPorDono(ctx, mes) {
    ctx._porDono = ctx._porDono || {};
    if (ctx._porDono[mes]) return ctx._porDono[mes];
    var res = {};
    itensDoMes(ctx, mes).forEach(function (it) {
      if (it.tipo !== 'despesa' || !it._c || DONOS_ORCAMENTO.indexOf(it.deQuem) < 0) return;
      var c = res[it.categoria] = res[it.categoria] || {};
      somar(c[it.deQuem] = c[it.deQuem] || somador(), statusDoItem(it, ctx.hoje), it._c);
    });
    ctx._porDono[mes] = res;
    return res;
  }

  // Como está um orçamento no mês: efetivado mais previsto contra o limite.
  // A partir de 80% está perto; acima do limite, passou.
  function situacaoDoOrcamento(ctx, o, mes) {
    var g = ((gastosPorDono(ctx, mes)[o.categoria] || {})[o.dono]) || somador();
    var lim = o._limite, total = g.total;
    // Conta em centavos inteiros, para 80% cravado já contar como perto.
    var nivel = total > lim ? 'passou' : (total * 100 >= lim * AVISO_ORCAMENTO ? 'perto' : 'ok');
    var fracao = total / lim;
    var pct = Math.max(0, nivel === 'passou' ? Math.ceil(fracao * 100 - 1e-9) : Math.floor(fracao * 100 + 1e-9));
    return {
      orcamento: o, categoria: o.categoria, dono: o.dono, limite: lim, desde: o.desde, ate: ehMes(o.ate) ? o.ate : '',
      efetivado: g.efetivado, previsto: g.previsto, total: total, pct: pct, nivel: nivel,
      falta: Math.max(0, lim - total), passou: Math.max(0, total - lim)
    };
  }

  // Todos os orçamentos que valem no mês, com a situação de cada um.
  function orcamentosDoMes(ctx, mes) {
    return ctx.orcamentos.filter(function (o) { return o.desde <= mes && mes <= o._ate; })
      .map(function (o) { return situacaoDoOrcamento(ctx, o, mes); })
      .sort(function (a, b) {
        return a.categoria.localeCompare(b.categoria, 'pt-BR') || DONOS_ORCAMENTO.indexOf(a.dono) - DONOS_ORCAMENTO.indexOf(b.dono);
      });
  }

  // Avisos de orçamento de um celular: os dos dois e os da pessoa dele.
  // O que passou vem antes do que está perto.
  function avisosDeOrcamento(ctx, mes, pessoa) {
    return orcamentosDoMes(ctx, mes).filter(function (s) {
      return s.nivel !== 'ok' && (s.dono === CASAL || s.dono === pessoa);
    }).sort(function (a, b) { return (a.nivel === 'passou' ? 0 : 1) - (b.nivel === 'passou' ? 0 : 1); });
  }

  /* -------------------------------------------- comparação com a média */

  // Primeiro mês inteiro dentro do app: o do ponto de partida, quando ele cai
  // no dia 1, ou o seguinte. Sem ponto de partida, conta do primeiro lançamento.
  function primeiroMesCompleto(ctx) {
    var inicio = ctx.config.ponto;
    if (!inicio) ctx.linhas.forEach(function (l) { if (!inicio || l.data < inicio) inicio = l.data; });
    if (!inicio) return null;
    return inicio.slice(8, 10) === '01' ? mesDe(inicio) : somaMesesAoMes(mesDe(inicio), 1);
  }

  // Mês em que a comparação com a média começa: depois de três meses completos.
  function mesDaPrimeiraMedia(ctx) {
    var p = primeiroMesCompleto(ctx);
    return p ? somaMesesAoMes(p, 3) : null;
  }

  // Num mês futuro, os três anteriores ainda não terminaram: não há média.
  function temMedia(ctx, mes) {
    var m = mesDaPrimeiraMedia(ctx);
    return !!m && mes >= m && mes <= mesDe(ctx.hoje);
  }

  // Média dos três meses completos anteriores, por categoria, na mesma visão
  // (casal pelo valor inteiro, pessoa pela parte dela). Categoria sem gasto num
  // desses meses conta zero nele. Sem os três meses, devolve null.
  function mediasDoMes(ctx, mes, visao) {
    if (!temMedia(ctx, mes)) return null;
    ctx._medias = ctx._medias || {};
    var chave = mes + '|' + visao;
    if (ctx._medias[chave]) return ctx._medias[chave];
    var soma = {};
    for (var k = 1; k <= 3; k++) {
      resumoDoMes(ctx, somaMesesAoMes(mes, -k), visao).categorias.forEach(function (c) { soma[c.nome] = (soma[c.nome] || 0) + c.total; });
    }
    var res = {};
    Object.keys(soma).forEach(function (n) { res[n] = Math.round(soma[n] / 3); });
    ctx._medias[chave] = res;
    return res;
  }

  // Média do que um dono gastou na categoria nos três meses completos
  // anteriores, pelo valor inteiro: referência para escolher o limite.
  function mediaDoDono(ctx, mes, categoria, dono) {
    if (!temMedia(ctx, mes)) return null;
    var soma = 0;
    for (var k = 1; k <= 3; k++) {
      var g = (gastosPorDono(ctx, somaMesesAoMes(mes, -k))[categoria] || {})[dono];
      if (g) soma += g.total;
    }
    return Math.round(soma / 3);
  }

  // Diferença do mês para a média, em percentual inteiro. Sem média, null.
  function diferencaDaMedia(atual, media) {
    if (!media || media <= 0) return null;
    return Math.round((atual - media) / media * 100);
  }

  /* ------------------------------------------------- previsão pela média */

  // Os meses completos que entram na média da categoria: até 12, do mais antigo ao
  // mais novo, a partir do primeiro com gasto nela. O mês em andamento fica fora.
  // Junto vai como esse gasto se divide: a parte de cada pessoa e o que ele tira do
  // saldo de cada uma. O que a conta ou o cartão pagam tira de cada um a parte dele; o
  // que o VR de um paga não sai de conta nenhuma, mas a parte do outro volta para ele
  // no acerto. Sem nenhum mês completo com gasto: null.
  function mediaDaCategoria(ctx, nome) {
    ctx._mediaDaCategoria = ctx._mediaDaCategoria || {};
    if (ctx._mediaDaCategoria[nome] !== undefined) return ctx._mediaDaCategoria[nome];
    var primeiro = primeiroMesCompleto(ctx), meses = [];
    for (var m = somaMesesAoMes(mesDe(ctx.hoje), -1); primeiro && m >= primeiro && meses.length < MESES_DA_MEDIA; m = somaMesesAoMes(m, -1)) {
      var x = { mes: m, total: 0, parteE: 0, saldoE: 0, saldo: 0, itens: 0 };
      itensDoMes(ctx, m).forEach(function (it) {
        if (it.tipo !== 'despesa' || it.categoria !== nome) return;
        x.itens++; x.total += it._c; x.parteE += it._e;
        if (!it._ehVR) { x.saldo += it._c; x.saldoE += it._e; }
        else x.saldoE += it._dono === 'Eduardo' ? -it._g : it._e;
      });
      meses.unshift(x);
    }
    while (meses.length && !meses[0].itens) meses.shift();
    var soma = { total: 0, parteE: 0, saldoE: 0, saldo: 0 };
    meses.forEach(function (x) { Object.keys(soma).forEach(function (k) { soma[k] += x[k]; }); });
    var res = null;
    if (soma.total > 0) {
      res = {
        media: Math.round(soma.total / meses.length), meses: meses.map(function (x) { return { mes: x.mes, total: x.total }; }),
        parteE: soma.parteE / soma.total, saldoE: soma.saldoE / soma.total, saldo: Math.min(1, Math.max(0, soma.saldo / soma.total))
      };
    }
    ctx._mediaDaCategoria[nome] = res;
    return res;
  }

  // Quanto ainda deve ser gasto na categoria até o mês chegar na média: cada compra
  // lançada desconta. "falta" é o gasto inteiro, "doSaldo" é o que dele sai das contas
  // e dos cartões. Na visão de uma pessoa, a parte dela dos dois, para as duas somarem
  // a do casal. Vale do mês atual em diante; sem média: null.
  function previsaoPelaMedia(ctx, nome, mes, pessoa) {
    var cat = ctx.categorias[nome];
    if (PELA_MEDIA.indexOf(nome) < 0 || mes < mesDe(ctx.hoje) || !cat || !cat.ativa || cat.tipo !== 'despesa') return null;
    var m = mediaDaCategoria(ctx, nome);
    if (!m) return null;
    var porDono = gastosPorDono(ctx, mes)[nome] || {}, lancado = 0;
    Object.keys(porDono).forEach(function (d) { lancado += porDono[d].total; });
    var falta = Math.max(0, m.media - lancado), doSaldo = Math.round(falta * m.saldo);
    var res = { media: m.media, meses: m.meses, lancado: lancado, passou: Math.max(0, lancado - m.media), falta: falta, doSaldo: doSaldo };
    if (PESSOAS.indexOf(pessoa) >= 0) {
      var faltaE = Math.round(falta * m.parteE), saldoE = Math.round(falta * m.saldoE);
      res.falta = pessoa === 'Eduardo' ? faltaE : falta - faltaE;
      res.doSaldo = pessoa === 'Eduardo' ? saldoE : doSaldo - saldoE;
    }
    return res;
  }

  // O que a previsão pela média ainda tira do saldo do mês, na visão pedida.
  function saidaPelaMedia(ctx, mes, pessoa) {
    return PELA_MEDIA.reduce(function (s, nome) {
      var p = previsaoPelaMedia(ctx, nome, mes, pessoa);
      return s + (p ? p.doSaldo : 0);
    }, 0);
  }

  /* -------------------------------------------------------------- faturas */

  function faturaDoCartao(ctx, nome, mes) {
    var cartao = ctx.cartoes[nome];
    var reais = ((ctx.porCartaoFatura[nome] || {})[mes] || []).slice();
    var ini = fechamentoDaFatura(cartao, somaMesesAoMes(mes, -1));
    var fimFech = fechamentoDaFatura(cartao, mes);
    var virt = ocorrenciasVirtuais(ctx, ini, somaDias(fimFech, -1), function (rec) { return rec.conta === nome; })
      .filter(function (v) { return v.fatura === mes; });
    // Planejado ligado entra nas faturas que ainda não fecharam. Na fechada vale
    // o que o banco cobrou: o planejado que não virou compra fica de fora.
    if (ctx.hoje < fimFech) {
      planejadosQueContam(ctx, function (p) { return p.conta === nome; }).forEach(function (p) {
        itensDoPlanejado(ctx, p).forEach(function (it) { if (it.fatura === mes) virt.push(it); });
      });
    }
    var pagamentos = ((ctx.pagamentos[nome] || {})[mes] || []).slice();
    var totalReal = 0, total = 0, pago = 0;
    reais.forEach(function (l) { totalReal += l._c; });
    total = totalReal;
    virt.forEach(function (v) { total += v._c; });
    pagamentos.forEach(function (p) { pago += p._c; });
    var venc = vencimentoDaFatura(cartao, mes);
    var estado = ctx.hoje < fimFech ? 'aberta' : ((total <= 0 || pago >= total) ? 'paga' : 'fechada');
    var itens = reais.concat(virt).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
    return {
      cartao: cartao, mes: mes, itens: itens, pagamentos: pagamentos, total: total, totalReal: totalReal,
      pago: pago, restante: Math.max(0, total - pago), fechamento: fimFech, vencimento: venc,
      estado: estado, vencida: estado === 'fechada' && ctx.hoje > venc
    };
  }

  // Fatura aberta hoje e, se houver, a anterior ainda não paga.
  function faturaEmDestaque(ctx, nome) {
    var cartao = ctx.cartoes[nome];
    var aberta = faturaDaData(cartao, ctx.hoje);
    for (var k = 3; k >= 1; k--) {
      var mes = somaMesesAoMes(aberta, -k);
      if (faturaDoCartao(ctx, nome, mes).estado === 'fechada') return mes;
    }
    return aberta;
  }

  // Limite menos tudo o que está lançado e ainda não foi pago, parcelas futuras
  // incluídas. Recorrências futuras não descontam, como no banco.
  function limiteDisponivel(ctx, nome) {
    var cartao = ctx.cartoes[nome];
    var porFatura = ctx.porCartaoFatura[nome] || {}, pags = ctx.pagamentos[nome] || {};
    var meses = {}, usado = 0;
    Object.keys(porFatura).forEach(function (m) { meses[m] = true; });
    Object.keys(pags).forEach(function (m) { meses[m] = true; });
    Object.keys(meses).forEach(function (m) {
      var t = 0, p = 0;
      (porFatura[m] || []).forEach(function (l) { t += l._c; });
      (pags[m] || []).forEach(function (l) { p += l._c; });
      if (t - p > 0) usado += t - p;
    });
    return { limite: cartao.limite, usado: usado, disponivel: cartao.limite - usado };
  }

  /* --------------------------------------------------------------- saldos */

  // Quanto um lançamento muda o saldo da conta.
  function efeito(l, nome) {
    var v = l._c;
    switch (l.tipo) {
      case 'despesa': return l.conta === nome ? -v : 0;
      case 'receita': return l.conta === nome ? v : 0;
      case 'transferência':
      case 'acerto': return (l.conta === nome ? -v : 0) + (l.destino === nome ? v : 0);
      case 'pagamento de fatura': return l.conta === nome ? -v : 0;
      case 'ajuste': return l.conta === nome ? v : 0;
    }
    return 0;
  }

  // Saldo inicial mais tudo o que foi efetivado na conta desde a data desse saldo.
  function saldoDaConta(ctx, nome, ate) {
    var conta = ctx.contas[nome];
    if (!conta) return 0;
    if (conta.ehVR) return saldoVR(ctx, nome, ate).saldo;
    var s = conta.saldoInicial;
    (ctx.porConta[nome] || []).forEach(function (l) {
      if (l.data < conta.dataSaldo || l.data > ate || !linhaEfetivada(l)) return;
      s += efeito(l, nome);
    });
    return s;
  }

  // No VR, só o crédito do mês zera a sobra. É o da recorrência mensal ou, no mês em que
  // ela não cai, o primeiro lançado à mão. Os outros (uma cesta, um vale a mais) são
  // extras e somam ao que havia. Recebe os créditos da conta, que podem ser os que
  // ainda vão entrar, e devolve só os que zeram, um por mês.
  function creditosQueZeram(ctx, nome, creditos) {
    var porMes = {};
    creditos.forEach(function (l) {
      var rec = ctx.recsPorCodigo[l.recorrencia], m = mesDe(l.data), c = porMes[m] = porMes[m] || {};
      var qual = l.recorrencia && !(rec && rec.frequencia === 'anual') ? 'doMes' : 'solto';
      if (!c[qual] || l.data < c[qual].data) c[qual] = l;
    });
    return Object.keys(porMes).sort().map(function (m) {
      var caiNoMes = ctx.recs.some(function (rec) {
        return rec.conta === nome && rec.tipo === 'receita' && rec.frequencia !== 'anual' && ocorrencias(rec, m + '-01', ultimoDiaDoMes(m)).length > 0;
      });
      return porMes[m].doMes || (caiNoMes ? null : porMes[m].solto);
    }).filter(Boolean);
  }

  // VR: o que entrou desde que a sobra zerou menos o que foi gasto. A sobra que some não
  // conta como gasto. "gastos" tem o valor de cada um, do mais antigo para o mais novo. O
  // que volta para o cartão (estorno, ajuste) sai dos últimos gastos e, passando deles,
  // conta como crédito: o crédito menos os gastos dá sempre o saldo.
  function saldoVR(ctx, nome, ate) {
    ate = ate || ctx.hoje;
    var conta = ctx.contas[nome], credito = 0, gastos = [];
    var ls = (ctx.porConta[nome] || []).filter(function (l) { return linhaEfetivada(l) && l.data >= conta.dataSaldo && l.data <= ate; });
    var zerou = creditosQueZeram(ctx, nome, ls.filter(function (l) { return l.tipo === 'receita'; })).pop();
    var desde = zerou ? zerou.data : conta.dataSaldo;
    if (!zerou) credito = conta.saldoInicial;
    ls.filter(function (l) { return l.data >= desde; }).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; }).forEach(function (l) {
      var v = efeito(l, nome);
      if (v < 0) { gastos.push(-v); return; }
      while (l.tipo !== 'receita' && v > 0 && gastos.length) {
        var ultimo = gastos.pop(), tira = Math.min(ultimo, v);
        v -= tira;
        if (ultimo > tira) gastos.push(ultimo - tira);
      }
      credito += v;
    });
    return { saldo: gastos.reduce(function (s, v) { return s - v; }, credito), credito: credito, dataCredito: desde, gastos: gastos };
  }

  // Quanto do VR já foi usado, para a barra. O 100% é o crédito do mês com os extras (ou
  // o saldo do ponto de partida, antes do primeiro crédito).
  function usoVR(ctx, nome) {
    var s = saldoVR(ctx, nome), usado = s.credito - s.saldo;
    var pct = s.credito > 0 ? Math.min(100, Math.round(usado / s.credito * 100)) : 0;
    return { total: s.credito, usado: usado, saldo: s.saldo, pct: pct, desde: s.dataCredito, gastos: s.gastos, proximo: proximoCreditoVR(ctx, nome) };
  }

  // Próximo crédito que zera a sobra do VR.
  function proximoCreditoVR(ctx, nome) {
    var daqui = (ctx.porConta[nome] || []).filter(function (l) { return l.tipo === 'receita' && mesDe(l.data) >= mesDe(ctx.hoje); });
    var vem = ocorrenciasVirtuais(ctx, somaDias(ctx.hoje, 1), somaDias(ctx.hoje, 400), function (rec) { return rec.conta === nome && rec.tipo === 'receita'; });
    var prox = creditosQueZeram(ctx, nome, daqui.concat(vem)).filter(function (l) { return l.data > ctx.hoje; })[0];
    return prox ? { data: prox.data, valor: prox._c } : null;
  }

  // Lançamentos na conta esperando confirmação: linhas previstas e ocorrências
  // calculadas das recorrências da conta.
  function pendentes(ctx, de, ate, filtroConta) {
    var desde = ctx.config.ponto ? maior(de, ctx.config.ponto) : de;
    var res = ctx.linhas.filter(function (l) {
      return !l._ehCartao && l.situacao === 'previsto' && l.data >= desde && l.data <= ate &&
        (!filtroConta || filtroConta(l.conta) || filtroConta(l.destino));
    });
    var virt = ocorrenciasVirtuais(ctx, desde, ate, function (rec) {
      return !rec._ehCartao && (!filtroConta || filtroConta(rec.conta));
    });
    // Planejado ligado numa conta espera confirmação como os outros previstos.
    var plan = planejadosVirtuais(ctx, desde, ate, function (p) { return !p._ehCartao && (!filtroConta || filtroConta(p.conta)); });
    return res.concat(virt, plan).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  }

  // Previsto para o fim do mês: o saldo de hoje mais os previstos do mês e
  // menos as faturas que vencem no mês, tiradas da conta que costuma pagar.
  function saldoFimDoMes(ctx, nome) {
    return saldoNoFimDoMes(ctx, nome, mesDe(ctx.hoje));
  }

  // Saldo da conta no fim de um mês qualquer. No mês atual e nos futuros é
  // previsão: o saldo de hoje mais os previstos até o fim daquele mês e menos
  // as faturas que vencem até lá. Nos meses passados é o que a conta tinha.
  // O VR só tem previsão no mês atual, porque não acumula. Sem número: null.
  function saldoNoFimDoMes(ctx, nome, mes) {
    var conta = ctx.contas[nome];
    if (!conta) return null;
    var hoje = ctx.hoje, mesHoje = mesDe(hoje), fim = ultimoDiaDoMes(mes);
    if (mes !== mesHoje && fim < conta.dataSaldo) return null;
    if (mes < mesHoje) return conta.ehVR ? saldoVR(ctx, nome, fim).saldo : saldoDaConta(ctx, nome, fim);
    if (conta.ehVR) {
      if (mes !== mesHoje) return null;
      var prox = proximoCreditoVR(ctx, nome);
      if (prox && prox.data <= fim) return prox.valor;
      return saldoVR(ctx, nome, hoje).saldo;
    }
    var s = saldoDaConta(ctx, nome, hoje);
    (ctx.porConta[nome] || []).forEach(function (l) {
      if (l.data < conta.dataSaldo || l.data > fim) return;
      if (l.situacao === 'efetivado' && l.data > hoje) s += efeito(l, nome);
    });
    pendentes(ctx, conta.dataSaldo, fim, function (n) { return n === nome; }).forEach(function (it) { s += efeito(it, nome); });
    ctx.listaCartoes.forEach(function (c) {
      if (c.contaPaga !== nome) return;
      var meses = {};
      Object.keys(ctx.porCartaoFatura[c.nome] || {}).forEach(function (m) { meses[m] = true; });
      // Recorrência no cartão pode formar fatura num mês ainda sem linha nenhuma.
      for (var m = mesHoje; m <= mes; m = somaMesesAoMes(m, 1)) meses[m] = true;
      Object.keys(meses).forEach(function (m) {
        if (m > mes) return;
        s -= faturaDoCartao(ctx, c.nome, m).restante;
      });
    });
    return s;
  }

  /* ------------------------------------------------------ quem deve a quem */

  // Positivo: a Geovana passa a dever mais ao Eduardo.
  function deltaDivida(item) {
    if (item.tipo === 'despesa') {
      if (item._dono === 'Eduardo') return item._g;
      if (item._dono === 'Geovana') return -item._e;
    }
    if (item.tipo === 'receita') {
      if (item._dono === 'Eduardo') return -item._g;
      if (item._dono === 'Geovana') return item._e;
    }
    if (item.tipo === 'acerto') {
      if (item._dono === 'Geovana' && item._destDono === 'Eduardo') return -item._c;
      if (item._dono === 'Eduardo' && item._destDono === 'Geovana') return item._c;
    }
    return 0;
  }

  // As parcelas de cada compra no cartão e o dia em que ela foi feita: a data da
  // primeira parcela ou, se ela foi apagada, a da que ficou menos os meses dela.
  function comprasParceladas(ctx) {
    if (ctx._parceladas) return ctx._parceladas;
    var res = {};
    ctx.linhas.forEach(function (l) {
      if (!l.compra || !l._ehCartao) return;
      var c = res[l.compra] = res[l.compra] || { linhas: [], data: '' };
      c.linhas.push(l);
    });
    Object.keys(res).forEach(function (k) {
      var c = res[k];
      c.linhas.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
      var n = parseInt(c.linhas[0].parcela, 10) || 1;
      c.data = n > 1 ? somaMeses(c.linhas[0].data, 1 - n) : c.linhas[0].data;
    });
    ctx._parceladas = res;
    return res;
  }

  function parceladaDe(ctx, l) { return (l.compra && l._ehCartao && comprasParceladas(ctx)[l.compra]) || null; }

  // Quanto um deve ao outro hoje. A compra parcelada conta inteira no dia em que
  // foi feita, porque o número serve para escolher quem paga a próxima; a de antes
  // do ponto de partida já está na dívida de partida. "Futuras" são as parcelas
  // dessas compras que ainda vão chegar: a previsão espera o mês de cada uma.
  function divida(ctx) {
    var hoje = ctx.hoje, ponto = ctx.config.ponto, inicial = cent(ctx.config.dividaInicial);
    var total = inicial, itens = [], futuras = [], compras = comprasParceladas(ctx);
    function considerar(it) {
      var d = deltaDivida(it);
      if (d) { total += d; itens.push({ item: it, delta: d }); }
    }
    ctx.linhas.forEach(function (l) {
      if (parceladaDe(ctx, l)) return;
      if ((ponto && l.data < ponto) || l.data > hoje) return;
      if (!l._ehCartao && !linhaEfetivada(l)) return;
      considerar(l);
    });
    Object.keys(compras).forEach(function (k) {
      var c = compras[k], delta = 0, soma = { _c: 0, _e: 0, _g: 0 };
      if (c.data > hoje) return;
      c.linhas.forEach(function (l) {
        var d = deltaDivida(l);
        delta += d; soma._c += l._c; soma._e += l._e; soma._g += l._g;
        if (d && l.data > hoje) futuras.push({ data: l.data, delta: d });
      });
      if (!delta || (ponto && c.data < ponto)) return;
      total += delta;
      itens.push({ item: Object.assign({}, c.linhas[0], soma, { data: c.data }), delta: delta, parcelas: c.linhas.length });
    });
    ocorrenciasVirtuais(ctx, ponto || '0000-01-01', hoje, function (rec) { return rec._ehCartao || rec._auto; }).forEach(considerar);
    itens.sort(function (a, b) {
      if (a.item.data !== b.item.data) return a.item.data < b.item.data ? 1 : -1;
      return String(a.item.criadoEm || '') < String(b.item.criadoEm || '') ? 1 : -1;
    });
    return { total: total, inicial: inicial, ponto: ponto, itens: itens, futuras: futuras };
  }

  // Quanto da dívida de hoje a previsão já trata como acertado até um dia. A parte
  // do outro em parcela que ainda não chegou espera o mês dela, sem passar do que
  // se deve: quem já compensou pagando outra compra não acerta de novo.
  function dividaAcertadaAte(ctx, ate) {
    var d = ctx._dividaHoje = ctx._dividaHoje || divida(ctx), falta = 0;
    d.futuras.forEach(function (p) { if (p.data > ate) falta += p.delta; });
    return d.total - (d.total > 0 ? Math.min(d.total, Math.max(0, falta)) : Math.max(d.total, Math.min(0, falta)));
  }

  /* ------------------------------------------------------ linha do tempo */

  // Que parte dos gastos de um dono numa categoria costuma sair do VR de cada
  // pessoa: a dos últimos 3 meses (ou desde o ponto de partida, se faz menos
  // tempo). O resto sai da conta corrente ou do cartão. Sem gasto no período,
  // tudo sai da conta.
  function pagoComVR(ctx, categoria, dono) {
    ctx._pagoVR = ctx._pagoVR || {};
    var k = categoria + '|' + dono;
    if (ctx._pagoVR[k]) return ctx._pagoVR[k];
    var hoje = ctx.hoje, de = somaMeses(hoje, -3);
    if (ctx.config.ponto && ctx.config.ponto > de) de = ctx.config.ponto;
    var total = 0, vr = { Eduardo: 0, Geovana: 0 };
    ctx.linhas.forEach(function (l) {
      if (l.tipo !== 'despesa' || l.categoria !== categoria || l.deQuem !== dono) return;
      if (l.data < de || l.data > hoje || (!l._ehCartao && !linhaEfetivada(l))) return;
      total += l._c;
      if (l._ehVR && vr[l._dono] !== undefined) vr[l._dono] += l._c;
    });
    var r = { Eduardo: 0, Geovana: 0 };
    if (total > 0) {
      r.Eduardo = Math.min(1, Math.max(0, vr.Eduardo / total));
      r.Geovana = Math.min(1 - r.Eduardo, Math.max(0, vr.Geovana / total));
    }
    ctx._pagoVR[k] = r;
    return r;
  }

  // O que ainda deve sair da conta corrente por causa dos orçamentos ligados no
  // mês: o que falta gastar de cada um, sem a parte que costuma sair do VR.
  // Na visão de uma pessoa, a parte dela (a do orçamento dos dois pela divisão
  // padrão), com o que o VR de um paga pelo outro acertado entre os dois. A
  // categoria prevista pela média fica fora: a média já conta o que falta nela.
  function saidaDosOrcamentos(ctx, mes, pessoa) {
    ctx._saidaOrc = ctx._saidaOrc || {};
    var chave = (pessoa || CASAL) + '|' + mes;
    if (ctx._saidaOrc[chave] !== undefined) return ctx._saidaOrc[chave];
    var total = 0, fE = fracaoPadrao(CASAL, ctx.config.divisaoPadrao);
    orcamentosDoMes(ctx, mes).forEach(function (s) {
      if (!s.falta || previsaoPelaMedia(ctx, s.categoria, mes)) return;
      var vr = pagoComVR(ctx, s.categoria, s.dono);
      var daConta = Math.max(0, 1 - vr.Eduardo - vr.Geovana);
      if (!pessoa) { total += s.falta * daConta; return; }
      var outra = pessoa === 'Eduardo' ? 'Geovana' : 'Eduardo';
      var minha = s.dono === CASAL ? (pessoa === 'Eduardo' ? fE : 1 - fE) : (s.dono === pessoa ? 1 : 0);
      // Da conta e do VR da outra pessoa sai a minha parte; o meu VR paga a
      // parte dela, que volta para mim no acerto.
      total += s.falta * ((daConta + vr[outra]) * minha - vr[pessoa] * (1 - minha));
    });
    total = Math.round(total);
    ctx._saidaOrc[chave] = total;
    return total;
  }

  // Contas que formam o saldo previsto: as correntes em uso, do casal ou de uma
  // pessoa. Com "mes", só as que já começaram até o fim dele.
  function contasDoSaldo(ctx, pessoa, mes) {
    return ctx.listaContas.filter(function (c) {
      return c.ativa && !c.ehVR && !c.ehReserva && (!pessoa || c.dono === pessoa) && (!mes || mesDe(c.dataSaldo) <= mes);
    });
  }

  // Transferência de uma conta para a reserva.
  function vaiParaReserva(it) {
    return it.tipo === 'transferência' && !!it._destino && !!it._destino.ehReserva && !(it._conta && it._conta.ehReserva);
  }

  // Quanto cada pessoa ainda deve guardar num mês: a porcentagem dela sobre as
  // receitas do mês (a parte dela, sem o VR e sem o que rende na própria reserva)
  // menos o que já foi transferido para as reservas, ou já está lançado para ir.
  function faltaGuardar(ctx, mes, pessoa) {
    ctx._guardar = ctx._guardar || {};
    if (!ctx._guardar[mes]) {
      var receitas = { Eduardo: 0, Geovana: 0 }, guardado = { Eduardo: 0, Geovana: 0 };
      itensDoMes(ctx, mes).forEach(function (it) {
        if (it.tipo === 'receita' && !it._ehVR && !it._conta.ehReserva) { receitas.Eduardo += it._e; receitas.Geovana += it._g; }
        else if (vaiParaReserva(it) && guardado[it._dono] !== undefined) guardado[it._dono] += it._c;
      });
      ctx._guardar[mes] = {};
      PESSOAS.forEach(function (p) {
        ctx._guardar[mes][p] = Math.max(0, Math.round(Math.max(0, receitas[p]) * ctx.config.guarda[p] / 100) - guardado[p]);
      });
    }
    var g = ctx._guardar[mes];
    return pessoa ? g[pessoa] : g.Eduardo + g.Geovana;
  }

  // Itens que ainda vão mexer em quem deve a quem até "ate": os com data depois
  // de hoje, os previstos na conta que esperam confirmação e os planejados
  // ligados. Os que já contam na dívida de hoje ficam de fora, e com eles as
  // parcelas que faltam de uma compra já feita.
  function itensQueVaoMexerNaDivida(ctx, ate) {
    var hoje = ctx.hoje, ponto = ctx.config.ponto || '0000-01-01';
    var res = ctx.linhas.filter(function (l) {
      if (l.data > ate || l.data < ponto) return false;
      var compra = parceladaDe(ctx, l);
      if (compra && compra.data <= hoje) return false;
      return l.data > hoje || (!l._ehCartao && !linhaEfetivada(l));
    });
    return res.concat(
      ocorrenciasVirtuais(ctx, somaDias(hoje, 1), ate),
      ocorrenciasVirtuais(ctx, ponto, hoje, function (rec) { return !rec._ehCartao && !rec._auto; }),
      planejadosVirtuais(ctx, '0000-01-01', ate));
  }

  // Saldo previsto no fim de um mês, sem o VR. No mês atual e nos futuros: o
  // dinheiro das contas correntes no fim do mês (o mesmo da tela Contas) menos
  // o que ainda deve sair por causa dos orçamentos, do gasto previsto pela média e
  // do que cada um guarda, deste mês até aquele. Na visão de uma pessoa, só as
  // contas dela, com o que um deve ao outro tratado como acertado: a dívida de hoje,
  // com cada parcela no mês dela, e a dos itens que vão acontecer até o fim do mês.
  // Nos meses passados, o que as contas tinham. Sem conta: null.
  function saldoPrevisto(ctx, mes, pessoa) {
    ctx._previsto = ctx._previsto || {};
    var chave = (pessoa || CASAL) + '|' + mes;
    if (ctx._previsto[chave] !== undefined) return ctx._previsto[chave];
    var mesHoje = mesDe(ctx.hoje), fim = ultimoDiaDoMes(mes);
    var contas = contasDoSaldo(ctx, pessoa, mes);
    var s = 0, alguma = false;
    ctx._noFim = ctx._noFim || {};
    contas.forEach(function (c) {
      var k = c.nome + '|' + mes;
      if (ctx._noFim[k] === undefined) ctx._noFim[k] = saldoNoFimDoMes(ctx, c.nome, mes);
      var v = ctx._noFim[k];
      if (v === null) return;
      s += v; alguma = true;
    });
    if (!alguma) { ctx._previsto[chave] = null; return null; }
    if (mes >= mesHoje) {
      for (var m = mesHoje; m <= mes; m = somaMesesAoMes(m, 1)) s -= saidaDosOrcamentos(ctx, m, pessoa) + saidaPelaMedia(ctx, m, pessoa) + faltaGuardar(ctx, m, pessoa);
      if (pessoa) {
        var sinal = pessoa === 'Eduardo' ? 1 : -1;
        s += sinal * dividaAcertadaAte(ctx, fim);
        itensQueVaoMexerNaDivida(ctx, fim).forEach(function (it) { s += sinal * deltaDivida(it); });
      }
    }
    ctx._previsto[chave] = s;
    return s;
  }

  // O que entra, o que sai e o que é guardado num mês da linha do tempo, contados
  // como o saldo: entra menos sai menos guarda é a diferença entre onde o mês
  // começa e o saldo do fim dele. Num mês que passou vale o que aconteceu nas
  // contas; no atual, o que já aconteceu mais o que falta; nos futuros, o
  // previsto. Cada item conta pelo efeito dele nas contas da visão, então
  // transferência entre elas não entra nem sai. Do mês atual em diante, na visão
  // de uma pessoa, o acerto do item (e, no atual, a dívida de hoje) soma no mesmo
  // item: o gasto dos dois pago por ela sai pela parte dela.
  function entraESai(ctx, mes, pessoa) {
    ctx._entraSai = ctx._entraSai || {};
    var chave = (pessoa || CASAL) + '|' + mes;
    if (ctx._entraSai[chave]) return ctx._entraSai[chave];
    var hoje = ctx.hoje, mesHoje = mesDe(hoje), atual = mes === mesHoje, passado = mes < mesHoje;
    var ini = mes + '-01', fim = ultimoDiaDoMes(mes);
    var contas = contasDoSaldo(ctx, pessoa, mes);
    var porItem = {}, ordem = [], paraReserva = {};
    function juntar(it, v) {
      var k = it.codigo || ('?' + ordem.length);
      if (porItem[k] === undefined) { porItem[k] = 0; ordem.push(k); }
      if (vaiParaReserva(it)) paraReserva[k] = true;
      porItem[k] += v;
    }
    contas.forEach(function (c) {
      var nome = c.nome;
      // Efetivados do mês, os que já aconteceram e os com data depois de hoje.
      (ctx.porConta[nome] || []).forEach(function (l) {
        if (l.data < c.dataSaldo || l.data > fim || l.data < ini) return;
        if (l.situacao === 'efetivado') juntar(l, efeito(l, nome));
      });
      if (passado) return;
      // Previstos: no mês atual, desde o saldo inicial (os atrasados entram aqui).
      var de = atual ? c.dataSaldo : maior(ini, c.dataSaldo);
      pendentes(ctx, de, fim, function (n) { return n === nome; }).forEach(function (it) { juntar(it, efeito(it, nome)); });
    });
    var entra = 0, sai = 0, guarda = 0;
    function somarLado(v) { if (v > 0) entra += v; else if (v < 0) sai -= v; }
    if (pessoa && !passado) {
      var sinal = pessoa === 'Eduardo' ? 1 : -1;
      somarLado(sinal * (dividaAcertadaAte(ctx, fim) - (atual ? 0 : dividaAcertadaAte(ctx, somaDias(ini, -1)))));
      itensQueVaoMexerNaDivida(ctx, fim).forEach(function (it) {
        if (!atual && it.data < ini) return;
        var d = deltaDivida(it);
        if (d) juntar(it, sinal * d);
      });
    }
    ordem.forEach(function (k) {
      if (paraReserva[k] && porItem[k] < 0) guarda -= porItem[k]; else somarLado(porItem[k]);
    });
    if (!passado) {
      // Faturas que a conta paga e que vencem no mês (no atual, também as de antes).
      var nomes = {};
      contas.forEach(function (c) { nomes[c.nome] = true; });
      ctx.listaCartoes.forEach(function (c) {
        if (!nomes[c.contaPaga]) return;
        var meses = {};
        if (atual) {
          Object.keys(ctx.porCartaoFatura[c.nome] || {}).forEach(function (m) { if (m <= mesHoje) meses[m] = true; });
          meses[mesHoje] = true;
        } else meses[mes] = true;
        Object.keys(meses).forEach(function (m) { somarLado(-faturaDoCartao(ctx, c.nome, m).restante); });
      });
      somarLado(-saidaDosOrcamentos(ctx, mes, pessoa));
      somarLado(-saidaPelaMedia(ctx, mes, pessoa));
      guarda += faltaGuardar(ctx, mes, pessoa);
    }
    var r = { entra: Math.round(entra), sai: Math.round(sai), guarda: Math.round(guarda) };
    ctx._entraSai[chave] = r;
    return r;
  }

  // Último mês com gasto já lançado que não vem de recorrência: parcela, compra
  // no cartão (no mês em que a fatura vence), gasto com data futura ou planejado
  // ligado. É até onde a linha do tempo vai; a recorrência soma, mas não estica.
  // Fica de fora o que sai do VR, porque o saldo da linha é sem ele, e data a
  // mais de 5 anos, que é erro de digitação.
  function ultimoMesComGasto(ctx, pessoa) {
    var ultimo = mesDe(ctx.hoje), limite = somaMesesAoMes(ultimo, MESES_A_FRENTE);
    function considerar(it) {
      if (it.tipo !== 'despesa' || it._c <= 0 || it.recorrencia || it._ehVR) return;
      if (pessoa && it._dono !== pessoa && !(pessoa === 'Eduardo' ? it._e : it._g)) return;
      var m = it._ehCartao ? it.fatura : mesDe(it.data);
      if (ehMes(m) && m > ultimo && m <= limite) ultimo = m;
    }
    ctx.linhas.forEach(considerar);
    planejadosQueContam(ctx).forEach(function (p) { itensDoPlanejado(ctx, p).forEach(considerar); });
    return ultimo;
  }

  // Do mês do ponto de partida até o último com gasto lançado: o saldo no fim de
  // cada um (o de verdade nos que passaram, o previsto do atual em diante), o mês
  // mais apertado da previsão (o primeiro, se houver empate) e o primeiro dela
  // que fica negativo. "Planejados" conta os ligados que pesam até o mais apertado.
  function linhaDoTempo(ctx, pessoa) {
    ctx._linhaTempo = ctx._linhaTempo || {};
    var chave = pessoa || CASAL;
    if (ctx._linhaTempo[chave] !== undefined) return ctx._linhaTempo[chave];
    var mesHoje = mesDe(ctx.hoje), meses = [], res = null;
    var primeiro = ctx.config.ponto && mesDe(ctx.config.ponto) < mesHoje ? mesDe(ctx.config.ponto) : mesHoje;
    var ultimo = ultimoMesComGasto(ctx, pessoa);
    for (var m = primeiro; m <= ultimo; m = somaMesesAoMes(m, 1)) {
      var v = saldoPrevisto(ctx, m, pessoa);
      // Mês de antes da primeira conta: a linha começa quando ela começa.
      if (v !== null) meses.push({ mes: m, saldo: v, passado: m < mesHoje });
    }
    if (meses.length) {
      var hoje = 0, contas = contasDoSaldo(ctx, pessoa);
      contasDoSaldo(ctx, pessoa, mesHoje).forEach(function (c) { hoje += saldoDaConta(ctx, c.nome, ctx.hoje); });
      // Para a cascata: onde cada mês começa e o que entra, sai e é guardado nele.
      // A conta que começa no meio da linha soma o saldo inicial no começo do mês dela.
      meses.forEach(function (x, i) {
        var es = entraESai(ctx, x.mes, pessoa), ini = x.mes + '-01';
        x.inicio = i ? meses[i - 1].saldo : 0;
        contas.forEach(function (c) {
          if (mesDe(c.dataSaldo) === x.mes) x.inicio += c.saldoInicial;
          else if (!i && c.dataSaldo < ini) x.inicio += saldoDaConta(ctx, c.nome, somaDias(ini, -1));
        });
        x.entra = es.entra; x.sai = es.sai; x.guarda = es.guarda;
      });
      var previstos = meses.filter(function (x) { return !x.passado; });
      var apertado = previstos[0], negativo = null;
      previstos.forEach(function (x) {
        if (x.saldo < apertado.saldo) apertado = x;
        if (!negativo && x.saldo < 0) negativo = x;
      });
      var ate = ultimoDiaDoMes(apertado.mes);
      var planejados = planejadosQueContam(ctx, function (p) { return p.data <= ate; }).filter(function (p) {
        var it = itemDoPlanejado(ctx, p);
        return !pessoa || (pessoa === 'Eduardo' ? it._e : it._g) !== 0;
      }).length;
      res = { hoje: hoje, meses: meses, apertado: apertado, negativo: negativo, planejados: planejados };
    }
    ctx._linhaTempo[chave] = res;
    return res;
  }

  /* --------------------------------------------------------------- avisos */

  function quando(hoje, data) {
    var d = difDias(hoje, data);
    if (d === 0) return 'hoje';
    if (d === 1) return 'amanhã';
    return 'em ' + d + ' dias';
  }

  function dataCurta(data) { return data.slice(8, 10) + '/' + data.slice(5, 7); }

  // pessoa vazia: avisos do casal. Com pessoa: só o que é das contas e cartões dela.
  function avisos(ctx, pessoa) {
    var hoje = ctx.hoje, lim = somaDias(hoje, 3), res = [];
    function minha(dono) { return !pessoa || dono === pessoa; }
    pendentes(ctx, '0000-01-01', lim).forEach(function (it) {
      if (it.auto || it.planejado || !minha(it._dono)) return;
      if (it.data < hoje) {
        res.push({ tipo: 'atrasado', destaque: it.nome, texto: 'passou da data sem confirmação', valor: it._c, item: it, ordem: 0 });
      } else if (it.tipo === 'despesa') {
        res.push({ tipo: 'vence', destaque: it.nome, texto: 'vence ' + quando(hoje, it.data), valor: it._c, item: it, ordem: 2 });
      }
    });
    // Planejado ligado, na conta ou no cartão: perto da data e depois dela.
    planejadosQueContam(ctx, function (p) { return p.data <= lim && minha(p._dono); }).forEach(function (p) {
      var it = itemDoPlanejado(ctx, p);
      if (p.data < hoje) res.push({ tipo: 'atrasado', destaque: p.nome, texto: 'passou da data sem confirmação', valor: it._c, item: it, ordem: 0 });
      else res.push({ tipo: 'planejado', destaque: p.nome, texto: 'planejado para ' + quando(hoje, p.data).replace(/^em /, 'daqui a '), valor: it._c, item: it, ordem: 2 });
    });
    ctx.listaCartoes.forEach(function (c) {
      if (!c.ativo || !minha(c.dono)) return;
      var aberta = faturaDaData(c, hoje);
      var fa = faturaDoCartao(ctx, c.nome, aberta);
      if (fa.fechamento <= lim && fa.total > 0) {
        res.push({ tipo: 'fecha', destaque: 'Fatura ' + c.nome, texto: 'fecha ' + quando(hoje, fa.fechamento), valor: fa.total, cartao: c.nome, mes: aberta, ordem: 3 });
      }
      for (var k = 3; k >= 1; k--) {
        var f = faturaDoCartao(ctx, c.nome, somaMesesAoMes(aberta, -k));
        if (f.estado !== 'fechada') continue;
        if (f.vencimento < hoje) {
          res.push({ tipo: 'fatura-vencida', destaque: 'Fatura ' + c.nome, texto: 'venceu em ' + dataCurta(f.vencimento) + ' e não foi paga', valor: f.restante, cartao: c.nome, mes: f.mes, ordem: 0 });
        } else if (f.vencimento <= lim) {
          res.push({ tipo: 'fatura-vence', destaque: 'Fatura ' + c.nome, texto: 'vence ' + quando(hoje, f.vencimento), valor: f.restante, cartao: c.nome, mes: f.mes, ordem: 1 });
        }
      }
    });
    return res.sort(function (a, b) { return a.ordem - b.ordem; });
  }

  // O que falta pagar e receber no mês. No mês atual entram também os atrasados.
  // A conta que entra sozinha não espera confirmação, então não aparece aqui. O dinheiro
  // que vai entrar aparece até o dia dele, mesmo o que entra sozinho ou já foi confirmado.
  function faltaPagarReceber(ctx, mes) {
    var de = mes === mesDe(ctx.hoje) ? '0000-01-01' : mes + '-01', ate = ultimoDiaDoMes(mes);
    // A compra planejada no cartão aparece inteira, no mês da data dela.
    var cartao = planejadosQueContam(ctx, function (p) { return p._ehCartao && p.data >= de && p.data <= ate; })
      .map(function (p) { return itemDoPlanejado(ctx, p); });
    var vaiEntrar = itensDoMes(ctx, mes).filter(function (it) { return it.tipo === 'receita' && it.situacao !== 'previsto' && it.data > ctx.hoje; });
    return pendentes(ctx, de, ate).filter(function (it) { return !it.auto; }).concat(cartao, vaiEntrar)
      .sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  }

  // Faturas a pagar na tela de um mês: a que vence nele e, no mês atual, também as
  // de antes que fecharam e ficaram sem pagamento. "restante" é o que falta pagar.
  // Não entram nos gastos do mês, porque as compras já contam na data delas.
  function faturasAPagar(ctx, mes) {
    var mesHoje = mesDe(ctx.hoje), res = [];
    ctx.listaCartoes.forEach(function (c) {
      if (!c.ativo) return;
      var meses = [mes];
      if (mes === mesHoje) {
        Object.keys(ctx.porCartaoFatura[c.nome] || {}).forEach(function (m) { if (m < mesHoje) meses.push(m); });
      }
      meses.forEach(function (m) {
        var f = faturaDoCartao(ctx, c.nome, m);
        if (f.restante > 0) res.push(f);
      });
    });
    return res.sort(function (a, b) { return a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0; });
  }

  /* ---------------------------------------------------------- lançamentos */

  function lancamentosDoMes(ctx, mes, filtros, pessoa) {
    filtros = filtros || {};
    var ini = mes + '-01', fim = ultimoDiaDoMes(mes);
    var itens = itensDoMes(ctx, mes).concat(ctx.comProblema.filter(function (l) {
      return ehData(l.data) ? (l.data >= ini && l.data <= fim) : false;
    }));
    return itens.filter(function (it) {
      if (filtros.categoria && it.categoria !== filtros.categoria) return false;
      if (filtros.nome && it.nome !== filtros.nome) return false;
      if (filtros.pessoa && it.deQuem !== filtros.pessoa) return false;
      if (filtros.conta && it.conta !== filtros.conta && it.destino !== filtros.conta) return false;
      if (pessoa && !it.motivos) {
        var dm = it.tipo === 'despesa' || it.tipo === 'receita';
        var parte = pessoa === 'Eduardo' ? it._e : it._g;
        if (!(dm && parte) && it._dono !== pessoa && it._destDono !== pessoa) return false;
      }
      return true;
    });
  }

  /* --------------------------------------------------------------- nomes */

  function nomesSugeridos(ctx) {
    var cont = {};
    ctx.todas.forEach(function (l) {
      if (!l.nome) return;
      var k = l.nome;
      cont[k] = (cont[k] || 0) + 1;
    });
    return Object.keys(cont).map(function (k) { return { nome: k, vezes: cont[k] }; })
      .sort(function (a, b) { return b.vezes - a.vezes || a.nome.localeCompare(b.nome, 'pt-BR'); });
  }

  // Categoria, conta e "de quem" da última vez que essa pessoa usou o nome.
  function ultimoUso(ctx, nome, pessoa) {
    var alvo = String(nome || '').trim().toLowerCase(), melhor = null, melhorQualquer = null;
    function chave(l) { return String(l.criadoEm || '') + '|' + String(l.data || ''); }
    ctx.linhas.forEach(function (l) {
      if (l.nome.toLowerCase() !== alvo || (l.tipo !== 'despesa' && l.tipo !== 'receita')) return;
      if (!melhorQualquer || chave(l) > chave(melhorQualquer)) melhorQualquer = l;
      if (l.criadoPor === pessoa && (!melhor || chave(l) > chave(melhor))) melhor = l;
    });
    var l = melhor || melhorQualquer;
    if (!l) return null;
    var frac = (l._e + l._g) !== 0 ? l._e / (l._e + l._g) : 0.5;
    return { nome: l.nome, tipo: l.tipo, categoria: l.categoria, conta: l.conta, deQuem: l.deQuem, fracE: frac, linha: l };
  }

  return {
    PESSOAS: PESSOAS, CASAL: CASAL, TIPOS: TIPOS, SITUACOES: SITUACOES, ALFABETO: ALFABETO,
    MESES: MESES, MESES_CURTOS: MESES_CURTOS, GRUPOS_LANCAMENTOS: GRUPOS_LANCAMENTOS,
    CONFIGS: CONFIGS, configDasLinhas: configDasLinhas, mesmoRotulo: mesmoRotulo, temLinhaNoPeriodo: temLinhaNoPeriodo,
    ehNumero: ehNumero, num: num, cent: cent, real: real,
    pad: pad, ehData: ehData, ehMes: ehMes, diasNoMes: diasNoMes, mesDe: mesDe, somaMesesAoMes: somaMesesAoMes,
    dataNoMes: dataNoMes, ultimoDiaDoMes: ultimoDiaDoMes, somaMeses: somaMeses, somaDias: somaDias,
    difDias: difDias, maior: maior, menor: menor, nomeDoMes: nomeDoMes, mesCurto: mesCurto, dataCurta: dataCurta,
    novoCodigo: novoCodigo, fnv1a: fnv1a, impressao: impressao, grupoDaChave: grupoDaChave, somaDoGrupo: somaDoGrupo,
    fechamentoDaFatura: fechamentoDaFatura, vencimentoDaFatura: vencimentoDaFatura, faturaDaData: faturaDaData,
    fracaoPadrao: fracaoPadrao, dividir: dividir, partesPadrao: partesPadrao, partesProporcionais: partesProporcionais,
    gerarParcelas: gerarParcelas, ocorrencias: ocorrencias, periodo: periodo, cadeia: cadeia,
    problemasDoLancamento: problemasDoLancamento, problemasDaRecorrencia: problemasDaRecorrencia,
    problemasDaConta: problemasDaConta, problemasDoCartao: problemasDoCartao, problemasDaCategoria: problemasDaCategoria,
    buscarContaOuCartao: buscarContaOuCartao, criarContexto: criarContexto, valorEstimado: valorEstimado,
    ocorrenciasVirtuais: ocorrenciasVirtuais, statusDoItem: statusDoItem, itensDoMes: itensDoMes,
    quantoConta: quantoConta, resumoDoMes: resumoDoMes, faturaDoCartao: faturaDoCartao, faturaEmDestaque: faturaEmDestaque,
    limiteDisponivel: limiteDisponivel, efeito: efeito, saldoDaConta: saldoDaConta, saldoVR: saldoVR, usoVR: usoVR,
    proximoCreditoVR: proximoCreditoVR, pendentes: pendentes, saldoFimDoMes: saldoFimDoMes, saldoNoFimDoMes: saldoNoFimDoMes,
    deltaDivida: deltaDivida, divida: divida, dividaAcertadaAte: dividaAcertadaAte, avisos: avisos, quando: quando, faltaPagarReceber: faltaPagarReceber, faturasAPagar: faturasAPagar,
    lancamentosDoMes: lancamentosDoMes, nomesSugeridos: nomesSugeridos, ultimoUso: ultimoUso,
    DONOS_ORCAMENTO: DONOS_ORCAMENTO, AVISO_ORCAMENTO: AVISO_ORCAMENTO, problemasDoOrcamento: problemasDoOrcamento,
    rotuloDoDono: rotuloDoDono, orcamentoNoMes: orcamentoNoMes, gastosPorDono: gastosPorDono, situacaoDoOrcamento: situacaoDoOrcamento,
    orcamentosDoMes: orcamentosDoMes, avisosDeOrcamento: avisosDeOrcamento, primeiroMesCompleto: primeiroMesCompleto,
    mesDaPrimeiraMedia: mesDaPrimeiraMedia, temMedia: temMedia, mediasDoMes: mediasDoMes, mediaDoDono: mediaDoDono, diferencaDaMedia: diferencaDaMedia,
    problemasDoPlanejado: problemasDoPlanejado, itensDoPlanejado: itensDoPlanejado, itemDoPlanejado: itemDoPlanejado,
    planejadosQueContam: planejadosQueContam, planejadosVirtuais: planejadosVirtuais,
    PELA_MEDIA: PELA_MEDIA, mediaDaCategoria: mediaDaCategoria, previsaoPelaMedia: previsaoPelaMedia, saidaPelaMedia: saidaPelaMedia,
    pagoComVR: pagoComVR, saidaDosOrcamentos: saidaDosOrcamentos, itensQueVaoMexerNaDivida: itensQueVaoMexerNaDivida,
    saldoPrevisto: saldoPrevisto, entraESai: entraESai, linhaDoTempo: linhaDoTempo,
    TIPOS_CONTA: TIPOS_CONTA, contasDoSaldo: contasDoSaldo, vaiParaReserva: vaiParaReserva, faltaGuardar: faltaGuardar,
    ultimoMesComGasto: ultimoMesComGasto
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Regras; }


/*
  Cifra dos avisos no celular.

  Até chegar ao celular, o aviso passa pelos servidores do Google (Android) ou da
  Apple (iPhone). As normas pedem duas coisas: que o texto vá cifrado com a chave
  que o próprio celular criou, para só ele conseguir ler (RFC 8291 e 8188), e que
  cada envio vá assinado, para provar que saiu deste script (RFC 8292). O Apps
  Script não tem pronta a curva P-256 nem o AES-GCM, então as contas estão aqui,
  em JavaScript puro, e os testes conferem cada uma com os exemplos das normas e
  com o Node.

  Bytes são listas de números de 0 a 255. Nada aqui guarda nem anota chave.
*/
var Cifra = (function () {
  'use strict';

  /* ------------------------------------------------------- textos e bytes */

  function utf8(s) {
    var b = [], t = encodeURIComponent(String(s));
    for (var i = 0; i < t.length; i++) {
      if (t.charAt(i) !== '%') { b.push(t.charCodeAt(i)); continue; }
      b.push(parseInt(t.substr(i + 1, 2), 16));
      i += 2;
    }
    return b;
  }

  var LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  // Base64 no alfabeto dos endereços, sem o = do fim, como as normas pedem.
  function paraB64(b) {
    var s = '';
    for (var i = 0; i < b.length; i += 3) {
      var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      s += LETRAS.charAt(n >> 18) + LETRAS.charAt((n >> 12) & 63);
      if (i + 1 < b.length) s += LETRAS.charAt((n >> 6) & 63);
      if (i + 2 < b.length) s += LETRAS.charAt(n & 63);
    }
    return s;
  }

  function deB64(s) {
    var b = [], acumulado = 0, bits = 0;
    s = String(s || '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (var i = 0; i < s.length; i++) {
      var v = LETRAS.indexOf(s.charAt(i));
      if (v < 0) throw new Error('Texto que não é base64.');
      acumulado = ((acumulado << 6) | v) & 0xffffff;
      bits += 6;
      if (bits >= 8) { bits -= 8; b.push((acumulado >> bits) & 255); }
    }
    return b;
  }

  /* --------------------------------------------------- SHA-256, HMAC, HKDF */

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(dados) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var b = dados.slice(), n = dados.length, w = [];
    function giro(x, k) { return (x >>> k) | (x << (32 - k)); }
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var alto = Math.floor(n / 0x20000000), baixo = (n << 3) >>> 0;
    [alto, baixo].forEach(function (x) { b.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); });
    for (var p = 0; p < b.length; p += 64) {
      for (var i = 0; i < 64; i++) {
        if (i < 16) {
          w[i] = (b[p + i * 4] << 24) | (b[p + i * 4 + 1] << 16) | (b[p + i * 4 + 2] << 8) | b[p + i * 4 + 3];
        } else {
          var a = w[i - 15], c = w[i - 2];
          var s0 = giro(a, 7) ^ giro(a, 18) ^ (a >>> 3), s1 = giro(c, 17) ^ giro(c, 19) ^ (c >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
      }
      var v = h.slice();
      for (i = 0; i < 64; i++) {
        var S1 = giro(v[4], 6) ^ giro(v[4], 11) ^ giro(v[4], 25), escolha = (v[4] & v[5]) ^ (~v[4] & v[6]);
        var t1 = (v[7] + S1 + escolha + K[i] + w[i]) | 0;
        var S0 = giro(v[0], 2) ^ giro(v[0], 13) ^ giro(v[0], 22), maioria = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
        v = [(t1 + S0 + maioria) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
      }
      for (i = 0; i < 8; i++) h[i] = (h[i] + v[i]) | 0;
    }
    var res = [];
    h.forEach(function (x) { res.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); });
    return res;
  }

  function hmac(chave, dados) {
    var k = chave.length > 64 ? sha256(chave) : chave.slice();
    while (k.length < 64) k.push(0);
    return sha256(k.map(function (x) { return x ^ 0x5c; }).concat(sha256(k.map(function (x) { return x ^ 0x36; }).concat(dados))));
  }

  // HKDF com um bloco só: tudo o que o aviso precisa tem até 32 bytes.
  function derivar(sal, segredo, info, tamanho) {
    return hmac(hmac(sal, segredo), info.concat([1])).slice(0, tamanho);
  }

  /* ----------------------------------------------------------- AES-128-GCM */

  var CAIXA = null;
  function caixaS() {
    if (CAIXA) return CAIXA;
    var p = 1, q = 1, s = [];
    function giro8(x, n) { return ((x << n) | (x >> (8 - n))) & 255; }
    do {
      p = p ^ ((p << 1) & 255) ^ (p & 0x80 ? 0x1b : 0);
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
      if (q & 0x80) q ^= 0x09;
      s[p] = q ^ giro8(q, 1) ^ giro8(q, 2) ^ giro8(q, 3) ^ giro8(q, 4) ^ 0x63;
    } while (p !== 1);
    s[0] = 0x63;
    CAIXA = s;
    return s;
  }

  function abrirChave(chave) {
    var S = caixaS(), w = chave.slice(), r = 1;
    for (var i = 16; i < 176; i += 4) {
      var t = w.slice(i - 4, i);
      if (i % 16 === 0) {
        t = [S[t[1]] ^ r, S[t[2]], S[t[3]], S[t[0]]];
        r = (r << 1) ^ (r & 0x80 ? 0x11b : 0);
      }
      for (var j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
    }
    return w;
  }

  function aes(w, bloco) {
    var S = caixaS(), s = bloco.map(function (x, i) { return x ^ w[i]; });
    function dobro(x) { return ((x << 1) & 255) ^ (x & 0x80 ? 0x1b : 0); }
    for (var volta = 1; volta <= 10; volta++) {
      var t = [];
      for (var i = 0; i < 16; i++) t[i] = S[s[(i + (i % 4) * 4) % 16]];
      if (volta < 10) {
        for (var c = 0; c < 16; c += 4) {
          var a = t.slice(c, c + 4), todos = a[0] ^ a[1] ^ a[2] ^ a[3];
          for (var l = 0; l < 4; l++) t[c + l] = a[l] ^ todos ^ dobro(a[l] ^ a[(l + 1) % 4]);
        }
      }
      s = t.map(function (x, k) { return x ^ w[volta * 16 + k]; });
    }
    return s;
  }

  // Multiplicação do GCM, bit a bit: o aviso é pequeno e não precisa de tabela.
  function vezes(x, y) {
    var z = [0, 0, 0, 0], v = y.slice();
    for (var i = 0; i < 128; i++) {
      if ((x[i >> 5] >>> (31 - (i & 31))) & 1) z = [z[0] ^ v[0], z[1] ^ v[1], z[2] ^ v[2], z[3] ^ v[3]];
      var sai = v[3] & 1;
      v = [v[0] >>> 1, (v[1] >>> 1) | (v[0] << 31), (v[2] >>> 1) | (v[1] << 31), (v[3] >>> 1) | (v[2] << 31)];
      if (sai) v[0] ^= 0xe1000000;
    }
    return z;
  }

  function palavras(b, i) {
    var r = [];
    for (var k = 0; k < 4; k++) r.push(((b[i + k * 4] || 0) << 24) | ((b[i + k * 4 + 1] || 0) << 16) | ((b[i + k * 4 + 2] || 0) << 8) | (b[i + k * 4 + 3] || 0));
    return r;
  }

  // Devolve o texto cifrado com o selo de 16 bytes no fim.
  function aesGcm(chave, nonce, texto) {
    var w = abrirChave(chave), H = palavras(aes(w, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 0);
    function contador(n) { return aes(w, nonce.concat([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])); }
    var sai = [], y = [0, 0, 0, 0], i;
    function juntar(p) { y = vezes([y[0] ^ p[0], y[1] ^ p[1], y[2] ^ p[2], y[3] ^ p[3]], H); }
    for (i = 0; i < texto.length; i += 16) {
      var fluxo = contador(2 + i / 16);
      for (var k = 0; k < 16 && i + k < texto.length; k++) sai.push(texto[i + k] ^ fluxo[k]);
    }
    for (i = 0; i < sai.length; i += 16) juntar(palavras(sai.slice(i, i + 16), 0));
    juntar([0, 0, 0, sai.length * 8]);
    var selo = contador(1), res = sai.slice();
    for (i = 0; i < 16; i++) res.push(((y[i >> 2] >>> (24 - (i % 4) * 8)) & 255) ^ selo[i]);
    return res;
  }

  /* ---------------------------------------------------------- curva P-256 */

  // Os números grandes só são montados no primeiro uso: se um dia o Apps Script não os
  // aceitar, falha o aviso, e nunca o resto do script.
  var CURVA = null;
  function curva() {
    if (CURVA) return CURVA;
    var N = function (x) { return BigInt(x); };
    CURVA = {
      p: N('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
      n: N('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
      b: N('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
      x: N('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
      y: N('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
      zero: N(0), um: N(1), dois: N(2), tres: N(3), quatro: N(4), oito: N(8)
    };
    return CURVA;
  }

  function resto(a, m) { var r = a % m; return r < curva().zero ? r + m : r; }

  function inverso(a, m) {
    var C = curva(), x = resto(a, m), y = m, u = C.um, v = C.zero;
    while (y) {
      var q = x / y, t = x - q * y;
      x = y; y = t;
      t = u - q * v;
      u = v; v = t;
    }
    return resto(u, m);
  }

  // Pontos em coordenadas de Jacobi, [X, Y, Z], para não inverter a cada passo.
  function dobrar(P) {
    var C = curva(), p = C.p, X = P[0], Y = P[1], Z = P[2];
    if (!Y || !Z) return [C.zero, C.um, C.zero];
    var d = Z * Z % p, g = Y * Y % p, b = X * g % p, a = C.tres * (X - d) * (X + d) % p;
    var x = resto(a * a - C.oito * b, p);
    return [x, resto(a * (C.quatro * b - x) - C.oito * g * g, p), resto((Y + Z) * (Y + Z) - g - d, p)];
  }

  function somar(P, Q) {
    var C = curva(), p = C.p;
    if (!P[2]) return Q;
    if (!Q[2]) return P;
    var z1 = P[2] * P[2] % p, z2 = Q[2] * Q[2] % p, u1 = P[0] * z2 % p, u2 = Q[0] * z1 % p;
    var s1 = P[1] * z2 * Q[2] % p, s2 = Q[1] * z1 * P[2] % p;
    if (u1 === u2) return s1 === s2 ? dobrar(P) : [C.zero, C.um, C.zero];
    var h = resto(u2 - u1, p), i = C.quatro * h * h % p, j = h * i % p, r = resto(C.dois * (s2 - s1), p), v = u1 * i % p;
    var x = resto(r * r - j - C.dois * v, p);
    return [x, resto(r * (v - x) - C.dois * s1 * j, p), C.dois * h * P[2] * Q[2] % p];
  }

  function multiplicar(k, ponto) {
    var C = curva(), P = ponto ? [ponto[0], ponto[1], C.um] : [C.x, C.y, C.um], R = [C.zero, C.um, C.zero];
    var bits = k.toString(2);
    for (var i = 0; i < bits.length; i++) {
      R = dobrar(R);
      if (bits.charAt(i) === '1') R = somar(R, P);
    }
    if (!R[2]) throw new Error('Ponto fora da curva.');
    var z = inverso(R[2], C.p), z2 = z * z % C.p;
    return [R[0] * z2 % C.p, R[1] * z2 * z % C.p];
  }

  function deBytes(b) {
    var h = '0x';
    b.forEach(function (x) { h += (x < 16 ? '0' : '') + x.toString(16); });
    return BigInt(h);
  }

  function para32(n) {
    var h = n.toString(16), b = [];
    while (h.length < 64) h = '0' + h;
    for (var i = 0; i < 64; i += 2) b.push(parseInt(h.substr(i, 2), 16));
    return b;
  }

  function pontoParaBytes(P) { return [4].concat(para32(P[0]), para32(P[1])); }

  // A chave que vem do celular é conferida antes de qualquer conta: tem de estar na curva.
  function pontoDeBytes(b) {
    var C = curva();
    if (b.length !== 65 || b[0] !== 4) throw new Error('Chave do celular em formato desconhecido.');
    var x = deBytes(b.slice(1, 33)), y = deBytes(b.slice(33));
    if (x >= C.p || y >= C.p || resto(y * y - x * x * x + C.tres * x - C.b, C.p) !== C.zero) throw new Error('Chave do celular fora da curva.');
    return [x, y];
  }

  // Par de chaves a partir de 32 bytes sorteados. Devolve null no sorteio que não serve
  // (um em cada 2 elevado a 32), para quem chamou sortear de novo.
  function parDeChaves(sorteio) {
    var C = curva(), d = deBytes(sorteio);
    if (sorteio.length !== 32 || d === C.zero || d >= C.n) return null;
    return { privada: sorteio.slice(), publica: pontoParaBytes(multiplicar(d)) };
  }

  // Segredo que só este par e o celular conseguem calcular (ECDH).
  function segredoComum(privada, publicaDoOutro) { return para32(multiplicar(deBytes(privada), pontoDeBytes(publicaDoOutro))[0]); }

  // Assinatura ES256: r e s, 32 bytes cada. O número de uso único sai da chave e do texto
  // (RFC 6979), e não de um sorteio: repetir um deles entregaria a chave.
  function assinar(privada, texto) {
    var C = curva(), d = deBytes(privada), resumo = sha256(texto), h = resto(deBytes(resumo), C.n), base = privada.concat(para32(h));
    var V = [], k = [];
    for (var i = 0; i < 32; i++) { V.push(1); k.push(0); }
    k = hmac(k, V.concat([0], base)); V = hmac(k, V);
    k = hmac(k, V.concat([1], base)); V = hmac(k, V);
    for (;;) {
      V = hmac(k, V);
      var u = deBytes(V);
      if (u > C.zero && u < C.n) {
        var r = multiplicar(u)[0] % C.n, s = r ? inverso(u, C.n) * (h + r * d) % C.n : C.zero;
        if (r && s) return para32(r).concat(para32(s));
      }
      k = hmac(k, V.concat([0])); V = hmac(k, V);
    }
  }

  /* --------------------------------------------------------------- o aviso */

  // Cartão de identidade do envio (JWT): para qual servidor é, até quando vale e quem manda.
  function cartao(origem, contato, vence, chaves) {
    var texto = paraB64(utf8('{"typ":"JWT","alg":"ES256"}')) + '.' + paraB64(utf8(JSON.stringify({ aud: origem, exp: vence, sub: contato })));
    return texto + '.' + paraB64(assinar(chaves.privada, utf8(texto)));
  }

  // O corpo do envio, que só o celular dono das chaves abre. "passagem" é um par de chaves
  // usado uma vez só, e "sal" são 16 bytes sorteados.
  function lacrar(texto, chaveDoCelular, segredoDoCelular, passagem, sal) {
    var info = utf8('WebPush: info').concat([0], chaveDoCelular, passagem.publica);
    var ikm = derivar(segredoDoCelular, segredoComum(passagem.privada, chaveDoCelular), info, 32);
    var cek = derivar(sal, ikm, utf8('Content-Encoding: aes128gcm').concat([0]), 16);
    var nonce = derivar(sal, ikm, utf8('Content-Encoding: nonce').concat([0]), 12);
    return sal.concat([0, 0, 16, 0, 65], passagem.publica, aesGcm(cek, nonce, utf8(texto).concat([2])));
  }

  return {
    utf8: utf8, paraB64: paraB64, deB64: deB64, sha256: sha256, hmac: hmac, derivar: derivar, aesGcm: aesGcm,
    parDeChaves: parDeChaves, pontoDeBytes: pontoDeBytes, segredoComum: segredoComum, assinar: assinar, cartao: cartao, lacrar: lacrar
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Cifra; }


/*
  O que os avisos do celular dizem.

  Aqui só se escreve: recebe a planilha de antes e a de depois, já lidas pelas
  Regras, e devolve o título, o texto e a tela que abre no toque. Quem guarda, junta
  e envia é o script/avisos.js.
*/
var Frases = (function () {
  'use strict';

  var ELE = { Eduardo: 'ele', Geovana: 'ela' }, DELE = { Eduardo: 'dele', Geovana: 'dela' };
  var NOMES_NA_LISTA = 3;

  function outraPessoa(p) { return p === 'Eduardo' ? 'Geovana' : 'Eduardo'; }
  function maiuscula(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // "R$ 1.234,50", com um espaço que não quebra: o número não fica sozinho na outra linha.
  function dinheiro(c) {
    var a = Math.abs(Math.round(c)), inteiro = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (c < 0 ? '-' : '') + 'R$\u00a0' + inteiro + ',' + Regras.pad(a % 100);
  }

  // Nome comprido é cortado sem partir um emoji no meio.
  function cortar(s, n) {
    var letras = Array.from(String(s || '').replace(/\s+/g, ' ').trim());
    return letras.length > n ? letras.slice(0, n - 1).join('').trim() + '…' : letras.join('');
  }

  // "Mercado, Farmácia e Padaria". Nome repetido vira um só, com a conta: "Mercado (2)".
  // Passando de três, os outros viram "e mais 2".
  function lista(nomes, quantos) {
    var vezes = {}, ordem = [];
    nomes.forEach(function (n) {
      var nome = cortar(n || 'sem nome', 30);
      if (!vezes[nome]) { vezes[nome] = 0; ordem.push(nome); }
      vezes[nome]++;
    });
    var max = quantos || NOMES_NA_LISTA, vistos = ordem.length > max ? ordem.slice(0, max) : ordem, ficam = 0;
    var partes = vistos.map(function (n) { ficam += vezes[n]; return vezes[n] > 1 ? n + ' (' + vezes[n] + ')' : n; });
    if (ordem.length > vistos.length) partes.push('mais ' + (nomes.length - ficam));
    return partes.length < 2 ? partes.join('') : partes.slice(0, -1).join(', ') + ' e ' + partes[partes.length - 1];
  }

  /* ------------------------------------------------------- quem deve a quem */

  // Como fica o "quem deve a quem" para quem lê. Sem mudança, não diz nada.
  function saldo(antes, depois, leitor) {
    var autor = outraPessoa(leitor), quanto = dinheiro(Math.abs(depois));
    if (antes === depois) return '';
    if (!depois) return 'Agora ninguém deve nada a ninguém.';
    if ((depois > 0 ? 'Geovana' : 'Eduardo') === leitor) return 'Agora você deve ' + quanto + ' a ' + ELE[autor] + '.';
    var diminuiu = antes * depois > 0 && Math.abs(depois) < Math.abs(antes);
    return diminuiu ? maiuscula(ELE[autor]) + ' ainda te deve ' + quanto + '.' : 'Agora ' + ELE[autor] + ' deve ' + quanto + ' a você.';
  }

  /* ---------------------------------------------------- o que mexe com quem */

  function ehGasto(x) { return x.tipo === 'despesa' || x.tipo === 'receita'; }

  // O lançamento mexe com a pessoa quando é do casal, é dela, ou sai (ou entra) numa
  // conta ou num cartão dela. O acerto fica de fora: tem o aviso dele no Início.
  function mexeCom(x, pessoa) {
    if (!x || x.tipo === 'acerto') return false;
    return x._dono === pessoa || x._destDono === pessoa || (ehGasto(x) && (x.deQuem === Regras.CASAL || x.deQuem === pessoa));
  }

  function parteDe(x, pessoa) { return pessoa === 'Eduardo' ? x.e : x.g; }

  // Uma compra parcelada é uma coisa só para quem lê: as parcelas somadas, com o código
  // da primeira. O mês de recorrência que ainda não aconteceu não conta: ele avisa quando
  // alguém confirma.
  function somar(ctx, chave, codigos) {
    var ls = ctx.linhas.filter(function (l) { return codigos[l.codigo] || (l.compra && l.compra === chave); });
    if (!ls.length) return null;
    ls.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
    var p = ls[0], x = Object.assign({}, p, { c: 0, e: 0, g: 0, n: ls.length });
    if (p.recorrencia && Regras.statusDoItem(p, ctx.hoje) !== 'efetivado') return null;
    ls.forEach(function (l) { x.c += l._c; x.e += l._e; x.g += l._g; });
    return x;
  }

  function mudou(a, d) {
    return ['c', 'e', 'g', 'deQuem', 'conta', 'destino', 'tipo'].some(function (k) { return a[k] !== d[k]; });
  }

  // O que a pessoa fez com cada compra: { v: verbo, a: como era, d: como ficou }.
  function mudancas(codigos, antes, depois, leitor) {
    function porCodigo(ctx) { var m = {}; ctx.linhas.forEach(function (l) { m[l.codigo] = l; }); return m; }
    var era = porCodigo(antes), ficou = porCodigo(depois), grupos = {}, ordem = [];
    codigos.forEach(function (c) {
      var chave = (ficou[c] && ficou[c].compra) || (era[c] && era[c].compra) || c;
      if (!grupos[chave]) { grupos[chave] = {}; ordem.push(chave); }
      grupos[chave][c] = true;
    });
    var pares = ordem.map(function (k) { return { a: somar(antes, k, grupos[k]), d: somar(depois, k, grupos[k]) }; });
    // Apagou e lançou de novo com o mesmo nome: foi uma correção, e não duas coisas.
    pares.forEach(function (novo) {
      if (novo.a || !novo.d) return;
      var iguais = pares.filter(function (p) { return p.a && !p.d && p.a.tipo === novo.d.tipo && p.a.nome.toLowerCase() === novo.d.nome.toLowerCase(); });
      var par = iguais.filter(function (p) { return p.a.c === novo.d.c; })[0] || iguais[0];
      if (par) { novo.a = par.a; par.a = null; }
    });
    return pares.map(function (p) {
      var a = p.a, d = p.d, antesMexia = mexeCom(a, leitor);
      if (!antesMexia && !mexeCom(d, leitor)) return null;
      if (!d) return { v: 'apagou', a: a, d: null };
      if (!a) return { v: foiConfirmado(depois, d) ? 'pagou' : 'lançou', a: null, d: d };
      if (antesMexia && !d._ehCartao && a.situacao === 'previsto' && d.situacao === 'efetivado') return { v: 'pagou', a: a, d: d };
      if (!mudou(a, d)) return null;
      // Para quem lê, o que não era da conta dela e passou a ser é novidade.
      return { v: antesMexia ? 'mudou' : 'lançou', a: a, d: d };
    }).filter(Boolean);
  }

  // O mês de uma recorrência que já existia foi confirmado. Se a recorrência nasceu junto,
  // a pessoa estava lançando.
  function foiConfirmado(ctx, d) {
    var rec = d.recorrencia && ctx.recsPorCodigo[d.recorrencia];
    return !!rec && String((rec._bruta || rec).criadoEm || '') !== String(d.criadoEm || '');
  }

  /* ----------------------------------------------------- um lançamento só */

  function tituloDeUm(autor, m) {
    // O ajuste pode ser para mais ou para menos, e o sinal faz falta.
    var x = m.d || m.a, quanto = ', ' + dinheiro(x.tipo === 'ajuste' ? x.c : Math.abs(x.c)), nome = cortar(x.nome || x.tipo, 40), v = m.v;
    if (x.tipo === 'pagamento de fatura') {
      return autor + (v === 'apagou' ? ' apagou o pagamento da fatura ' : v === 'mudou' ? ' mudou o pagamento da fatura ' : ' pagou a fatura ') + cortar(x.destino, 30) + quanto;
    }
    if (x.tipo === 'despesa' && x.c < 0) nome = 'o estorno de ' + nome;
    if (v === 'pagou') {
      v = x.tipo === 'receita' ? (x._dono === autor ? 'recebeu' : 'confirmou') : x._dono === autor ? 'pagou' : 'confirmou o pagamento de';
      // Dinheiro entre contas não é conta paga.
      if (!ehGasto(x)) v = 'confirmou';
    }
    return autor + ' ' + v + ' ' + nome + quanto;
  }

  function lugar(x) { return x._ehCartao ? 'no seu cartão' : 'na sua conta'; }
  // "Conta Inter" depois de "na sua conta" diria conta duas vezes.
  function soNome(conta) { return String(conta || '').replace(/^(conta|cartão)\s+/i, ''); }

  // "e repete todo mês", ou até quando, no lançamento que inaugura uma recorrência.
  function repeticao(rec) {
    if (Regras.ehData(rec.fim)) return 'e repete até ' + Regras.mesCurto(Regras.mesDe(rec.fim));
    return rec.frequencia === 'anual' ? 'e repete todo ano' : 'e repete todo mês';
  }

  // De quem é e quanto toca a quem lê: "Do casal, sua parte é R$ 100,00."
  function deQuem(autor, leitor, x, rec) {
    var entra = x.tipo === 'receita', parte = parteDe(x, leitor), onde = x._dono === leitor ? lugar(x) : '';
    var vezes = x.n > 1 ? 'em ' + x.n + 'x' : '';
    if (x.deQuem === Regras.CASAL) {
      var comeco = [vezes, entra ? 'entrada do casal' : 'do casal', onde, rec ? repeticao(rec) : ''].filter(Boolean);
      var sua = parte ? 'sua parte é ' + dinheiro(Math.abs(parte)) + '.' : 'e a sua parte é zero.';
      return comeco.length === 1 ? maiuscula(comeco[0]) + ', ' + sua : maiuscula(comeco.join(', ')) + '. ' + maiuscula(sua.replace(/^e a /, 'a '));
    }
    var dono = x.deQuem === leitor ? (entra ? 'sua' : 'seu') : DELE[autor];
    return maiuscula([vezes, onde, (vezes || onde ? 'e ' : '') + (entra ? 'a entrada é só ' : 'o gasto é só ') + dono, rec ? repeticao(rec) : ''].filter(Boolean).join(', ')) + '.';
  }

  function entreContas(leitor, x) {
    if (x.tipo === 'pagamento de fatura') return 'Saiu da sua conta ' + soNome(x.conta) + '.';
    if (x.tipo === 'transferência') return 'Da sua conta ' + soNome(x.conta) + ' para ' + x.destino + '.';
    return maiuscula(lugar(x)) + ' ' + soNome(x.conta) + '.';
  }

  function oQueMudou(autor, leitor, a, d) {
    var f = [], antes = parteDe(a, leitor), agora = parteDe(d, leitor);
    if (a.tipo !== d.tipo) f.push(d.tipo === 'receita' ? 'Agora é uma entrada.' : 'Agora é um gasto.');
    if (a.c !== d.c) f.push('Era ' + dinheiro(Math.abs(a.c)) + '.');
    if (a.conta !== d.conta) {
      f.push(d._dono === leitor ? 'Agora é ' + lugar(d) + ' ' + soNome(d.conta) + '.' : a._dono === leitor ? 'Não é mais ' + lugar(a) + ' ' + soNome(a.conta) + '.'
        : 'Agora é ' + (d._ehCartao ? 'no cartão ' : 'na conta ') + soNome(d.conta) + '.');
    }
    if (!ehGasto(d)) return f.join(' ');
    if (a.deQuem !== d.deQuem) {
      f.push(d.deQuem === Regras.CASAL ? 'Agora é do casal, e a sua parte é ' + dinheiro(Math.abs(agora)) + '.'
        : 'Agora é só ' + (d.deQuem === leitor ? 'seu.' : DELE[autor] + '.') + (antes ? ' A sua parte era ' + dinheiro(Math.abs(antes)) + '.' : ''));
    } else if (antes !== agora) {
      f.push(a.c !== d.c ? 'Sua parte passou a ' + dinheiro(Math.abs(agora)) + '.' : 'Sua parte era ' + dinheiro(Math.abs(antes)) + ' e agora é ' + dinheiro(Math.abs(agora)) + '.');
    }
    return f.join(' ');
  }

  function oQueSaiu(leitor, a, depois) {
    var f = [], rec = a.recorrencia && depois.recsPorCodigo[a.recorrencia], parte = ehGasto(a) ? parteDe(a, leitor) : 0;
    if (rec && rec._conta && !a._ehCartao) {
      var p = Regras.periodo(rec, a.data), de = p.length === 4 ? p + '-01-01' : p + '-01', ate = p.length === 4 ? p + '-12-31' : Regras.ultimoDiaDoMes(p);
      if (Regras.ocorrenciasVirtuais(depois, de, ate, function (r) { return r === rec; }).some(function (o) { return o.situacao === 'previsto'; })) f.push('O mês voltou a esperar confirmação.');
    }
    if (parte) f.push('Sua parte era ' + dinheiro(Math.abs(parte)) + '.');
    else if (a._dono === leitor) f.push('Estava ' + lugar(a) + ' ' + soNome(a.conta) + '.');
    return f.join(' ');
  }

  function textoDeUm(autor, leitor, m, depois) {
    if (m.v === 'apagou') return oQueSaiu(leitor, m.a, depois);
    if (m.v === 'mudou') return oQueMudou(autor, leitor, m.a, m.d);
    var d = m.d, rec = d.recorrencia && depois.recsPorCodigo[d.recorrencia];
    var f = [ehGasto(d) ? deQuem(autor, leitor, d, m.v === 'lançou' ? rec : null) : entreContas(leitor, d)];
    if (Regras.statusDoItem(d, depois.hoje) === 'previsto') f.push('Previsto para ' + Regras.dataCurta(d.data) + '.');
    return f.join(' ');
  }

  /* ------------------------------------------------------ vários de uma vez */

  function soma(ms, qual) { return ms.reduce(function (s, m) { return s + qual(m.d || m.a); }, 0); }
  function nomes(ms) { return ms.map(function (m) { return (m.d || m.a).nome || (m.d || m.a).tipo; }); }

  function varios(autor, leitor, ms) {
    var n = ms.length, verbos = {};
    ms.forEach(function (m) { verbos[m.v] = true; });
    var quais = Object.keys(verbos), novos = !verbos.mudou && !verbos.apagou;
    var soGastos = ms.every(function (m) { var x = m.d || m.a; return x.tipo === 'despesa' && x.c > 0; });
    var total = ', ' + dinheiro(soma(ms, function (x) { return x.c; })), parte = soma(ms, function (x) { return ehGasto(x) ? parteDe(x, leitor) : 0; });
    if (!novos && quais.length > 1) {
      var partes = [['Lançou ', ['lançou', 'pagou']], ['Mudou ', ['mudou']], ['Apagou ', ['apagou']]].map(function (p) {
        var destes = ms.filter(function (m) { return p[1].indexOf(m.v) >= 0; });
        return destes.length ? p[0] + lista(nomes(destes), 2) + '.' : '';
      });
      return { titulo: autor + ' mexeu em ' + n + ' lançamentos', texto: partes.filter(Boolean).join(' '), verbo: 'mexeu' };
    }
    var texto = lista(nomes(ms)) + '.';
    if (verbos.mudou) return { titulo: autor + ' mudou ' + n + ' lançamentos', texto: texto, verbo: 'mudou' };
    if (verbos.apagou) return { titulo: autor + ' apagou ' + n + ' lançamentos' + (soGastos ? total : ''), texto: texto + (soGastos && parte ? ' Sua parte era ' + dinheiro(parte) + '.' : ''), verbo: 'apagou' };
    if (!soGastos) return { titulo: autor + ' fez ' + n + ' lançamentos', texto: texto, verbo: 'fez' };
    var pagos = quais.length === 1 && verbos.pagou, dele = ms.every(function (m) { return m.d._dono === autor; });
    var lugares = ms.map(function (m) { return m.d._dono === leitor ? lugar(m.d) : ''; }), noMesmo = lugares.every(function (l) { return l === lugares[0]; });
    return {
      titulo: autor + (pagos ? (dele ? ' pagou ' + n + ' contas' : ' confirmou ' + n + ' pagamentos') : ' lançou ' + n + ' gastos') + total,
      texto: texto + (parte ? ' Sua parte é ' + dinheiro(parte) + '.' : noMesmo && lugares[0] ? ' São só ' + DELE[autor] + ', ' + lugares[0] + '.' : ''),
      verbo: pagos ? (dele ? 'pagou' : 'confirmou') : 'lancou'
    };
  }

  /* ---------------------------------------------------------------- o aviso */

  // O aviso para uma pessoa sobre tudo o que a outra fez desde o último. É null quando,
  // no fim das contas, nada mudou para quem lê.
  function doOutro(autor, codigos, antes, depois) {
    var leitor = outraPessoa(autor), ms = mudancas(codigos, antes, depois, leitor);
    if (!ms.length) return null;
    var um = ms.length === 1 ? { titulo: tituloDeUm(autor, ms[0]), texto: textoDeUm(autor, leitor, ms[0], depois), verbo: '' } : varios(autor, leitor, ms);
    var abrir = ms.filter(function (m) { return m.d; }).map(function (m) { return m.d.codigo; }).slice(0, 120);
    return {
      titulo: um.titulo,
      texto: [um.texto, saldo(Regras.divida(antes).total, Regras.divida(depois).total, leitor)].filter(Boolean).join(' '),
      // O que foi apagado não abre: o toque mostra como ficou quem deve a quem.
      rota: abrir.length ? 'aviso/' + abrir.map(encodeURIComponent).join('.') + (ms.length > 1 ? '/' + um.verbo : '') : 'divida'
    };
  }

  /* -------------------------------------------------------- contas a pagar */

  // O que a pessoa tem de pagar até hoje: o mesmo que está em Falta pagar, no Início,
  // saindo de conta ou de cartão dela. O que entra sozinho não está lá.
  function contasParaPagar(ctx, pessoa) {
    var hoje = ctx.hoje, mes = Regras.mesDe(hoje);
    var itens = Regras.faltaPagarReceber(ctx, mes).filter(function (it) { return it.tipo !== 'receita' && it._dono === pessoa && it.data <= hoje; }).map(function (it) {
      return { nome: it.nome || it.tipo, valor: it._c, data: it.data, conta: it.conta, destino: it.destino, ehCartao: it._ehCartao, cerca: !!it.estimado, planejado: !!it.planejado, tipo: it.tipo,
        rota: 'pagar/' + encodeURIComponent(it.codigo) };
    });
    // Quem paga a fatura é o dono da conta de onde ela sai, mesmo que o cartão seja do outro.
    var faturas = Regras.faturasAPagar(ctx, mes).filter(function (f) { return (ctx.contas[f.cartao.contaPaga] || f.cartao).dono === pessoa && f.estado === 'fechada' && f.vencimento <= hoje; }).map(function (f) {
      return { nome: 'Fatura ' + f.cartao.nome, valor: f.restante, data: f.vencimento, conta: f.cartao.contaPaga, destino: '', ehCartao: false, cerca: false, planejado: false, tipo: 'fatura',
        rota: 'pagar/' + encodeURIComponent(f.cartao.nome) + '/' + f.mes };
    });
    return itens.concat(faturas).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  }

  // O lembrete da manhã. Volta todo dia enquanto a conta não for marcada como paga.
  function lembrete(contas, hoje) {
    if (!contas.length) return null;
    var de = contas.filter(function (c) { return c.data === hoje; }), atrasadas = contas.filter(function (c) { return c.data < hoje; });
    var total = contas.reduce(function (s, c) { return s + c.valor; }, 0), cerca = contas.some(function (c) { return c.cerca; }) ? 'cerca de ' : '';
    if (contas.length > 1) {
      var fim = ' Toque para ver e marcar as pagas.', n = contas.length + ' contas', nomesDe = function (cs) { return lista(cs.map(function (c) { return c.nome; })); };
      if (!atrasadas.length) return { titulo: 'Hoje vencem ' + n + ', ' + cerca + dinheiro(total), texto: nomesDe(de) + '.' + fim, rota: 'pagar' };
      if (!de.length) return { titulo: n + ' já venceram, ' + cerca + dinheiro(total), texto: nomesDe(atrasadas) + '.' + fim, rota: 'pagar' };
      return { titulo: n + ' para pagar, ' + cerca + dinheiro(total), rota: 'pagar',
        texto: (de.length > 1 ? 'Hoje vencem ' : 'Hoje vence ') + nomesDe(de) + (atrasadas.length > 1 ? '. Já venceram ' : '. Já venceu ') + nomesDe(atrasadas) + '.' + fim };
    }
    var c = contas[0], quanto = ', ' + cerca + dinheiro(c.valor), nome = cortar(c.nome, 40), passou = c.data < hoje;
    var dia = !passou ? 'hoje' : Regras.difDias(c.data, hoje) === 1 ? 'ontem' : 'em ' + Regras.dataCurta(c.data);
    var sai = c.conta ? 'Sai ' + (c.ehCartao ? 'do seu cartão ' : 'da sua conta ') + soNome(c.conta) + '. ' : '';
    if (c.planejado) return { titulo: nome + ', planejado para ' + dia.replace(/^em /, '') + quanto, texto: sai + 'Se já comprou, toque aqui para confirmar.', rota: c.rota };
    if (c.tipo === 'transferência' || c.tipo === 'acerto') {
      return { titulo: passou ? nome + ' era para ' + dia.replace(/^em /, '') + quanto : 'Hoje tem ' + nome + quanto,
        texto: 'Da sua conta ' + soNome(c.conta) + ' para ' + c.destino + '. Depois de fazer, toque aqui para confirmar.', rota: c.rota };
    }
    return passou ? { titulo: nome + ' venceu ' + dia + quanto, texto: sai + 'Se já pagou, toque aqui para marcar como paga.', rota: c.rota }
      : { titulo: 'Hoje vence ' + nome + quanto, texto: sai + 'Depois de pagar, toque aqui para marcar como paga.', rota: c.rota };
  }

  function boasVindas(pessoa) {
    var outro = outraPessoa(pessoa);
    return { titulo: 'Avisos ligados', texto: 'Você vai saber quando ' + (outro === 'Geovana' ? 'a ' : 'o ') + outro + ' lançar algo que mexe com você.', rota: 'inicio' };
  }

  return {
    outraPessoa: outraPessoa, dinheiro: dinheiro, cortar: cortar, lista: lista, saldo: saldo, mexeCom: mexeCom,
    doOutro: doOutro, contasParaPagar: contasParaPagar, lembrete: lembrete, boasVindas: boasVindas
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Frases; }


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
  - cria sozinho as abas de orçamentos e de planejados numa planilha que ainda não tem.
*/

/** @OnlyCurrentDoc */

var FUSO = 'America/Sao_Paulo';
var DONO_DA_PLANILHA = 'Eduardo';
var VERSAO_DO_SCRIPT = '2026-12-28.2';
var CAMPOS_CARIMBO = ['criadoPor', 'criadoEm', 'alteradoPor', 'alteradoEm'];

var DEF = {
  lancamentos: { aba: 'lançamentos', chave: 'codigo', prefixo: 'L', colunas: [
    ['codigo', 'código', 'texto', 95], ['data', 'data', 'data', 90], ['tipo', 'tipo', 'texto', 140],
    ['nome', 'nome', 'texto', 160], ['categoria', 'categoria', 'texto', 115], ['valor', 'valor', 'numero', 95],
    ['conta', 'conta ou cartão', 'texto', 145], ['destino', 'destino', 'texto', 145], ['fatura', 'fatura', 'mes', 85],
    ['deQuem', 'de quem', 'texto', 85], ['parteE', 'parte Eduardo', 'numero', 100], ['parteG', 'parte Geovana', 'numero', 100],
    ['situacao', 'situação', 'texto', 85], ['parcela', 'parcela', 'texto', 70], ['compra', 'compra', 'texto', 95],
    ['recorrencia', 'recorrência', 'texto', 95], ['obs', 'observação', 'texto', 180],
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
  // Gasto planejado: nasce desligado; "lançamento" guarda o código do que foi lançado quando ele se confirmou.
  planejados: { aba: 'planejados', chave: 'codigo', prefixo: 'P', nova: true, colunas: [
    ['codigo', 'código', 'texto', 95], ['nome', 'nome', 'texto', 160], ['categoria', 'categoria', 'texto', 115],
    ['valor', 'valor estimado', 'numero', 110], ['data', 'data', 'data', 90], ['conta', 'conta ou cartão', 'texto', 145],
    ['parcelas', 'parcelas', 'numero', 75], ['deQuem', 'de quem', 'texto', 85], ['pctE', '% Eduardo', 'numero', 85],
    ['obs', 'observação', 'texto', 180], ['ligado', 'ligado', 'texto', 70], ['lancamento', 'lançamento', 'texto', 105],
    ['criadoPor', 'criado por', 'texto', 90], ['criadoEm', 'criado em', 'momento', 135],
    ['alteradoPor', 'alterado por', 'texto', 90], ['alteradoEm', 'alterado em', 'momento', 135]
  ] },
  configuracoes: { aba: 'configurações', chave: 'chave', colunas: [
    ['chave', 'configuração', 'texto', 260], ['valor', 'valor', 'livre', 120], ['explicacao', 'explicação', 'texto', 520]
  ] }
};
var ORDEM_ABAS = ['lancamentos', 'recorrencias', 'contas', 'cartoes', 'categorias', 'orcamentos', 'planejados', 'configuracoes'];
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

function objetoDaLinha(arr, mapa, def) {
  var obj = {}, vals = [];
  def.colunas.forEach(function (c) {
    var idx = mapa[c[0]];
    var v = idx === undefined ? '' : paraTransporte(arr[idx], c[2], c[0]);
    obj[c[0]] = v;
    vals.push(v);
  });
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
  ORDEM_ABAS.forEach(function (n) { t[n] = lerAba(ss, n); });
  return t;
}

function abasParaRegras(t) {
  return {
    config: Regras.configDasLinhas(t.configuracoes.linhas),
    categorias: t.categorias.linhas, contas: t.contas.linhas, cartoes: t.cartoes.linhas,
    recorrencias: t.recorrencias.linhas, lancamentos: t.lancamentos.linhas, orcamentos: t.orcamentos.linhas,
    planejados: t.planejados.linhas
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
  return a || b || c || d || e;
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

// Compara com as somas que o celular conhece e manda só os grupos que mudaram.
function montarDiferenca(t, conhecidos) {
  var abas = {};
  ORDEM_ABAS.forEach(function (nome) {
    var grupos = {};
    t[nome].linhas.forEach(function (l) {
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
      (grupos[g] || []).forEach(function (l) { linhas.push(semInternos(l)); });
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
  return { ok: true, hoje: hoje, agora: agora, versao: VERSAO_DO_SCRIPT, versaoDados: versao, avisos: chaveDosAvisos(), abas: montarDiferenca(t, req.grupos) };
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
  return obj;
}

// Troca um nome de conta, cartão ou categoria em todas as linhas que o usam.
function renomearReferencias(ss, abaOrigem, de, para, quem, agora) {
  var alvos = abaOrigem === 'categorias'
    ? [['lancamentos', ['categoria']], ['recorrencias', ['categoria']], ['orcamentos', ['categoria']], ['planejados', ['categoria']]]
    : [['lancamentos', ['conta', 'destino']], ['recorrencias', ['conta']], ['cartoes', ['contaPaga']], ['planejados', ['conta']]];
  alvos.forEach(function (alvo) {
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
  return { ok: true, hoje: hoje, agora: agora, versao: VERSAO_DO_SCRIPT, versaoDados: versao, avisos: chaveDosAvisos(), aplicados: aplicados, conflitos: conflitos, abas: montarDiferenca(depois, req.grupos) };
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
  if (nome === 'configuracoes') { marcarMudanca(); return; }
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

    if (nome === 'lancamentos' || nome === 'recorrencias' || nome === 'orcamentos' || nome === 'planejados') {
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
  if (tipo === 'numero') return (campo === 'pctE' || campo === 'fechamento' || campo === 'vencimento' || campo === 'parcelas') ? '0' : '#,##0.00';
  if (tipo === 'texto') return '@';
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
  planejados: { deQuem: ['Casal', 'Eduardo', 'Geovana'], ligado: ['sim', 'não'] }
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
  ORDEM_ABAS.forEach(function (nome, i) { montarAba(ss, nome, i); });
  var semUso = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (semUso && semUso.getLastRow() === 0 && ss.getSheets().length > ORDEM_ABAS.length) ss.deleteSheet(semUso);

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
  ['lancamentos', 'recorrencias', 'contas', 'cartoes', 'categorias', 'orcamentos', 'planejados'].forEach(function (nome) {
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
  var r = ui.alert('Apagar dados de teste', 'Isso apaga todos os lançamentos, recorrências, orçamentos, planejados, contas e cartões e zera as configurações. As categorias ficam. Use só antes do ponto de partida. Continuar?', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ['lancamentos', 'recorrencias', 'orcamentos', 'planejados', 'contas', 'cartoes'].forEach(function (n) {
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
