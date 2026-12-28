// Mudar uma recorrência: a regra e os meses que ela já lançou mudam juntos. O
// formulário da recorrência e o "Mudar daqui em diante" usam as contas daqui.

import { R } from './formato.js';
import { partesNoValor } from './divisao.js';

const igual = (a, b) => String(a === undefined || a === null ? '' : a).trim() === String(b === undefined || b === null ? '' : b).trim();

function contaDe(ctx, nome) { return ctx.contas[nome] || ctx.cartoes[nome] || null; }
function fracaoE(ctx, r) {
  return r.deQuem === R.CASAL ? (R.ehNumero(r.pctE) ? r.pctE : ctx.config.divisaoPadrao) / 100 : R.fracaoPadrao(r.deQuem);
}
// No cartão, e na conta marcada para isso, a recorrência vira lançamento sozinha.
function entraSozinha(ctx, r) { return !!ctx.cartoes[r.conta] || (r.automatica === 'sim' && r.valorE !== 'estimado'); }

// Ainda vai acontecer de novo? A regra trocada por outra, ou com a data de fim antes
// da próxima vez, já acabou, mesmo que o fim ainda não tenha chegado.
export function aindaAcontece(ctx, r) { return !R.ehData(r.fim) || R.ocorrencias(r, ctx.hoje, r.fim).length > 0; }

// A versão que vale hoje: a própria regra ou, na que já acabou, a que veio no lugar dela.
export function versaoDeHoje(ctx, rec) {
  let r = rec;
  for (let i = 0; i < 50 && !aindaAcontece(ctx, r); i++) {
    const depois = ctx.todasRecs.find(x => x.anterior === r.codigo && x !== r);
    if (!depois) return rec;
    r = depois;
  }
  return r;
}

// A mensal com data de fim que vira anual (ou o contrário) pode ter a próxima vez só depois
// do fim: ela acabaria sem ninguém querer. Devolve essa data, ou '' quando não acontece.
export function primeiraDepoisDoFim(ctx, rec, velha, nova) {
  if (velha.frequencia === nova.frequencia || !R.ehData(nova.fim) || !aindaAcontece(ctx, velha)) return '';
  const livre = proximaLivre(ctx, Object.assign({}, nova, { fim: '' }), linhasDa(ctx, rec.codigo), ctx.hoje);
  return livre > nova.fim ? livre : '';
}

// O dia da regra no mês (no ano, na anual) de uma data.
export function dataNoPeriodo(r, data) {
  const mes = r.frequencia === 'anual' ? data.slice(0, 4) + '-' + r.inicio.slice(5, 7) : R.mesDe(data);
  return R.dataNoMes(mes, +r.inicio.slice(8, 10));
}

function oQueMudou(ctx, velha, nova) {
  const dia = r => (r.frequencia === 'anual' ? r.inicio.slice(5) : r.inicio.slice(8));
  return {
    nome: !igual(velha.nome, nova.nome),
    categoria: !igual(velha.tipo, nova.tipo) || !igual(velha.categoria, nova.categoria),
    conta: !igual(velha.conta, nova.conta),
    divisao: velha.deQuem !== nova.deQuem || Math.abs(fracaoE(ctx, velha) - fracaoE(ctx, nova)) > 0.00001,
    valor: R.cent(velha.valor) !== R.cent(nova.valor),
    frequencia: velha.frequencia !== nova.frequencia,
    dia: velha.frequencia === nova.frequencia && dia(velha) !== dia(nova),
    fim: !igual(velha.fim, nova.fim),
    obs: !igual(velha.obs, nova.obs)
  };
}

