// Ações que aparecem em várias telas: abrir um lançamento, confirmar um
// previsto, pagar e ajustar fatura, ajustar saldo.

import { R, esc, moeda, dataBR, dataCurta, mesCurto, nomeMes, lerNumero, rotuloData } from './formato.js';
import * as Lancar from './telas/lancar.js';
import { listaDeContas, opcoesSelect } from './telas/comum.js';

export function itemPorCodigo(app, codigo) {
  const ctx = app.ctx;
  if (codigo.charAt(0) === '~') {
    const [, rec, data] = codigo.split('~');
    return R.ocorrenciasVirtuais(ctx, data, data, r => r.codigo === rec)[0] || null;
  }
  return ctx.linhas.find(l => l.codigo === codigo) || ctx.comProblema.find(l => l.codigo === codigo) || null;
}

function cabecaDoItem(it) {
  const quando = it.virtual ? 'previsto para ' + dataBR(it.data) : dataBR(it.data);
  return `<div><h2>${esc(it.nome || '(sem nome)')}</h2>
    <p class="lbl">${esc(quando)} · ${esc(it.conta || 'sem conta')}${it.parcela ? ' · parcela ' + esc(it.parcela) : ''}</p></div>
    <p class="num" style="font-size:26px;font-weight:700">${moeda(R.cent(it.valor))}</p>`;
}

function botao(acao, texto, classe = 'botao-borda') {
  return `<button class="${classe}" data-acao="${acao}" style="width:100%">${esc(texto)}</button>`;
}

// Toque num lançamento: mostra o que dá para fazer com ele.
export function folhaDoItem(app, codigo) {
  const it = itemPorCodigo(app, codigo);
  if (!it) { app.recado('Esse lançamento não está mais na planilha.'); return; }
  const rec = it.recorrencia ? app.ctx.recsPorCodigo[it.recorrencia] : null;
  const contaPrevista = !it._ehCartao && (it.virtual || it.situacao === 'previsto');
  let html = cabecaDoItem(it);
  if (it.motivos) html += `<div class="faixa-erro"><span>Fica fora das contas até ser corrigido: ${esc(it.motivos.join('; '))}.</span></div>`;
  const b = [];
  if (contaPrevista && !it.motivos) b.push(botao('confirmar', it.tipo === 'receita' ? 'Confirmar que recebeu' : 'Confirmar que pagou', 'botao medio'));
  if (it.virtual) {
    b.push(botao('mudar-mes', 'Mudar só este mês'));
    b.push(botao('mudar-adiante', 'Mudar daqui em diante'));
    b.push(botao('encerrar', 'Encerrar a recorrência a partir daqui', 'botao-borda perigo'));
  } else if (it.compra) {
    b.push(botao('editar-linha', 'Editar só esta parcela'));
    b.push(botao('editar-compra', 'Editar a compra inteira'));
    if (it.tipo === 'despesa' && R.cent(it.valor) > 0) b.push(botao('estornar', 'Estornar'));
    b.push(botao('apagar-linha', 'Apagar só esta parcela', 'botao-borda perigo'));
    b.push(botao('apagar-compra', 'Apagar a compra inteira', 'botao-borda perigo'));
  } else if (rec && !it.motivos) {
    b.push(botao('editar-linha', 'Editar só este mês'));
    b.push(botao('mudar-adiante', 'Mudar a recorrência daqui em diante'));
    if (it.tipo === 'despesa' && R.cent(it.valor) > 0 && !contaPrevista) b.push(botao('estornar', 'Estornar'));
    b.push(botao('apagar-linha', contaPrevista ? 'Apagar este mês' : 'Desfazer a confirmação deste mês', 'botao-borda perigo'));
  } else {
    b.push(botao('editar-linha', it.motivos ? 'Corrigir' : 'Editar'));
    if (it.tipo === 'despesa' && R.cent(it.valor) > 0 && !contaPrevista && !it.motivos) b.push(botao('estornar', 'Estornar'));
    b.push(botao('apagar-linha', 'Apagar', 'botao-borda perigo'));
  }
  html += `<div style="display:flex;flex-direction:column;gap:10px">${b.join('')}</div>`;
  const quem = (it.criadoPor ? 'Lançado por ' + it.criadoPor : '') + (it.alteradoPor && it.alteradoEm && it.alteradoEm !== it.criadoEm ? ', alterado por ' + it.alteradoPor + ' em ' + dataBR(String(it.alteradoEm).slice(0, 10)) : '');
  if (quem) html += `<p class="lbl">${esc(quem)}.</p>`;

  app.abrirFolha({
    html,
    acoes: {
      confirmar: () => confirmar(app, it),
      'mudar-mes': () => { app.fecharFolha(); Lancar.ocorrencia(app, it, 'mes'); },
      'mudar-adiante': () => { app.fecharFolha(); Lancar.ocorrencia(app, it, 'adiante'); },
      encerrar: () => encerrar(app, it),
      'editar-linha': () => { app.fecharFolha(); Lancar.editar(app, it.codigo, 'linha'); },
      'editar-compra': () => { app.fecharFolha(); Lancar.editar(app, it.codigo, 'compra'); },
      estornar: () => { app.fecharFolha(); Lancar.novo(app, { estornoDe: it.codigo }); },
      'apagar-linha': () => apagar(app, [it], it.compra ? 'esta parcela' : 'este lançamento'),
      'apagar-compra': () => apagar(app, app.ctx.todas.filter(l => l.compra === it.compra), 'a compra inteira, com ' + app.ctx.todas.filter(l => l.compra === it.compra).length + ' parcelas')
    }
  });
}

