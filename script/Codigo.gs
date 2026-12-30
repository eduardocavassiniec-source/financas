/**
 * @OnlyCurrentDoc
 *
 * Código do script da planilha do app financeiro do casal.
 * Cole este arquivo inteiro no editor do Apps Script (Extensões > Apps Script),
 * no lugar do que estiver lá, e salve.
 *
 * Ele é montado a partir de js/regras.js, de js/conferir.js e dos arquivos da
 * pasta script, no repositório. Para mudar alguma coisa, mude lá e monte de novo.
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
  // Gastos que se repetem todo mês sem data nem valor certo: o app prevê cada um pela
  // média dos meses completos, até este número de meses. São categorias, e quais delas fica
  // nas configurações: aqui estão as do começo. Ficam fora da média as recorrências, que já
  // têm a previsão delas, e os lançamentos com um destes textos no nome, também das
  // configurações: gastos que não se repetem como o resto.
  var PELA_MEDIA = 'Mercado; Alimentação; Transporte; Farmácia', FORA_DA_MEDIA = 'seguro';
  var RECORRENCIAS = 'recorrências', PLANOS = 'planos', MESES_DA_MEDIA = 12;
  // De quem é o VR que não zera: a sobra passa para o mês seguinte, a partir do crédito
  // do mês escrito aqui. O que sobrou antes disso já foi acertado à mão, com um ajuste.
  var VR_ACUMULA = { Geovana: '2027-01' };
  // Até onde a linha do tempo pode ir, contando do mês atual.
  var MESES_A_FRENTE = 60;
  var TIPOS = ['despesa', 'receita', 'transferência', 'acerto', 'pagamento de fatura', 'ajuste'];
  // Reserva guarda o que sai da conta para economias. Ela fica fora dos saldos e
  // da previsão: dela, o app só mostra a transferência que saiu da conta.
  var TIPOS_CONTA = ['conta corrente', 'VR', 'Reserva'];
  var SITUACOES = ['efetivado', 'previsto'];
  // Plano: junta os gastos de uma decisão. Nasce como simulação, que só aparece dentro dele, e
  // passa a contar quando fica valendo. A opção é uma linha de um plano de escolher.
  var TIPOS_PLANO = ['escolher', 'juntar', 'organizar'], OPCAO = 'opção', SITUACOES_PLANO = ['simulação', 'valendo'];
  // Como sai cada gasto de um plano. A verba não se confirma: as compras lançadas nela abatem.
  var UMA_VEZ = 'uma vez', TODO_MES = 'todo mês', VERBA = 'verba', JEITOS = [UMA_VEZ, TODO_MES, VERBA];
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
    { campo: 'pelaMedia', rotulo: 'categorias previstas pela média', padrao: PELA_MEDIA,
      explicacao: 'O gasto de cada uma nos próximos meses é a média dos meses que já terminaram. Separe com ponto e vírgula. Dá para ligar e desligar na tela da categoria.' },
    { campo: 'foraDaMedia', rotulo: 'nomes que ficam fora da média', padrao: FORA_DA_MEDIA,
      explicacao: 'O lançamento que tem um destes textos no nome não entra na média da categoria. Separe com ponto e vírgula.' },
    { campo: 'tetos', rotulo: 'tetos por mês (% da receita)', padrao: '',
      explicacao: 'Quanto cada grupo de gastos pode usar da receita de todo mês, sem o VR, a partir do mês escrito. Dá para mudar no app, em Tetos.' },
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
    return aba === 'lancamentos' || aba === 'conferencia' ? fnv1a(String(chave)) % GRUPOS_LANCAMENTOS : 0;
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

  function problemasDoPlano(p, ctx) {
    var r = [];
    if (vazio(p.nome)) r.push('sem nome');
    if (!vazio(p.mes) && !ehMes(p.mes)) r.push('mês inválido');
    if (p.tipo === OPCAO) {
      if (vazio(p.plano)) r.push('opção sem o código do plano dela');
      return r;
    }
    if (TIPOS_PLANO.indexOf(p.tipo) < 0) r.push('tipo diferente de escolher, juntar, organizar ou opção');
    if (!vazio(p.situacao) && SITUACOES_PLANO.indexOf(p.situacao) < 0) r.push('situação diferente de simulação ou valendo');
    if (p.tipo === 'escolher') {
      var cat = ctx.categorias[p.categoria];
      if (vazio(p.categoria)) r.push('sem categoria');
      else if (!cat) r.push('categoria "' + p.categoria + '" que não existe');
    }
    if (p.tipo === 'juntar') {
      if (!ehNumero(p.valor) || cent(p.valor) <= 0) r.push('total que não é um número maior que zero');
      if (!ehData(p.data)) r.push('data vazia ou inválida');
      if (!vazio(p.guardado) && (!ehNumero(p.guardado) || p.guardado < 0)) r.push('"já guardado" que não é um número');
      if (p.deQuem !== CASAL && PESSOAS.indexOf(p.deQuem) < 0) r.push('"de quem" vazio ou desconhecido');
    }
    if (p.deQuem === CASAL && !vazio(p.pctE) && (!ehNumero(p.pctE) || p.pctE < 0 || p.pctE > 100)) r.push('% Eduardo fora de 0 a 100');
    return r;
  }

  // O gasto de um plano: os campos de um lançamento, como ele vai ser e o código do que foi
  // lançado quando se confirmou. Dentro de um plano, a conta pode ficar para depois.
  function problemasDoPlanejado(p, ctx) {
    var r = [], entra = p.sentido === 'entra', jeito = p.jeito || UMA_VEZ;
    if (vazio(p.nome)) r.push('sem nome');
    if (JEITOS.indexOf(jeito) < 0) r.push('"como vai ser" diferente de uma vez, todo mês ou verba');
    if (!vazio(p.sentido) && p.sentido !== 'sai' && !entra) r.push('"sai ou entra" diferente de sai ou entra');
    var cat = ctx.categorias[p.categoria];
    if (vazio(p.categoria)) { if (!entra && !p.troca) r.push('sem categoria'); }
    else if (!cat) r.push('categoria "' + p.categoria + '" que não existe');
    else if ((cat.tipo === 'receita') !== entra) r.push(entra ? 'categoria de despesa num dinheiro que entra' : 'categoria de receita num gasto planejado');
    if (!ehNumero(p.valor) || cent(p.valor) < 0 || (!cent(p.valor) && !p.troca)) r.push('valor que não é um número maior que zero');
    if (!ehData(p.data)) r.push('data vazia ou inválida');
    var conta = buscarContaOuCartao(ctx, p.conta);
    if (vazio(p.conta)) { if (!p.plano) r.push('sem conta ou cartão'); }
    else if (!conta) r.push('conta ou cartão "' + p.conta + '" que não existe');
    else if (conta.ehCartao && entra) r.push('dinheiro que entra num cartão');
    var n = vazio(p.parcelas) ? 1 : p.parcelas, max = jeito === TODO_MES ? 480 : 48;
    if (!ehNumero(n) || n < 1 || n > max || n % 1) r.push('parcelas fora de 1 a ' + max);
    else if (n > 1 && jeito === UMA_VEZ && conta && !conta.ehCartao) r.push('parcelas numa conta (só o cartão parcela)');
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
      porRecTodas: {}, porRecValidas: {}, porConta: {}, porCartaoFatura: {}, pagamentos: {}, porPlano: {},
      _estimado: {}
    };
    var cfg = abas.config || {};
    ctx.config = {
      divisaoPadrao: num(cfg.divisaoPadrao, 50),
      ponto: ehData(cfg.ponto) ? cfg.ponto : '',
      dividaInicial: num(cfg.dividaInicial, 0),
      pelaMedia: listaDaConfig(cfg.pelaMedia, PELA_MEDIA),
      foraDaMedia: listaDaConfig(cfg.foraDaMedia, FORA_DA_MEDIA).map(function (t) { return { texto: t, busca: semAcento(t) }; }),
      tetos: lerTetos(cfg.tetos),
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
        recorrencia: texto(b.recorrencia), plano: texto(b.plano), obs: texto(b.obs), criadoPor: b.criadoPor, criadoEm: b.criadoEm,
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
      if (l.plano) adicionar(ctx.porPlano, l.plano, l);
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
    lerPlanos(ctx, abas.planos || [], abas.planejados || []);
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

  // Os planos e os gastos deles. O gasto sem plano é um plano de organizar com ele só: é como
  // ficaram os Planejados de antes. "simulados" são os códigos dos planos que contam como se já
  // valessem, para comparar os meses sem gravar nada.
  function lerPlanos(ctx, linhas, gastos, simulados) {
    ctx.planos = []; ctx.todosPlanos = []; ctx.planosPorCodigo = {}; ctx.planejados = []; ctx.todosPlanejados = [];
    var existe = {}, mesHoje = mesDe(ctx.hoje), opcoes = [];
    function simula(codigo) { return !!simulados && simulados.indexOf(codigo) >= 0; }
    // Na simulação, o mês de teste que já passou anda para o mês atual.
    function situar(p) {
      p._simulado = !p._vale && simula(p.codigo);
      p._valendo = p._vale || p._simulado;
      p._mes = ehMes(p.mes) ? p.mes : somaMesesAoMes(mesHoje, 1);
      if (!p._vale) p._mes = maior(p._mes, mesHoje);
      p.gastos = [];
      ctx.planos.push(p);
      ctx.planosPorCodigo[p.codigo] = p;
    }
    linhas.forEach(function (b) {
      var p = {
        codigo: texto(b.codigo), nome: texto(b.nome), tipo: texto(b.tipo), plano: texto(b.plano), situacao: texto(b.situacao), mes: texto(b.mes),
        categoria: texto(b.categoria), opcao: texto(b.opcao), valor: b.valor, data: b.data, guardado: b.guardado, deQuem: b.deQuem, pctE: b.pctE,
        obs: texto(b.obs), _linha: b._linha, _bruta: b
      };
      ctx.todosPlanos.push(p);
      existe[p.codigo] = true;
      var motivos = problemasDoPlano(p, ctx);
      if (!p.codigo) motivos.push('sem código');
      if (motivos.length) {
        p.motivos = motivos;
        ctx.problemas.push({ aba: 'planos', chave: p.codigo, linha: b._linha, motivos: motivos, nome: p.nome || 'Plano' });
        return;
      }
      if (p.tipo === OPCAO) { opcoes.push(p); return; }
      p._vale = p.situacao === 'valendo';
      p._fracE = fracaoDe(ctx, p);
      situar(p);
      if (p.tipo === 'escolher') p.opcoes = [];
    });
    opcoes.forEach(function (o) {
      var pai = ctx.planosPorCodigo[o.plano];
      // A opção de um plano que foi apagado não aparece em lugar nenhum.
      if (!pai || !pai.opcoes) return;
      o._pai = pai; o.gastos = [];
      pai.opcoes.push(o);
      ctx.planosPorCodigo[o.codigo] = o;
      if (pai.opcao === o.codigo) pai._opcao = o;
    });

    // O que foi lançado ao confirmar: o código do lançamento ou o da compra parcelada.
    var feitos = {};
    ctx.todas.forEach(function (l) { if (l.codigo) feitos[l.codigo] = true; if (l.compra) feitos[l.compra] = true; });
    gastos.forEach(function (b) {
      var p = {
        codigo: texto(b.codigo), nome: texto(b.nome), categoria: texto(b.categoria), valor: b.valor, data: b.data,
        conta: texto(b.conta), parcelas: b.parcelas, deQuem: b.deQuem, pctE: b.pctE, obs: texto(b.obs),
        ligado: texto(b.ligado), lancamento: texto(b.lancamento), plano: texto(b.plano), jeito: texto(b.jeito) || UMA_VEZ,
        sentido: texto(b.sentido) || 'sai', meses: b.meses, troca: texto(b.troca), encerrada: texto(b.encerrada) === 'sim', _linha: b._linha, _bruta: b
      };
      ctx.todosPlanejados.push(p);
      var casa = p.plano ? ctx.planosPorCodigo[p.plano] : null, pai = casa && casa._pai || casa;
      // Sem data escolhida, ele anda junto com o mês do plano, e pesa no fim do mês dele.
      p._mesSo = !!pai && !ehData(p.data);
      if (p._mesSo) p.data = ultimoDiaDoMes(somaMesesAoMes(pai._mes, ehNumero(p.meses) ? Math.round(p.meses) : 0));
      // O gasto de um plano que está com problema espera o plano ser corrigido.
      if (p.plano && !casa && existe[p.plano]) return;
      var motivos = p.plano && !casa ? ['o plano dele não existe mais'] : problemasDoPlanejado(p, ctx);
      if (!p.codigo) motivos.push('sem código');
      if (motivos.length) {
        p.motivos = motivos;
        ctx.problemas.push({ aba: 'planejados', chave: p.codigo, linha: b._linha, motivos: motivos, nome: p.nome || 'Gasto de um plano', data: p.data });
        return;
      }
      p._conta = buscarContaOuCartao(ctx, p.conta);
      p._ehCartao = !!(p._conta && p._conta.ehCartao);
      p._dono = p._conta ? p._conta.dono : '';
      p._entra = p.sentido === 'entra';
      p._c = cent(p.valor);
      p._n = vazio(p.parcelas) || p.jeito === VERBA ? 1 : p.parcelas;
      p._fracE = fracaoDe(ctx, p);
      if (!casa) {
        // Nasce desligado: só "sim" liga.
        casa = { codigo: p.codigo, nome: p.nome, tipo: 'organizar', solto: true, mes: mesDe(p.data), _vale: p.ligado === 'sim', _linha: p._linha, _bruta: b };
        situar(casa);
      }
      p._plano = pai || casa;
      casa.gastos.push(p);
      // A opção escolhida vira conta de todo mês: o gasto dela só conta aqui na simulação.
      p._ligado = casa._pai ? pai._simulado && pai._opcao === casa : p._plano._valendo;
      var lancados = ctx.porPlano[p.codigo] || [];
      if (p.jeito === UMA_VEZ) {
        // Se o lançamento for apagado, o gasto volta a esperar confirmação.
        p._lancado = (!!p.lancamento && !!feitos[p.lancamento]) || lancados.length > 0;
      } else if (p.jeito === VERBA) {
        p._resto = p._c - lancados.reduce(function (s, l) { return s + (l.tipo === 'receita' ? -l._c : l._c); }, 0);
        p._lancado = p.encerrada || p._resto <= 0;
      } else {
        p._lancado = false;
        p._fim = vazio(p.parcelas) ? '' : somaMeses(p.data, p._n - 1);
        p._feitos = {};
        lancados.forEach(function (l) { p._feitos[mesDe(l.data)] = true; });
      }
      ctx.planejados.push(p);
    });
  }

  function fracaoDe(ctx, p) { return p.deQuem === CASAL ? (vazio(p.pctE) ? ctx.config.divisaoPadrao : p.pctE) / 100 : fracaoPadrao(p.deQuem); }

  // O mesmo contexto, com estes planos contando como se já valessem. As contas guardadas
  // (as que começam com "_") não passam para ele, porque os números são outros.
  function simular(ctx, codigos) {
    var novo = {};
    Object.keys(ctx).forEach(function (k) { if (k.charAt(0) !== '_') novo[k] = ctx[k]; });
    novo.problemas = [];
    novo._estimado = ctx._estimado;
    lerPlanos(novo, ctx.todosPlanos.map(function (p) { return p._bruta; }), ctx.todosPlanejados.map(function (p) { return p._bruta; }), codigos);
    return novo;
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
  // regra anterior. O mês que ficou em zero, porque a conta ou o salário não veio, não
  // entra: ele não diz quanto vem nos outros. Antes da primeira confirmação vale o
  // valor digitado.
  function valorEstimado(ctx, rec) {
    if (ctx._estimado[rec.codigo] !== undefined) return ctx._estimado[rec.codigo];
    var v = cent(rec.valor);
    if (rec.valorE === 'estimado') {
      var desde = somaMeses(ctx.hoje, -12), soma = 0, n = 0;
      cadeia(rec, ctx.recsPorCodigo).forEach(function (cod) {
        (ctx.porRecValidas[cod] || []).forEach(function (l) {
          if (l._c && l.data > desde && l.data <= ctx.hoje && (l._ehCartao || linhaEfetivada(l))) { soma += l._c; n++; }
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

  /* ------------------------------------------------- gastos dos planos */

  function itemDoGasto(ctx, p, extra) {
    return prepararItem(ctx, Object.assign({
      virtual: true, planejado: true, tipo: p._entra ? 'receita' : 'despesa', nome: p.nome, categoria: p.categoria, conta: p.conta, destino: '',
      deQuem: p.deQuem, situacao: 'previsto', parcela: '', compra: '', recorrencia: '', plano: p.codigo, obs: p.obs, fatura: '', mesSo: p._mesSo, _gasto: p
    }, extra));
  }

  // Itens previstos do gasto que acontece uma vez: um na conta; no cartão, uma parcela por
  // mês, cada uma na sua fatura, como uma compra parcelada. Na verba, o que sobrou dela: sai
  // no fim do mês dela ou, depois dele, no fim do mês atual.
  function itensDoPlanejado(ctx, p) {
    if (p._itens) return p._itens;
    if (p.jeito === TODO_MES) return [];
    var cartao = p._ehCartao ? p._conta : null;
    if (p.jeito === VERBA) {
      var v = Math.max(0, p._resto), d = dividir(v, p._fracE, p._dono), fim = ultimoDiaDoMes(mesDe(ctx.hoje)), data = p.data < fim ? fim : p.data;
      p._itens = [itemDoGasto(ctx, p, { verba: true, codigo: '~p~' + p.codigo + '~v', data: data, valor: real(v), parteE: real(d.e), parteG: real(d.g), fatura: cartao ? faturaDaData(cartao, data) : '' })];
      return p._itens;
    }
    p._itens = gerarParcelas({ data: p.data, valor: real(p._c), n: p._n, cartao: cartao, fracE: p._fracE, pagador: p._dono }).map(function (q, k) {
      return itemDoGasto(ctx, p, { codigo: '~p~' + p.codigo + '~' + (k + 1), data: q.data, valor: q.valor, parteE: q.parteE, parteG: q.parteG, parcela: q.parcela, fatura: q.fatura });
    });
    return p._itens;
  }

  // O gasto inteiro, para confirmar: na conta é o próprio item; no cartão, a compra toda, com
  // o valor total e o número de parcelas.
  function itemDoPlanejado(ctx, p) {
    var itens = itensDoPlanejado(ctx, p);
    if (p._n === 1) return itens[0];
    var d = dividir(p._c, p._fracE, p._dono);
    return itemDoGasto(ctx, p, { inteiro: true, codigo: '~p~' + p.codigo + '~0', data: p.data, valor: real(p._c), parteE: real(d.e), parteG: real(d.g), fatura: itens[0].fatura, parcelas: p._n });
  }

  // As vezes do gasto de todo mês entre duas datas, menos as dos meses que já têm lançamento.
  // Na opção em simulação, a conta que muda de valor pesa só pela diferença, no dia e na conta
  // em que ela já é paga hoje.
  function vezesDoGasto(ctx, p, de, ate) {
    if (p.troca) {
      return regrasDaConta(ctx, p.troca).reduce(function (res, rec) {
        return res.concat(ocorrencias(rec, maior(de, p._plano._mes + '-01'), ate).map(function (data) {
          var v = p._c - valorEstimado(ctx, rec), d = dividir(v, rec._fracE, rec._dono);
          return itemDoGasto(ctx, p, { codigo: '~p~' + p.codigo + '~' + data, nome: rec.nome, categoria: rec.categoria, conta: rec.conta, deQuem: rec.deQuem, data: data,
            valor: real(v), parteE: real(d.e), parteG: real(d.g), fatura: rec._ehCartao ? faturaDaData(rec._conta, data) : '', mesSo: false, todoMes: true });
        }));
      }, []);
    }
    var x = dividir(p._c, p._fracE, p._dono);
    return ocorrencias({ inicio: p.data, fim: p._fim, frequencia: 'mensal' }, de, ate).filter(function (data) { return !p._feitos[mesDe(data)]; }).map(function (data) {
      return itemDoGasto(ctx, p, { codigo: '~p~' + p.codigo + '~' + data, data: data, valor: real(p._c), parteE: real(x.e), parteG: real(x.g), fatura: p._ehCartao ? faturaDaData(p._conta, data) : '', todoMes: true });
    });
  }

  // A regra de uma conta de todo mês e as que vieram no lugar dela, da mais antiga à atual. A
  // conta que varia recomeça a média quando muda de valor, e aí a regra nova não aponta para a
  // antiga: é a de mesmo nome que começa onde a outra acabou.
  function regrasDaConta(ctx, codigo) {
    var res = ctx.recs.filter(function (r) { return cadeia(r, ctx.recsPorCodigo).indexOf(codigo) >= 0; });
    function continua(r) {
      return res.indexOf(r) < 0 && !r.anterior && res.some(function (a) { return a !== r && ehData(a.fim) && a.nome === r.nome && a.tipo === r.tipo && r.inicio > a.fim && r.inicio <= somaDias(a.fim, 40); });
    }
    for (var novas = res; novas.length;) { novas = ctx.recs.filter(continua); res = res.concat(novas); }
    return res.sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; });
  }

  // Gastos que contam: os dos planos valendo que ainda não viraram lançamento.
  function planejadosQueContam(ctx, filtro) {
    return ctx.planejados.filter(function (p) { return p._ligado && !p._lancado && (!filtro || filtro(p)); });
  }

  // O que os planos valendo ainda preveem entre "de" e "ate". O filtro recebe cada item.
  function planejadosVirtuais(ctx, de, ate, filtro) {
    var res = [];
    planejadosQueContam(ctx).forEach(function (p) {
      (p.jeito === TODO_MES ? vezesDoGasto(ctx, p, de, ate) : itensDoPlanejado(ctx, p)).forEach(function (it) {
        if (it.data >= de && it.data <= ate && (!filtro || filtro(it))) res.push(it);
      });
    });
    return res;
  }

  // O que os planos valendo esperam que alguém confirme. A compra parcelada aparece inteira, na
  // data dela, e a verba não aparece: quem abate dela são as compras.
  function planosParaConfirmar(ctx, de, ate, filtro) {
    var res = [];
    planejadosQueContam(ctx, function (p) { return p.jeito !== VERBA; }).forEach(function (p) {
      var itens = p.jeito === TODO_MES ? vezesDoGasto(ctx, p, de, ate) : p.data >= de && p.data <= ate ? [itemDoPlanejado(ctx, p)] : [];
      itens.forEach(function (it) { if (!filtro || filtro(it)) res.push(it); });
    });
    return res;
  }

  // O item de um gasto pelo código dele: "~p~" + o gasto + "~" + 0 (a compra inteira), o
  // número da parcela, a data de um mês ou v (a verba). Null quando ele não existe mais.
  function itemPlanejado(ctx, codigo) {
    var partes = String(codigo).split('~'), qual = partes[3], p = ctx.planejados.filter(function (x) { return x.codigo === partes[2]; })[0];
    if (!p) return null;
    if (p.jeito === TODO_MES) return ehData(qual) ? vezesDoGasto(ctx, p, qual, qual)[0] || null : null;
    return qual === '0' ? itemDoPlanejado(ctx, p) : itensDoPlanejado(ctx, p)[qual === 'v' ? 0 : +qual - 1] || null;
  }

  // De quem é o que ainda não tem conta: dos dois ou da pessoa.
  function ehDe(it, pessoa) { return !pessoa || (it._dono ? it._dono === pessoa : it.deQuem === CASAL || it.deQuem === pessoa); }

  // O gasto que ainda não tem conta escolhida não está no saldo de nenhuma. Ele pesa direto no
  // saldo previsto do mês, inteiro para o casal e pela parte de cada um. O que já passou da
  // data pesa no mês atual.
  function semContaDoMes(ctx, mes) {
    ctx._semConta = ctx._semConta || {};
    if (!ctx._semConta[mes]) ctx._semConta[mes] = planejadosVirtuais(ctx, mes === mesDe(ctx.hoje) ? '0000-01-01' : mes + '-01', ultimoDiaDoMes(mes), function (it) { return !it._conta; });
    return ctx._semConta[mes];
  }
  function noSaldo(it, pessoa) { return it.tipo === 'receita' ? quantoConta(it, pessoa) : -quantoConta(it, pessoa); }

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
    gastosPelaMedia(ctx, mes, visao).forEach(function (p) {
      if (!p.falta) return;
      var c = cats[p.nome] = cats[p.nome] || { nome: p.nome, efetivado: 0, previsto: 0, total: 0, nomes: {} };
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

  /* ------------------------------------------- tetos, em % da receita */

  // "2027-01: Moradia 30; Comida VR (Mercado, Alimentação) | 2027-04: ..." Cada parte vale do
  // mês dela até a seguinte. A porcentagem é da receita sem o VR, e "VR" no lugar dela é o
  // grupo que tem como limite o VR do mês. Sem parênteses, o grupo é a categoria do mesmo nome.
  // Os sinais que separam as partes, quando estão num nome, viram %3B e parecidos.
  function guardarNome(n) { return texto(n).replace(/[%;|():,]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }); }
  function lerNome(n) { return n.trim().replace(/%([0-9A-F]{2})/g, function (t, h) { return String.fromCharCode(parseInt(h, 16)); }); }

  function lerTetos(v) {
    return texto(v).split('|').map(function (p) {
      var m = /^\s*(\d{4}-(?:0[1-9]|1[0-2]))\s*:([\s\S]*)$/.exec(p), usadas = {};
      return m && { desde: m[1], grupos: m[2].split(';').map(function (g) {
        var x = /^\s*(.+?)\s+([\d.,]+|VR)\s*(?:\((.*)\))?\s*$/.exec(g);
        if (!x) return null;
        // Uma categoria conta num teto só: o primeiro que fala dela.
        var cats = (x[3] ? x[3].split(',') : [x[1]]).map(lerNome).filter(function (c) { return c && !usadas[c] && (usadas[c] = true); });
        return { nome: lerNome(x[1]), vr: x[2] === 'VR', pct: num(x[2], 0), categorias: cats };
      }).filter(function (g) { return g && g.categorias.length; }) };
    }).filter(Boolean).sort(function (a, b) { return a.desde < b.desde ? -1 : 1; });
  }

  function escreverGrupos(grupos) {
    return grupos.map(function (g) {
      return guardarNome(g.nome) + ' ' + (g.vr ? 'VR' : String(g.pct).replace('.', ',')) + (g.categorias.length === 1 && g.categorias[0] === g.nome ? '' : ' (' + g.categorias.map(guardarNome).join(', ') + ')');
    }).join('; ');
  }
  function escreverTetos(lista) { return lista.map(function (t) { return (t.desde + ': ' + escreverGrupos(t.grupos)).trim(); }).join(' | '); }

  // O texto das configurações com estes tetos do mês em diante. O que valia antes dele fica.
  function trocarTetos(ctx, mes, grupos) {
    var antes = ctx.config.tetos.filter(function (t) { return t.desde < mes; }), ultimo = antes[antes.length - 1];
    if (escreverGrupos(ultimo ? ultimo.grupos : []) !== escreverGrupos(grupos)) antes = antes.concat({ desde: mes, grupos: grupos });
    return escreverTetos(antes);
  }

  // A categoria mudou de nome: o texto com o nome novo, ou nada, se nenhum teto fala dela.
  function renomearNosTetos(ctx, nome, novo) {
    var mudou = false, lista = ctx.config.tetos.map(function (t) {
      return { desde: t.desde, grupos: t.grupos.map(function (g) {
        if (g.categorias.indexOf(nome) < 0) return g;
        mudou = true;
        return { nome: g.nome === nome ? novo : g.nome, vr: g.vr, pct: g.pct, categorias: g.categorias.map(function (c) { return c === nome ? novo : c; }) };
      }) };
    });
    return mudou ? escreverTetos(lista) : null;
  }

  // O que os dois recebem todo mês: as receitas que se repetem, pelo valor de sempre. O 13º,
  // as férias, o adiantamento e o mês que não vem não mudam os tetos.
  function receitaDeTodoMes(ctx, mes) {
    var res = { semVR: 0, vr: 0, guardar: 0, soSalario: true };
    ctx.recs.forEach(function (r) {
      if (r.tipo !== 'receita' || r.frequencia !== 'mensal' || mesDe(r.inicio) > mes || (ehData(r.fim) && mesDe(r.fim) < mes)) return;
      var v = valorEstimado(ctx, r), p = dividir(v, r._fracE, r._dono);
      if (r._conta.ehVR) { res.vr += v; return; }
      res.semVR += v;
      if (r.categoria !== 'Salário') res.soSalario = false;
      res.guardar += Math.round(p.e * ctx.config.guarda.Eduardo / 100) + Math.round(p.g * ctx.config.guarda.Geovana / 100);
    });
    res.guardarPct = res.semVR ? Math.round(res.guardar / res.semVR * 10000) / 100 : 0;
    return res;
  }

  // O que fica para o Resto, em % e em centavos, depois dos tetos e do que é guardado.
  function restoDosTetos(receita, grupos) {
    var r = { pct: 100 - receita.guardarPct, valor: receita.semVR - receita.guardar };
    grupos.forEach(function (g) { if (!g.vr) { r.pct -= g.pct; r.valor -= Math.round(receita.semVR * g.pct / 100); } });
    r.pct = Math.round(r.pct * 100) / 100;
    return r;
  }

  // Os tetos que valem no mês. Sem nenhum: null.
  function tetosQueValem(ctx, mes) {
    var t = ctx.config.tetos.filter(function (x) { return x.desde <= mes; }).pop();
    return t && t.grupos.length ? t : null;
  }

  // Os tetos do mês, com o que já está lançado em cada um, e o Resto: o que sobra da receita
  // depois dos grupos e do que é guardado, para todas as outras categorias. Sem teto: null.
  function tetosDoMes(ctx, mes) {
    var t = tetosQueValem(ctx, mes);
    if (!t) return null;
    var rec = receitaDeTodoMes(ctx, mes), gastos = {}, usadas = {}, resto = restoDosTetos(rec, t.grupos);
    itensDoMes(ctx, mes).forEach(function (it) {
      if (it.tipo === 'despesa' && it._c) somar(gastos[it.categoria] = gastos[it.categoria] || somador(), statusDoItem(it, ctx.hoje), it._c);
    });
    function linha(nome, limite, pct, cats, tipo) {
      var g = somador();
      cats.forEach(function (c) { if (gastos[c]) { g.efetivado += gastos[c].efetivado; g.previsto += gastos[c].previsto; g.total += gastos[c].total; } });
      var nivel = g.total > limite ? 'passou' : g.total > 0 && g.total * 100 >= limite * AVISO_ORCAMENTO ? 'perto' : 'ok';
      return { nome: nome, resto: tipo === 'resto', vr: tipo === 'vr', pctTeto: pct, limite: limite, efetivado: g.efetivado, previsto: g.previsto, total: g.total, nivel: nivel,
        pct: limite > 0 ? Math.round(g.total / limite * 100) : 0, falta: Math.max(0, limite - g.total), passou: Math.max(0, g.total - limite),
        categorias: cats.map(function (c) { return { nome: c, total: gastos[c] ? gastos[c].total : 0 }; }).filter(function (c) { return tipo !== 'resto' || c.total; }) };
    }
    var linhas = t.grupos.map(function (g) {
      g.categorias.forEach(function (c) { usadas[c] = true; });
      return linha(g.nome, g.vr ? rec.vr : Math.round(rec.semVR * g.pct / 100), g.pct, g.categorias, g.vr ? 'vr' : '');
    });
    var outras = Object.keys(gastos).filter(function (c) { return !usadas[c]; }).sort(function (a, b) { return gastos[b].total - gastos[a].total; });
    linhas.push(linha('Resto', Math.max(0, resto.valor), Math.max(0, resto.pct), outras, 'resto'));
    return { desde: t.desde, receita: rec, grupos: t.grupos, linhas: linhas };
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

  function semAcento(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  function juntar(lista, novos) { (novos || []).forEach(function (n) { if (lista.indexOf(n) < 0) lista.push(n); }); return lista; }

  // Por que o lançamento fica fora da média da categoria: é recorrência, é de um plano, ou o
  // texto que está no nome dele. Vazio quando entra.
  function porQueFica(ctx, it) {
    if (it.recorrencia) return RECORRENCIAS;
    // O gasto de um plano vem por cima do que se gasta todo mês: ele não come a média.
    if (it.plano) return PLANOS;
    var nome = ctx.config.foraDaMedia.length ? semAcento(it.nome) : '';
    return (ctx.config.foraDaMedia.filter(function (f) { return nome.indexOf(f.busca) >= 0; })[0] || { texto: '' }).texto;
  }

  // Uma lista das configurações, separada por ponto e vírgula. "nenhuma" é a lista vazia:
  // a linha em branco vale o padrão.
  function listaDaConfig(v, padrao) {
    var t = texto(v) || padrao;
    return /^nenhuma?$/i.test(t) ? [] : t.split(';').map(function (n) { return n.trim(); }).filter(function (n, i, l) { return n && l.indexOf(n) === i; });
  }

  // O texto das configurações com uma categoria a mais, a menos ou com outro nome.
  function trocarPelaMedia(ctx, nome, novo) {
    var l = ctx.config.pelaMedia, tem = l.indexOf(nome) >= 0;
    return (tem ? l.map(function (n) { return n === nome ? novo : n; }) : l.concat(novo)).filter(Boolean).join('; ') || 'nenhuma';
  }

  // Quanto há em cada um deles num mês: o total, a parte de cada pessoa e o que tira do
  // saldo. "fora" diz, por categoria, o que não entrou nessa soma. O que a conta ou o cartão pagam tira de cada um a parte dele; o que o VR de um
  // paga não sai de conta nenhuma, mas a parte do outro volta para ele no acerto.
  function gastosDaMedia(ctx, mes) {
    ctx._gastosDaMedia = ctx._gastosDaMedia || {};
    if (ctx._gastosDaMedia[mes]) return ctx._gastosDaMedia[mes];
    var de = {}, fora = {};
    itensDoMes(ctx, mes).forEach(function (it) {
      var nome = it.categoria;
      if (it.tipo !== 'despesa' || ctx.config.pelaMedia.indexOf(nome) < 0) return;
      var motivo = porQueFica(ctx, it);
      if (motivo) { juntar(fora[nome] = fora[nome] || [], [motivo]); return; }
      var x = de[nome] = de[nome] || { itens: 0, total: 0, parteE: 0, saldoE: 0, saldo: 0, vrE: 0, previsto: 0 };
      x.itens++; x.total += it._c; x.parteE += it._e;
      if (statusDoItem(it, ctx.hoje) === 'previsto') x.previsto += it._c;
      if (!it._ehVR) { x.saldo += it._c; x.saldoE += it._e; }
      else if (it._dono === 'Eduardo') { x.saldoE -= it._g; x.vrE += it._c; }
      else x.saldoE += it._e;
    });
    return (ctx._gastosDaMedia[mes] = { de: de, fora: fora });
  }

  // A média de um deles: os meses completos, até 12, do mais antigo ao mais novo, a partir
  // do primeiro com gasto nele. O mês em andamento fica fora. Junto vai como esse gasto se
  // divide entre os dois e entre o saldo e o VR. Sem nenhum mês completo com gasto: null.
  function mediaDoGasto(ctx, nome) {
    ctx._mediaDoGasto = ctx._mediaDoGasto || {};
    if (ctx._mediaDoGasto[nome] !== undefined) return ctx._mediaDoGasto[nome];
    var primeiro = primeiroMesCompleto(ctx), meses = [], fora = [], soma = { total: 0, parteE: 0, saldoE: 0, saldo: 0, vrE: 0 };
    for (var m = somaMesesAoMes(mesDe(ctx.hoje), -1); primeiro && m >= primeiro && meses.length < MESES_DA_MEDIA; m = somaMesesAoMes(m, -1)) {
      var g = gastosDaMedia(ctx, m);
      meses.unshift({ mes: m, x: g.de[nome] }); juntar(fora, g.fora[nome]);
    }
    while (meses.length && !meses[0].x) meses.shift();
    meses.forEach(function (m) { if (m.x) Object.keys(soma).forEach(function (k) { soma[k] += m.x[k]; }); });
    var res = null;
    if (soma.total > 0) {
      res = {
        fora: fora, media: Math.round(soma.total / meses.length), meses: meses.map(function (m) { return { mes: m.mes, total: m.x ? m.x.total : 0 }; }),
        parteE: soma.parteE / soma.total, saldoE: soma.saldoE / soma.total, saldo: Math.min(1, Math.max(0, soma.saldo / soma.total)),
        vrE: Math.min(1, Math.max(0, soma.vrE / soma.total))
      };
    }
    ctx._mediaDoGasto[nome] = res;
    return res;
  }

  // Quanto ainda deve ser gasto até o mês chegar na média: cada compra lançada desconta.
  // "falta" é o gasto inteiro, "doSaldo" é o que dele sai das contas e dos cartões, e "ja"
  // é o que já foi lançado. Na visão de uma pessoa, a parte dela dos três, para as duas
  // somarem a do casal. "fora" é o que a categoria tem e não entra na média.
  // Vale do mês atual em diante; sem média: null.
  function previsaoPelaMedia(ctx, nome, mes, pessoa) {
    if (ctx.config.pelaMedia.indexOf(nome) < 0 || mes < mesDe(ctx.hoje)) return null;
    var cat = ctx.categorias[nome], m = cat && cat.ativa && cat.tipo === 'despesa' && mediaDoGasto(ctx, nome);
    if (!m) return null;
    var g = gastosDaMedia(ctx, mes), x = g.de[nome] || { total: 0, parteE: 0, previsto: 0 };
    var falta = Math.max(0, m.media - x.total), doSaldo = Math.round(falta * m.saldo);
    var res = {
      nome: nome, fora: juntar(m.fora.slice(), g.fora[nome]), media: m.media, meses: m.meses, lancado: x.total, ja: x.total,
      aVir: x.previsto, passou: Math.max(0, x.total - m.media), falta: falta, doSaldo: doSaldo
    };
    if (PESSOAS.indexOf(pessoa) >= 0) {
      var faltaE = Math.round(falta * m.parteE), saldoE = Math.round(falta * m.saldoE), dele = pessoa === 'Eduardo';
      res.falta = dele ? faltaE : falta - faltaE;
      res.doSaldo = dele ? saldoE : doSaldo - saldoE;
      res.ja = dele ? x.parteE : x.total - x.parteE;
    }
    return res;
  }

  // Todos os que têm média, no mês e na visão pedidos.
  function gastosPelaMedia(ctx, mes, pessoa) {
    return ctx.config.pelaMedia.map(function (nome) { return previsaoPelaMedia(ctx, nome, mes, pessoa); }).filter(Boolean);
  }

  // O que a previsão pela média ainda tira do saldo do mês, na visão pedida.
  function saidaPelaMedia(ctx, mes, pessoa) {
    return gastosPelaMedia(ctx, mes, pessoa).reduce(function (s, p) { return s + p.doSaldo; }, 0);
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
      planejadosQueContam(ctx).forEach(function (p) {
        (p.jeito === TODO_MES ? vezesDoGasto(ctx, p, ini, somaDias(fimFech, -1)) : itensDoPlanejado(ctx, p)).forEach(function (it) {
          if (it.conta === nome && it.fatura === mes) virt.push(it);
        });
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

  function vrAcumula(conta, mes) { return !!VR_ACUMULA[conta.dono] && mes >= VR_ACUMULA[conta.dono]; }

  // No VR, só o crédito do mês zera a sobra (ou soma a ela, em VR_ACUMULA). É o da recorrência mensal ou, no mês em que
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
  // conta como crédito: o crédito menos os gastos dá sempre o saldo. No VR que acumula, o
  // crédito novo soma à sobra, que vem em "sobra" e já está no crédito.
  function saldoVR(ctx, nome, ate) {
    ate = ate || ctx.hoje;
    var conta = ctx.contas[nome], sobra = 0, gastos = [];
    var ls = (ctx.porConta[nome] || []).filter(function (l) { return linhaEfetivada(l) && l.data >= conta.dataSaldo && l.data <= ate; });
    var doMes = creditosQueZeram(ctx, nome, ls.filter(function (l) { return l.tipo === 'receita'; })), ultimo = doMes[doMes.length - 1];
    var zerou = doMes.filter(function (l) { return !vrAcumula(conta, mesDe(l.data)); }).pop();
    var desde = ultimo ? ultimo.data : conta.dataSaldo, inicial = zerou ? 0 : conta.saldoInicial;
    if (ultimo !== zerou) sobra = ls.reduce(function (s, l) { return (!zerou || l.data >= zerou.data) && l.data < desde ? s + efeito(l, nome) : s; }, inicial);
    var credito = ultimo ? sobra : inicial;
    ls.filter(function (l) { return l.data >= desde; }).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; }).forEach(function (l) {
      var v = efeito(l, nome);
      if (v < 0) { gastos.push(-v); return; }
      while (l.tipo !== 'receita' && v > 0 && gastos.length) {
        var gasto = gastos.pop(), tira = Math.min(gasto, v);
        v -= tira;
        if (gasto > tira) gastos.push(gasto - tira);
      }
      credito += v;
    });
    return { saldo: gastos.reduce(function (s, v) { return s - v; }, credito), credito: credito, sobra: sobra, dataCredito: desde, gastos: gastos };
  }

  // Quanto do VR já foi usado, para a barra. O 100% é o crédito do mês com os extras e a
  // sobra que passou (ou o saldo do ponto de partida, antes do primeiro crédito).
  function usoVR(ctx, nome) {
    var s = saldoVR(ctx, nome), usado = s.credito - s.saldo;
    var pct = s.credito > 0 ? Math.min(100, Math.round(usado / s.credito * 100)) : 0;
    return { total: s.credito, sobra: s.sobra, usado: usado, saldo: s.saldo, pct: pct, desde: s.dataCredito, gastos: s.gastos, proximo: proximoCreditoVR(ctx, nome) };
  }

  // Próximo crédito do mês, o que zera a sobra ou soma a ela.
  function proximoCreditoVR(ctx, nome) {
    var daqui = (ctx.porConta[nome] || []).filter(function (l) { return l.tipo === 'receita' && mesDe(l.data) >= mesDe(ctx.hoje); });
    var vem = ocorrenciasVirtuais(ctx, somaDias(ctx.hoje, 1), somaDias(ctx.hoje, 400), function (rec) { return rec.conta === nome && rec.tipo === 'receita'; });
    var prox = creditosQueZeram(ctx, nome, daqui.concat(vem)).filter(function (l) { return l.data > ctx.hoje; })[0];
    return prox ? { data: prox.data, valor: prox._c } : null;
  }

  // O que a conta ainda tem pela frente: linhas previstas, ocorrências calculadas das
  // recorrências dela e gastos dos planos valendo.
  function previstosNaConta(ctx, de, ate, filtroConta) {
    var desde = ctx.config.ponto ? maior(de, ctx.config.ponto) : de;
    var res = ctx.linhas.filter(function (l) {
      return !l._ehCartao && l.situacao === 'previsto' && l.data >= desde && l.data <= ate &&
        (!filtroConta || filtroConta(l.conta) || filtroConta(l.destino));
    });
    var virt = ocorrenciasVirtuais(ctx, desde, ate, function (rec) {
      return !rec._ehCartao && (!filtroConta || filtroConta(rec.conta));
    });
    var plan = planejadosVirtuais(ctx, desde, ate, function (it) { return !it._ehCartao && (!filtroConta || filtroConta(it.conta)); });
    return res.concat(virt, plan).sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  }

  // Desses, os que esperam confirmação. A verba não espera: quem abate dela são as compras.
  function pendentes(ctx, de, ate, filtroConta) {
    return previstosNaConta(ctx, de, ate, filtroConta).filter(function (it) { return !it.verba; });
  }

  // Previsto para o fim do mês: o saldo de hoje mais os previstos do mês e
  // menos as faturas que vencem no mês, tiradas da conta que costuma pagar.
  function saldoFimDoMes(ctx, nome) {
    return saldoNoFimDoMes(ctx, nome, mesDe(ctx.hoje));
  }

  // Saldo da conta no fim de um mês qualquer. No mês atual e nos futuros é
  // previsão: o saldo de hoje mais os previstos até o fim daquele mês e menos
  // as faturas que vencem até lá. Nos meses passados é o que a conta tinha.
  // O VR só tem previsão no mês atual. Sem número: null.
  function saldoNoFimDoMes(ctx, nome, mes) {
    var conta = ctx.contas[nome];
    if (!conta) return null;
    var hoje = ctx.hoje, mesHoje = mesDe(hoje), fim = ultimoDiaDoMes(mes);
    if (mes !== mesHoje && fim < conta.dataSaldo) return null;
    if (mes < mesHoje) return conta.ehVR ? saldoVR(ctx, nome, fim).saldo : saldoDaConta(ctx, nome, fim);
    if (conta.ehVR) {
      if (mes !== mesHoje) return null;
      var prox = proximoCreditoVR(ctx, nome);
      if (prox && prox.data <= fim) return prox.valor + (vrAcumula(conta, mes) ? saldoVR(ctx, nome, hoje).saldo : 0);
      return saldoVR(ctx, nome, hoje).saldo;
    }
    var s = saldoDaConta(ctx, nome, hoje);
    (ctx.porConta[nome] || []).forEach(function (l) {
      if (l.data < conta.dataSaldo || l.data > fim) return;
      if (l.situacao === 'efetivado' && l.data > hoje) s += efeito(l, nome);
    });
    previstosNaConta(ctx, conta.dataSaldo, fim, function (n) { return n === nome; }).forEach(function (it) { s += efeito(it, nome); });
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
  // categoria prevista pela média fica fora: a média já conta o que falta nela. Se a
  // média é só de uma parte da categoria, o orçamento conta o que passa dessa parte.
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
  // menos o que já foi transferido para as reservas, ou já está lançado para ir. O dinheiro
  // que entra por um plano é do plano, e o que se guarda para um plano soma a essa parte.
  function faltaGuardar(ctx, mes, pessoa) {
    ctx._guardar = ctx._guardar || {};
    if (!ctx._guardar[mes]) {
      var receitas = { Eduardo: 0, Geovana: 0 }, guardado = { Eduardo: 0, Geovana: 0 };
      itensDoMes(ctx, mes).forEach(function (it) {
        if (it.tipo === 'receita' && !it.plano && !it._ehVR && !it._conta.ehReserva) { receitas.Eduardo += it._e; receitas.Geovana += it._g; }
        else if (vaiParaReserva(it) && guardado[it._dono] !== undefined && !planoDeJuntar(ctx, it.plano)) guardado[it._dono] += it._c;
      });
      ctx._guardar[mes] = {};
      PESSOAS.forEach(function (p) {
        ctx._guardar[mes][p] = Math.max(0, Math.round(Math.max(0, receitas[p]) * ctx.config.guarda[p] / 100) - guardado[p]);
      });
    }
    var g = ctx._guardar[mes];
    return pessoa ? g[pessoa] : g.Eduardo + g.Geovana;
  }

  function planoDeJuntar(ctx, codigo) {
    var p = codigo && ctx.planosPorCodigo[codigo];
    return p && p.tipo === 'juntar' ? p : null;
  }

  // Quanto guardar em cada mês para o plano de juntar chegar ao total na véspera do mês da
  // data. O que falta se divide pelos meses que restam: guardar menos num mês aumenta os
  // seguintes, e guardar mais diminui. Já guardado são as transferências para a reserva que
  // alguém marcou como deste plano, mais o que já havia quando ele nasceu.
  function contaDeJuntar(ctx, p) {
    if (p._juntar) return p._juntar;
    var mesHoje = mesDe(ctx.hoje), feito = {}, total = cent(p.valor), antes = cent(num(p.guardado, 0)), guardado = antes;
    function de(mes) { return feito[mes] || { t: 0, e: 0, g: 0 }; }
    (ctx.porPlano[p.codigo] || []).forEach(function (l) {
      if (!vaiParaReserva(l)) return;
      var m = mesDe(l.data), f = feito[m] = de(m);
      f.t += l._c; f[l._dono === 'Eduardo' ? 'e' : 'g'] += l._c; guardado += l._c;
    });
    var alvo = mesDe(p.data), comeca = maior(p._mes, mesHoje), ate = maior(somaMesesAoMes(alvo, -1), menor(comeca, alvo));
    var falta = total - antes, meses = [], porMes = {}, m;
    Object.keys(feito).forEach(function (k) { if (k < comeca) falta -= feito[k].t; });
    for (m = comeca; m <= ate; m = somaMesesAoMes(m, 1)) meses.push(m);
    meses = meses.map(function (mes, i) {
      var n = meses.length - i, resta = Math.max(0, falta), v = resta - Math.floor(resta / n) * (n - 1), ja = de(mes);
      porMes[mes] = faltaDeCada(Math.max(0, v - ja.t), dividir(v, p._fracE), ja);
      falta -= Math.max(v, ja.t);
      return { mes: mes, v: v, falta: porMes[mes].t };
    });
    return (p._juntar = { total: total, guardado: guardado, falta: Math.max(0, total - guardado), meses: meses, porMes: porMes, de: meses.length ? comeca : '', ate: meses.length ? ate : '' });
  }

  // O que falta guardar no mês e de quem: a parte de cada um menos o que ele já guardou. Quem
  // guardou mais que a parte dele deixa para o outro só o resto.
  function faltaDeCada(t, parte, ja) {
    var e = Math.max(0, parte.e - ja.e);
    if (parte.g <= ja.g || e > t) e = t;
    return { t: t, e: e, g: t - e };
  }

  // O que os planos de juntar valendo ainda pedem para guardar num mês, de cada um.
  function juntarNoMes(ctx, mes, pessoa) {
    return ctx.planos.filter(function (p) { return p.tipo === 'juntar' && p._valendo; }).map(function (p) {
      var f = contaDeJuntar(ctx, p).porMes[mes] || { t: 0, e: 0, g: 0 };
      return { plano: p, v: pessoa === 'Eduardo' ? f.e : pessoa === 'Geovana' ? f.g : f.t, e: f.e, g: f.g };
    }).filter(function (x) { return x.v > 0; });
  }
  function faltaJuntar(ctx, mes, pessoa) { return juntarNoMes(ctx, mes, pessoa).reduce(function (s, x) { return s + x.v; }, 0); }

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
      for (var m = mesHoje; m <= mes; m = somaMesesAoMes(m, 1)) {
        s -= saidaDosOrcamentos(ctx, m, pessoa) + saidaPelaMedia(ctx, m, pessoa) + faltaGuardar(ctx, m, pessoa) + faltaJuntar(ctx, m, pessoa);
        semContaDoMes(ctx, m).forEach(function (it) { s += noSaldo(it, pessoa); });
      }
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
      previstosNaConta(ctx, de, fim, function (n) { return n === nome; }).forEach(function (it) { juntar(it, efeito(it, nome)); });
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
      semContaDoMes(ctx, mes).forEach(function (it) { somarLado(noSaldo(it, pessoa)); });
      guarda += faltaGuardar(ctx, mes, pessoa) + faltaJuntar(ctx, mes, pessoa);
    }
    var r = { entra: Math.round(entra), sai: Math.round(sai), guarda: Math.round(guarda) };
    ctx._entraSai[chave] = r;
    return r;
  }

  // As partes do mês, na ordem em que aparecem depois do que entra.
  var PARTES = ['Contas recorrentes', 'Faturas de cartão', 'Gastos pela média', 'Orçamentos', 'Planos', 'Outros gastos', 'Transferências', 'Ajustes de saldo', 'Acerto entre vocês', 'Reserva'];

  function parteDoItem(it, v) {
    // O que é pago no cartão ou no VR só chega aqui pela parte do outro.
    if (it._ehCartao || it._ehVR || it.tipo === 'acerto') return 'Acerto entre vocês';
    if (it.tipo === 'transferência') return it._conta && it._conta.ehReserva ? 'Reserva' : 'Transferências';
    if (it.tipo === 'ajuste') return 'Ajustes de saldo';
    if (it.tipo === 'pagamento de fatura') return 'Faturas de cartão';
    if (it.tipo === 'receita') return it.plano ? 'Planos' : v > 0 ? it.categoria || 'Outras entradas' : 'Outros gastos';
    if (v > 0) return cent(it.valor) < 0 ? 'Outras entradas' : 'Acerto entre vocês';
    return it.plano ? 'Planos' : it.recorrencia ? 'Contas recorrentes' : 'Outros gastos';
  }

  // Os números de entraESai abertos: cada parte do que entra, do que sai e do que é
  // guardado no mês, com os itens dela. Somadas, dão os mesmos três números. O gasto
  // pela média e o orçamento podem devolver dinheiro na visão de uma pessoa, quando é o
  // VR dela que paga a parte do outro: aí o item vem negativo.
  function partesDoMes(ctx, mes, pessoa) {
    var hoje = ctx.hoje, mesHoje = mesDe(hoje), atual = mes === mesHoje, passado = mes < mesHoje;
    var ini = mes + '-01', fim = ultimoDiaDoMes(mes), contas = contasDoSaldo(ctx, pessoa, mes), itens = {}, ordem = [], partes = {};
    function por(lado, nome, v, item) {
      if (!v) return;
      if (v < 0) { lado = lado === 'entra' ? 'sai' : 'entra'; v = -v; }
      var k = lado + '|' + nome, p = partes[k] = partes[k] || { lado: lado, nome: nome, v: 0, itens: [] };
      p.v += v; p.itens.push(Object.assign({ v: v }, item));
    }
    // Vários itens que contam juntos, por um valor só.
    function porJuntos(nome, lista) {
      var v = lista.reduce(function (s, x) { return s + x.v; }, 0), vira = v < 0;
      lista = lista.filter(function (x) { return x.v; });
      if (lista.length) partes['|' + nome] = { lado: vira ? 'entra' : 'sai', nome: nome, v: Math.abs(v), itens: lista.map(function (x) { return vira ? Object.assign({}, x, { v: -x.v }) : x; }) };
    }
    function juntar(it, v) {
      var k = it.codigo || ('?' + ordem.length);
      if (!itens[k]) { itens[k] = { it: it, v: 0 }; ordem.push(k); }
      itens[k].v += v;
    }
    contas.forEach(function (c) {
      (ctx.porConta[c.nome] || []).forEach(function (l) {
        if (l.data >= c.dataSaldo && l.data >= ini && l.data <= fim && l.situacao === 'efetivado') juntar(l, efeito(l, c.nome));
      });
      if (!passado) previstosNaConta(ctx, atual ? c.dataSaldo : maior(ini, c.dataSaldo), fim, function (n) { return n === c.nome; }).forEach(function (it) { juntar(it, efeito(it, c.nome)); });
    });
    if (pessoa && !passado) {
      var sinal = pessoa === 'Eduardo' ? 1 : -1;
      por('entra', 'Acerto entre vocês', sinal * (dividaAcertadaAte(ctx, fim) - (atual ? 0 : dividaAcertadaAte(ctx, somaDias(ini, -1)))), { divida: true });
      itensQueVaoMexerNaDivida(ctx, fim).forEach(function (it) {
        var d = !atual && it.data < ini ? 0 : deltaDivida(it);
        if (d) juntar(it, sinal * d);
      });
    }
    function porItem(it, v) {
      var item = { nome: it.nome || it.tipo, data: it.data, codigo: it.codigo, conta: it.conta, inteiro: it._c, mesSo: !!it.mesSo, plano: it.plano || '' };
      if (vaiParaReserva(it) && v < 0) por('guarda', 'Reserva', -v, item);
      else por('entra', parteDoItem(it, v), v, item);
    }
    ordem.forEach(function (k) { porItem(itens[k].it, itens[k].v); });
    if (!passado) {
      var nomes = {};
      contas.forEach(function (c) { nomes[c.nome] = true; });
      ctx.listaCartoes.forEach(function (c) {
        if (!nomes[c.contaPaga]) return;
        var meses = {};
        if (atual) Object.keys(ctx.porCartaoFatura[c.nome] || {}).forEach(function (m) { if (m <= mesHoje) meses[m] = true; });
        meses[mes] = true;
        Object.keys(meses).forEach(function (m) {
          var f = faturaDoCartao(ctx, c.nome, m);
          por('sai', 'Faturas de cartão', f.restante, { nome: c.nome, data: f.vencimento, cartao: c.nome, fatura: m });
        });
      });
      porJuntos('Orçamentos', [{ nome: 'O que falta gastar', v: saidaDosOrcamentos(ctx, mes, pessoa) }]);
      porJuntos('Gastos pela média', gastosPelaMedia(ctx, mes, pessoa).map(function (p) { return { nome: p.nome, v: p.doSaldo, media: p }; }));
      semContaDoMes(ctx, mes).forEach(function (it) { porItem(it, noSaldo(it, pessoa)); });
      PESSOAS.forEach(function (q) {
        if (!pessoa || pessoa === q) por('guarda', 'Reserva', faltaGuardar(ctx, mes, q), { guarda: ctx.config.guarda[q], pessoa: q });
      });
      juntarNoMes(ctx, mes, pessoa).forEach(function (x) { por('guarda', 'Reserva', x.v, { nome: x.plano.nome, juntar: x.plano.codigo }); });
    }
    var lados = ['entra', 'sai', 'guarda'];
    return Object.keys(partes).map(function (k) {
      var p = partes[k];
      if (p.nome !== 'Gastos pela média') p.itens.sort(function (a, b) { return (a.data || '') < (b.data || '') ? -1 : (a.data || '') > (b.data || '') ? 1 : b.v - a.v; });
      return p;
    }).sort(function (a, b) {
      return lados.indexOf(a.lado) - lados.indexOf(b.lado) || (a.lado === 'entra' ? b.v - a.v : PARTES.indexOf(a.nome) - PARTES.indexOf(b.nome));
    });
  }

  // Com quanto o VR que acumula começa o mês: o que sobrou no anterior ou, do mês que vem
  // em diante, o que deve sobrar nele.
  function sobraQueVem(ctx, mes, pessoa) {
    if (!VR_ACUMULA[pessoa] || mes < VR_ACUMULA[pessoa]) return 0;
    ctx._sobraVR = ctx._sobraVR || {};
    var k = pessoa + '|' + mes;
    if (ctx._sobraVR[k] !== undefined) return ctx._sobraVR[k];
    var antes = somaMesesAoMes(mes, -1), fim = ultimoDiaDoMes(antes), r = 0;
    if (antes >= mesDe(ctx.hoje)) r = (vrDoMes(ctx, antes, pessoa) || { resta: 0 }).resta;
    else ctx.listaContas.forEach(function (c) { if (c.ehVR && c.dono === pessoa && c.dataSaldo <= fim) r += saldoVR(ctx, c.nome, fim).saldo; });
    return (ctx._sobraVR[k] = r);
  }

  // O VR num mês, à parte do saldo: o que veio do mês anterior, o que entra, o que já foi
  // gasto e o que ainda deve sair pela média. Na visão de uma pessoa, só o VR dela. Sem
  // nada: null.
  function vrDoMes(ctx, mes, pessoa) {
    var r = { antes: 0, ajuste: 0, entra: 0, gasto: 0, media: [] }, tem = false;
    Object.keys(VR_ACUMULA).forEach(function (d) { if (!pessoa || pessoa === d) r.antes += sobraQueVem(ctx, mes, d); });
    itensDoMes(ctx, mes).forEach(function (it) {
      if (!it._ehVR || (pessoa && it._dono !== pessoa)) return;
      if (it.tipo === 'receita') { r.entra += it._c; tem = true; } else if (it.tipo === 'despesa') { r.gasto += it._c; tem = true; }
      else if (it.tipo === 'ajuste' && VR_ACUMULA[it._dono]) r.ajuste += efeito(it, it.conta);
    });
    tem = tem || !!(r.antes || r.ajuste);
    r.resta = r.antes + r.ajuste + r.entra - r.gasto;
    gastosPelaMedia(ctx, mes, null).forEach(function (p) {
      var noVR = p.falta - p.doSaldo, dele = Math.min(noVR, Math.round(p.falta * mediaDoGasto(ctx, p.nome).vrE));
      var v = !pessoa ? noVR : pessoa === 'Eduardo' ? dele : noVR - dele;
      if (v > 0) { r.media.push({ nome: p.nome, v: v }); r.resta -= v; tem = true; }
    });
    return tem ? r : null;
  }

  // Um mês aberto: com quanto começa, as partes e com quanto fecha. Vai além do último
  // mês da linha do tempo, com a mesma conta. Antes do começo dela, ou sem conta: null.
  function mesAberto(ctx, mes, pessoa) {
    var lt = linhaDoTempo(ctx, pessoa);
    if (!lt || mes < lt.meses[0].mes) return null;
    var x = lt.meses.filter(function (m) { return m.mes === mes; })[0];
    if (!x) {
      x = { mes: mes, saldo: saldoPrevisto(ctx, mes, pessoa), passado: false, inicio: saldoPrevisto(ctx, somaMesesAoMes(mes, -1), pessoa) };
      contasDoSaldo(ctx, pessoa).forEach(function (c) { if (mesDe(c.dataSaldo) === mes) x.inicio += c.saldoInicial; });
    }
    return { mes: mes, saldo: x.saldo, inicio: x.inicio, passado: x.passado, partes: partesDoMes(ctx, mes, pessoa), vr: vrDoMes(ctx, mes, pessoa) };
  }

  // Último mês com gasto já lançado que não vem de recorrência: parcela, compra
  // no cartão (no mês em que a fatura vence), gasto com data futura ou de um plano
  // valendo, e o que falta guardar para um de juntar. É até onde a linha do tempo
  // vai; a recorrência soma, mas não estica.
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
    ctx.planos.forEach(function (p) {
      var ate = p.tipo === 'juntar' && p._valendo ? contaDeJuntar(ctx, p).ate : '';
      if (ate > ultimo && ate <= limite && juntarNoMes(ctx, ate, pessoa).some(function (x) { return x.plano === p; })) ultimo = ate;
    });
    return ultimo;
  }

  // Do mês do ponto de partida até o último com gasto lançado: o saldo no fim de
  // cada um (o de verdade nos que passaram, o previsto do atual em diante), o mês
  // mais apertado da previsão (o primeiro, se houver empate) e o primeiro dela
  // que fica negativo. "Planos" conta os que estão valendo e pesam até o mais apertado.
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
      var pesam = {};
      planejadosVirtuais(ctx, '0000-01-01', ultimoDiaDoMes(apertado.mes), function (it) { return quantoConta(it, pessoa) !== 0; }).forEach(function (it) { pesam[it._gasto._plano.codigo] = true; });
      for (var j = mesHoje; j <= apertado.mes; j = somaMesesAoMes(j, 1)) juntarNoMes(ctx, j, pessoa).forEach(function (x) { pesam[x.plano.codigo] = true; });
      res = { hoje: hoje, meses: meses, apertado: apertado, negativo: negativo, planos: Object.keys(pesam).length };
    }
    ctx._linhaTempo[chave] = res;
    return res;
  }

  /* ------------------------------------------------ cada plano em números */

  // O que já foi lançado de um gasto: o que tem o código dele e, no que foi confirmado antes de
  // existir essa marca, o lançamento ou a compra parcelada que ele guardou.
  function lancadosDoGasto(ctx, p) {
    return ctx.linhas.filter(function (l) { return l.plano === p.codigo || (p.lancamento && !l.recorrencia && (l.codigo === p.lancamento || l.compra === p.lancamento)); });
  }

  // Um plano de organizar em números, na visão pedida: o total, o que já saiu, cada gasto com o
  // previsto e o que saiu, e quanto ainda sai em cada mês. O dinheiro que entra desconta. O
  // gasto de todo mês sem fim não tem total: soma à parte, em "porMes".
  function resumoDoPlano(ctx, plano, pessoa) {
    var res = { previsto: 0, saiu: 0, porMes: 0, gastos: [], meses: [] }, porMes = {}, ultimo = '', primeiro = '', semFim = [];
    function parte(c, p) { var d = dividir(c, p._fracE, p._dono); return pessoa === 'Eduardo' ? d.e : pessoa === 'Geovana' ? d.g : c; }
    function por(it) {
      var v = quantoConta(it, pessoa), m = mesDe(it.data);
      if (!v) return;
      porMes[m] = (porMes[m] || 0) + (it.tipo === 'receita' ? -v : v);
      if (m > ultimo) ultimo = m;
      if (!primeiro || m < primeiro) primeiro = m;
    }
    plano.gastos.forEach(function (p) {
      var sinal = p._entra ? -1 : 1, aberto = p.jeito === TODO_MES && !p._fim, um = parte(p._c, p), lancados = lancadosDoGasto(ctx, p);
      var g = { gasto: p, valor: um, previsto: aberto ? null : um * (p.jeito === TODO_MES ? p._n : 1), lancados: lancados, saiu: 0 };
      lancados.forEach(function (l) { g.saiu += (l.tipo === 'receita' ? -sinal : sinal) * quantoConta(l, pessoa); });
      if (!um && !g.saiu) return;
      res.gastos.push(g);
      res.saiu += sinal * g.saiu;
      if (aberto) { res.porMes += sinal * um; semFim.push(p); } else res.previsto += sinal * g.previsto;
      if (p._lancado || aberto) return;
      (p.jeito === TODO_MES ? vezesDoGasto(ctx, p, p.data, p._fim) : itensDoPlanejado(ctx, p)).forEach(por);
    });
    // O que não tem fim aparece até o último mês dos outros ou, sozinho, por meio ano.
    semFim.forEach(function (p) { vezesDoGasto(ctx, p, p.data, ultimoDiaDoMes(ultimo && ultimo > mesDe(p.data) ? ultimo : somaMesesAoMes(mesDe(p.data), 5))).forEach(por); });
    var todos = primeiro && somaMesesAoMes(primeiro, 11) >= ultimo;
    if (todos) for (var m = primeiro; m <= ultimo; m = somaMesesAoMes(m, 1)) porMes[m] = porMes[m] || 0;
    res.meses = Object.keys(porMes).sort().map(function (k) { return { mes: k, v: porMes[k] }; });
    return res;
  }

  // O teto com que um plano de escolher se compara: o do mês dele ou, se os tetos só começam
  // depois, o primeiro. Sem nenhum teto: null.
  function tetoDoPlano(ctx, plano) {
    var mes = plano._mes, primeiro = ctx.config.tetos[0], t = tetosDoMes(ctx, mes) || (primeiro && primeiro.desde > mes ? tetosDoMes(ctx, primeiro.desde) : null), qual = -1;
    if (!t) return null;
    t.grupos.forEach(function (g, i) { if (g.categorias.indexOf(plano.categoria) >= 0) qual = i; });
    return qual < 0 ? t.linhas[t.linhas.length - 1] : t.linhas[qual];
  }

  // As contas de todo mês que disputam o mesmo teto: as que podem mudar com a escolha, uma a
  // uma, e a soma das outras, que é o caso do Resto. A conta que o plano criou não é de hoje.
  function contasDoPlano(ctx, plano) {
    if (plano._contas) return plano._contas;
    var teto = tetoDoPlano(ctx, plano), mes = plano._mes, criadas = {}, usadas = {}, res = { teto: teto, contas: [], outras: 0 };
    var cats = teto && !teto.resto ? teto.categorias.map(function (c) { return c.nome; }) : [plano.categoria];
    var t = teto && teto.resto && (tetosQueValem(ctx, mes) || ctx.config.tetos[0]);
    if (t) t.grupos.forEach(function (g) { g.categorias.forEach(function (c) { usadas[c] = true; }); });
    (plano.opcoes || []).forEach(function (o) { o.gastos.forEach(function (p) { if (!p.troca && p.lancamento) criadas[p.lancamento] = true; }); });
    ctx.recs.forEach(function (r) {
      if (r.tipo !== 'despesa' || r.frequencia !== 'mensal' || !ocorrencias(r, mes + '-01', ultimoDiaDoMes(mes)).length) return;
      if (cadeia(r, ctx.recsPorCodigo).some(function (c) { return criadas[c]; })) return;
      var v = valorEstimado(ctx, r);
      if (cats.indexOf(r.categoria) >= 0) res.contas.push({ rec: r, nome: r.nome, valor: v });
      else if (teto && teto.resto && !usadas[r.categoria]) res.outras += v;
    });
    res.contas.sort(function (a, b) { return b.valor - a.valor; });
    return (plano._contas = res);
  }

  // Como era a conta que a escolha mudou. "Vamos com esse" deixa escrito na observação do gasto
  // que a troca: "antes, R$ 650,00" ou "antes, R$ 650,00, até 10/03/2027".
  function comoEra(p) {
    var m = /R\$ ([\d.]+,\d\d)(?:, até (\d\d)\/(\d\d)\/(\d{4}))?/.exec(p.obs || '');
    return m && { valor: cent(m[1]), fim: m[2] ? [m[4], m[3], m[2]].join('-') : '' };
  }

  // As contas de hoje do ponto de vista de uma opção. Com outra valendo, ela continua comparada
  // com as contas de antes da escolha, e o total dela não muda.
  function contasDaOpcao(ctx, plano, opcao) {
    var contas = contasDoPlano(ctx, plano).contas, escolhida = plano._vale && plano._opcao;
    if (!escolhida || (opcao && opcao.codigo === escolhida.codigo)) return contas;
    escolhida.gastos.forEach(function (p) {
      var antes = p.troca && comoEra(p), regras = antes ? regrasDaConta(ctx, p.troca) : [];
      if (!regras.length) return;
      contas = contas.filter(function (c) { return regras.indexOf(c.rec) < 0; }).concat({ rec: regras[0], nome: p.nome, valor: antes.valor });
    });
    return contas.slice().sort(function (a, b) { return b.valor - a.valor; });
  }

  // Quanto a casa (ou o carro, ou o plano) custaria por mês com uma opção: os gastos dela mais
  // as contas de hoje, com o valor novo nas que mudam. "sobra" é o que resta do teto.
  function resumoDaOpcao(ctx, plano, opcao) {
    var base = contasDoPlano(ctx, plano), res = { total: base.outras, itens: [], contas: [], outras: base.outras, teto: base.teto, sobra: null };
    opcao.gastos.forEach(function (p) { if (!p.troca) { res.itens.push({ gasto: p, nome: p.nome, valor: p._c }); res.total += p._c; } });
    contasDaOpcao(ctx, plano, opcao).forEach(function (c) {
      var muda = opcao.gastos.filter(function (p) { return p.troca && regrasDaConta(ctx, p.troca).indexOf(c.rec) >= 0; })[0], v = muda ? muda._c : c.valor;
      res.contas.push({ rec: c.rec, nome: c.nome, valor: v, hoje: c.valor, muda: muda || null });
      res.total += v;
    });
    if (base.teto) res.sobra = base.teto.limite - res.total;
    return res;
  }

  // Com quanto o mês fecha se o teto do Resto for gasto inteiro, deste mês até ele: do saldo
  // previsto sai o que ainda falta para encher o Resto de cada um. Sem teto: null.
  function fechaComOResto(ctx, mes) {
    var s = saldoPrevisto(ctx, mes), tem = false;
    if (s === null) return null;
    for (var m = mesDe(ctx.hoje); m <= mes; m = somaMesesAoMes(m, 1)) {
      var t = tetosDoMes(ctx, m), resto = t && t.linhas[t.linhas.length - 1];
      if (!resto) continue;
      var media = gastosPelaMedia(ctx, m).reduce(function (v, p) { return v + (t.grupos.some(function (g) { return g.categorias.indexOf(p.nome) >= 0; }) ? 0 : p.falta); }, 0);
      s -= Math.max(0, resto.limite - resto.total - media);
      tem = true;
    }
    return tem ? s : null;
  }

  // O saldo previsto de cada mês com e sem os planos pedidos, e o mês mais apertado com eles.
  // Sem eles é o mesmo saldo do Mês a mês. Vai do mês atual até o último em que algum pesa, por
  // meio ano no mínimo e dois anos no máximo. Sem conta: null.
  function compararMeses(ctx, codigos, pessoa) {
    var com = simular(ctx, codigos), mesHoje = mesDe(ctx.hoje), ultimo = maior(ultimoMesComGasto(com, pessoa), somaMesesAoMes(mesHoje, 5)), meses = [];
    com.planos.forEach(function (p) {
      if (!p._valendo) return;
      if (p.tipo === 'juntar') ultimo = maior(ultimo, mesDe(p.data));
      else if (p.tipo === 'escolher' ? p._opcao : p.gastos.some(function (g) { return g.jeito === TODO_MES; })) ultimo = maior(ultimo, somaMesesAoMes(p._mes, 5));
    });
    ultimo = menor(ultimo, somaMesesAoMes(mesHoje, 23));
    for (var m = mesHoje; m <= ultimo; m = somaMesesAoMes(m, 1)) {
      var v = saldoPrevisto(com, m, pessoa);
      if (v !== null) meses.push({ mes: m, sem: saldoPrevisto(ctx, m, pessoa), com: v });
    }
    if (!meses.length) return null;
    var apertado = meses[0];
    meses.forEach(function (x) { if (x.com < apertado.com) apertado = x; });
    return { meses: meses, apertado: apertado, comResto: pessoa ? null : fechaComOResto(com, apertado.mes), ctx: com };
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
    // Gasto de um plano valendo: perto da data e depois dela. O que só tem o mês espera ele
    // acabar, e o que se guarda para um plano de juntar aparece nos últimos dias do mês.
    planosParaConfirmar(ctx, '0000-01-01', lim).filter(function (it) { return ehDe(it, pessoa); }).forEach(function (it) {
      if (it.data < hoje) res.push({ tipo: 'atrasado', destaque: it.nome, texto: 'passou d' + (it.mesSo ? 'o mês' : 'a data') + ' sem confirmação', valor: it._c, item: it, ordem: 0 });
      else res.push({ tipo: 'planejado', destaque: it.nome, texto: 'planejado para ' + (it.mesSo ? 'este mês' : quando(hoje, it.data).replace(/^em /, 'daqui a ')), valor: it._c, item: it, ordem: 2 });
    });
    if (mesDe(lim) !== mesDe(hoje) || lim === ultimoDiaDoMes(mesDe(hoje))) {
      juntarNoMes(ctx, mesDe(hoje), pessoa).forEach(function (x) { res.push({ tipo: 'guardar', destaque: x.plano.nome, texto: 'falta guardar este mês', valor: x.v, plano: x.plano.codigo, ordem: 2 }); });
    }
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
    var vaiEntrar = itensDoMes(ctx, mes).filter(function (it) { return it.tipo === 'receita' && it.situacao !== 'previsto' && it.data > ctx.hoje; });
    // O que se guarda para um plano de juntar é uma transferência que alguém ainda vai fazer.
    var guardar = juntarNoMes(ctx, mes).map(function (x) {
      return { virtual: true, juntar: x.plano.codigo, codigo: '~g~' + x.plano.codigo, tipo: 'transferência', nome: x.plano.nome, data: ate, mesSo: true, valor: real(x.v), conta: '', destino: '',
        deQuem: x.plano.deQuem, situacao: 'previsto', _dono: '', _c: x.v, _e: x.e, _g: x.g };
    });
    return pendentes(ctx, de, ate).filter(function (it) { return !it.auto && !it.planejado; }).concat(planosParaConfirmar(ctx, de, ate), vaiEntrar, guardar)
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
    planejadosQueContam: planejadosQueContam, planejadosVirtuais: planejadosVirtuais, planosParaConfirmar: planosParaConfirmar, itemPlanejado: itemPlanejado,
    TIPOS_PLANO: TIPOS_PLANO, SITUACOES_PLANO: SITUACOES_PLANO, JEITOS: JEITOS, UMA_VEZ: UMA_VEZ, TODO_MES: TODO_MES, VERBA: VERBA, OPCAO: OPCAO,
    problemasDoPlano: problemasDoPlano, simular: simular, ehDe: ehDe, contaDeJuntar: contaDeJuntar, juntarNoMes: juntarNoMes, faltaJuntar: faltaJuntar,
    semContaDoMes: semContaDoMes, noSaldo: noSaldo, vezesDoGasto: vezesDoGasto, regrasDaConta: regrasDaConta, lancadosDoGasto: lancadosDoGasto,
    resumoDoPlano: resumoDoPlano, tetoDoPlano: tetoDoPlano, contasDoPlano: contasDoPlano, contasDaOpcao: contasDaOpcao, comoEra: comoEra, resumoDaOpcao: resumoDaOpcao, compararMeses: compararMeses, fechaComOResto: fechaComOResto,
    tetosDoMes: tetosDoMes, escreverTetos: escreverTetos, tetosQueValem: tetosQueValem, trocarTetos: trocarTetos, renomearNosTetos: renomearNosTetos, receitaDeTodoMes: receitaDeTodoMes, restoDosTetos: restoDosTetos,
    trocarPelaMedia: trocarPelaMedia, previsaoPelaMedia: previsaoPelaMedia, gastosPelaMedia: gastosPelaMedia, saidaPelaMedia: saidaPelaMedia,
    pagoComVR: pagoComVR, saidaDosOrcamentos: saidaDosOrcamentos, itensQueVaoMexerNaDivida: itensQueVaoMexerNaDivida,
    saldoPrevisto: saldoPrevisto, entraESai: entraESai, partesDoMes: partesDoMes, mesAberto: mesAberto, linhaDoTempo: linhaDoTempo,
    TIPOS_CONTA: TIPOS_CONTA, contasDoSaldo: contasDoSaldo, vaiParaReserva: vaiParaReserva, faltaGuardar: faltaGuardar,
    ultimoMesComGasto: ultimoMesComGasto
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Regras; }