// O lançamento do mês com o que mudou na regra, só naquilo em que ele ainda seguia
// a regra: o valor corrigido à mão num mês continua como a pessoa deixou. No mês em
// que ela tocou ("tocada"), vale tudo o que mudou. Sem nada a mudar, devolve null.
function linhaMudada(ctx, l, velha, nova, m, tocada) {
  const b = l._bruta, d = Object.assign({}, b);
  if (m.nome && (tocada || igual(b.nome, velha.nome))) d.nome = nova.nome;
  if (m.categoria && (tocada || (igual(b.tipo, velha.tipo) && igual(b.categoria, velha.categoria)))) { d.tipo = nova.tipo; d.categoria = nova.categoria; }
  // A observação vai para o mês tocado. A que alguém escreveu só naquele mês continua.
  if (m.obs && tocada && (igual(b.obs, '') || igual(b.obs, velha.obs))) d.obs = nova.obs;
  const mudaConta = m.conta && (tocada || igual(b.conta, velha.conta));
  if (mudaConta) d.conta = nova.conta;
  // A data de quem confirmou o pagamento é a de verdade e fica. A que o app escolheu acompanha o dia novo.
  if (m.dia && entraSozinha(ctx, velha) && b.data === dataNoPeriodo(velha, b.data)) d.data = dataNoPeriodo(nova, b.data);
  if (mudaConta || d.data !== b.data) {
    const cartao = ctx.cartoes[d.conta];
    d.fatura = cartao ? R.faturaDaData(cartao, d.data) : '';
    if (cartao) d.situacao = 'efetivado';
    else if (mudaConta && ctx.cartoes[b.conta]) d.situacao = d.data > ctx.hoje && !entraSozinha(ctx, nova) ? 'previsto' : 'efetivado';
  }
  const dono = nome => (contaDe(ctx, nome) || {}).dono;
  const seguiaDivisao = () => {
    if (b.deQuem !== velha.deQuem) return false;
    if (!R.ehNumero(b.parteE) || !R.ehNumero(b.parteG)) return true;
    return Math.abs(R.dividir(R.cent(b.valor), fracaoE(ctx, velha), dono(b.conta)).e - R.cent(b.parteE)) <= 1;
  };
  // No valor que varia, o lançado é o que foi pago de verdade.
  const mudaValor = m.valor && velha.valorE !== 'estimado' && nova.valorE !== 'estimado' && (tocada || R.cent(b.valor) === R.cent(velha.valor));
  if (mudaValor) d.valor = nova.valor;
  let p = null;
  if (m.divisao && (tocada || seguiaDivisao())) {
    d.deQuem = nova.deQuem;
    p = R.dividir(R.cent(d.valor), fracaoE(ctx, nova), dono(d.conta));
  } else if (mudaValor) {
    p = partesNoValor(R.cent(d.valor), b, ctx.config.divisaoPadrao, dono(d.conta));
  } else if (mudaConta && dono(b.conta) !== dono(d.conta) && seguiaDivisao()) {
    p = R.dividir(R.cent(d.valor), fracaoE(ctx, velha), dono(d.conta));
  }
  if (p) { d.parteE = R.real(p.e); d.parteG = R.real(p.g); }
  return Object.keys(d).some(k => !igual(d[k], b[k])) ? d : null;
}

const linhasDa = (ctx, codigo) => (ctx.porRecTodas[codigo] || []).slice().sort((a, b) => (a.data < b.data ? -1 : 1));
// "O mês de uma linha vem antes do mês de um corte", pela regra que lançou.
const antes = (velha, data, corte) => R.periodo(velha, data) < R.periodo(velha, corte);

// Primeira data da regra de hoje em diante num mês que ainda não foi lançado.
function proximaLivre(ctx, regra, linhas, desde) {
  const feitos = new Set(linhas.map(l => R.periodo(regra, l.data)));
  return R.ocorrencias(regra, desde, R.somaDias(ctx.hoje, 800)).find(d => !feitos.has(R.periodo(regra, d))) || '';
}