function apagar(app, linhas, oque) {
  app.abrirFolha({
    html: `<h2>Apagar ${esc(oque)}?</h2><p class="explica">A linha sai da planilha. Logo depois, dá para desfazer por alguns segundos.</p>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio perigo" data-acao="sim">Apagar</button></div>`,
    acoes: {
      sim: () => {
        app.fecharFolha();
        app.apagarComDesfazer(linhas);
      }
    }
  });
}

function encerrar(app, it) {
  const rec = app.ctx.recsPorCodigo[it.recorrencia];
  const fim = R.somaDias(it.data, -1);
  app.abrirFolha({
    html: `<h2>Encerrar ${esc(rec.nome)}?</h2><p class="explica">A recorrência para de aparecer a partir de ${dataBR(it.data)}. O que já foi lançado fica como está.</p>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio" data-acao="sim">Encerrar</button></div>`,
    acoes: {
      sim: () => {
        app.fecharFolha();
        const dados = Object.assign({}, rec._bruta, { fim });
        app.salvar([{ aba: 'recorrencias', tipo: 'alterar', chave: rec.codigo, dados, fp: rec._bruta._fp || '', grupo: app.grupo() }], 'Recorrência encerrada');
      }
    }
  });
}

/* ------------------------------------------------------- confirmar previsto */

// A regra de onde o previsto veio, se ele veio de uma recorrência.
function regraDoItem(app, it) {
  return it._rec || (it.recorrencia ? app.ctx.recsPorCodigo[it.recorrencia] : null) || null;
}

// A data da confirmação diz quando o dinheiro saiu ou entrou. Confirmar antes do
// vencimento quer dizer que já aconteceu: vale hoje. Numa recorrência, a data
// fica no mês dela (no ano, na anual), senão aquele mês voltaria a ficar pendente.
export function dataDaConfirmacao(app, it) {
  if (it.data <= app.hoje) return it.data;
  const rec = regraDoItem(app, it);
  if (rec && R.periodo(rec, app.hoje) !== R.periodo(rec, it.data)) return it.data;
  return app.hoje;
}

