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