// De quando a mudança pode valer. Devolve null quando não há o que perguntar:
// nada foi lançado ainda, ou a mudança não mexe no que já foi.
export function opcoesDeInicio(ctx, rec, velha, nova) {
  const m = oQueMudou(ctx, velha, nova), linhas = linhasDa(ctx, rec.codigo);
  if (rec.motivos || !linhas.length || nova.inicio.slice(0, 7) > velha.inicio.slice(0, 7)) return null;
  if (!linhas.some(l => linhaMudada(ctx, l, velha, nova, m))) return null;
  const proxima = proximaLivre(ctx, m.frequencia ? velha : nova, linhas, ctx.hoje);
  // Mês que já passou e ainda espera confirmação, na conta.
  let desde = R.maior(velha.inicio, ctx.config.ponto || velha.inicio);
  const conta = ctx.contas[velha.conta];
  if (conta && conta.dataSaldo) desde = R.maior(desde, conta.dataSaldo);
  const feitos = new Set(linhas.map(l => R.periodo(velha, l.data)));
  const pendentes = entraSozinha(ctx, velha) ? [] : R.ocorrencias(velha, desde, R.somaDias(ctx.hoje, -1)).filter(d => !feitos.has(R.periodo(velha, d)));
  return { proxima, lancadas: linhas.map(l => l.data), pendentes };
}

// Até quando vale a versão anterior desta recorrência, se "inicio" cair dentro dela:
// começar antes disso lançaria os mesmos meses duas vezes.
export function versaoAnteriorAte(ctx, rec, inicio) {
  const outras = ctx.todasRecs.filter(r => r.codigo !== rec.codigo && R.ehData(r.fim) && r.fim < rec.inicio && r.fim >= inicio && (r.codigo === rec.anterior || r.nome === rec.nome));
  return outras.map(r => r.fim).sort().pop() || '';
}

// Onde a regra nova começa. Num mês curto, a do dia 31 cairia no 30 e ficaria no
// dia 30 para sempre: aquele mês vira um lançamento, e ela começa no seguinte.
function comecoDaNova(ctx, velha, nova, corte, linhas) {
  if (nova.frequencia !== velha.frequencia) return { inicio: R.ocorrencias(Object.assign({}, nova, { fim: '' }), corte, R.somaDias(corte, 800))[0] || corte };
  const inicio = dataNoPeriodo(nova, corte), dia = +nova.inicio.slice(8, 10);
  if (nova.frequencia === 'anual' || dia <= +inicio.slice(8, 10)) return { inicio };
  const seguinte = R.dataNoMes(R.somaMesesAoMes(R.mesDe(inicio), 1), dia);
  // Sem mês seguinte, porque ela acaba neste, a regra vale só para ele.
  if (nova.fim && seguinte > nova.fim) return { inicio, fim: inicio };
  const temLinha = linhas.some(l => R.mesDe(l.data) === R.mesDe(inicio));
  return { inicio: seguinte, avulsa: temLinha ? '' : inicio };
}

function lancamentoDoMes(ctx, regra, codigo, data) {
  const c = contaDe(ctx, regra.conta), p = R.dividir(R.cent(regra.valor), fracaoE(ctx, regra), c && c.dono);
  return {
    codigo: R.novoCodigo('L'), data, tipo: regra.tipo, nome: regra.nome, categoria: regra.categoria, valor: regra.valor, conta: regra.conta, destino: '',
    fatura: ctx.cartoes[regra.conta] ? R.faturaDaData(ctx.cartoes[regra.conta], data) : '', deQuem: regra.deQuem, parteE: R.real(p.e), parteG: R.real(p.g),
    situacao: entraSozinha(ctx, regra) ? 'efetivado' : 'previsto', parcela: '', compra: '', recorrencia: codigo, obs: regra.obs || ''
  };
}

const alterar = (aba, base, dados, grupo) => ({ aba, tipo: 'alterar', chave: base.codigo, dados, base, fp: base._fp || '', grupo });
const inserir = (aba, dados, grupo) => ({ aba, tipo: 'inserir', chave: dados.codigo, dados, grupo });
const apagar = (aba, base, grupo) => ({ aba, tipo: 'apagar', chave: base.codigo, base, fp: base._fp || '', grupo });