export function confirmar(app, it) {
  const valorInicial = (R.cent(it.valor) / 100).toFixed(2).replace('.', ',');
  const rec = regraDoItem(app, it);
  const recebe = it.tipo === 'receita';
  let data = dataDaConfirmacao(app, it);
  const quando = recebe ? (it.data < app.hoje ? 'era para ' : 'recebe ') : (it.data < app.hoje ? 'venceu ' : 'vence ');
  const ajuda = () => quando + dataCurta(it.data);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>${recebe ? 'Confirmar que recebeu' : 'Confirmar que pagou'}</h2>
      <p class="lbl">${esc(it.nome)} · ${esc(it.conta)}${it.estimado ? ' · valor estimado pela média' : ''}</p></div>
      <label class="campo-coluna" style="padding:0"><span class="lbl">Valor de verdade</span>
      <input class="entrada num" inputmode="decimal" data-folha="valor" value="${esc(valorInicial)}"></label>
      <div class="form"><label class="campo"><span class="rot">${recebe ? 'Quando entrou' : 'Quando saiu'}</span>
        <span class="val"><span data-folha="data-texto">${esc(rotuloData(data, app.hoje))}</span><span class="ajuda" data-folha="data-ajuda">${esc(ajuda())}</span></span>
        <input class="sobre" type="date" data-folha="data" value="${esc(data)}" aria-label="${recebe ? 'Quando entrou' : 'Quando saiu'}"></label></div>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Confirmar</button>`,
    aoMontar: el => {
      const i = el.querySelector('[data-folha="valor"]'); i.focus(); i.select();
      el.querySelector('[data-folha="data"]').addEventListener('change', ev => {
        if (!R.ehData(ev.target.value)) return;
        data = ev.target.value;
        el.querySelector('[data-folha="data-texto"]').textContent = rotuloData(data, app.hoje);
        el.querySelector('[data-folha="data-ajuda"]').textContent = ajuda();
        el.querySelector('[data-folha="erro"]').textContent = '';
      });
    },
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        const erro = el.querySelector('[data-folha="erro"]');
        if (n === null || n < 0) { erro.textContent = 'Digite o valor, por exemplo 120,50.'; return; }
        if (!R.ehData(data)) { erro.textContent = 'Escolha a data.'; return; }
        if (rec && R.periodo(rec, data) !== R.periodo(rec, it.data)) {
          erro.textContent = 'Escolha uma data em ' + (rec.frequencia === 'anual' ? it.data.slice(0, 4) : nomeMes(R.mesDe(it.data)).toLowerCase()) + ', que é quando esta recorrência cai.';
          return;
        }
        app.fecharFolha();
        app.salvar(opsDeConfirmacao(app, it, R.cent(n), data), 'Confirmado');
      }
    }
  });
}

export function opsDeConfirmacao(app, it, valorCent, data) {
  const g = app.grupo();
  const pagador = it._dono;
  const quando = R.ehData(data) ? data : it.data;
  if (it.virtual) {
    const rec = it._rec;
    const p = R.dividir(valorCent, rec._fracE, pagador);
    return [{ aba: 'lancamentos', tipo: 'inserir', chave: '', grupo: g, dados: linha({
      codigo: R.novoCodigo('L'), data: quando, tipo: it.tipo, nome: it.nome, categoria: it.categoria, valor: R.real(valorCent),
      conta: it.conta, deQuem: it.deQuem, parteE: R.real(p.e), parteG: R.real(p.g), situacao: 'efetivado', recorrencia: rec.codigo,
      fatura: it._ehCartao ? it.fatura : ''
    }) }].map(o => Object.assign(o, { chave: o.dados.codigo }));
  }
  const p = R.partesProporcionais(R.real(valorCent), it.parteE, it.parteG, it.deQuem, app.ctx.config.divisaoPadrao, pagador);
  const dados = Object.assign({}, it._bruta, { valor: R.real(valorCent), situacao: 'efetivado', data: quando });
  if (it.tipo === 'despesa' || it.tipo === 'receita') { dados.parteE = p.parteE; dados.parteG = p.parteG; }
  return [{ aba: 'lancamentos', tipo: 'alterar', chave: it.codigo, dados: linha(dados), fp: it._bruta._fp || '', grupo: g }];
}

const CAMPOS_L = ['codigo', 'data', 'tipo', 'nome', 'categoria', 'valor', 'conta', 'destino', 'fatura', 'deQuem', 'parteE', 'parteG', 'situacao', 'parcela', 'compra', 'recorrencia', 'obs'];
export function linha(o) {
  const l = {};
  CAMPOS_L.forEach(c => { l[c] = o[c] === undefined || o[c] === null ? '' : o[c]; });
  return l;
}

/* --------------------------------------------------------------- faturas */

export function pagarFatura(app, nome, mes) {
  const ctx = app.ctx, cartao = ctx.cartoes[nome], f = R.faturaDoCartao(ctx, nome, mes);
  const contas = listaDeContas(app, (c, ehCartao) => !ehCartao && !c.ehVR && c.dono === cartao.dono);
  const padrao = contas.some(c => c.valor === cartao.contaPaga) ? cartao.contaPaga : (contas[0] && contas[0].valor);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Pagar a fatura de ${mesCurto(mes)}</h2><p class="lbl">${esc(nome)} · vence ${dataBR(f.vencimento)}</p></div>
      <label class="campo-coluna" style="padding:0"><span class="lbl">Valor pago</span>
      <input class="entrada num" inputmode="decimal" data-folha="valor" value="${(f.restante / 100).toFixed(2).replace('.', ',')}"></label>
      <label class="campo-coluna" style="padding:0"><span class="lbl">Sai da conta</span>
      <select class="entrada" data-folha="conta">${opcoesSelect(contas, padrao)}</select></label>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Registrar o pagamento</button>`,
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        const conta = el.querySelector('[data-folha="conta"]').value;
        if (n === null || n <= 0) { el.querySelector('[data-folha="erro"]').textContent = 'Digite o valor pago.'; return; }
        if (!conta) { el.querySelector('[data-folha="erro"]').textContent = 'Cadastre uma conta do dono do cartão para pagar.'; return; }
        app.fecharFolha();
        const codigo = R.novoCodigo('L');
        app.salvar([{ aba: 'lancamentos', tipo: 'inserir', chave: codigo, grupo: app.grupo(), dados: linha({
          codigo, data: app.hoje, tipo: 'pagamento de fatura', nome: 'Pagamento da fatura', valor: n, conta, destino: nome,
          fatura: mes, situacao: 'efetivado'
        }) }], 'Pagamento registrado');
      }
    }
  });
}

