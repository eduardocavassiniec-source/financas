/**
 * @OnlyCurrentDoc
 *
 * Código do script da planilha do app financeiro do casal.
 * Cole este arquivo inteiro no editor do Apps Script (Extensões > Apps Script),
 * no lugar do que estiver lá, e salve.
 *
 * Ele é montado a partir de js/regras.js e script/servidor.js, no repositório.
 * Para mudar alguma coisa, mude esses dois arquivos e monte de novo.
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

  // VR: o último crédito confirmado menos o que foi gasto com ele desde então.
  // Na data do crédito a sobra zera, e a sobra que some não conta como gasto.
  function saldoVR(ctx, nome, ate) {
    ate = ate || ctx.hoje;
    var conta = ctx.contas[nome], ls = ctx.porConta[nome] || [], credito = null;
    ls.forEach(function (l) {
      if (l.tipo === 'receita' && l.conta === nome && linhaEfetivada(l) && l.data <= ate && l.data >= conta.dataSaldo) {
        if (!credito || l.data > credito.data) credito = l;
      }
    });
    var base = credito ? credito._c : conta.saldoInicial;
    var desde = credito ? credito.data : conta.dataSaldo;
    var s = base;
    ls.forEach(function (l) {
      if (l === credito || l.data < desde || l.data > ate || !linhaEfetivada(l)) return;
      s += efeito(l, nome);
    });
    return { saldo: s, credito: base, dataCredito: desde };
  }

  // Quanto do VR já foi usado desde o último crédito, para a barra. O 100% é o
  // crédito (ou o saldo do ponto de partida, antes do primeiro crédito).
  function usoVR(ctx, nome) {
    var s = saldoVR(ctx, nome);
    var usado = Math.max(0, s.credito - s.saldo);
    var pct = s.credito > 0 ? Math.min(100, Math.round(usado / s.credito * 100)) : 0;
    return { total: s.credito, usado: usado, saldo: s.saldo, pct: pct, desde: s.dataCredito, proximo: proximoCreditoVR(ctx, nome) };
  }

  // Próximo crédito do VR, que é quando a sobra zera.
  function proximoCreditoVR(ctx, nome) {
    var ate = somaDias(ctx.hoje, 400), melhor = null;
    ocorrenciasVirtuais(ctx, somaDias(ctx.hoje, 1), ate, function (rec) { return rec.conta === nome && rec.tipo === 'receita'; })
      .forEach(function (v) { if (!melhor || v.data < melhor.data) melhor = v; });
    (ctx.porConta[nome] || []).forEach(function (l) {
      if (l.tipo === 'receita' && l.conta === nome && l.data > ctx.hoje && (!melhor || l.data < melhor.data)) melhor = l;
    });
    return melhor ? { data: melhor.data, valor: melhor._c } : null;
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

  function divida(ctx) {
    var hoje = ctx.hoje, ponto = ctx.config.ponto, inicial = cent(ctx.config.dividaInicial);
    var total = inicial, itens = [];
    function considerar(it) {
      var d = deltaDivida(it);
      if (d) { total += d; itens.push({ item: it, delta: d }); }
    }
    ctx.linhas.forEach(function (l) {
      if ((ponto && l.data < ponto) || l.data > hoje) return;
      if (!l._ehCartao && !linhaEfetivada(l)) return;
      considerar(l);
    });
    ocorrenciasVirtuais(ctx, ponto || '0000-01-01', hoje, function (rec) { return rec._ehCartao || rec._auto; }).forEach(considerar);
    itens.sort(function (a, b) {
      if (a.item.data !== b.item.data) return a.item.data < b.item.data ? 1 : -1;
      return String(a.item.criadoEm || '') < String(b.item.criadoEm || '') ? 1 : -1;
    });
    return { total: total, inicial: inicial, ponto: ponto, itens: itens };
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
  // padrão), com o que o VR de um paga pelo outro acertado entre os dois.
  function saidaDosOrcamentos(ctx, mes, pessoa) {
    ctx._saidaOrc = ctx._saidaOrc || {};
    var chave = (pessoa || CASAL) + '|' + mes;
    if (ctx._saidaOrc[chave] !== undefined) return ctx._saidaOrc[chave];
    var total = 0, fE = fracaoPadrao(CASAL, ctx.config.divisaoPadrao);
    orcamentosDoMes(ctx, mes).forEach(function (s) {
      if (!s.falta) return;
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
  // ligados. Os que já contam na dívida de hoje ficam de fora.
  function itensQueVaoMexerNaDivida(ctx, ate) {
    var hoje = ctx.hoje, ponto = ctx.config.ponto || '0000-01-01';
    var res = ctx.linhas.filter(function (l) {
      if (l.data > ate || l.data < ponto) return false;
      return l.data > hoje || (!l._ehCartao && !linhaEfetivada(l));
    });
    return res.concat(
      ocorrenciasVirtuais(ctx, somaDias(hoje, 1), ate),
      ocorrenciasVirtuais(ctx, ponto, hoje, function (rec) { return !rec._ehCartao && !rec._auto; }),
      planejadosVirtuais(ctx, '0000-01-01', ate));
  }

  // Saldo previsto no fim de um mês, sem o VR. No mês atual e nos futuros: o
  // dinheiro das contas correntes no fim do mês (o mesmo da tela Contas) menos
  // o que ainda deve sair por causa dos orçamentos e do que cada um guarda,
  // deste mês até aquele. Na
  // visão de uma pessoa, só as contas dela, com o que um deve ao outro tratado
  // como acertado: a dívida de hoje e a dos itens que vão acontecer até o fim
  // do mês. Nos meses passados, o que as contas tinham. Sem conta: null.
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
      for (var m = mesHoje; m <= mes; m = somaMesesAoMes(m, 1)) s -= saidaDosOrcamentos(ctx, m, pessoa) + faltaGuardar(ctx, m, pessoa);
      if (pessoa) {
        var sinal = pessoa === 'Eduardo' ? 1 : -1;
        if (ctx._dividaHoje === undefined) ctx._dividaHoje = divida(ctx).total;
        s += sinal * ctx._dividaHoje;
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
      if (ctx._dividaHoje === undefined) ctx._dividaHoje = divida(ctx).total;
      if (atual) somarLado(sinal * ctx._dividaHoje);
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
  // A recorrência que entra sozinha não espera confirmação, então não aparece aqui.
  function faltaPagarReceber(ctx, mes) {
    var de = mes === mesDe(ctx.hoje) ? '0000-01-01' : mes + '-01', ate = ultimoDiaDoMes(mes);
    // A compra planejada no cartão aparece inteira, no mês da data dela.
    var cartao = planejadosQueContam(ctx, function (p) { return p._ehCartao && p.data >= de && p.data <= ate; })
      .map(function (p) { return itemDoPlanejado(ctx, p); });
    return pendentes(ctx, de, ate).filter(function (it) { return !it.auto; }).concat(cartao)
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
    return { nome: l.nome, tipo: l.tipo, categoria: l.categoria, conta: l.conta, deQuem: l.deQuem, fracE: frac };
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
    deltaDivida: deltaDivida, divida: divida, avisos: avisos, quando: quando, faltaPagarReceber: faltaPagarReceber, faturasAPagar: faturasAPagar,
    lancamentosDoMes: lancamentosDoMes, nomesSugeridos: nomesSugeridos, ultimoUso: ultimoUso,
    DONOS_ORCAMENTO: DONOS_ORCAMENTO, AVISO_ORCAMENTO: AVISO_ORCAMENTO, problemasDoOrcamento: problemasDoOrcamento,
    rotuloDoDono: rotuloDoDono, orcamentoNoMes: orcamentoNoMes, gastosPorDono: gastosPorDono, situacaoDoOrcamento: situacaoDoOrcamento,
    orcamentosDoMes: orcamentosDoMes, avisosDeOrcamento: avisosDeOrcamento, primeiroMesCompleto: primeiroMesCompleto,
    mesDaPrimeiraMedia: mesDaPrimeiraMedia, temMedia: temMedia, mediasDoMes: mediasDoMes, mediaDoDono: mediaDoDono, diferencaDaMedia: diferencaDaMedia,
    problemasDoPlanejado: problemasDoPlanejado, itensDoPlanejado: itensDoPlanejado, itemDoPlanejado: itemDoPlanejado,
    planejadosQueContam: planejadosQueContam, planejadosVirtuais: planejadosVirtuais,
    pagoComVR: pagoComVR, saidaDosOrcamentos: saidaDosOrcamentos, itensQueVaoMexerNaDivida: itensQueVaoMexerNaDivida,
    saldoPrevisto: saldoPrevisto, entraESai: entraESai, linhaDoTempo: linhaDoTempo,
    TIPOS_CONTA: TIPOS_CONTA, contasDoSaldo: contasDoSaldo, vaiParaReserva: vaiParaReserva, faltaGuardar: faltaGuardar,
    ultimoMesComGasto: ultimoMesComGasto
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Regras; }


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
  - cria sozinho as abas de orçamentos e de planejados numa planilha que ainda não tem.
*/

