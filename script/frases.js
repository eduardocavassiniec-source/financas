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