export function ajustarFatura(app, nome, mes) {
  const f = R.faturaDoCartao(app.ctx, nome, mes);
  // O banco só mostra o que já aconteceu: recorrência que ainda vai cair fica fora da comparação.
  const futuras = f.itens.filter(it => it.virtual && it.data > app.hoje);
  const ateHoje = f.itens.filter(it => !(it.virtual && it.data > app.hoje)).reduce((s, it) => s + it._c, 0);
  const foraTexto = futuras.length
    ? `<p class="lbl">Fica fora da comparação o que ainda vai cair: ${futuras.map(it => esc(it.nome) + ' em ' + dataCurta(it.data) + ', ' + moeda(it._c)).join('; ')}.</p>` : '';
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Ajustar a fatura de ${mesCurto(mes)}</h2><p class="lbl">${esc(nome)} · no app, ${moeda(ateHoje)}${futuras.length ? ' até hoje' : ''}</p></div>
      <p class="explica">Digite o total que o banco mostra nesta fatura. O app grava a diferença como ajuste, que não conta como gasto de nenhuma categoria.</p>
      ${foraTexto}
      <label class="campo-coluna" style="padding:0"><span class="lbl">Total no banco</span>
      <input class="entrada num" inputmode="decimal" data-folha="valor" placeholder="0,00"></label>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Ajustar</button>`,
    aoMontar: el => el.querySelector('[data-folha="valor"]').focus(),
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        if (n === null) { el.querySelector('[data-folha="erro"]').textContent = 'Digite o total, por exemplo 1.840,20.'; return; }
        const dif = R.cent(n) - ateHoje;
        app.fecharFolha();
        if (!dif) { app.recado('A fatura já bate com o banco.'); return; }
        const codigo = R.novoCodigo('L');
        app.salvar([{ aba: 'lancamentos', tipo: 'inserir', chave: codigo, grupo: app.grupo(), dados: linha({
          codigo, data: app.hoje, tipo: 'ajuste', nome: 'Ajuste da fatura', valor: R.real(dif), conta: nome, fatura: mes, situacao: 'efetivado',
          obs: 'Banco mostrava ' + moeda(R.cent(n))
        }) }], 'Fatura ajustada em ' + moeda(dif));
      }
    }
  });
}

export function ajustarSaldo(app, nomeInicial) {
  const contas = listaDeContas(app, (c, ehCartao) => !ehCartao);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Ajustar saldo</h2></div>
      <p class="explica">Digite o saldo que o banco mostra hoje. O app grava a diferença como ajuste, que não conta como gasto nem como receita.</p>
      <label class="campo-coluna" style="padding:0"><span class="lbl">Conta</span>
      <select class="entrada" data-folha="conta">${opcoesSelect(contas, nomeInicial || (contas[0] && contas[0].valor))}</select></label>
      <label class="campo-coluna" style="padding:0"><span class="lbl">Saldo no banco hoje</span>
      <input class="entrada num" inputmode="decimal" data-folha="valor" placeholder="0,00"></label>
      <p class="lbl" data-folha="app"></p>
      <div data-folha="atrasados"></div>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Ajustar</button>`,
    aoMontar: el => {
      const mostrar = () => {
        const nome = el.querySelector('[data-folha="conta"]').value;
        el.querySelector('[data-folha="app"]').textContent = nome ? 'No app, hoje: ' + moeda(R.saldoDaConta(app.ctx, nome, app.hoje)) : '';
        // O que já devia ter saído ou entrado e ainda não foi confirmado: se o ajuste
        // cobrir a diferença, a confirmação de depois tiraria o valor outra vez.
        const atrasados = nome ? R.pendentes(app.ctx, '0000-01-01', app.hoje, n => n === nome).filter(it => !it.auto) : [];
        el.querySelector('[data-folha="atrasados"]').innerHTML = atrasados.length
          ? `<div class="faixa-alerta"><p>Ainda sem confirmação nesta conta. Se já ${atrasados.length === 1 ? 'aconteceu' : 'aconteceram'} no banco, confirme antes de ajustar:</p>
            ${atrasados.map(it => `<div class="linha"><span>${esc(it.nome)}, ${dataCurta(it.data)}<br><span class="num">${moeda(it._c)}</span></span>
              <button class="botao-borda pilula" data-acao="confirmar-atrasado" data-codigo="${esc(it.codigo)}">Confirmar</button></div>`).join('')}</div>`
          : '';
      };
      el.querySelector('[data-folha="conta"]').addEventListener('change', mostrar);
      mostrar();
    },
    acoes: {
      'confirmar-atrasado': alvo => {
        const it = itemPorCodigo(app, alvo.dataset.codigo);
        if (it) confirmar(app, it);
      },
      sim: (alvo, ev, el) => {
        const nome = el.querySelector('[data-folha="conta"]').value;
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        if (!nome || n === null) { el.querySelector('[data-folha="erro"]').textContent = 'Escolha a conta e digite o saldo do banco.'; return; }
        const dif = R.cent(n) - R.saldoDaConta(app.ctx, nome, app.hoje);
        app.fecharFolha();
        if (!dif) { app.recado('O saldo já bate com o banco.'); return; }
        const codigo = R.novoCodigo('L');
        app.salvar([{ aba: 'lancamentos', tipo: 'inserir', chave: codigo, grupo: app.grupo(), dados: linha({
          codigo, data: app.hoje, tipo: 'ajuste', nome: 'Ajuste de saldo', valor: R.real(dif), conta: nome, situacao: 'efetivado',
          obs: 'Banco mostrava ' + moeda(R.cent(n))
        }) }], 'Saldo ajustado em ' + moeda(dif));
      }
    }
  });
}