/** @OnlyCurrentDoc */

var FUSO = 'America/Sao_Paulo';
var DONO_DA_PLANILHA = 'Eduardo';
var VERSAO_DO_SCRIPT = '2026-12-23.1';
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
  var resp, req;
  try {
    req = JSON.parse(e.postData.contents);
    var ok = chaveConfere(req.chave);
    if (ok !== 'ok') {
      resp = { ok: false, erro: ok === 'bloqueado' ? 'bloqueado' : 'chave', mensagem: ok === 'sem chave' ? 'A chave do casal ainda não foi definida na planilha.' : 'Chave do casal não confere.' };
    } else if (req.acao === 'registrar') {
      registrar('celular: ' + String(req.onde || '').slice(0, 60), { message: req.mensagem, detalhe: req.detalhe }, req.quem);
      resp = { ok: true };
    } else if (req.acao === 'ler' && req.versaoDados && semMudancaDesde(req.versaoDados)) {
      resp = { ok: true, hoje: hojeSP(), agora: agoraSP(), versao: VERSAO_DO_SCRIPT, versaoDados: req.versaoDados, semMudanca: true };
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
// do dia já rodou. Não abre a planilha nem espera a vez.
function semMudancaDesde(versao) {
  var props = PropertiesService.getScriptProperties().getProperties();
  return !!props.VERSAO_DADOS && props.VERSAO_DADOS === String(versao) && props.ULTIMA_ROTINA === hojeSP();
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
  return { ok: true, hoje: hoje, agora: agora, versao: VERSAO_DO_SCRIPT, versaoDados: versao, abas: montarDiferenca(t, req.grupos) };
}

// Depois de colar um script novo: instala o gatilho que faltar, cria a coluna
// nova e completa listas e configurações, sem precisar rodar nada no menu. Cada
// parte roda uma vez por versão.
var GATILHOS_VERSAO = '2';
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
  return { ok: true, hoje: hoje, agora: agora, versao: VERSAO_DO_SCRIPT, versaoDados: versao, aplicados: aplicados, conflitos: conflitos, abas: montarDiferenca(depois, req.grupos) };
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
    if (f === 'aoEditar' || f === 'rotinaDiaria' || f === 'aoMudar') ScriptApp.deleteTrigger(g);
  });
  ScriptApp.newTrigger('aoEditar').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('aoMudar').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('rotinaDiaria').timeBased().everyDays(1).atHour(4).inTimezone(FUSO).create();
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
    destacarProblemas(ss);
    marcarMudanca();
  } finally {
    lock.releaseLock();
  }
  ui.alert('Dados de teste apagados. Nos celulares, puxe a tela para atualizar.');
}
