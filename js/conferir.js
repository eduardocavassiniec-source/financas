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