// Meses que ainda não aconteceram e ficaram depois da data de fim.
function depoisDoFim(ctx, linhas, fim) {
  return fim ? linhas.filter(l => l.data > fim && (l.situacao === 'previsto' || l.data > ctx.hoje)) : [];
}

// As gravações de uma mudança. "desde" é a data de onde ela vale: '' muda a regra
// no lugar e todos os lançamentos dela, e "soRegra" deixa os lançamentos em paz.
export function opsDeMudanca(ctx, { rec, velha, nova, desde = '', soRegra = false, tocada = '', grupo }) {
  const linhas = linhasDa(ctx, rec.codigo), hoje = ctx.hoje, lancadaAte = (rec._bruta || velha).lancadaAte;
  const m = oQueMudou(ctx, velha, nova);
  // Dia novo na versão que outra já substituiu: ela não pode ganhar mais uma vez no mês
  // em que a outra começa.
  const seguinte = ctx.todasRecs.find(r => r.anterior === rec.codigo && R.ehData(r.inicio));
  if (m.dia && seguinte && nova.fim && R.mesDe(nova.fim) === R.mesDe(seguinte.inicio)) nova = Object.assign({}, nova, { fim: R.somaDias(R.mesDe(nova.fim) + '-01', -1) });
  const ops = [];
  if (Object.keys(nova).every(k => igual(nova[k], velha[k]))) return { ops, mudadas: 0, inicio: '' };
  // Valor novo no que varia: a média recomeça dele. O caminho por onde ela soma o que
  // já foi pago é o "anterior", então a regra com o valor novo não aponta para a antiga.
  const recomeca = m.valor && nova.valorE === 'estimado';
  const noLugar = Object.assign({}, velha, nova, recomeca ? { anterior: '' } : {});
  if (rec.motivos || (!linhas.length && !desde)) return { ops: [alterar('recorrencias', velha, noLugar, grupo)], mudadas: 0, inicio: '' };

  // Primeira data empurrada para outro mês: dali em diante, e o que veio antes fica.
  if (!desde && R.mesDe(nova.inicio) > R.mesDe(velha.inicio) && linhas.some(l => antes(velha, l.data, nova.inicio))) desde = nova.inicio;
  if (desde && !antes(velha, velha.inicio, desde)) desde = '';

  // Valor novo no que varia, ou frequência nova: a regra se divide depois do último
  // lançamento, para os meses antigos não voltarem.
  let corte = desde;
  if (m.frequencia && linhas.length) {
    const datas = [proximaLivre(ctx, Object.assign({}, velha, { fim: '' }), linhas, hoje), proximaLivre(ctx, Object.assign({}, nova, { fim: '' }), linhas, hoje)].filter(Boolean).sort();
    corte = datas[0] || desde;
  } else if (recomeca) {
    const pagas = linhas.filter(l => l.data <= hoje && l.situacao === 'efetivado');
    const ultima = pagas.length ? pagas[pagas.length - 1].data : '';
    if (ultima && (!desde || !antes(velha, ultima, desde))) {
      corte = R.ocorrencias(Object.assign({}, nova, { fim: '' }), R.maior(ultima, desde || ultima), R.somaDias(hoje, 800)).find(d => antes(velha, ultima, d)) || desde;
    }
  }
  if (corte && nova.fim && corte > nova.fim) corte = desde && desde <= nova.fim ? desde : '';

  let codigoNovo = '', inicioNovo = '';
  if (!corte) {
    ops.push(alterar('recorrencias', velha, noLugar, grupo));
  } else {
    const c = comecoDaNova(ctx, velha, nova, corte, linhas);
    codigoNovo = R.novoCodigo('R');
    inicioNovo = c.avulsa || c.inicio;
    const vespera = R.somaDias(m.frequencia ? corte : R.menor(inicioNovo, dataNoPeriodo(velha, corte)), -1);
    // Sem "desde", a mudança vale também para os meses da regra antiga.
    const antiga = desde ? Object.assign({}, velha) : Object.assign({}, velha, nova, { valor: velha.valor, valorE: velha.valorE, frequencia: velha.frequencia, inicio: m.frequencia ? velha.inicio : nova.inicio });
    if (desde && R.mesDe(nova.inicio) < R.mesDe(velha.inicio)) antiga.inicio = nova.inicio;
    antiga.fim = R.ehData(velha.fim) ? R.menor(velha.fim, vespera) : vespera;
    const jaLancou = entraSozinha(ctx, velha) && R.ehData(lancadaAte) && !antes(velha, lancadaAte, corte);
    ops.push(alterar('recorrencias', velha, antiga, grupo));
    ops.push(inserir('recorrencias', Object.assign({}, nova, { codigo: codigoNovo, inicio: c.inicio, fim: c.fim || nova.fim, anterior: recomeca ? '' : rec.codigo, lancadaAte: jaLancou ? lancadaAte : '' }), grupo));
    if (c.avulsa) ops.push(inserir('lancamentos', lancamentoDoMes(ctx, nova, codigoNovo, c.avulsa), grupo));
  }

  // Primeira data corrigida para um mês antes: a rotina que lança sozinha já passou
  // por ele e não voltaria, então o mês que faltava entra aqui.
  if (R.mesDe(nova.inicio) < R.mesDe(velha.inicio) && !m.frequencia) {
    const regra = desde ? Object.assign({}, velha, { inicio: nova.inicio }) : nova, conta = ctx.contas[regra.conta];
    let de = R.maior(nova.inicio, ctx.config.ponto || nova.inicio);
    if (conta && conta.dataSaldo) de = R.maior(de, conta.dataSaldo);
    if (entraSozinha(ctx, regra) && R.ehData(lancadaAte)) {
      R.ocorrencias(regra, de, R.menor(hoje, R.somaDias(velha.inicio, -1)))
        .filter(d => !linhas.some(l => R.periodo(regra, l.data) === R.periodo(regra, d)))
        .forEach(d => ops.push(inserir('lancamentos', lancamentoDoMes(ctx, regra, rec.codigo, d), grupo)));
    }
  }

  let mudadas = 0;
  const saem = m.fim ? depoisDoFim(ctx, linhas, nova.fim) : [];
  linhas.forEach(l => {
    if (saem.includes(l)) { ops.push(apagar('lancamentos', l._bruta, grupo)); return; }
    const vale = !soRegra && (!desde || !antes(velha, l.data, desde));
    let d = vale ? linhaMudada(ctx, l, velha, nova, m, l.codigo === tocada) : null;
    if (d) mudadas++;
    if (codigoNovo && !antes(velha, l.data, corte)) d = Object.assign({}, d || l._bruta, { recorrencia: codigoNovo });
    if (d) ops.push(alterar('lancamentos', l._bruta, d, grupo));
  });
  return { ops, mudadas, inicio: inicioNovo };
}

// Encerrar: a regra ganha a data de fim, e os meses já mudados à frente dela saem.
export function opsDeEncerrar(ctx, rec, fim, grupo) {
  const b = rec._bruta || rec;
  return [alterar('recorrencias', b, Object.assign({}, b, { fim }), grupo)]
    .concat(depoisDoFim(ctx, linhasDa(ctx, rec.codigo), fim).map(l => apagar('lancamentos', l._bruta, grupo)));
}

// Quantos lançamentos desta data em diante a mudança alcança.
export function lancadosDesde(ctx, rec, data) { return linhasDa(ctx, rec.codigo).filter(l => !antes(rec, l.data, data)).length; }