/*
  Conferência com o banco.

  Compara os movimentos que o banco mandou com o que está lançado no app e diz
  o que falta no app, o que está diferente e o que não apareceu no banco. Como
  as Regras, o mesmo arquivo roda no app, no script da planilha e nos testes, e
  é cálculo puro: não busca nada, não grava nada e não decide pela pessoa.

  Um movimento do banco chega assim:
    { id, conta, data, valor, texto, parcela, comprada, fatura, pendente, op, cat }
  "conta" é o nome da conta ou do cartão no app. O valor vem com o sinal que o
  app usa: na conta, o que entra é positivo e o que sai é negativo; no cartão, a
  compra é positiva e o estorno, negativo. "fatura" só vem quando o banco diz em
  qual ela caiu, e "comprada" é o dia da compra, nas parceladas. "op" e "cat" são
  o tipo de operação e a categoria que a Pluggy dá, quando dá.
*/
var Conferir = (function () {
  'use strict';

  var R = typeof Regras !== 'undefined' ? Regras : require('./regras.js');

  // Mesma compra: valor igual e até este número de dias entre o app e o banco.
  var DIAS_MESMA = 3;
  // Passou disso, mas até aqui, e com o valor igual: é a mesma, com a data diferente.
  var DIAS_DIFERENTE = 10;
  // Quantos dias o banco pode demorar para mostrar o que já está no app.
  var ESPERA = 3, ESPERA_PARCELADA = 5, ESPERA_RECORRENCIA = 10;
  // Quanto a conta do mês pode andar para ser reconhecida sem o nome.
  var QUASE_NO_DIA = 5;
  // A compra parcelada pode aparecer inteira no banco antes de ser dividida.
  var DIAS_PARA_DIVIDIR = 7;
  // Limites da busca de somas: quantos lançamentos soltos entram, em quantas
  // respostas possíveis ela para de contar e quantas tentativas faz.
  var MAIOR_BUSCA = 18, MUITAS = 4, PASSOS = 60000;
  // Quantos dias uma soma feita sozinha fica à vista, para dar para desfazer.
  var DIAS_JUNTEI = 7;

  /* ------------------------------------------------------ textos do banco */

  function limpar(s) {
    return String(s === undefined || s === null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  // O que o banco escreve antes do nome de quem recebeu ou mandou.
  var OPERACAO = new RegExp('^(?:' + [
    'cancelamento(?: parcial)?(?: de)? compra', 'estorno(?: de)?(?: compra| pix)?', 'devolucao(?: de)?(?: compra| pix| ted)?', 'iof(?: compra)?(?: internacional)?',
    'pagamento(?: de)? pix(?: qr ?code| qrs)?', 'pix(?: qr ?code| qrs| enviado| enviada| recebido| recebida| transf| devolvido| devolucao| dev)?',
    'transferencia(?: enviada| recebida| pix)*', 'transf', 'ted(?: enviada| recebida)?', 'doc(?: enviado| recebido)?',
    'pagamento de fatura', 'pag(?:amento|to)?(?: de)? boleto', 'deb(?:ito)?\\.? aut(?:om(?:atico)?)?\\.?(?: da)?',
    'compra(?: no| com| de)?(?: cartao| debito| credito| deb| mc| visa| elo| maestro| electron)*', 'cartao de (?:debito|credito)',
    'pagto', 'pgto', 'sispag', 'entrada', 'saida', 'rendimentos?'
  ].join('|') + ')(?![a-z0-9*])[\\s:.-]*');

  // Quem só passa o cartão: o nome da loja é o que vem depois do asterisco.
  var MAQUININHA = /^(?:mp|mercadopago|pg|pag|pagseguro|pags|pp|paypal|dl|ebn|ifd|asa|pb|bel|payu|infpay|pex|ton|sumup|jim\.com|ec|iugu|hotmart|htm|pay|stone|cielo|getnet|rede|zoop|vindi|eb|sq|tkt|sympla)\s*\*\s*/;

  // O cartão gruda a cidade no fim do nome da loja, cortada em 13 letras.
  var CIDADES = ('abaetetuba,aguas claras,aguas lindas,alagoinhas,almirante tamandare,alvorada,americana,ananindeua,anapolis,angra dos reis,' +
    'aparecida de goiania,apucarana,aracaju,aracatuba,araguaina,araguari,arapiraca,arapongas,araraquara,araras,araruama,araucaria,assis,' +
    'atibaia,bage,balneario camboriu,barbacena,barra mansa,barreiras,barretos,barueri,bauru,belem,belford roxo,belo horizonte,bento goncalves,' +
    'bertioga,betim,blumenau,boa vista,botucatu,braganca paulista,brasilia,brusque,cabo de santo agostinho,cabo frio,cachoeirinha,' +
    'cachoeiro de itapemirim,camacari,cambe,camboriu,campina grande,campinas,campo grande,campo largo,campo mourao,campos do jordao,' +
    'campos dos goytacazes,canoas,caraguatatuba,carapicuiba,cariacica,caruaru,cascavel,castanhal,catalao,catanduva,caucaia,caxias,' +
    'caxias do sul,chapeco,colatina,colombo,conselheiro lafaiete,contagem,cotia,crato,criciuma,cubatao,cuiaba,curitiba,diadema,divinopolis,' +
    'dourados,duque de caxias,embu das artes,erechim,eunapolis,extrema,fazenda rio grande,feira de santana,ferraz de vasconcelos,florianopolis,' +
    'formosa,fortaleza,foz do iguacu,franca,francisco beltrao,francisco morato,franco da rocha,garanhuns,goiania,governador valadares,gramado,' +
    'gravatai,guarapari,guarapuava,guaratingueta,guaruja,guarulhos,hortolandia,ibipora,ibirite,ilheus,imperatriz,indaiatuba,ipatinga,itabira,' +
    'itaborai,itabuna,itajai,itajuba,itanhaem,itapecerica da serra,itapema,itapetininga,itapevi,itaquaquecetuba,itatiba,itu,itumbiara,' +
    'jaboatao dos guararapes,jacarei,jandira,jaragua do sul,jau,ji-parana,joao pessoa,joinville,juazeiro,juazeiro do norte,juiz de fora,' +
    'jundiai,lages,lauro de freitas,leme,limeira,linhares,londrina,luziania,macae,macapa,maceio,manaus,maraba,maracanau,marica,marilia,maringa,' +
    'matao,maua,mesquita,mogi das cruzes,mogi guacu,mogi mirim,montes claros,mossoro,muriae,natal,navegantes,nilopolis,niteroi,' +
    'nossa senhora do socorro,nova friburgo,nova iguacu,novo hamburgo,olinda,osasco,ourinhos,palhoca,palmas,para de minas,paranagua,paranavai,' +
    'parauapebas,parnaiba,parnamirim,passo fundo,passos,pato branco,patos de minas,paulinia,paulista,pelotas,petrolina,petropolis,' +
    'pindamonhangaba,pinhais,piracicaba,piraquara,poa,pocos de caldas,ponta grossa,porto alegre,porto seguro,porto velho,pouso alegre,' +
    'praia grande,presidente prudente,queimados,recife,resende,ribeirao das neves,ribeirao pires,ribeirao preto,rio branco,rio claro,' +
    'rio das ostras,rio de janeiro,rio grande,rio verde,rolandia,rondonopolis,sabara,salto,salvador,santa barbara d\'oeste,santa cruz do sul,' +
    'santa luzia,santa maria,santana de parnaiba,santarem,santo andre,santos,sao bernardo do campo,sao caetano do sul,sao carlos,sao goncalo,' +
    'sao joao de meriti,sao jose,sao jose do rio preto,sao jose dos campos,sao jose dos pinhais,sao leopoldo,sao luis,sao paulo,sao vicente,' +
    'sapucaia do sul,senador canedo,serra,sertaozinho,sete lagoas,simoes filho,sinop,sobral,sorocaba,sumare,suzano,taboao da serra,tatui,' +
    'taubate,teixeira de freitas,teofilo otoni,teresina,teresopolis,timon,toledo,tres lagoas,tres rios,trindade,tubarao,uberaba,uberlandia,' +
    'umuarama,uniao da vitoria,uruguaiana,valinhos,valparaiso de goias,varginha,varzea grande,varzea paulista,vila velha,vinhedo,vitoria,' +
    'vitoria da conquista,vitoria de santo antao,volta redonda,votorantim,votuporanga,amsterdam,dublin,london,luxembourg,madrid,new york,paris,' +
    'san francisco,singapore,stockholm').split(',');

  var PARCELA_NO_FIM = /(\d{1,2})\/(\d{1,2})\s*$/;
  var PAIS = /(?:bra|usa|irl|nld|gbr|lux|esp|prt|can|deu|fra|arg|chl|ury|pry)$/;

  // A parcela, quando ela só está escrita no fim do texto ("LOJA 02/12").
  function parcelaDoTexto(texto) {
    var m = PARCELA_NO_FIM.exec(String(texto || ''));
    return m && +m[1] >= 1 && +m[2] >= 2 && +m[1] <= +m[2] && +m[2] <= 99 ? (+m[1]) + '/' + (+m[2]) : '';
  }

  // Como o nome da cidade termina o texto: inteiro ou, na parcelada, cortado no meio,
  // porque ali o número da parcela ocupa o lugar do país ("LOJAPORTO ALEG02/08").
  var FIM_INTEIRO = {}, FIM_CORTADO = {};
  CIDADES.forEach(function (nome) {
    var c = nome.slice(0, 13).trim();
    FIM_INTEIRO[c] = FIM_CORTADO[c + 'b'] = FIM_CORTADO[c + 'br'] = true;
    for (var n = c.length; n >= 6; n--) FIM_CORTADO[c.slice(0, n)] = true;
  });

  function semFim(s, fins) {
    for (var n = Math.min(15, s.length - 2); n >= 3; n--) if (fins[s.slice(-n)] === true) return s.slice(0, -n).trim();
    return '';
  }

  // O nome da loja ocupa no máximo 22 letras: o que passa disso é uma cidade fora da lista.
  var MAIOR_NOME = 22;

  function tirarCidade(s, parcelada) {
    var t = s.replace(PAIS, '').trim(), temPais = t !== s.trim(), sem = temPais ? semFim(t, FIM_INTEIRO) : '';
    if (sem) return sem;
    if (parcelada) return semFim(s, FIM_CORTADO) || s;
    var comeco = t.lastIndexOf(' - ') < 0 ? 0 : t.lastIndexOf(' - ') + 3;
    return !temPais ? s : t.slice(0, comeco + MAIOR_NOME).trim();
  }

  // O que vem depois do nome da empresa e não ajuda a reconhecer.
  function tirarSobras(nome) {
    var ps = nome.split(' '), meio = ps.length / 2;
    // "99APP *99APP" e "AMAZON BR *AMAZON BR": o nome vem duas vezes.
    if (ps.length % 2 === 0 && ps.slice(0, meio).join(' ') === ps.slice(meio).join(' ')) nome = ps.slice(0, meio).join(' ');
    var t = nome.replace(/ ltda?[a-z]*(?: [a-z]+)*$/, ''), antes = '';
    while (t !== antes) { antes = t; t = t.replace(/ (?:s ?a|me|epp|eireli|de|do|da|dos|das|com|[a-z])$/, ''); }
    return t.length > 2 ? t : nome;
  }

  var lidos = Object.create(null), quantosLidos = 0;

  // O nome da loja ou da pessoa, sem o que o banco põe em volta: é por ele que
  // se sabe que dois movimentos são do mesmo lugar.
  function lerTexto(texto) {
    var original = String(texto || '');
    if (lidos[original]) return lidos[original];
    var s = limpar(original).replace(/\s+/g, ' ').trim(), op = '', antes = '', m;
    var parcelada = !!parcelaDoTexto(s);
    if (parcelada) s = s.replace(PARCELA_NO_FIM, '').trim();
    s = tirarCidade(s, parcelada);
    for (var i = 0; i < 3 && s !== antes; i++) {
      antes = s;
      m = OPERACAO.exec(s);
      if (m && m[0].length < s.length) { op = op || m[0].replace(/[\s:.-]+$/, ''); s = s.slice(m[0].length); }
    }
    s = s.replace(MAQUININHA, '').trim();
    var nome = s.replace(/\d{1,2}\s?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g, ' ').replace(/\d{1,2}h\d{2}(?:min)?/g, ' ')
      .replace(/\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g, ' ').replace(/[^a-z0-9&]+/g, ' ').replace(/\b\d{3,}\b/g, ' ').replace(/([a-z])\d{3,}/g, '$1').replace(/\s+/g, ' ').trim();
    nome = tirarSobras(nome);
    var r = { op: op, nome: nome, chave: nome.slice(0, 28).trim(), junto: nome.replace(/ /g, ''), palavras: palavrasDe(nome) };
    if (quantosLidos > 4000) { lidos = Object.create(null); quantosLidos = 0; }
    lidos[original] = r;
    quantosLidos++;
    return r;
  }

  // Palavras que não dizem de quem é o nome.
  var SEM_PESO = {};
  ('ltda com comercio comercial de do da dos das sa me epp eireli brasil cia companhia servicos produtos para por loja lojas ' +
    'silva santos souza oliveira pereira filho junior neto na no em the and').split(' ').forEach(function (p) { SEM_PESO[p] = true; });
  // Palavras comuns: só valem inteiras, para "Mercado" não casar com "Mercado Livre" colado.
  var COMUNS = {};
  'mercado posto casa bar auto super farmacia drogaria pet almoco lanche compra conta banho corte uni pro max'.split(' ').forEach(function (p) { COMUNS[p] = true; });

  function palavrasDe(s) {
    return s.split(' ').filter(function (p) { return (p.length >= 3 || /^\d{2}$/.test(p)) && !SEM_PESO[p]; });
  }

  function palavrasDoNome(nome) { return palavrasDe(limpar(nome).replace(/[^a-z0-9&]+/g, ' ').trim()); }

  // De 0 a 1: quanto do nome que a pessoa deu aparece no texto do banco.
  function parecido(lido, nome) {
    var ps = palavrasDoNome(nome), peso = 0, achou = 0;
    if (!ps.length || !lido.junto) return 0;
    ps.forEach(function (p) {
      peso += p.length;
      var inteira = lido.palavras.some(function (q) { return q === p || (p.length >= 5 && q.length >= 5 && (q.indexOf(p) === 0 || p.indexOf(q) === 0) && !COMUNS[p]); });
      if (inteira || (!COMUNS[p] && lido.junto.indexOf(p) >= 0)) achou += p.length;
    });
    return achou / peso;
  }

  // Lojas que todo mundo conhece por um nome mais curto que o do extrato.
  var CONHECIDAS = [
    [/^amazon ?(?:mktplc|marketplace|br)\b/, 'Amazon'], [/^mercado ?(?:livre|mercadoliv)/, 'Mercado Livre'], [/^uber ?(?:rides|trip|br)?\b/, 'Uber'],
    [/^(?:99 ?app|99 ?pop|pop)$/, '99'], [/^ifood/, 'iFood']
  ];

  // Nome para mostrar, quando a pessoa ainda não deu um: "Drogaria Exemplo".
  function nomeParaMostrar(texto) {
    var original = String(texto || '').replace(/\s+/g, ' ').trim(), limpo = limpar(original);
    var alvo = lerTexto(texto).nome.slice(0, 40).trim(), conhecida = CONHECIDAS.filter(function (x) { return x[0].test(alvo); })[0];
    if (!alvo) return original.slice(0, 40);
    if (conhecida) return conhecida[1];
    // Recupera os acentos do texto do banco quando o nome aparece inteiro nele.
    var onde = limpo.length === original.length ? limpo.indexOf(alvo) : -1;
    var s = onde >= 0 ? original.slice(onde, onde + alvo.length) : alvo;
    return s.toLowerCase().split(' ').map(function (p, i) {
      if (i && /^(?:de|do|da|dos|das|e|com|para)$/.test(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
  }

  // O texto do banco, sem a cidade e o país colados, para a pessoa reconhecer.
  function textoParaMostrar(texto) {
    var s = String(texto || '').replace(/\s+/g, ' ').trim(), parcelada = !!parcelaDoTexto(s);
    if (parcelada) s = s.replace(PARCELA_NO_FIM, '').trim();
    var limpo = limpar(s), sem = tirarCidade(limpo, parcelada);
    return limpo.length === s.length && limpo.indexOf(sem) === 0 ? s.slice(0, sem.length).trim() : s;
  }

  /* -------------------------------------------- que tipo de movimento é */

  function classe(mov, ehCartao, c) {
    var t = limpar(mov.texto), cat = String(mov.cat || '');
    if (ehCartao) {
      if (c < 0 && (/^(?:pagamento|pagto|pgto)/.test(t) || mov.op === 'PAGAMENTO_FATURA' || mov.op === 'PAGAMENTO')) return 'pagamento recebido';
      return /^iof\b/.test(t) ? 'iof' : '';
    }
    if (c > 0 && (/\brend(?:imentos?)?\b.*(?:aplic|pago|poupanca|conta|cdb|liquido)|remuneracao.*aplic|juros.*poupanca/.test(t) || (cat === '03060000' && /rend/.test(t)))) return 'rendimento';
    // O banco aplica e resgata sozinho o que está parado: não é dinheiro que entrou nem saiu.
    if (/\b(?:aplic(?:acao)?|apl|resg(?:ate)?|res)\b/.test(t) && /\b(?:aut|autom|automatic[ao]|contamax)\b/.test(t)) return 'automática';
    if (c < 0 && (cat === '05100000' || /fatura paga|pagamento de fatura|(?:pag(?:to|amento)?|deb(?:ito)?)\b.*\b(?:fatura|cartao)\b/.test(t))) return 'fatura';
    return '';
  }

  /* --------------------------------------------------- datas e faturas */

  function dias(a, b) { return Math.abs(R.difDias(a, b)); }

  function mesesEntre(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }

  // Perto do fechamento, o banco pode pôr a compra na fatura de antes ou na de
  // depois. Enquanto ele não diz qual foi, as duas valem.
  function faturasPossiveis(b, cartao) {
    if (b.faturaCerta) return [b.fatura];
    var r = [];
    [-DIAS_MESMA, 0, DIAS_MESMA].forEach(function (d) {
      var f = R.faturaDaData(cartao, R.somaDias(b.data, d));
      if (r.indexOf(f) < 0) r.push(f);
    });
    return r;
  }

  /* ------------------------------------------------------ os dois lados */

  function partesDaParcela(p) {
    var m = /^(\d+)\/(\d+)$/.exec(String(p || ''));
    return m && +m[2] > 1 ? { k: +m[1], n: +m[2] } : { k: 0, n: 1 };
  }

  // Os movimentos do banco, prontos para comparar. Fora ficam os que não são
  // compra nem dinheiro que entrou ou saiu.
  function ladoDoBanco(ctx, movimentos, contas) {
    var res = [];
    (movimentos || []).forEach(function (m) {
      var conta = R.buscarContaOuCartao(ctx, m.conta);
      if (!conta || contas.indexOf(m.conta) < 0 || !R.ehData(m.data)) return;
      var c = R.cent(m.valor), ehCartao = !!conta.ehCartao, tipo = classe(m, ehCartao, c);
      if (!c || tipo === 'pagamento recebido' || tipo === 'automática') return;
      var p = partesDaParcela(ehCartao ? m.parcela || parcelaDoTexto(m.texto) : ''), certa = ehCartao && R.ehMes(m.fatura);
      res.push({
        id: m.id, ids: [m.id], conta: m.conta, _conta: conta, ehCartao: ehCartao, data: m.data, c: c, texto: String(m.texto || ''), lido: lerTexto(m.texto),
        tipo: tipo, k: p.k, n: p.n, comprada: R.ehData(m.comprada) ? m.comprada : '', cat: String(m.cat || ''),
        fatura: certa ? m.fatura : ehCartao ? R.faturaDaData(conta, m.data) : '', faturaCerta: certa
      });
    });
    return res;
  }

  // Os lançamentos do app nas mesmas contas. O ajuste fica fora: ele não existe no banco.
  function ladoDoApp(ctx, contas) {
    var res = [];
    ctx.linhas.forEach(function (l) {
      if (l.tipo === 'ajuste') return;
      contas.forEach(function (nome) {
        if (l.conta !== nome && l.destino !== nome) return;
        var conta = R.buscarContaOuCartao(ctx, nome);
        var c = conta.ehCartao ? (l.conta === nome && l.tipo === 'despesa' ? l._c : 0) : (l.situacao === 'efetivado' ? R.efeito(l, nome) : 0);
        if (c) res.push(itemDoApp(l, conta, c));
      });
    });
    return res;
  }

  function itemDoApp(l, conta, c) {
    var p = partesDaParcela(conta.ehCartao ? l.parcela : '');
    return {
      codigo: l.codigo, conta: conta.nome, _conta: conta, ehCartao: !!conta.ehCartao, data: l.data, c: c, nome: l.nome, linha: l,
      fatura: conta.ehCartao ? l.fatura : '', k: p.k, n: p.n, compra: l.compra, automatica: !!l.recorrencia && l.criadoPor === 'automático'
    };
  }

  // O cartão que a pessoa não usa no app fica fora: ela lança a fatura como uma
  // despesa da conta. Começa a valer no dia do primeiro lançamento feito nele.
  function inicioDaConta(ctx, nome, desde) {
    var conta = R.buscarContaOuCartao(ctx, nome);
    if (!conta) return null;
    if (!conta.ehCartao) return R.maior(desde, conta.dataSaldo || desde);
    var primeiro = '';
    ctx.linhas.forEach(function (l) { if (l.conta === nome && l.tipo === 'despesa' && (!primeiro || l.data < primeiro)) primeiro = l.data; });
    return primeiro ? R.maior(desde, primeiro) : null;
  }

  // O valor inteiro: na parcelada, a soma das parcelas.
  function valorDe(x) { return x.total !== undefined ? x.total : x.c; }

  function somaDe(lista) { return lista.reduce(function (s, x) { return s + valorDe(x); }, 0); }

  function mesmoSinal(x, y) { return (valorDe(x) > 0) === (valorDe(y) > 0); }

  // Ainda sem par, e sem nada decidido sobre ele.
  function livre(x) { return !x.par; }
  function solto(x) { return !x.par && !x.pendencia && !x.ignorado && !x.certo; }

  // O banco já teve tempo de mostrar este lançamento, e não mostrou.
  function atrasado(e, a) {
    var espera = a.automatica ? ESPERA_RECORRENCIA : a.n > 1 ? ESPERA_PARCELADA : ESPERA;
    return R.somaDias(a.data, espera) <= (e.ate[a.conta] || e.hoje);
  }

  /* --------------------------------------- compras parceladas, por inteiro */

  function baseDoTexto(texto) { return limpar(texto).replace(PARCELA_NO_FIM, '').replace(/\s+/g, ' ').trim(); }

  // Junta as parcelas do banco na compra delas. Duas compras no mesmo lugar, com o
  // mesmo número de parcelas, se separam pelo dia, pela fatura da primeira ou pelo valor.
  function comprasDoBanco(movs) {
    var compras = [];
    movs.slice().sort(function (a, b) { return b.k - a.k || (a.data < b.data ? -1 : 1); }).forEach(function (m) {
      var base = baseDoTexto(m.texto), dia = m.comprada || (m.k === 1 ? m.data : ''), fat1 = R.somaMesesAoMes(m.fatura, 1 - m.k);
      // O centavo que sobra da divisão vai na primeira parcela, e a data dela pode
      // cair do outro lado do fechamento.
      var folgaValor = m.k === 1 ? m.n : 1, folgaMes = m.k === 1 ? 1 : 0, melhor = null, melhorNota = Infinity;
      compras.forEach(function (g) {
        if (g.conta !== m.conta || g.n !== m.n || g.base !== base || g.parcelas[m.k]) return;
        var difValor = Math.abs(g.v - m.c), difMes = Math.abs(mesesEntre(g.fat1, fat1));
        if (difValor > folgaValor || difMes > folgaMes || (g.dia && dia && dias(g.dia, dia) > 1)) return;
        if (difMes * 100 + difValor < melhorNota) { melhor = g; melhorNota = difMes * 100 + difValor; }
      });
      if (!melhor) {
        melhor = { conta: m.conta, _conta: m._conta, ehCartao: true, n: m.n, base: base, parcelas: {}, v: m.c, fat1: fat1, dia: '', texto: m.texto, lido: m.lido, cat: m.cat, tipo: '', movs: [] };
        compras.push(melhor);
      }
      melhor.parcelas[m.k] = m;
      melhor.movs.unshift(m);
      if (dia) melhor.dia = dia;
      if (m.faturaCerta) { melhor.faturaCerta = true; melhor.fat1 = fat1; }
      if (m.ignorado) melhor.ignorado = true;
    });
    compras.forEach(function (g) {
      g.total = totalDasParcelas(g);
      g.data = g.dia;
      g.ids = g.movs.map(function (m) { return m.id; });
      g.id = g.movs[0].id;
    });
    return compras;
  }

  // As parcelas que não apareceram valem como as outras.
  function totalDasParcelas(g) {
    var soma = 0;
    for (var k = 1; k <= g.n; k++) soma += g.parcelas[k] ? g.parcelas[k].c : g.v;
    return soma;
  }

  function comprasDoApp(itens) {
    var porCompra = {}, compras = [];
    itens.forEach(function (a) {
      var chave = a.conta + '|' + a.n + '|' + (a.compra || a.codigo), g = porCompra[chave];
      if (!g) {
        g = porCompra[chave] = { conta: a.conta, _conta: a._conta, ehCartao: true, n: a.n, compra: a.compra, nome: a.nome, parcelas: {}, itens: [] };
        compras.push(g);
      }
      g.parcelas[a.k] = a;
      g.itens.push(a);
      if (a.certo) g.certo = true;
    });
    compras.forEach(function (g) {
      g.itens.sort(function (x, y) { return x.k - y.k; });
      var primeira = g.itens[0];
      g.codigo = primeira.codigo;
      g.linha = primeira.linha;
      g.v = g.itens[g.itens.length - 1].c;
      g.total = totalDasParcelas(g);
      g.data = primeira.k > 1 ? R.somaMeses(primeira.data, 1 - primeira.k) : primeira.data;
      g.fat1 = R.somaMesesAoMes(primeira.fatura, 1 - primeira.k);
    });
    return compras;
  }

  // O valor de cada parcela bate, dando o desconto do centavo que sobra na divisão.
  function parcelasBatem(g, a) {
    if (g.total === a.total && Math.abs(g.v - a.v) <= g.n) return true;
    var iguais = 0;
    for (var k = 1; k <= g.n; k++) {
      if (!g.parcelas[k] || !a.parcelas[k]) continue;
      if (Math.abs(g.parcelas[k].c - a.parcelas[k].c) > (k === 1 ? g.n : 1)) return false;
      iguais++;
    }
    return iguais > 0 || Math.abs(g.v - a.v) <= 1;
  }

  /* -------------------------------------------- quem fica com quem */

  // Escolhe os pares de menor custo total, casando o maior número possível
  // (método húngaro). "custo" devolve Infinity quando o par não pode existir.
  function melhoresPares(linhas, colunas, custo) {
    var n = linhas.length, m = colunas.length, NAO_PODE = 1e7;
    if (!n || !m) return [];
    if (n === 1 && m === 1) return custo(linhas[0], colunas[0]) < Infinity ? [[linhas[0], colunas[0]]] : [];
    var virar = n > m, L = virar ? colunas : linhas, C = virar ? linhas : colunas, a = [], algum = false, i, j;
    n = L.length; m = C.length;
    for (i = 0; i < n; i++) {
      a.push([]);
      for (j = 0; j < m; j++) {
        var v = virar ? custo(C[j], L[i]) : custo(L[i], C[j]);
        if (v < Infinity) algum = true;
        a[i].push(v < Infinity ? v : NAO_PODE);
      }
    }
    if (!algum) return [];
    var u = zeros(n + 1), w = zeros(m + 1), p = zeros(m + 1), caminho = zeros(m + 1);
    for (i = 1; i <= n; i++) {
      p[0] = i;
      var j0 = 0, menor = [], visto = [];
      for (j = 0; j <= m; j++) { menor.push(Infinity); visto.push(false); }
      do {
        visto[j0] = true;
        var i0 = p[j0], delta = Infinity, j1 = 0;
        for (j = 1; j <= m; j++) {
          if (visto[j]) continue;
          var cur = a[i0 - 1][j - 1] - u[i0] - w[j];
          if (cur < menor[j]) { menor[j] = cur; caminho[j] = j0; }
          if (menor[j] < delta) { delta = menor[j]; j1 = j; }
        }
        for (j = 0; j <= m; j++) { if (visto[j]) { u[p[j]] += delta; w[j] -= delta; } else menor[j] -= delta; }
        j0 = j1;
      } while (p[j0] !== 0);
      do { var j2 = caminho[j0]; p[j0] = p[j2]; j0 = j2; } while (j0);
    }
    var res = [];
    for (j = 1; j <= m; j++) if (p[j] && a[p[j] - 1][j - 1] < NAO_PODE) res.push(virar ? [C[j - 1], L[p[j] - 1]] : [L[p[j] - 1], C[j - 1]]);
    return res;
  }

  function zeros(n) { var r = []; for (var i = 0; i < n; i++) r.push(0); return r; }

  function agrupar(lista, chave) {
    var m = {};
    lista.forEach(function (x) { var k = chave(x); (m[k] = m[k] || []).push(x); });
    return m;
  }

  /* ----------------------------------------------- nomes que ele aprende */

  // De cada par certo, guarda o nome que a pessoa deu ao que o banco escreveu.
  // Nada disso é gravado: sai do próprio histórico, toda vez.
  function novoAprendizado() { return { chaves: Object.create(null), palavras: Object.create(null), cats: Object.create(null) }; }

  function anotar(mapa, chave, nome, c, data, linha) {
    var x = mapa[chave] = mapa[chave] || { total: 0, nomes: {} };
    var y = x.nomes[nome] = x.nomes[nome] || { n: 0, valores: {}, data: '', linha: null };
    x.total++; y.n++; y.valores[c] = true;
    if (data >= y.data) { y.data = data; y.linha = linha; }
  }

  function ensinar(e, b, a) {
    var c = Math.abs(valorDe(a));
    if (!a.nome || (b.c < 0) !== (a.c < 0)) return;
    if (b.lido.chave) anotar(e.sabe.chaves, b.lido.chave, a.nome, c, a.data, a.linha);
    b.lido.palavras.forEach(function (p) { anotar(e.sabe.palavras, p, a.nome, c, a.data, a.linha); });
    if (b.cat) anotar(e.sabe.cats, b.cat, a.nome, c, a.data, a.linha);
  }

  // De 0 a 1: quanto o nome do app combina com o texto do banco, pelo que está
  // escrito ou pelo que já foi aprendido.
  function combina(e, lido, nome) {
    var t = parecido(lido, nome), x = lido.chave && e.sabe.chaves[lido.chave];
    if (x && x.nomes[nome]) t = Math.max(t, 0.5 + 0.5 * x.nomes[nome].n / x.total);
    lido.palavras.forEach(function (p) {
      var y = e.sabe.palavras[p];
      if (y && y.nomes[nome] && y.nomes[nome].n / y.total >= 0.6) t = Math.max(t, 0.6);
    });
    return t;
  }

  // Os lançamentos que servem de modelo para um movimento novo, do que mais serve para o que
  // menos serve: os do mesmo lugar, com os de mesmo valor na frente. Sem nenhum, os de
  // lugares com as mesmas palavras ou do mesmo tipo.
  function modelos(e, b) {
    var lugar = b.lido.chave && e.sabe.chaves[b.lido.chave], c = Math.abs(valorDe(b)), votos = {};
    function votar(fonte, minimo, peso) {
      if (fonte && fonte.total >= minimo) Object.keys(fonte.nomes).forEach(function (nome) {
        var y = fonte.nomes[nome], v = votos[nome] = votos[nome] || { nome: nome, nota: 0, y: y };
        v.nota += peso * y.n / fonte.total;
        if (y.data > v.y.data) v.y = y;
      });
    }
    if (lugar) votar(lugar, 1, 1);
    else {
      b.lido.palavras.forEach(function (p) { votar(e.sabe.palavras[p], 2, 2); });
      if (b.cat) votar(e.sabe.cats[b.cat], 3, 1);
    }
    var lista = Object.keys(votos).map(function (nome) { return votos[nome]; });
    lista.forEach(function (v) { v.mesmoValor = !!lugar && !!v.y.valores[c]; });
    lista.sort(function (x, y) { return y.mesmoValor - x.mesmoValor || y.nota - x.nota || (y.y.data > x.y.data ? 1 : -1); });
    return { doLugar: !!lugar, lista: lista };
  }

  // O nome mais provável. "certeza" é quando aquele lugar quase sempre tem aquele nome, e
  // não só na única vez em que ele apareceu.
  function nomeAprendido(e, b) {
    var m = modelos(e, b), v = m.lista[0];
    if (!v || (!m.doLugar && v.nota < 0.6)) return null;
    return { nome: v.nome, linha: v.y.linha, certeza: m.doLugar && (v.mesmoValor || (v.nota >= 0.75 && (v.y.n > 1 || parecido(b.lido, v.nome) >= 0.5))) };
  }

  // O que a maior parte dos modelos tem em comum, quando o nome não é certo.
  function maisComum(lista, campo, minimo) {
    var soma = {}, total = 0, melhor = '';
    lista.forEach(function (v) { var k = v.y.linha[campo]; soma[k] = (soma[k] || 0) + v.nota; total += v.nota; });
    Object.keys(soma).forEach(function (k) { if (!melhor || soma[k] > soma[melhor]) melhor = k; });
    return melhor && soma[melhor] / total >= minimo ? melhor : '';
  }

  /* ------------------------------------------------------- os encontros */

  function codigoDe(a) { return a.n > 1 && a.compra ? a.compra : a.codigo; }

  function contem(maior, menor) { return menor.every(function (x) { return maior.indexOf(x) >= 0; }); }

  function chaveDosCodigos(codigos) { return codigos.slice().sort().join(' '); }

  // "Não é a mesma compra" vale para aquele conjunto exato, dos dois lados. A parcelada
  // ganha códigos novos do banco a cada mês, e a decisão só tem os que havia no dia.
  function separado(e, movs, itens) {
    var lista = e.temSeparados && e.separados[chaveDosCodigos(itens.map(codigoDe))];
    return !!lista && lista.some(function (ids) {
      return movs.every(function (b) { return b.ids.some(function (id) { return ids.indexOf(id) >= 0; }); }) &&
        ids.every(function (id) { return movs.some(function (b) { return b.ids.indexOf(id) >= 0; }); });
    });
  }

  function casar(e, movs, itens, como) {
    var par = { como: como, movs: movs, itens: itens };
    movs.forEach(function (b) { b.par = par; });
    itens.forEach(function (a) { a.par = par; });
    e.pares.push(par);
    // Só se aprende nome quando um lançamento é de um lugar só: uma compra, ou as corridas do dia.
    if (itens.length === 1 && como !== 'rendimentos' && movs.every(function (b) { return b.lido.chave === movs[0].lido.chave; })) ensinar(e, movs[0], itens[0]);
    return par;
  }

  function ehRendimento(a) { return a.linha.tipo === 'receita' && /rend/.test(limpar(a.nome + ' ' + a.linha.categoria)); }

  // Quanto menor, melhor o par: a distância em dias manda, e o nome desempata.
  function custoDosDias(e, b, a, d) { return d * 10 + (combina(e, b.lido, a.nome) >= 0.5 ? 0 : 4); }

  // Mesmo valor, até 3 dias e na mesma fatura. O que o app lançou sozinho numa
  // recorrência tem a data combinada, não a da cobrança, e tem mais folga. No
  // "garantido", dois dias ou mais só com o nome combinando: R$ 20,00 num bar na sexta
  // pode ser parte de uma soma, e não a borracharia de quarta.
  function custoDoIgual(e, b, a, garantido) {
    var d = dias(b.data, a.data);
    if (b.tipo === 'rendimento' && ehRendimento(a)) { if (R.mesDe(b.data) !== R.mesDe(a.data)) return Infinity; }
    else if (d > (a.automatica ? DIAS_DIFERENTE : DIAS_MESMA)) return Infinity;
    if (b.ehCartao && faturasPossiveis(b, b._conta).indexOf(a.fatura) < 0) return Infinity;
    if (separado(e, [b], [a]) || (garantido && d > 1 && combina(e, b.lido, a.nome) < 0.5)) return Infinity;
    return custoDosDias(e, b, a, d) + (b.ignorado || a.certo ? 500 : 0);
  }

  function casarIguais(e, garantido) {
    var A = agrupar(e.A.filter(livre), function (a) { return a.conta + '|' + a.c; });
    var B = agrupar(e.B.filter(livre), function (b) { return b.conta + '|' + b.c; });
    // Primeiro os que só têm um jeito: eles ensinam os nomes que desempatam os outros.
    function jeitos(k) { return B[k].length * (A[k] || []).length; }
    Object.keys(B).sort(function (x, y) { return jeitos(x) - jeitos(y); }).forEach(function (k) {
      if (!A[k]) return;
      melhoresPares(B[k], A[k], function (b, a) { return custoDoIgual(e, b, a, garantido); }).forEach(function (p) { casar(e, [p[0]], [p[1]], 'igual'); });
    });
  }

  function custoDaCompra(e, g, a) {
    if (g.conta !== a.conta || g.n !== a.n || !parcelasBatem(g, a) || separado(e, [g], [a])) return Infinity;
    var dm = Math.abs(mesesEntre(g.fat1, a.fat1)), d = g.data ? dias(g.data, a.data) : 0;
    if (dm > 1 || d > (dm ? DIAS_DIFERENTE : 31)) return Infinity;
    return dm * 1000 + custoDosDias(e, g, a, d);
  }

  function casarCompras(e) {
    melhoresPares(e.CB.filter(livre), e.CA.filter(livre), function (g, a) { return custoDaCompra(e, g, a); }).forEach(function (p) {
      var g = p[0], a = p[1], como = 'igual';
      if (g.fat1 !== a.fat1 && !(g.data && !g.faturaCerta && faturasPossiveis({ data: g.data }, g._conta).indexOf(a.fat1) >= 0)) como = 'outra fatura';
      else if (g.data && dias(g.data, a.data) > DIAS_MESMA) como = 'outra data';
      casar(e, [g], [a], como);
    });
  }

  // A compra no exterior vem em duas linhas, a compra e o IOF dela, e no app costuma ser uma só.
  function juntarIof(e) {
    e.B.filter(livre).filter(function (b) { return b.tipo === 'iof'; }).forEach(function (iof) {
      var compra = null, comeco = iof.lido.chave.slice(0, 12);
      e.B.forEach(function (b) {
        if (compra || !livre(b) || b.tipo === 'iof' || b.conta !== iof.conta || b.partes || !mesmoSinal(b, iof) || dias(b.data, iof.data) > 1) return;
        if (comeco && b.lido.chave.slice(0, 12) === comeco && Math.abs(iof.c) < Math.abs(b.c) * 0.1) compra = b;
      });
      if (!compra) return;
      compra.partes = [{ id: compra.id, c: compra.c, texto: compra.texto, data: compra.data }, { id: iof.id, c: iof.c, texto: iof.texto, data: iof.data }];
      compra.ids = [compra.id, iof.id];
      compra.c += iof.c;
      iof.par = { como: 'iof', movs: [iof], itens: [] };
    });
  }

  // Quem lança só a parcela do mês, como se fosse à vista: ela casa com aquela parcela.
  // Se a compra é nova, falta dizer no app que ela é parcelada.
  function casarParcelasSoltas(e) {
    var parcelas = [];
    e.CB.forEach(function (g) {
      // Na compra que já casou, só as parcelas que o app não tem.
      var doApp = !solto(g) && g.par && g.par.itens.length === 1 && g.par.itens[0].parcelas;
      if (solto(g) || doApp) g.movs.forEach(function (m) { if (!doApp || !doApp[m.k]) parcelas.push({ m: m, g: g }); });
    });
    melhoresPares(parcelas, e.A.filter(solto).filter(function (a) { return a.ehCartao; }), function (p, a) {
      if (p.m.conta !== a.conta || Math.abs(p.m.c - a.c) > 1 || faturasPossiveis(p.m, p.m._conta).indexOf(a.fatura) < 0 || separado(e, [p.g], [a])) return Infinity;
      return Math.min(dias(p.m.data, a.data), dias(p.m.comprada || p.m.data, a.data)) + (combina(e, p.g.lido, a.nome) >= 0.5 ? 0 : 40);
    }).forEach(function (par) {
      var p = par[0], nova = p.m.k === 1 && p.g.data >= e.inicio[p.g.conta];
      if (nova && livre(p.g)) casar(e, [p.g], [par[1]], 'outras parcelas');
      else if (!nova) casar(e, [p.m], [par[1]], 'parcela');
    });
  }

  /* ------------------------------------------------------------ rendimentos */

  // O banco paga centavos de rendimento quase todo dia. O que não foi lançado um a
  // um vira uma linha só, com o mês inteiro, e só depois que o mês acaba.
  function juntarRendimentos(e) {
    var porMes = agrupar(e.B.filter(livre).filter(function (b) { return b.tipo === 'rendimento' && !b.ignorado && b.data >= e.inicio[b.conta]; }), function (b) { return b.conta + '|' + R.mesDe(b.data); });
    e.B.forEach(function (b) { if (b.tipo === 'rendimento' && livre(b) && (b.ignorado || b.data < e.inicio[b.conta])) b.par = { como: 'rendimentos', movs: [b], itens: [] }; });
    Object.keys(porMes).forEach(function (k) {
      var ls = porMes[k].sort(function (a, b) { return a.data < b.data ? -1 : 1; }), mes = k.split('|')[1], ultimo = ls[ls.length - 1], soma = somaDe(ls);
      var a = e.A.filter(function (x) {
        return livre(x) && x.conta === ultimo.conta && x.c === soma && ehRendimento(x) && x.data >= mes + '-01' && x.data <= R.somaDias(R.ultimoDiaDoMes(mes), DIAS_DIFERENTE);
      })[0];
      if (a) { casar(e, ls, [a], 'rendimentos'); return; }
      ls.forEach(function (b) { b.par = { como: 'rendimentos', movs: ls, itens: [] }; });
      if (e.hoje <= R.ultimoDiaDoMes(mes)) return;
      e.B.push({
        id: ls[0].id, ids: ls.map(function (b) { return b.id; }), conta: ultimo.conta, _conta: ultimo._conta, ehCartao: false, data: ultimo.data, c: soma,
        texto: ultimo.texto, lido: ultimo.lido, tipo: 'rendimentos do mês', k: 0, n: 1, comprada: '', fatura: '', cat: ultimo.cat, mes: mes,
        partes: ls.map(function (b) { return { id: b.id, c: b.c, texto: b.texto, data: b.data }; })
      });
    });
  }

  /* -------------------------------------- o que está para confirmar */

  // O movimento de uma conta do mês que ainda espera o Paguei, ou de uma
  // recorrência que vai entrar sozinha: não é lançamento novo.
  function acharPendencias(e) {
    var ctx = e.ctx, hoje = e.hoje, de = R.somaDias(hoje, -45), ate = R.somaDias(hoje, 12), pend = [];
    function daqui(nome) { return function (x) { return (x.conta || x) === nome; }; }
    e.contas.forEach(function (nome) {
      var ehCartao = !!R.buscarContaOuCartao(ctx, nome).ehCartao;
      var ls = ehCartao ? R.ocorrenciasVirtuais(ctx, R.somaDias(hoje, -DIAS_DIFERENTE), ate, daqui(nome)) : R.pendentes(ctx, de, ate, daqui(nome));
      if (ehCartao) ls = ls.concat(R.planosParaConfirmar(ctx, de, ate, daqui(nome)));
      ls.forEach(function (it) { pend.push({ it: it, conta: nome, n: it.parcelas || 1, c: ehCartao ? it._c : R.efeito(it, nome), data: it.data, nome: it.nome }); });
    });
    if (!pend.length) return;
    var movs = e.B.concat(e.CB).filter(solto).filter(function (b) { return b.data && b.data >= de; });
    // O lugar que já tem nome no app só serve para a conta desse nome.
    function deOutra(b, nome) { var sabe = nomeAprendido(e, b); return !!sabe && sabe.certeza && sabe.nome !== nome; }
    melhoresPares(movs, pend, function (b, p) {
      if (b.conta !== p.conta || b.n !== p.n || !mesmoSinal(b, p)) return Infinity;
      var nome = combina(e, b.lido, p.nome), dif = Math.abs(valorDe(b) - p.c) / Math.abs(p.c);
      // Do gasto de um plano que só tem o mês, qualquer dia dele serve, com o nome ou com o valor exato.
      var d = p.it.mesSo && R.mesDe(b.data) === R.mesDe(p.data) ? QUASE_NO_DIA + 1 : dias(b.data, p.data);
      if (dif === 0 && d <= 7) return d + (nome >= 0.5 ? 0 : 5);
      if (nome >= 0.5 && d <= 15 && dif <= 0.5) return 10 + d + dif * 20;
      // Na primeira vez, o banco dá um nome que ninguém conhece: vale o valor quase igual
      // perto do dia ou, na conta que muda todo mês, o tipo de empresa.
      if (d > QUASE_NO_DIA || dif > 0.4 || deOutra(b, p.nome)) return Infinity;
      return dif <= 0.03 || (p.it.estimado && categoriaPelaLoja(ctx, b) === p.it.categoria) ? 40 + d + dif * 20 : Infinity;
    }).forEach(function (par) { par[0].pendencia = par[1].it; });
  }

  // A recorrência que entra sozinha ainda vai entrar: até lá não falta nada.
  function vaiEntrarSozinha(e, b) {
    var it = b.pendencia;
    return !!it && !!it.recorrencia && (b.ehCartao || it.auto) && it.data >= e.hoje;
  }

  /* ----------------------------------------------------------------- somas */

  // Os jeitos de chegar no valor somando os candidatos. Dois candidatos iguais (mesmo
  // lugar e valor) contam como um jeito só: entra o de data mais perto.
  function somasPossiveis(alvo, candidatos, pertoDe) {
    var total = Math.abs(alvo), porClasse = agrupar(candidatos, function (x) { return valorDe(x) + '|' + (x.lido ? x.lido.chave : limpar(x.nome)); });
    var classes = Object.keys(porClasse).map(function (k) {
      return { v: Math.abs(valorDe(porClasse[k][0])), xs: porClasse[k].sort(function (a, b) { return dias(a.data, pertoDe) - dias(b.data, pertoDe); }) };
    }).sort(function (a, b) { return b.v - a.v; });
    var resta = [], s = 0, i, achados = [], passos = 0;
    for (i = classes.length - 1; i >= 0; i--) { s += classes[i].v * classes[i].xs.length; resta[i] = s; }
    (function tentar(i, falta, usados) {
      if (falta === 0) { if (usados.length > 1) achados.push(usados); return; }
      if (i >= classes.length || falta > resta[i] || achados.length >= MUITAS || ++passos > PASSOS) return;
      var cl = classes[i];
      for (var q = Math.min(cl.xs.length, Math.floor(falta / cl.v)); q >= 0; q--) tentar(i + 1, falta - q * cl.v, usados.concat(cl.xs.slice(0, q)));
    })(0, total, []);
    return { achados: achados, muitos: achados.length >= MUITAS || passos > PASSOS };
  }

  // O quanto um grupo parece ser mesmo uma compra só: do mesmo lugar, do mesmo
  // dia, tudo o que sobrou daquele dia, e com nomes que combinam.
  function notaDaSoma(e, sozinho, grupo, sobraDoDia) {
    var doBanco = !!grupo[0].lido, lugares = {}, nomes = 0, noDia = 0;
    grupo.forEach(function (x) {
      lugares[doBanco ? x.lido.chave : limpar(x.nome)] = true;
      nomes += doBanco ? combina(e, x.lido, sozinho.nome) : combina(e, sozinho.lido, x.nome);
      if (x.data === sozinho.data) noDia++;
    });
    var q = Object.keys(lugares).length;
    return 4 * nomes / grupo.length + (doBanco && q === 1 ? 3 : 0) + (noDia === grupo.length ? 1 : 0) + (sobraDoDia === grupo.length ? 1.5 : 0) - 0.3 * (q - 1) - 0.1 * (grupo.length - 2);
  }

  function mesmaFatura(x, y) {
    if (!x.ehCartao) return true;
    var b = x.lido ? x : y, a = x.lido ? y : x;
    return faturasPossiveis(b, b._conta).indexOf(a.fatura) >= 0;
  }

  function doPar(x, grupo) { return x.lido ? { movs: [x], itens: grupo } : { movs: grupo, itens: [x] }; }

  // Um lançamento que vale vários do outro lado. "folga" é quantos dias o grupo
  // pode se afastar dele; "mesmoLugar" só junta o que é do mesmo lugar.
  function buscarSomas(e, sozinhos, outros, folga, mesmoLugar) {
    var propostas = [];
    sozinhos.filter(solto).forEach(function (x) {
      var cands = outros.filter(function (y) {
        return solto(y) && y.conta === x.conta && mesmoSinal(x, y) && Math.abs(valorDe(y)) < Math.abs(valorDe(x)) && dias(y.data, x.data) <= folga && mesmaFatura(x, y);
      });
      if (cands.length < 2) return;
      var listas = [cands];
      if (mesmoLugar) {
        var porLugar = agrupar(cands, function (y) { return y.lido ? y.lido.chave : limpar(y.nome); });
        listas = Object.keys(porLugar).map(function (k) { return k ? porLugar[k] : []; }).filter(function (l) { return l.length > 1; });
      }
      listas.forEach(function (l) {
        if (l.length > MAIOR_BUSCA) l = l.slice().sort(function (a, b) { return dias(a.data, x.data) - dias(b.data, x.data) || Math.abs(valorDe(b)) - Math.abs(valorDe(a)); }).slice(0, MAIOR_BUSCA);
        var r = somasPossiveis(valorDe(x), l, x.data);
        r.achados.forEach(function (g) {
          var p = doPar(x, g);
          if (separado(e, p.movs, p.itens)) return;
          var doDia = outros.filter(function (y) { return solto(y) && y.conta === x.conta && y.data === g[0].data; }).length;
          propostas.push({ sozinho: x, grupo: g, todos: g.concat([x]), nota: notaDaSoma(e, x, g, doDia), muitos: r.muitos });
        });
      });
    });
    return propostas.sort(function (a, b) { return b.nota - a.nota; });
  }

  // Junta sozinho quando só há uma resposta, ou quando uma é bem melhor que as
  // outras. O resto vira pergunta.
  function resolverSomas(e, propostas) {
    var mudou = false;
    propostas.forEach(function (p) {
      // Quem já ouviu um não sobre esta compra pergunta, em vez de juntar de outro jeito.
      if (!p.todos.every(solto) || p.sozinho.nao || (p.muitos && p.nota < 3)) return;
      var briga = propostas.some(function (q) {
        return q !== p && p.nota - q.nota < 1 && q.todos.every(solto) && q.todos.some(function (x) { return p.todos.indexOf(x) >= 0; });
      });
      if (briga) return;
      var par = doPar(p.sozinho, p.grupo);
      casar(e, par.movs, par.itens, 'soma');
      mudou = true;
    });
    return mudou;
  }

  function buscarDosDoisLados(e, folga, mesmoLugar) {
    return buscarSomas(e, e.A, e.B, folga, mesmoLugar).concat(buscarSomas(e, e.B, e.A, folga, mesmoLugar)).sort(function (a, b) { return b.nota - a.nota; });
  }

  function juntarSomas(e, folga, mesmoLugar) {
    for (var volta = 0; volta < 3; volta++) {
      var props = buscarDosDoisLados(e, folga, mesmoLugar);
      if (!props.length || !resolverSomas(e, props)) return;
    }
  }

  // Tudo o que sobrou no dia, dos dois lados, dá o mesmo valor: é a mesma coisa
  // dividida de outro jeito.
  function juntarSobraDoDia(e) {
    var B = agrupar(e.B.filter(solto), function (b) { return b.conta + '|' + b.data; }), A = agrupar(e.A.filter(solto), function (a) { return a.conta + '|' + a.data; });
    Object.keys(B).forEach(function (k) {
      if (A[k] && A[k].length + B[k].length > 2 && somaDe(A[k]) === somaDe(B[k]) && !separado(e, B[k], A[k])) casar(e, B[k], A[k], 'soma');
    });
  }

  /* ----------------------------------------- parcelada quebrada em várias */

  function mesmaEpoca(g, a) { return g.conta === a.conta && g.n === a.n && !!g.data && dias(g.data, a.data) <= 1; }

  // O cartão pode mostrar a parcelada inteira antes de dividir. Enquanto não divide,
  // ela é a compra parcelada do app, ou a soma de várias.
  function esperarDivisao(e) {
    e.B.filter(solto).forEach(function (b) {
      if (!b.ehCartao || b.c <= 0 || dias(b.data, e.hoje) > DIAS_PARA_DIVIDIR) return;
      var cands = e.CA.filter(function (a) { return solto(a) && a.conta === b.conta && dias(a.data, b.data) <= DIAS_MESMA; });
      var uma = cands.filter(function (a) { return a.total === b.c && !separado(e, [b], [a]); }).sort(function (x, y) { return custoDosDias(e, b, x, dias(b.data, x.data)) - custoDosDias(e, b, y, dias(b.data, y.data)); })[0];
      if (uma) { casar(e, [b], [uma], 'a dividir'); return; }
      var porN = agrupar(cands.filter(function (a) { return dias(a.data, b.data) <= 1; }), function (a) { return a.n; });
      Object.keys(porN).forEach(function (n) {
        var r = somasPossiveis(b.c, porN[n], b.data);
        if (livre(b) && r.achados.length === 1 && !separado(e, [b], r.achados[0])) casar(e, [b], r.achados[0], 'a dividir');
      });
    });
  }

  // Uma compra parcelada no banco que a pessoa lançou item por item, ou o contrário.
  function juntarParceladas(e) {
    function tentar(sozinhas, outras) {
      sozinhas.filter(solto).forEach(function (x) {
        var cands = outras.filter(function (y) { return solto(y) && (x.lido ? mesmaEpoca(x, y) : mesmaEpoca(y, x)); });
        if (cands.length < 2) return;
        // Todas as daquele dia fecham o valor: é ela. Senão, só se houver um jeito só.
        var r = somasPossiveis(x.total, cands, x.data), grupo = somaDe(cands) === x.total ? cands : r.achados.length === 1 ? r.achados[0] : null;
        if (!grupo) return;
        var p = doPar(x, grupo);
        if (!separado(e, p.movs, p.itens)) casar(e, p.movs, p.itens, 'soma');
      });
    }
    tentar(e.CB, e.CA);
    tentar(e.CA, e.CB);
    e.CB.filter(solto).forEach(function (g) {
      if (!solto(g) || !g.data) return;
      var movs = e.CB.filter(function (h) { return solto(h) && h.conta === g.conta && h.n === g.n && !!h.data && dias(h.data, g.data) <= 1; });
      var itens = e.CA.filter(function (a) { return solto(a) && mesmaEpoca(g, a) && !separado(e, movs, [a]); });
      if (!itens.length || separado(e, movs, itens)) return;
      if (movs.length > 1) {
        if (itens.length > 1 && somaDe(movs) === somaDe(itens)) { casar(e, movs, itens, 'soma'); return; }
        // Mais de uma compra no banco: só entra o que tem cara de ser desta.
        itens = itens.filter(function (a) { return combina(e, g.lido, a.nome) >= 0.5; });
      }
      // Não fechou: mostra quanto falta, se é mesmo a mesma compra.
      itens = itens.filter(function (a) { return a.total < g.total * 1.3; });
      var soma = somaDe(itens);
      if (!itens.length || soma > g.total * 1.3 || soma < g.total * 0.3 || (itens.length === 1 && combina(e, g.lido, itens[0].nome) < 0.5)) return;
      if (itens.length > 1) casar(e, [g], itens, 'incompleta');
      else if (valorPerto(g, itens[0]) || atrasado(e, itens[0])) casar(e, [g], itens, 'outro valor');
    });
    // Uma no banco com um número de parcelas e outra no app, com o mesmo total.
    function doCartao(x) { return solto(x) && x.ehCartao; }
    melhoresPares(e.CB.concat(e.B).filter(doCartao), e.CA.concat(e.A).filter(doCartao), function (b, a) {
      if (b.conta !== a.conta || b.n === a.n || valorDe(b) !== valorDe(a) || !b.data || dias(b.data, a.data) > DIAS_MESMA || separado(e, [b], [a])) return Infinity;
      return custoDosDias(e, b, a, dias(b.data, a.data));
    }).forEach(function (p) { casar(e, [p[0]], [p[1]], 'outras parcelas'); });
  }

  /* ----------------------------------------------- o que está diferente */

  // Compra e cancelamento que se anulam, sem nada no app: não há o que lançar.
  function anular(e) {
    var soltos = e.B.filter(solto).filter(function (b) { return b.ehCartao && b.lido.chave; });
    soltos.forEach(function (x) {
      if (x.par || x.c > 0) return;
      var y = soltos.filter(function (b) { return !b.par && b.c === -x.c && b.lido.chave.slice(0, 12) === x.lido.chave.slice(0, 12) && dias(b.data, x.data) <= 31; })[0];
      if (y) x.par = y.par = { como: 'anulado', movs: [y, x], itens: [] };
    });
  }

  // A mesma compra, na mesma conta, com a data ou a fatura diferente. Com "nome", só a que
  // também tem o nome combinando.
  function acharOutraData(e, nome) {
    var B = agrupar(e.B.filter(solto), function (b) { return b.conta + '|' + b.c; }), A = agrupar(e.A.filter(solto), function (a) { return a.conta + '|' + a.c; });
    Object.keys(B).forEach(function (k) {
      if (!A[k]) return;
      // Valor que se repete (a corrida de sempre): pode ser outra, que o banco ainda não mostrou.
      var comum = e.B.filter(function (b) { return b.conta + '|' + b.c === k; }).length > 2;
      melhoresPares(B[k], A[k], function (b, a) {
        var d = dias(b.data, a.data);
        if (d > DIAS_DIFERENTE || separado(e, [b], [a]) || (nome && combina(e, b.lido, a.nome) < 0.5)) return Infinity;
        return d > DIAS_MESMA && comum && !atrasado(e, a) ? Infinity : custoDosDias(e, b, a, d);
      }).forEach(function (p) { casar(e, [p[0]], [p[1]], dias(p[0].data, p[1].data) > DIAS_MESMA ? 'outra data' : 'outra fatura'); });
    });
  }

  // O pagamento da fatura é um por mês: se o valor não bate, é o mesmo.
  function acharOutroPagamento(e) {
    melhoresPares(e.B.filter(solto).filter(function (b) { return b.tipo === 'fatura'; }), e.A.filter(solto).filter(function (a) { return a.linha.tipo === 'pagamento de fatura'; }), function (b, a) {
      return b.conta === a.conta && mesmoSinal(a, b) && dias(b.data, a.data) <= DIAS_DIFERENTE && !separado(e, [b], [a]) ? dias(b.data, a.data) : Infinity;
    }).forEach(function (p) { casar(e, [p[0]], [p[1]], 'outro valor'); });
  }

  // Dois valores com os mesmos algarismos: dígito trocado de lugar, ou vírgula fora do lugar.
  function mesmosDigitos(a, b) {
    function ord(v) { return String(Math.abs(v)).replace(/0+$/, '').split('').sort().join(''); }
    return Math.min(Math.abs(a), Math.abs(b)) >= 100 && ord(a) === ord(b);
  }

  // Tem cara de erro de digitação, e não de outra compra no mesmo lugar.
  function valorPerto(b, a) {
    var x = Math.abs(valorDe(b)), y = Math.abs(valorDe(a));
    return Math.abs(x - y) <= Math.max(x, y) * 0.1 || mesmosDigitos(x, y);
  }

  // Mesmo lugar, mesmos dias, outro valor. Só quando não há outro candidato, para não
  // misturar duas compras. Com valores longe um do outro, espera o prazo do banco: a
  // corrida de hoje, que ele ainda não mostrou, não é a de ontem com o valor errado.
  function acharOutroValor(e) {
    var movs = e.B.filter(solto), itens = e.A.filter(solto);
    function serve(b, a) {
      var d = dias(b.data, a.data), x = Math.abs(b.c), y = Math.abs(a.c), perto = valorPerto(b, a);
      if (b.conta !== a.conta || !mesmoSinal(a, b) || d > (a.automatica ? DIAS_DIFERENTE : DIAS_MESMA) || separado(e, [b], [a])) return false;
      if (!perto && Math.min(x, y) * 2 < Math.max(x, y)) return false;
      return combina(e, b.lido, a.nome) >= 0.5 && (a.automatica || (perto && d <= 1) || atrasado(e, a));
    }
    movs.forEach(function (b) {
      var as = itens.filter(function (a) { return solto(a) && serve(b, a); });
      if (as.length === 1 && movs.filter(function (x) { return solto(x) && serve(x, as[0]); }).length === 1) casar(e, [b], as, 'outro valor');
    });
  }

  // Lançado em outra conta: mesmo valor, no mesmo dia ou no seguinte, e só um candidato.
  // Sem o nome para confirmar, vira pergunta.
  function acharOutraConta(e) {
    var usadas = {};
    e.B.filter(solto).filter(function (b) { return b.data >= e.inicio[b.conta] && (b.ehCartao ? b.c > 0 : b.c < 0); }).forEach(function (b) {
      var cands = e.ctx.linhas.filter(function (l) {
        if (l.tipo !== 'despesa' || l.conta === b.conta || l.compra || usadas[l.codigo] || l._c !== Math.abs(b.c) || dias(l.data, b.data) > 1) return false;
        return e.contas.indexOf(l.conta) < 0 || e.A.some(function (a) { return a.linha === l && solto(a); });
      });
      if (cands.length !== 1) return;
      var a = itemDeFora(e, cands[0]);
      if (separado(e, [b], [a])) return;
      usadas[a.codigo] = true;
      if (combina(e, b.lido, a.nome) >= 0.5) casar(e, [b], [a], 'outra conta');
      else if (a.fora ? b.c % 500 : atrasado(e, a)) e.duvidas.push({ movs: [b], itens: [a] });
    });
  }

  // O lançamento de uma conta que não está ligada ao banco também pode ser a mesma compra.
  function itemDeFora(e, l) {
    var a = e.A.filter(function (x) { return x.linha === l; })[0];
    if (a) return a;
    a = itemDoApp(l, l._conta, l._ehCartao ? l._c : -l._c);
    a.fora = true;
    return a;
  }

  /* -------------------------------------------------------- as decisões */

  // O que a pessoa já resolveu, da decisão mais antiga para a mais nova:
  //   { tipo: 'ignora', banco }                   não lançar
  //   { tipo: 'certo', app }                      está certo assim, mesmo sem aparecer no banco
  //   { tipo: 'junta', banco, app, dif, aceita }  é a mesma compra; "dif" é a diferença aceita, em
  //                                               centavos, e "aceita" diz que está certa como está
  //   { tipo: 'separa', banco, app }              não é a mesma compra
  // O banco às vezes troca o código do movimento: aí vale o retrato guardado dele.
  function aplicarDecisoes(e, decisoes) {
    var porId = {}, usados = {}, todos = e.B.concat(e.parcelasB);
    todos.forEach(function (b) { porId[b.id] = b; });
    (decisoes || []).forEach(function (d) { (d.banco || []).forEach(function (id) { usados[id] = true; }); });
    function achar(id, r) {
      if (porId[id] || !r) return porId[id] || null;
      var c = R.cent(r.valor), comeco = lerTexto(r.texto).chave.slice(0, 10);
      var b = todos.filter(function (x) { return !usados[x.id] && x.conta === r.conta && x.c === c && dias(x.data, r.data) <= DIAS_MESMA && x.lido.chave.slice(0, 10) === comeco; })[0];
      if (b) usados[b.id] = true;
      return b || null;
    }
    (decisoes || []).forEach(function (d) {
      var movs = (d.banco || []).map(function (id, i) { return achar(id, (d.retratos || [])[i]); }).filter(Boolean), codigos = d.app || [];
      if (d.tipo === 'ignora') movs.forEach(function (b) { b.ignorado = true; });
      if (d.tipo === 'certo') e.A.concat(e.parcelasA).forEach(function (a) { if (codigos.indexOf(a.codigo) >= 0 || (a.compra && codigos.indexOf(a.compra) >= 0)) a.certo = true; });
      if (d.tipo !== 'separa' && d.tipo !== 'junta') return;
      // Entre juntar e separar o mesmo conjunto, vale o que a pessoa disse por último.
      var ids = movs.map(function (b) { return b.id; }), chave = chaveDosCodigos(codigos);
      function outroConjunto(velhos) { return !contem(velhos, ids) && !contem(ids, velhos); }
      e.juntadas = e.juntadas.filter(function (j) { return j.chave !== chave || outroConjunto(j.ids); });
      e.separados[chave] = (e.separados[chave] || []).filter(function (velhos) { return d.tipo === 'separa' || outroConjunto(velhos); });
      if (d.tipo === 'separa') {
        e.temSeparados = true;
        e.separados[chave].push(ids);
        movs.concat(e.A.filter(function (a) { return codigos.indexOf(a.codigo) >= 0; })).forEach(function (x) { x.nao = (x.nao || 0) + 1; });
      } else e.juntadas.unshift({ chave: chave, ids: ids, codigos: codigos, dif: d.dif || 0, aceita: !!d.aceita });
    });
  }

  // Os movimentos que formam um item do banco: a compra e o IOF dela, as parcelas que já
  // apareceram, os rendimentos do mês, ou só ele.
  function pedacos(b) { return b.partes || b.movs || [b]; }

  // Uma decisão no formato em que ela é guardada, com o retrato de cada movimento.
  function decidir(tipo, movs, itens, extra) {
    var d = { tipo: tipo, banco: [], app: (itens || []).map(codigoDe), retratos: [] };
    (movs || []).forEach(function (b) {
      pedacos(b).forEach(function (m) { d.banco.push(m.id); d.retratos.push({ conta: b.conta, data: m.data, valor: R.real(m.c), texto: m.texto }); });
    });
    Object.keys(extra || {}).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }

  // O que falta no app para chegar no banco, em centavos.
  function diferencaDe(movs, itens) { return Math.abs(somaDe(movs)) - Math.abs(somaDe(itens)); }

  function aplicarJuntadas(e) {
    e.juntadas.forEach(function (j) {
      var movs = e.B.concat(e.CB).filter(function (b) { return livre(b) && b.ids.some(function (id) { return j.ids.indexOf(id) >= 0; }); });
      var itens = e.A.concat(e.CA).filter(function (a) { return livre(a) && j.codigos.indexOf(codigoDe(a)) >= 0; });
      if (!itens.length) itens = e.ctx.linhas.filter(function (l) { return j.codigos.indexOf(l.codigo) >= 0 && l.tipo === 'despesa'; }).map(function (l) { return itemDeFora(e, l); });
      // Se um dos lados sumiu (o lançamento foi apagado), a decisão deixa de valer. E a
      // diferença aceita é aquela: se alguém mudar o valor depois, volta a aparecer.
      if (!movs.length || !itens.length) return;
      var como = diferencaDe(movs, itens) !== j.dif ? (movs.length + itens.length > 2 ? 'incompleta' : 'outro valor') : itens[0].conta !== movs[0].conta && !j.aceita ? 'outra conta' : 'juntada';
      casar(e, movs, itens, como);
    });
  }

  /* ----------------------------------------------------------- o resultado */

  var DIFERENTES = ['outra data', 'outra fatura', 'outro valor', 'outra conta', 'outras parcelas', 'incompleta'];

  function vale(e, x) { return !!x.data && x.data >= e.inicio[x.conta]; }

  // Quando o lançamento passou a existir no app: quem lança a semana inteira de uma
  // vez vê o que foi juntado a partir daquele dia.
  function entrouEm(x) {
    var dia = x.linha ? String(x.linha.criadoEm || '').slice(0, 10) : '';
    return R.ehData(dia) && dia > x.data ? dia : x.data || '';
  }

  function montarResultado(e) {
    var res = { falta: [], diferente: [], sumiu: [], perguntas: [], juntei: [] };

    e.pares.forEach(function (p) {
      var b = p.movs[0];
      if (!p.movs.some(function (x) { return vale(e, x); })) return;
      if (p.como === 'soma') {
        if (e.hoje <= R.somaDias(p.movs.concat(p.itens).map(entrouEm).reduce(R.maior), DIAS_JUNTEI)) res.juntei.push({ tipo: 'juntei', movs: p.movs, itens: p.itens, data: b.data, conta: b.conta });
        return;
      }
      if (DIFERENTES.indexOf(p.como) < 0 || p.movs.some(function (x) { return x.ignorado; }) || p.itens.some(function (x) { return x.certo; })) return;
      res.diferente.push({ tipo: 'diferente', como: p.como, movs: p.movs, itens: p.itens, dif: diferencaDe(p.movs, p.itens), data: b.data, conta: b.conta });
    });

    res.falta = oQueFalta(e);
    e.A.concat(e.CA).filter(livre).forEach(function (a) {
      if (a.certo || !vale(e, a) || a.data > e.hoje || !atrasado(e, a)) return;
      res.sumiu.push({ tipo: 'sumiu', item: a, itens: [a], c: valorDe(a), data: a.data, conta: a.conta, gemeo: gemeoNoApp(e, a) });
    });
    perguntar(e, res);

    ['falta', 'diferente', 'sumiu', 'perguntas', 'juntei'].forEach(function (k) { res[k].sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; }); });
    res.total = res.falta.length + res.diferente.length + res.sumiu.length + res.perguntas.length;
    res.estado = e;
    return res;
  }

  function oQueFalta(e) {
    var falta = [], emGrupo = [];
    var soltos = e.B.filter(function (b) { return livre(b) && !b.ignorado && vale(e, b) && b.data <= e.hoje && !vaiEntrarSozinha(e, b); });
    // Três ou mais vezes no mesmo lugar e no mesmo dia viram uma linha só.
    var porLugar = agrupar(soltos.filter(function (b) { return !b.partes && !b.pendencia && !b.tipo && b.lido.chave; }), function (b) { return [b.conta, b.data, b.lido.chave, b.c > 0].join('|'); });
    Object.keys(porLugar).forEach(function (k) {
      var g = porLugar[k];
      if (g.length < 3) return;
      emGrupo = emGrupo.concat(g);
      falta.push({ tipo: 'falta', mov: g[0], movs: g, c: somaDe(g), data: g[0].data, conta: g[0].conta, vezes: g.length });
    });
    // A parcelada aparece inteira, uma vez só. A que começou antes da conferência não entra.
    soltos.filter(function (b) { return emGrupo.indexOf(b) < 0; }).concat(e.CB.filter(function (g) { return livre(g) && !g.ignorado && vale(e, g) && g.data <= e.hoje; })).forEach(function (b) {
      falta.push({ tipo: 'falta', mov: b, movs: [b], c: valorDe(b), data: b.data, conta: b.conta, vezes: 1, parcelas: b.n, pendencia: b.pendencia || null, gemeo: gemeoNoBanco(e, b), parecido: parecidoNoApp(e, b) });
    });
    return falta;
  }

  // Um lançamento do mesmo lugar, nos mesmos dias, que o banco ainda não mostrou: pode ser
  // este com o valor errado, ou outro.
  function parecidoNoApp(e, b) {
    return e.A.concat(e.CA).filter(function (a) { return solto(a) && a.conta === b.conta && mesmoSinal(a, b) && dias(a.data, b.data) <= DIAS_MESMA && combina(e, b.lido, a.nome) >= 0.5; })[0] || null;
  }

  // Outro igual que já casou: pode ser um lançamento feito duas vezes.
  function gemeoNoApp(e, a) {
    return e.A.concat(e.CA).filter(function (x) { return x !== a && !livre(x) && x.conta === a.conta && x.n === a.n && valorDe(x) === valorDe(a) && dias(x.data, a.data) <= 1; })[0] || null;
  }

  // Ou uma cobrança feita duas vezes pela loja.
  function gemeoNoBanco(e, b) {
    return e.B.concat(e.CB).filter(function (x) { return x !== b && !livre(x) && x.par.itens.length && x.conta === b.conta && x.n === b.n && valorDe(x) === valorDe(b) && x.lido.chave === b.lido.chave && dias(x.data, b.data) <= 1; })[0] || null;
  }

  // O que pode ser a mesma compra, mas não dá para ter certeza: a pessoa diz.
  function perguntar(e, res) {
    function tirar(lista, usados) { return lista.filter(function (f) { return !f[f.mov ? 'movs' : 'itens'].some(function (x) { return usados.indexOf(x) >= 0; }); }); }
    function pergunta(movs, itens) {
      res.perguntas.push({ tipo: 'pergunta', movs: movs, itens: itens, dif: diferencaDe(movs, itens), data: movs[0].data, conta: movs[0].conta });
      res.falta = tirar(res.falta, movs);
      res.sumiu = tirar(res.sumiu, itens);
      movs.concat(itens).forEach(function (x) { x.perguntado = true; });
    }
    // Mais de uma soma possível, e nenhuma bem melhor que a outra. Depois de dois nãos, não insiste.
    buscarDosDoisLados(e, 1, false).filter(function (p) { return !p.muitos && !(p.sozinho.nao > 1); }).map(function (p) { return doPar(p.sozinho, p.grupo); }).concat(e.duvidas).forEach(function (p) {
      if (p.movs.concat(p.itens).every(function (x) { return solto(x) && !x.perguntado; }) && vale(e, p.movs[0])) pergunta(p.movs, p.itens);
    });
    // Sobrou dos dois lados, no mesmo dia e com valor parecido.
    function livre(f) { return f.vezes === 1 && !f.pendencia && !f.mov.perguntado && !f.mov.tipo; }
    function perto(lista, f) { return lista.filter(function (x) { return x.conta === f.conta && (x.c > 0) === (f.c > 0) && dias(x.data, f.data) <= 1; }); }
    function razao(x, y) { return Math.min(Math.abs(x), Math.abs(y)) / Math.max(Math.abs(x), Math.abs(y)); }
    function podeSer(movs, itens) {
      // O lugar já tem nome no app e não é nenhum desses: é outra compra.
      var sabido = movs.length === 1 && nomeAprendido(e, movs[0]);
      return !separado(e, movs, itens) && !(sabido && sabido.certeza && !itens.some(function (a) { return a.nome === sabido.nome; }));
    }
    // Primeiro um com um, do valor mais parecido para o menos. Com mais de um no dia, só o
    // que é bem parecido.
    var pares = [];
    res.falta.filter(livre).forEach(function (f) {
      var ss = perto(res.sumiu, f), minimo = ss.length > 1 || perto(res.falta, f).length > 1 ? 0.9 : 0.7;
      ss.forEach(function (s) {
        var r = razao(f.c, s.c);
        if ((r >= minimo || mesmosDigitos(Math.abs(f.c), Math.abs(s.c))) && podeSer([f.mov], [s.item])) pares.push({ mov: f.mov, item: s.item, r: r });
      });
    });
    pares.sort(function (a, b) { return b.r - a.r; }).forEach(function (p) { if (!p.mov.perguntado && !p.item.perguntado) pergunta([p.mov], [p.item]); });
    // Depois tudo o que sobrou do dia, se de um lado é uma compra só.
    res.falta.slice().forEach(function (f) {
      var ss = perto(res.sumiu, f), fs = perto(res.falta, f), movs = fs.map(function (x) { return x.mov; }), itens = ss.map(function (s) { return s.item; });
      if (!livre(f) || !fs.every(livre) || !ss.length || (fs.length > 1) === (ss.length > 1) || movs.concat(itens).some(function (x) { return x.nao; })) return;
      if (razao(somaDe(movs), somaDe(itens)) >= 0.5 && podeSer(movs, itens)) pergunta(movs, itens);
    });
  }

  /* ------------------------------------------- o lançamento já preenchido */

  // O tipo de loja, pela categoria da Pluggy ou pelo que está escrito, e as categorias
  // do app que servem para ele, na ordem em que vale procurar.
  var LOJAS = [
    [/^0803/, /\bpet|veterin/, 'pet,pets'],
    [/^08/, /amazon|mercado ?liv|shopee|magazine|magalu|aliexpress|shein/, 'compras'],
    [/^1802/, /farmac|drogar|drogas?il|drogaraia|\braia\b|panvel/, 'farmacia,saude'],
    [/^10/, /mercad|atacad|hortifr|acougue|sacolao|mercearia/, 'mercado,supermercado,alimentacao'],
    [/^11/, /restaur|lanch|pizz|burg|padaria|panific|confeit|ifood|sushi|churrasc|cafe|sorvet|gelat|acai|\bbar\b/, 'alimentacao,restaurante,comida'],
    [/^(?:19|2004)/, /\bposto\b|combust|gasolina|uber|99 ?app|99 ?pop|^pop\b|taxi|estaciona|pedagio|onibus/, 'transporte,carro,combustivel'],
    [/^12/, /hotel|pousada|airbnb|booking|linhas aereas/, 'viagem,viagens,lazer'],
    [/^09/, /netflix|spotify|prime video|disney|hbo|youtube|icloud/, 'assinaturas,lazer'],
    [/^0702/, /escola|faculdade|universid|curso|livraria/, 'estudos,educacao'],
    [/^0703/, /academia|barbear|salao|cabel|estetic|manicur|perfum/, 'cuidados pessoais,saude'],
    [/^(?:18|2003)/, /clinic|hospital|laborat|odont|dentist|medic|otica|fisiot/, 'saude'],
    [/^(?:17|0701|2002)/, /energia|eletric|saneam|condomin|aluguel|imobili|internet|telecom/, 'moradia,casa'],
    [/^(?:21|0704)/, /cinema|ingresso|teatro|parque/, 'lazer']
  ];

  function categoriaPelaLoja(ctx, b) {
    var loja = LOJAS.filter(function (l) { return l[0].test(b.cat); })[0] || LOJAS.filter(function (l) { return l[1].test(b.lido.nome); })[0], achou = '';
    if (loja) loja[2].split(',').some(function (alvo) {
      achou = (ctx.listaCategorias.filter(function (c) { return c.ativa && c.tipo === 'despesa' && limpar(c.nome) === alvo; })[0] || {}).nome || '';
      return !!achou;
    });
    return achou;
  }

  // Um mês de recorrência, ou de um gasto de todo mês de um plano, continua no mês dele (no
  // ano, na anual): em outro, o de origem voltaria a esperar o Paguei.
  function noPeriodo(ctx, l, data) {
    var rec = l.recorrencia && ctx.recsPorCodigo[l.recorrencia], todoMes = l.todoMes || ctx.planejados.some(function (p) { return p.codigo === l.plano && p.jeito === R.TODO_MES; });
    var per = rec ? R.periodo(rec, l.data) : todoMes ? R.mesDe(l.data) : '';
    if (!per || (rec ? R.periodo(rec, data) : R.mesDe(data)) === per) return data;
    var anual = per.length === 4, inicio = per + (anual ? '-01-01' : '-01');
    return data < inicio ? inicio : anual ? per + '-12-31' : R.ultimoDiaDoMes(per);
  }

  // Categoria que não diz nada não serve de sugestão: a pessoa escolhe.
  var VAGA = /^(?:nao (?:lembro|sei)|outr[oa]s?|diversos|geral)$/;

  function categoriaQueServe(ctx, nome) {
    var c = ctx.categorias[nome];
    return c && c.ativa && !VAGA.test(limpar(nome)) ? nome : '';
  }

  // A categoria, de quem é e a divisão de outro lançamento do mesmo nome.
  function copiarJeito(ctx, s, l) {
    var soma = l._e + l._g, padrao = ctx.config.divisaoPadrao / 100;
    s.categoria = categoriaQueServe(ctx, l.categoria);
    s.deQuem = l.deQuem;
    if (l.deQuem !== R.CASAL || !soma) return;
    // Um centavo de sobra não é outra divisão.
    if (Math.abs(soma * padrao - l._e) > 1) s.fracE = Math.abs(soma * Math.round(l._e / soma * 100) / 100 - l._e) <= 1 ? Math.round(l._e / soma * 100) / 100 : l._e / soma;
  }

  // De quem costuma ser o que sai nesta categoria, nesta conta.
  function deQuemCostuma(ctx, s) {
    var vezes = {}, n = 0;
    ctx.linhas.forEach(function (l) {
      if (l.tipo !== s.tipo || l.categoria !== s.categoria || l.conta !== s.conta || partesDaParcela(l.parcela).k > 1) return;
      vezes[l.deQuem] = (vezes[l.deQuem] || 0) + 1; n++;
    });
    return Object.keys(vezes).filter(function (q) { return n >= 4 && vezes[q] / n >= 0.7; })[0] || '';
  }

  // Com um lançamento do mesmo nome, vale o jeito dele. Sem, o que a maioria dos modelos
  // tem em comum, o tipo de loja e de quem costuma ser o gasto daquela categoria.
  function completar(e, b, s, igual) {
    var ctx = e.ctx, m = modelos(e, b), lista = m.lista.filter(function (v) { return v.y.linha.tipo === s.tipo; });
    if (igual && igual.tipo === s.tipo) copiarJeito(ctx, s, igual);
    if (!s.categoria) {
      var maioria = categoriaQueServe(ctx, maisComum(lista, 'categoria', 0.5)), daLoja = s.tipo === 'despesa' ? categoriaPelaLoja(ctx, b) : '';
      s.categoria = m.doLugar ? maioria || daLoja : daLoja || maioria;
    }
    if (!igual && s.tipo === 'despesa') s.deQuem = (m.doLugar && maisComum(lista, 'deQuem', 0.6)) || deQuemCostuma(ctx, s) || s.deQuem;
  }

  // O lançamento que a pessoa faria para uma linha de "Falta no app", preenchido com o que
  // o banco diz e com o jeito de lançar que o histórico mostra. "confirma" é a conta do mês
  // que ainda espera o Paguei: aí não é um lançamento novo, é a confirmação dela. "nomeNovo"
  // diz que o nome é só o que o banco escreveu, e não um que a pessoa já usou.
  function sugerir(res, f) {
    var e = res.estado, b = f.mov, it = f.pendencia, sabe = nomeAprendido(e, b), certo = sabe && sabe.certeza ? sabe : null;
    var s = {
      tipo: 'despesa', nome: certo ? certo.nome : nomeParaMostrar(b.texto), valorCent: Math.abs(f.c), negativo: false, data: b.data, conta: b.conta,
      destino: '', categoria: '', deQuem: R.CASAL, fracE: null, parcelas: b.n || 1, fatura: '', obs: '', confirma: it || null, nomeNovo: !certo && !it
    };
    if (it) {
      s.tipo = it.tipo; s.nome = it.nome; s.categoria = it.categoria; s.deQuem = it.deQuem; s.data = noPeriodo(e.ctx, it, b.data);
      return s;
    }
    // O último lançamento com esse nome diz mais do que o último deste lugar.
    var igual = certo && ((R.ultimoUso(e.ctx, certo.nome, b._conta.dono) || {}).linha || certo.linha);
    if (b.ehCartao) doCartao(e, b, s, igual);
    else daConta(e, b, s, igual, certo ? certo.linha.tipo : '');
    return s;
  }

  function doCartao(e, b, s, igual) {
    var fat = b.faturaCerta ? b.fat1 || b.fatura : '';
    if (fat && fat !== R.faturaDaData(b._conta, b.data)) s.fatura = fat;
    if (b.tipo === 'iof') s.nome = 'IOF ' + s.nome;
    completar(e, b, s, valorDe(b) < 0 ? estornar(e, b, s) || igual : igual);
  }

  // O que voltou entra como despesa negativa, com a cara da compra de onde veio.
  function estornar(e, b, s) {
    var comeco = b.lido.chave.slice(0, 12), origem = null;
    s.negativo = true; s.obs = 'estorno';
    if (comeco) e.pares.forEach(function (p) {
      var x = p.movs[0], a = p.itens[0];
      if (!a || !x.data || x.conta !== b.conta || mesmoSinal(x, b) || x.data > b.data || x.lido.chave.slice(0, 12) !== comeco) return;
      var nota = (Math.abs(valorDe(x)) === Math.abs(valorDe(b)) ? 1000 : 0) - dias(x.data, b.data);
      if (!origem || nota > origem.nota) origem = { nota: nota, linha: a.linha };
    });
    if (origem) { s.nome = origem.linha.nome; s.nomeNovo = false; }
    return origem && origem.linha;
  }

  // "sabido" é o tipo do último lançamento deste lugar, quando se sabe o nome dele.
  function daConta(e, b, s, igual, sabido) {
    var ctx = e.ctx, dono = b._conta.dono, outro = R.PESSOAS.filter(function (p) { return p !== dono; })[0], entra = b.c > 0;
    var cartao = b.tipo === 'fatura' && cartaoPagoPor(ctx, b.conta), minha = contaCitada(ctx, b, dono);
    function entre(tipo, nome, conta) {
      s.tipo = tipo; s.nome = nome; s.deQuem = ''; s.nomeNovo = false;
      s.conta = entra ? conta : b.conta;
      s.destino = entra ? b.conta : conta;
    }
    if (cartao) {
      s.tipo = 'pagamento de fatura'; s.nome = 'Pagamento da fatura'; s.deQuem = ''; s.nomeNovo = false; s.destino = cartao.nome; s.fatura = faturaPagaEm(cartao, b.data);
    } else if (/^rendimento/.test(b.tipo)) {
      igual = ctx.linhas.filter(function (l) { return ehRendimento({ linha: l, nome: l.nome }); }).pop();
      s.tipo = 'receita'; s.nome = igual ? igual.nome : 'Rendimento'; s.deQuem = dono; s.nomeNovo = false;
      if (igual) copiarJeito(ctx, s, igual);
    } else if (sabido ? sabido === 'transferência' : minha || /^04/.test(b.cat)) {
      entre('transferência', 'Transferência', minha || ultimaOutraConta(ctx, b.conta, entra, 'transferência', dono));
    } else if (sabido ? sabido === 'acerto' : b.lido.palavras.indexOf(limpar(outro)) >= 0) {
      entre('acerto', 'Acerto (Pix)', ultimaOutraConta(ctx, b.conta, entra, 'acerto', outro));
    } else if (!entra) {
      completar(e, b, s, igual);
    } else if (/^(?:estorno|cancelamento)/.test(b.lido.op) || /devol/.test(limpar(b.texto))) {
      completar(e, b, s, estornar(e, b, s) || igual);
    } else {
      s.tipo = 'receita'; s.deQuem = dono;
      if (!sabido && (/salario|fopag|folha de pag|proventos/.test(limpar(b.texto)) || /^0101/.test(b.cat))) {
        s.nome = 'Salário'; s.nomeNovo = false;
        s.categoria = (ctx.listaCategorias.filter(function (c) { return c.ativa && c.tipo === 'receita' && limpar(c.nome) === 'salario'; })[0] || {}).nome || '';
      }
      completar(e, b, s, igual);
    }
  }

  // O cartão que esta conta paga, se a pessoa lança as compras dele. Quem não lança põe a
  // fatura como uma despesa da conta, e aí vale o nome que ela costuma dar.
  function cartaoPagoPor(ctx, conta) {
    return ctx.listaCartoes.filter(function (c) {
      return c.ativo && c.contaPaga === conta && ctx.linhas.some(function (l) { return l.conta === c.nome && l.tipo === 'despesa'; });
    })[0] || null;
  }

  // A fatura que vence mais perto do dia em que o dinheiro saiu.
  function faturaPagaEm(cartao, data) {
    return [-1, 0, 1].map(function (k) { return R.somaMesesAoMes(R.mesDe(data), k); })
      .sort(function (x, y) { return dias(R.vencimentoDaFatura(cartao, x), data) - dias(R.vencimentoDaFatura(cartao, y), data); })[0];
  }

  // Outra conta da mesma pessoa, quando o texto do banco diz o nome dela.
  function contaCitada(ctx, b, dono) {
    return (ctx.listaContas.filter(function (c) { return c.ativa && !c.ehVR && c.nome !== b.conta && c.dono === dono && parecido(b.lido, c.nome) >= 0.6; })[0] || {}).nome || '';
  }

  // A conta do outro lado, na última vez. Sem nenhuma, a única que servir.
  function ultimaOutraConta(ctx, conta, entra, tipo, dono) {
    var melhor = null, servem = ctx.listaContas.filter(function (c) { return c.ativa && !c.ehVR && c.nome !== conta && c.dono === dono; });
    function outra(l) { return entra ? l.conta : l.destino; }
    ctx.linhas.forEach(function (l) {
      if (l.tipo !== tipo || (entra ? l.destino : l.conta) !== conta || !servem.some(function (c) { return c.nome === outra(l); })) return;
      if (!melhor || l.data >= melhor.data) melhor = l;
    });
    if (melhor) return outra(melhor);
    var correntes = servem.filter(function (c) { return !c.ehReserva; });
    return servem.length === 1 ? servem[0].nome : tipo === 'acerto' && correntes.length ? correntes[0].nome : '';
  }

  /* --------------------------------------------- o que mudar no lançamento */

  // Para o app ficar igual ao banco, sem gravar nada. "linhas" traz os campos novos de cada
  // lançamento, "lancar" é o que ainda falta de uma compra lançada em pedaços e "refazer" é
  // a compra que muda de número de parcelas. Devolve null quando não há o que corrigir aqui.
  function corrigir(res, d) {
    var e = res.estado, b = d.movs[0], a = d.itens[0];
    if (d.movs.length + d.itens.length > 2) return d.dif > 0 ? { oque: 'falta', dif: d.dif, linhas: [], lancar: oQueFaltaDaCompra(d) } : null;
    if (d.como === 'outra data') return mudarData(e, b, a);
    if (d.como === 'outra fatura') return mudarFatura(b, a);
    if (d.como === 'outro valor') return mudarValor(b, a);
    if (d.como === 'outra conta') return mudarConta(b, a);
    if (d.como !== 'outras parcelas') return null;
    return { oque: 'parcelas', de: a.n, para: b.n, linhas: [], refazer: {
      codigo: a.linha.codigo, modo: a.n > 1 ? 'compra' : 'linha', parcelas: b.n, valorCent: Math.abs(valorDe(b)), data: b.data || a.data, fatura: b.faturaCerta ? b.fat1 || b.fatura : ''
    } };
  }

  // Cada linha do lançamento, com a posição dela na compra.
  function linhasDe(a, mudar) {
    return (a.itens || [a]).map(function (x) { return { linha: x.linha, dados: mudar(x.linha, Math.max(x.k, 1), x) }; });
  }

  function primeiraFatura(x) { return x.fat1 || x.fatura; }

  function faturaDoBanco(b) { return b.faturaCerta ? primeiraFatura(b) : R.faturaDaData(b._conta, b.data); }

  // De quantos meses a fatura muda. Enquanto o banco não diz qual é, a do app vale se for possível.
  function passoDaFatura(b, a) {
    if (!a.ehCartao) return 0;
    var de = primeiraFatura(a);
    if (!b.faturaCerta && b.data && faturasPossiveis(b, b._conta).indexOf(de) >= 0) return 0;
    return mesesEntre(de, b.data || b.faturaCerta ? faturaDoBanco(b) : primeiraFatura(b));
  }

  // Mudar de fatura leva todas as parcelas o mesmo tanto: a que foi acertada à mão continua certa.
  function mudarData(e, b, a) {
    var passo = passoDaFatura(b, a);
    if (noPeriodo(e.ctx, a.linha, b.data) !== b.data) return null;
    return { oque: 'data', de: a.data, para: b.data, linhas: linhasDe(a, function (l, k) {
      var dados = { data: R.somaMeses(b.data, k - 1) };
      if (passo) dados.fatura = R.somaMesesAoMes(l.fatura, passo);
      return dados;
    }) };
  }

  function mudarFatura(b, a) {
    var de = primeiraFatura(a), passo = passoDaFatura(b, a), para = R.somaMesesAoMes(de, passo);
    // A data errada por um ou dois dias pode ser o que jogou a compra na outra fatura.
    var pelaData = !!b.data && b.data !== a.data && !a.linha.recorrencia && R.faturaDaData(a._conta, a.data) === de && R.faturaDaData(a._conta, b.data) === para;
    if (!passo) return null;
    return { oque: 'fatura', de: de, para: para, linhas: linhasDe(a, function (l, k) {
      var dados = { fatura: R.somaMesesAoMes(l.fatura, passo) };
      if (pelaData) dados.data = R.somaMeses(b.data, k - 1);
      return dados;
    }) };
  }

  // As partes de cada um seguem a divisão que já está no lançamento: quem grava é que calcula.
  function mudarValor(b, a) {
    return { oque: 'valor', de: Math.abs(valorDe(a)), para: Math.abs(valorDe(b)), linhas: linhasDe(a, function (l, k) {
      var c = b.parcelas ? (b.parcelas[k] ? b.parcelas[k].c : b.v) : b.c;
      return { valor: R.real(Math.abs(c) * (l._c < 0 ? -1 : 1)) };
    }) };
  }

  function mudarConta(b, a) {
    return { oque: 'conta', de: a.conta, para: b.conta, linhas: linhasDe(a, function () {
      return { conta: b.conta, fatura: b.ehCartao ? faturaDoBanco(b) : '', situacao: 'efetivado' };
    }) };
  }

  // A compra que foi lançada item por item e ainda não fecha: o que falta, com o mesmo dia
  // e o mesmo número de parcelas dos outros.
  function oQueFaltaDaCompra(d) {
    var b = d.movs[0], maior = d.itens.reduce(function (x, y) { return Math.abs(valorDe(y)) > Math.abs(valorDe(x)) ? y : x; }), l = maior.linha;
    return {
      tipo: l.tipo, nome: nomeParaMostrar(b.texto), valorCent: d.dif, negativo: l._c < 0, data: b.data || maior.data, conta: l.conta, destino: '', categoria: l.categoria,
      deQuem: l.deQuem, fracE: null, nomeNovo: true, parcelas: maior.n, fatura: maior.ehCartao && primeiraFatura(maior) !== R.faturaDaData(maior._conta, b.data || maior.data) ? primeiraFatura(maior) : '',
      obs: '', confirma: null
    };
  }

  /* --------------------------------------------------------- juntar à mão */

  var DIAS_PARA_JUNTAR = 15;

  // O que pode ser a mesma compra, para a pessoa escolher: o que ainda está sem par do
  // outro lado, na mesma conta, do mais provável para o menos.
  function candidatos(res, x) {
    var e = res.estado, doBanco = !!x.mov, ref = doBanco ? x.mov : x.item, alvo = Math.abs(x.c);
    function nota(y) {
      var v = Math.abs(valorDe(y)), nome = doBanco ? combina(e, ref.lido, y.nome) : combina(e, y.lido, ref.nome);
      return dias(y.data, ref.data) + (nome >= 0.5 ? 0 : 5) + (v === alvo ? 0 : v < alvo ? 3 : 8);
    }
    return (doBanco ? e.A.concat(e.CA) : e.B.concat(e.CB)).filter(function (y) {
      return solto(y) && !!y.data && y.conta === ref.conta && mesmoSinal(y, ref) && dias(y.data, ref.data) <= DIAS_PARA_JUNTAR;
    }).sort(function (y, z) { return nota(y) - nota(z); });
  }

  /* ------------------------------------------------------ o aviso do celular */

  function dinheiro(c) {
    var v = Math.abs(Math.round(c)), inteiro = String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
    return (c < 0 ? '-' : '') + 'R$ ' + inteiro + ',' + R.pad(v % 100);
  }

  // O nome de uma diferença, igual na lista, na folha e no aviso.
  function nomeDe(res, x) { return x.tipo === 'falta' ? sugerir(res, x).nome : x.itens[0].nome || 'Sem nome'; }

  function valorDaDiferenca(x) { return x.tipo === 'falta' || x.tipo === 'sumiu' ? Math.abs(x.c) : Math.abs(somaDe(x.movs)); }

  // O que identifica cada diferença de um dia para o outro: o movimento do banco e o
  // lançamento do app. É nova a que tem algum que ainda não foi avisado.
  function refsDe(x) {
    return (x.movs || []).map(function (b) { return 'b:' + b.id; }).concat((x.itens || []).map(function (a) { return 'a:' + codigoDe(a); }));
  }

  var COMECO = { falta: 'Falta no app: ', pergunta: 'É a mesma compra? ', diferente: 'Está diferente: ', sumiu: 'Não achei no banco: ' };

  // Um aviso só, com a novidade que mais importa e quantas são ao todo. "banco" é o nome
  // que aparece, e "vistas", o que já foi avisado antes. Sem novidade, vem sem texto.
  function aviso(res, banco, vistas) {
    var todas = res.falta.concat(res.perguntas, res.diferente, res.sumiu), novas = todas.filter(function (x) {
      return refsDe(x).some(function (r) { return (vistas || []).indexOf(r) < 0; });
    });
    var refs = [].concat.apply([], todas.map(refsDe));
    if (!novas.length) return { total: todas.length, novas: 0, refs: refs, titulo: '', texto: '' };
    var x = novas.filter(function (y) { return y.tipo === novas[0].tipo; }).sort(function (y, z) { return valorDaDiferenca(z) - valorDaDiferenca(y); })[0], n = todas.length;
    return {
      total: n, novas: novas.length, refs: refs, titulo: (n === 1 ? '1 diferença' : n + ' diferenças') + ' no ' + banco,
      texto: COMECO[x.tipo] + nomeDe(res, x) + ', ' + dinheiro(valorDaDiferenca(x)) + (x.parcelas > 1 ? ' em ' + x.parcelas + 'x' : '') + '.' + (n > 1 ? ' E mais ' + (n - 1) + ' para conferir.' : '')
    };
  }

  /* ------------------------------------------------- como fica guardado */

  // Na planilha, um movimento é uma lista sem os nomes dos campos, para caber:
  // [id, data, centavos, texto, parcela, comprada, fatura, pendente, op, cat]. O que fica
  // vazio no fim sai.
  function guardarMovimento(m) {
    var l = [m.id, m.data, R.cent(m.valor), m.texto, m.parcela || '', m.comprada || '', m.fatura || '', m.pendente ? 1 : '', m.op || '', m.cat || ''];
    while (l[l.length - 1] === '') l.pop();
    return l;
  }

  function abrirMovimento(l, conta) {
    return {
      id: String(l[0]), conta: conta, data: l[1], valor: R.real(l[2]), texto: l[3] || '', parcela: l[4] || '', comprada: l[5] || '',
      fatura: l[6] || '', pendente: !!l[7], op: l[8] || '', cat: l[9] || ''
    };
  }

  // Uma decisão, com a conta fora dos dados: se alguém trocar o nome da conta, o script
  // troca aqui também.
  function guardarDecisao(d) {
    var x = { tipo: d.tipo, banco: d.banco, app: d.app, retratos: d.retratos.map(function (r) { return [r.data, R.cent(r.valor), r.texto]; }) };
    if (d.dif) x.dif = d.dif;
    if (d.aceita) x.aceita = true;
    return { conta: d.conta || (d.retratos[0] || {}).conta || '', dados: JSON.stringify(x) };
  }

  function abrirDecisao(x, conta) {
    return Object.assign({}, x, { retratos: (x.retratos || []).map(function (r) { return { conta: conta, data: r[0], valor: R.real(r[1]), texto: r[2] }; }) });
  }

  function abrirDados(s) {
    try { return s ? JSON.parse(s) : null; } catch (err) { return null; }
  }

  // As linhas da aba "conferência" que são de uma pessoa, no que comparar() recebe. Devolve
  // null enquanto ela não ligou o banco.
  function lerGuardado(linhas) {
    var g = { banco: null, desde: '', contas: [], ate: {}, movimentos: [], decisoes: [] };
    (linhas || []).forEach(function (l) {
      var d = abrirDados(l.dados);
      if (!d) return;
      if (l.tipo === 'banco') { g.banco = d; g.desde = d.desde; }
      if (l.tipo === 'decisão') g.decisoes.push(abrirDecisao(d, l.conta));
      if (l.tipo === 'extrato') d.forEach(function (m) { g.movimentos.push(abrirMovimento(m, l.conta)); });
      if (l.tipo !== 'conta' || !l.conta) return;
      // Dois cartões do banco podem ser um só no app: vale o que está mais atrasado.
      if (g.contas.indexOf(l.conta) < 0) { g.contas.push(l.conta); g.ate[l.conta] = d.ate; }
      else if (d.ate < g.ate[l.conta]) g.ate[l.conta] = d.ate;
    });
    return g.banco ? g : null;
  }

  /* --------------------------------------------------------- a comparação */

  // opcoes: { contas: [nomes], desde, ate: { conta: dia do último dado do banco }, decisoes }
  function comparar(ctx, movimentos, opcoes) {
    var o = opcoes || {}, desde = R.ehData(o.desde) ? o.desde : '0000-01-01';
    var e = { ctx: ctx, hoje: ctx.hoje, inicio: {}, ate: o.ate || {}, pares: [], juntadas: [], separados: {}, duvidas: [], sabe: novoAprendizado() };
    e.contas = (o.contas || []).filter(function (nome) {
      e.inicio[nome] = inicioDaConta(ctx, nome, desde);
      return !!e.inicio[nome];
    });
    var B = ladoDoBanco(ctx, movimentos, e.contas), A = ladoDoApp(ctx, e.contas);
    e.B = B.filter(function (b) { return b.n === 1; });
    e.A = A.filter(function (a) { return a.n === 1; });
    e.parcelasB = B.filter(function (b) { return b.n > 1; });
    e.parcelasA = A.filter(function (a) { return a.n > 1; });
    aplicarDecisoes(e, o.decisoes);
    e.CB = comprasDoBanco(e.parcelasB);
    e.CA = comprasDoApp(e.parcelasA);
    aplicarJuntadas(e);
    // Do mais certo para o menos certo: cada passo só mexe no que os outros deixaram.
    casarIguais(e, true);
    casarCompras(e);
    juntarIof(e);
    casarIguais(e, true);
    casarParcelasSoltas(e);
    juntarRendimentos(e);
    acharOutraData(e, true);
    acharPendencias(e);
    esperarDivisao(e);
    juntarSomas(e, 0, false);
    juntarSobraDoDia(e);
    juntarSomas(e, DIAS_MESMA, true);
    casarIguais(e, false);
    juntarSomas(e, 1, false);
    juntarParceladas(e);
    anular(e);
    acharOutraData(e, false);
    acharOutroPagamento(e);
    acharOutroValor(e);
    acharOutraConta(e);
    return montarResultado(e);
  }

  return {
    comparar: comparar, sugerir: sugerir, corrigir: corrigir, decidir: decidir, candidatos: candidatos, aviso: aviso, nomeDe: nomeDe, refsDe: refsDe,
    dinheiro: dinheiro, lerTexto: lerTexto, parecido: parecido, parcelaDoTexto: parcelaDoTexto, classe: classe,
    nomeParaMostrar: nomeParaMostrar, textoParaMostrar: textoParaMostrar, nomeAprendido: nomeAprendido,
    melhoresPares: melhoresPares, somasPossiveis: somasPossiveis, comprasDoBanco: comprasDoBanco,
    faturasPossiveis: faturasPossiveis, valorDe: valorDe, somaDe: somaDe, codigoDe: codigoDe,
    guardarMovimento: guardarMovimento, abrirMovimento: abrirMovimento, guardarDecisao: guardarDecisao, lerGuardado: lerGuardado
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Conferir; }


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
    // O mês que não vem fica lançado em zero, e aí ninguém pagou nem recebeu nada.
    if (p.recorrencia && !x.c) return null;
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
  // saindo de conta ou de cartão dela. O que entra sozinho não está lá. O gasto de um plano que
  // ainda não tem conta lembra os dois, ou só quem é dono dele, e o que se guarda para um plano
  // lembra cada um da parte dele, no último dia do mês.
  function valorPara(it, pessoa) { return it.juntar ? parteDe({ e: it._e, g: it._g }, pessoa) : it._c; }

  function contasParaPagar(ctx, pessoa) {
    var hoje = ctx.hoje, mes = Regras.mesDe(hoje);
    var itens = Regras.faltaPagarReceber(ctx, mes).filter(function (it) { return it.tipo !== 'receita' && Regras.ehDe(it, pessoa) && it.data <= hoje && valorPara(it, pessoa); }).map(function (it) {
      return { nome: (it.juntar ? 'guardar para ' : '') + (it.nome || it.tipo), valor: valorPara(it, pessoa), mesSo: !!it.mesSo, juntar: !!it.juntar, data: it.data, conta: it.conta, destino: it.destino, ehCartao: it._ehCartao, cerca: !!it.estimado, planejado: !!it.planejado, tipo: it.tipo,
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
    if (c.juntar) return { titulo: 'Falta ' + nome + quanto, texto: 'É o que o plano pede para este mês. Toque aqui para lançar a transferência.', rota: c.rota };
    if (c.planejado) {
      var mesDele = Regras.mesDe(c.data) === Regras.mesDe(hoje) ? 'este mês' : Regras.MESES[+c.data.slice(5, 7) - 1];
      return { titulo: nome + ', planejado para ' + (c.mesSo ? mesDele : dia.replace(/^em /, '')) + quanto, texto: sai + 'Se já ' + (c.ehCartao ? 'comprou' : 'pagou') + ', toque aqui para confirmar.', rota: c.rota };
    }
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