export function itensDaFatura(app, nome, mes) {
  const f = R.faturaDoCartao(app.ctx, nome, mes);
  const linhas = f.itens.map(it => `<button class="opcao" data-acao="abrir" data-codigo="${esc(it.codigo)}">
      <span><span class="forte">${esc(it.nome)}</span>${it.parcela ? ' <span class="tag">' + esc(it.parcela) + '</span>' : ''}${it.virtual ? ' <span class="tag">recorrência</span>' : ''}<br><span class="lbl">${dataCurta(it.data)} · ${esc(it.categoria || it.tipo)}</span></span>
      <span class="num">${moeda(it._c)}</span></button>`).join('');
  const pags = f.pagamentos.map(p => `<button class="opcao" data-acao="abrir" data-codigo="${esc(p.codigo)}"><span>Pagamento em ${dataCurta(p.data)}<br><span class="lbl">${esc(p.conta)}</span></span><span class="num">-${moeda(p._c)}</span></button>`).join('');
  app.abrirFolha({
    html: `<div><h2>Fatura de ${mesCurto(mes)}</h2><p class="lbl">${esc(nome)} · fecha ${dataBR(f.fechamento)} · vence ${dataBR(f.vencimento)}</p></div>
      <div>${linhas || '<p class="vazio">Nada nesta fatura.</p>'}${pags}</div>
      <div class="linha"><span class="forte">Total</span><span class="num forte">${moeda(f.total)}</span></div>`,
    acoes: { abrir: alvo => { app.fecharFolha(); folhaDoItem(app, alvo.dataset.codigo); } }
  });
}
