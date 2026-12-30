// Categorias, contas e cartões, configurações e problemas da planilha.

import { R, esc, moeda, dataBR, lerNumero, ICONE } from '../formato.js';
import { campoValor, paraCampo } from '../valor.js';
import { topoVolta, nadaAqui, opcoesSelect, opConfig } from './comum.js';
import { opPelaMedia } from './categoria.js';
import { ondeCorrigir } from '../planos.js';
import * as Avisos from '../avisos.js';
import * as Dados from '../dados.js';

export function ehFormulario(app) { return app.rota === 'conta' || app.rota === 'cartao' || app.rota === 'configuracoes'; }

const NOMES_ABAS = { lancamentos: 'lançamentos', recorrencias: 'recorrências', contas: 'contas', cartoes: 'cartões', categorias: 'categorias', orcamentos: 'orçamentos', planejados: 'planejados', planos: 'planos', conferencia: 'conferência' };

/* ------------------------------------------------------------- categorias */

function categorias(app) {
  const ctx = app.ctx;
  const bloco = tipo => {
    const cs = ctx.listaCategorias.filter(c => c.tipo === tipo).sort((a, b) => (b.ativa - a.ativa) || a.nome.localeCompare(b.nome, 'pt-BR'));
    return `<div class="grupo"><p class="lbl">${tipo === 'despesa' ? 'Despesas' : 'Receitas'}</p><div class="lista opcoes">${cs.map(c => `
      <button class="item" data-acao="categoria" data-nome="${esc(c.nome)}"><span class="meio"><span class="nome">${esc(c.nome)}${c.ativa ? '' : '<span class="tag">arquivada</span>'}</span></span><span class="chevron">${ICONE.chevron}</span></button>`).join('')}</div></div>`;
  };
  return `<div class="tela sem-barra">${topoVolta('Categorias', 'mais', '<button class="botao-texto" data-acao="nova-categoria">Nova</button>')}
    <p class="explica">Poucas categorias, e o nome do lançamento diz o detalhe. Elas valem para os dois.</p>
    ${bloco('despesa')}${bloco('receita')}</div>`;
}

function folhaCategoria(app, nome) {
  const c = app.ctx.categorias[nome];
  const usos = app.ctx.todas.filter(l => l.categoria === nome).length;
  app.abrirFolha({
    manter: true,
    html: `<div><h2>${esc(nome)}</h2><p class="lbl">${c.tipo} · ${usos === 1 ? '1 lançamento' : usos + ' lançamentos'}</p></div>
      <label class="campo-coluna"><span class="lbl">Novo nome, troca em todas as linhas</span><input class="entrada" data-folha="nome" value="${esc(nome)}" autocomplete="off"></label>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao medio" data-acao="renomear">Renomear</button>
      ${c.tipo === 'despesa' ? '<button class="botao-borda" data-acao="ver">Ver gastos e orçamento</button>' : ''}
      <button class="botao-borda" data-acao="arquivar">${c.ativa ? 'Arquivar (some das listas, o histórico fica)' : 'Voltar a usar'}</button>`,
    acoes: {
      // Caminho para ligar o orçamento de uma categoria que ainda não teve gasto no mês.
      ver: () => {
        app.fecharFolha();
        app.mes = app.hoje.slice(0, 7);
        app.ir('categoria/' + encodeURIComponent(nome));
      },
      renomear: (alvo, ev, el) => {
        const novo = el.querySelector('[data-folha="nome"]').value.trim();
        if (!novo || novo === nome) { app.fecharFolha(); return; }
        if (app.ctx.categorias[novo]) { el.querySelector('[data-folha="erro"]').textContent = 'Já existe uma categoria com esse nome.'; return; }
        app.fecharFolha();
        const g = app.grupo(), ops = [Dados.op.renomear('categorias', nome, novo, g)], tetos = R.renomearNosTetos(app.ctx, nome, novo);
        if (app.ctx.config.pelaMedia.includes(nome)) ops.push(opPelaMedia(app, nome, novo, g));
        if (tetos !== null) ops.push(opConfig('tetos', tetos, g));
        app.salvar(ops, 'Categoria renomeada');
      },
      arquivar: () => {
        app.fecharFolha();
        const b = Dados.vista().categorias.find(x => x.nome === nome) || { nome, tipo: c.tipo };
        app.salvar([Dados.op.alterar('categorias', nome, Object.assign({}, b, { ativa: c.ativa ? 'não' : 'sim' }), app.grupo(), b)], c.ativa ? 'Categoria arquivada' : 'Categoria de volta');
      }
    }
  });
}

function folhaNovaCategoria(app) {
  app.abrirFolha({
    manter: true,
    html: `<h2>Nova categoria</h2>
      <div class="seg" role="group"><button data-acao="t" data-valor="despesa" aria-pressed="true">Despesa</button><button data-acao="t" data-valor="receita" aria-pressed="false">Receita</button></div>
      <input class="entrada" data-folha="nome" placeholder="Nome" autocomplete="off">
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="criar">Criar</button>`,
    aoMontar: el => el.querySelector('[data-folha="nome"]').focus(),
    acoes: {
      t: (alvo, ev, el) => { el.querySelectorAll('[data-acao="t"]').forEach(b => b.setAttribute('aria-pressed', String(b === alvo))); },
      criar: (alvo, ev, el) => {
        const nome = el.querySelector('[data-folha="nome"]').value.trim();
        const tipo = el.querySelector('[data-acao="t"][aria-pressed="true"]').dataset.valor;
        const erro = el.querySelector('[data-folha="erro"]');
        if (!nome) return;
        if (app.ctx.categorias[nome]) { erro.textContent = 'Essa categoria já existe.'; return; }
        if (/^outros?$/i.test(nome)) { erro.textContent = 'Combinado de vocês: sem categoria "Outros".'; return; }
        app.fecharFolha();
        app.salvar([Dados.op.inserir('categorias', { nome, tipo, ativa: 'sim' }, app.grupo())], 'Categoria criada');
      }
    }
  });
}

/* ------------------------------------------------------ contas e cartões */

function cadastro(app) {
  const ctx = app.ctx;
  const contas = ctx.listaContas.slice().sort((a, b) => (b.ativa - a.ativa) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const cartoes = ctx.listaCartoes.slice().sort((a, b) => (b.ativo - a.ativo) || a.nome.localeCompare(b.nome, 'pt-BR'));
  return `<div class="tela sem-barra">${topoVolta('Contas e cartões', 'mais')}
    <div class="grupo"><div class="linha"><p class="lbl forte">Contas</p><button class="botao-texto" data-acao="ir" data-rota="conta/nova">Nova conta</button></div>
      <div class="lista opcoes">${contas.map(c => `<button class="item" data-acao="ir" data-rota="conta/${encodeURIComponent(c.nome)}"><span class="meio"><span class="nome">${esc(c.nome)}${c.ativa ? '' : '<span class="tag">arquivada</span>'}</span><span class="lbl">${esc(c.tipo)} · ${esc(c.dono)}</span></span><span class="chevron">${ICONE.chevron}</span></button>`).join('') || '<p class="vazio">Nenhuma conta ainda.</p>'}</div></div>
    <div class="grupo"><div class="linha"><p class="lbl forte">Cartões</p><button class="botao-texto" data-acao="ir" data-rota="cartao/novo">Novo cartão</button></div>
      <div class="lista opcoes">${cartoes.map(c => `<button class="item" data-acao="ir" data-rota="cartao/${encodeURIComponent(c.nome)}"><span class="meio"><span class="nome">${esc(c.nome)}${c.ativo ? '' : '<span class="tag">arquivado</span>'}</span><span class="lbl">${esc(c.dono)} · fecha ${c.fechamento}, vence ${c.vencimento}</span></span><span class="chevron">${ICONE.chevron}</span></button>`).join('') || '<p class="vazio">Nenhum cartão ainda.</p>'}</div></div>
    <p class="explica">Toda conta e todo cartão têm um dono só. Arquivar tira das listas e guarda o histórico.</p></div>`;
}

function formConta(app, ehCartao) {
  const nome = app.partes[0];
  const nova = nome === 'nova' || nome === 'novo';
  const aba = ehCartao ? 'cartoes' : 'contas';
  if (!app.formCad || app.formCad._para !== app.rota + '/' + nome) {
    const b = nova ? {} : (Dados.vista()[aba].find(x => x.nome === nome) || {});
    app.formCad = ehCartao
      ? { _para: app.rota + '/' + nome, nome: b.nome || '', dono: b.dono || app.pessoa, limite: paraCampo(b.limite),
          fechamento: R.ehNumero(b.fechamento) ? String(b.fechamento) : '', vencimento: R.ehNumero(b.vencimento) ? String(b.vencimento) : '',
          contaPaga: b.contaPaga || '', ativo: b.ativo !== 'não', original: nova ? null : b, erro: '' }
      : { _para: app.rota + '/' + nome, nome: b.nome || '', tipo: b.tipo || 'conta corrente', dono: b.dono || app.pessoa,
          saldoInicial: paraCampo(b.saldoInicial),
          dataSaldo: R.ehData(b.dataSaldo) ? b.dataSaldo : (app.ctx.config.ponto || app.hoje), ativa: b.ativa !== 'não', original: nova ? null : b, erro: '' };
  }
  const f = app.formCad;
  const contasDoDono = app.ctx.listaContas.filter(c => c.dono === f.dono && !c.ehVR && !c.ehReserva).map(c => c.nome);
  let campos;
  if (ehCartao) {
    campos = `
      <div class="campo"><span class="rot">Nome</span><input class="texto" data-campo="nome" value="${esc(f.nome)}" placeholder="Nubank Eduardo"></div>
      <div class="campo"><span class="rot">Dono</span><div class="pilulas">${R.PESSOAS.map(p => `<button class="pilula" data-acao="dono" data-valor="${p}" aria-pressed="${f.dono === p}">${p}</button>`).join('')}</div></div>
      <div class="campo"><span class="rot">Limite</span>${campoValor({ classe: 'texto num', atributos: 'data-campo="limite"', valor: f.limite })}</div>
      <div class="campo"><span class="rot">Dia de fechamento</span><input class="texto num" inputmode="numeric" data-campo="fechamento" value="${esc(f.fechamento)}" placeholder="28"></div>
      <div class="campo"><span class="rot">Dia de vencimento</span><input class="texto num" inputmode="numeric" data-campo="vencimento" value="${esc(f.vencimento)}" placeholder="5"></div>
      <label class="campo"><span class="rot">Conta que paga a fatura</span><span class="val"><span>${esc(f.contaPaga || 'Escolha')}</span></span><select class="sobre" data-campo="contaPaga">${opcoesSelect(contasDoDono, f.contaPaga, 'Escolha')}</select></label>
      <div class="campo"><span class="rot">Em uso</span><button class="chave-liga" role="switch" data-acao="ativo" aria-checked="${f.ativo}" aria-label="Em uso"><span></span></button></div>`;
  } else {
    campos = `
      <div class="campo"><span class="rot">Nome</span><input class="texto" data-campo="nome" value="${esc(f.nome)}" placeholder="Inter Eduardo"></div>
      <div class="campo"><span class="rot">Tipo</span><div class="pilulas"><button class="pilula" data-acao="tipo" data-valor="conta corrente" aria-pressed="${f.tipo === 'conta corrente'}">Conta corrente</button><button class="pilula" data-acao="tipo" data-valor="VR" aria-pressed="${f.tipo === 'VR'}">VR</button><button class="pilula" data-acao="tipo" data-valor="Reserva" aria-pressed="${f.tipo === 'Reserva'}">Reserva</button></div></div>
      ${f.tipo === 'Reserva' ? '<p class="nota-campo">Para a reserva de emergência e os investimentos. Recebe transferências e fica fora do Saldo, da tela Contas e do gráfico.</p>' : ''}
      <div class="campo"><span class="rot">Dono</span><div class="pilulas">${R.PESSOAS.map(p => `<button class="pilula" data-acao="dono" data-valor="${p}" aria-pressed="${f.dono === p}">${p}</button>`).join('')}</div></div>
      <div class="campo"><span class="rot">Saldo inicial</span>${campoValor({ classe: 'texto num', atributos: 'data-campo="saldoInicial"', valor: f.saldoInicial, negativo: f.tipo !== 'Reserva' })}</div>
      <label class="campo"><span class="rot">Data do saldo inicial</span><span class="val"><span>${dataBR(f.dataSaldo)}</span><span class="ajuda">o saldo vale para o começo deste dia</span></span><input class="sobre" type="date" data-campo="dataSaldo" value="${esc(f.dataSaldo)}"></label>
      <div class="campo"><span class="rot">Em uso</span><button class="chave-liga" role="switch" data-acao="ativo" aria-checked="${f.ativa}" aria-label="Em uso"><span></span></button></div>`;
  }
  return `<div class="tela sem-barra">${topoVolta(nova ? (ehCartao ? 'Novo cartão' : 'Nova conta') : (ehCartao ? 'Cartão' : 'Conta'), 'cadastro')}
    ${f.erro ? `<p class="erro-texto">${esc(f.erro)}</p>` : ''}
    <div class="form">${campos}</div>
    ${nova ? '' : `<p class="explica">Mudar o nome troca em todos os lançamentos e recorrências.${ehCartao ? ' Fechamento e vencimento novos valem para as próximas compras, e as que já foram lançadas continuam na fatura em que estão.' : ''}</p>`}
  </div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar-cadastro" data-cartao="${ehCartao ? 1 : 0}">Salvar</button></div></div>`;
}

function salvarCadastro(app, ehCartao) {
  const f = app.formCad, ctx = app.ctx;
  const aba = ehCartao ? 'cartoes' : 'contas';
  const nome = f.nome.trim();
  const antigo = f.original ? f.original.nome : null;
  let erro = '';
  if (!nome) erro = 'Falta o nome.';
  else if (nome !== antigo && (ctx.contas[nome] || ctx.cartoes[nome])) erro = 'Já existe uma conta ou um cartão com esse nome.';
  let dados;
  if (!erro && ehCartao) {
    const limite = lerNumero(f.limite), fe = parseInt(f.fechamento, 10), ve = parseInt(f.vencimento, 10);
    if (limite === null) erro = 'Digite o limite.';
    else if (!(fe >= 1 && fe <= 31) || !(ve >= 1 && ve <= 31)) erro = 'Os dias de fechamento e vencimento vão de 1 a 31.';
    else if (fe === ve) erro = 'Fechamento e vencimento no mesmo dia não existe nos bancos. Confira no app do banco.';
    else dados = { nome, dono: f.dono, limite, fechamento: fe, vencimento: ve, contaPaga: f.contaPaga, ativo: f.ativo ? 'sim' : 'não' };
  } else if (!erro) {
    // A reserva nova pode ficar sem saldo inicial: o app não mostra o saldo dela.
    const saldo = lerNumero(f.saldoInicial || (f.tipo === 'Reserva' ? '0' : ''));
    if (saldo === null) erro = 'Digite o saldo inicial, mesmo que seja 0,00.';
    else if (!R.ehData(f.dataSaldo)) erro = 'Escolha a data do saldo inicial.';
    else dados = { nome, tipo: f.tipo, dono: f.dono, saldoInicial: saldo, dataSaldo: f.dataSaldo, ativa: f.ativa ? 'sim' : 'não' };
  }
  if (erro) { f.erro = erro; app.redesenhar(); window.scrollTo(0, 0); return; }
  const g = app.grupo();
  const ops = [];
  if (!antigo) ops.push(Dados.op.inserir(aba, dados, g));
  else {
    // Primeiro os outros campos, com o nome que a planilha conhece, e só depois o
    // nome novo: o script confere as duas mudanças antes de gravar a primeira.
    ops.push(Dados.op.alterar(aba, antigo, Object.assign({}, f.original, dados, { nome: antigo }), g, f.original));
    if (nome !== antigo) ops.push(Dados.op.renomear(aba, antigo, nome, g));
  }
  app.salvar(ops, 'Salvo');
  app.formCad = null;
  app.voltar('cadastro');
}

/* --------------------------------------------------------- configurações */

// Vale na hora, sem passar pelo Salvar. Quando não dá para ligar, diz o que falta.
function avisosAqui(app) {
  const como = Avisos.situacao(), ligado = como === 'ligado' || Avisos.ligando(), muda = ligado || como === 'desligado';
  if (como === 'sem-script') return '';
  const dica = muda ? `quando ${app.outra === 'Geovana' ? 'a Geovana' : 'o Eduardo'} lançar algo que mexe com você, e as suas contas que vencem no dia` : Avisos.porQueNao();
  return `<div class="campo explicado"><span class="rot">Avisos neste celular<br><span class="lbl">${esc(dica)}</span></span>${muda
    ? `<button class="chave-liga" role="switch" data-acao="avisos" aria-checked="${ligado}" aria-label="Avisos neste celular"${Avisos.ligando() ? ' disabled' : ''}><span></span></button>` : ''}</div>`;
}

function configuracoes(app) {
  const cfg = app.ctx.config;
  if (!app.formCfg) {
    app.formCfg = {
      divisao: String(cfg.divisaoPadrao).replace('.', ','), ponto: cfg.ponto,
      guardaE: String(cfg.guarda.Eduardo).replace('.', ','), guardaG: String(cfg.guarda.Geovana).replace('.', ','),
      divida: paraCampo(Math.abs(cfg.dividaInicial)), quemDeve: cfg.dividaInicial < 0 ? 'Eduardo' : 'Geovana', erro: ''
    };
    app.formCfg.inicial = valoresDaConfig(app.formCfg);
  }
  const f = app.formCfg;
  return `<div class="tela sem-barra">${topoVolta('Configurações', 'mais')}
    ${f.erro ? `<p class="erro-texto">${esc(f.erro)}</p>` : ''}
    <div class="form">
      <div class="campo"><span class="rot">Divisão padrão<br><span class="lbl">% do Eduardo no que é dos dois</span></span><input class="texto num" inputmode="decimal" data-campo="divisao" value="${esc(f.divisao)}"></div>
    </div>
    <p class="explica">A divisão padrão vale para os lançamentos novos. O que já foi lançado guarda a própria divisão.</p>
    <div class="form">
      <div class="campo"><span class="rot">O Eduardo guarda<br><span class="lbl">% do que recebe, sem o VR</span></span><input class="texto num" inputmode="decimal" data-campo="guardaE" value="${esc(f.guardaE)}"></div>
      <div class="campo"><span class="rot">A Geovana guarda<br><span class="lbl">% do que recebe, sem o VR</span></span><input class="texto num" inputmode="decimal" data-campo="guardaG" value="${esc(f.guardaG)}"></div>
    </div>
    <p class="explica">A previsão do saldo já tira essa parte de cada mês, menos o que vocês já transferiram para uma conta do tipo Reserva. Com 0, nada é tirado.</p>
    <div class="form">
      <label class="campo"><span class="rot">Ponto de partida</span><span class="val"><span>${f.ponto ? dataBR(f.ponto) : 'ainda não feito'}</span></span><input class="sobre" type="date" data-campo="ponto" value="${esc(f.ponto)}"></label>
      <div class="campo"><span class="rot">Quem devia</span><div class="pilulas">${R.PESSOAS.map(p => `<button class="pilula" data-acao="quem-deve" data-valor="${p}" aria-pressed="${f.quemDeve === p}">${p}</button>`).join('')}</div></div>
      <div class="campo"><span class="rot">Quanto devia</span>${campoValor({ classe: 'texto num', atributos: 'data-campo="divida"', valor: f.divida })}</div>
    </div>
    <p class="explica">Mude o ponto de partida só se ele foi registrado errado: tudo antes dessa data fica fora dos saldos e da dívida.</p>
    <div class="form">
      ${avisosAqui(app)}
      <div class="campo"><span class="rot">Neste celular você é</span><span class="val"><span>${esc(app.pessoa)}</span></span></div>
    </div>
    <div class="botoes"><button class="botao-borda" data-acao="trocar-pessoa">Trocar de pessoa</button><button class="botao-borda perigo" data-acao="sair">Sair deste celular</button></div>
  </div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar-config">Salvar</button></div></div>`;
}

function valoresDaConfig(f) {
  const divida = lerNumero(f.divida || '0');
  return { divisaoPadrao: lerNumero(f.divisao), guardaE: lerNumero(f.guardaE), guardaG: lerNumero(f.guardaG), ponto: f.ponto || '', dividaInicial: f.quemDeve === 'Geovana' ? divida : -divida };
}

function salvarConfig(app) {
  const f = app.formCfg, cfgLinhas = Dados.vista().configuracoes;
  const div = lerNumero(f.divisao), divida = lerNumero(f.divida || '0');
  if (div === null || div < 0 || div > 100) { f.erro = 'A divisão padrão vai de 0 a 100.'; app.redesenhar(); return; }
  const guardaE = lerNumero(f.guardaE), guardaG = lerNumero(f.guardaG);
  if ([guardaE, guardaG].some(x => x === null || x < 0 || x > 100)) { f.erro = 'O quanto cada um guarda vai de 0 a 100.'; app.redesenhar(); return; }
  if (divida === null || divida < 0) { f.erro = 'Digite quanto se devia, por exemplo 626,25.'; app.redesenhar(); return; }
  const valores = valoresDaConfig(f);
  const mudouPonto = !!f.ponto && f.ponto !== app.ctx.config.ponto;
  const g = app.grupo(), ops = [];
  // Só as configurações desta tela; a mensagem de boas-vindas mora só na planilha.
  R.CONFIGS.filter(c => c.campo in valores).forEach(c => {
    const linha = cfgLinhas.find(l => R.mesmoRotulo(l.chave, c.rotulo));
    const dados = { chave: c.rotulo, valor: valores[c.campo], explicacao: linha ? linha.explicacao : c.explicacao };
    if (!linha) ops.push(Dados.op.inserir('configuracoes', dados, g));
    // Só o que a pessoa mudou aqui: o resto pode ter sido mudado no outro celular.
    else if (valores[c.campo] !== f.inicial[c.campo] && String(linha.valor) !== String(dados.valor)) ops.push(Dados.op.alterar('configuracoes', linha.chave, dados, g));
  });
  app.salvar(ops, 'Configurações salvas');
  app.formCfg = null;
  app.voltar('mais');
  // Depois da volta para Mais, que fecharia a folha.
  if (mudouPonto) setTimeout(() => oferecerDataDasContas(app), 350);
}

// Ponto de partida mudou e há conta que começa depois dele: o que veio no meio
// ficaria fora do saldo. O app mostra quais são e oferece acertar a data.
export function oferecerDataDasContas(app) {
  const ponto = app.ctx.config.ponto;
  const depois = ponto ? app.ctx.listaContas.filter(c => c.ativa && c.dataSaldo > ponto) : [];
  if (!depois.length) return;
  const n = depois.length;
  // O recado de "salvo" ficaria em cima do botão da folha.
  const recado = document.querySelector('.recado');
  if (recado) recado.remove();
  app.abrirFolha({
    html: `<div><h2>${n === 1 ? 'Uma conta começa' : n + ' contas começam'} depois do ponto de partida</h2></div>
      <p class="explica">O ponto de partida é ${dataBR(ponto)}. O que aconteceu entre ele e a data da conta fica fora do saldo.</p>
      <div>${depois.map(c => `<div class="opcao"><span>${esc(c.nome)}<br><span class="lbl">começa em ${dataBR(c.dataSaldo)}</span></span><span style="text-align:right"><span class="num">${moeda(c.saldoInicial)}</span><br><span class="lbl">saldo inicial</span></span></div>`).join('')}</div>
      <p class="explica">Ao mudar a data, confira se o saldo inicial é o do começo do dia ${dataBR(ponto).slice(0, 5)}.</p>
      <button class="botao" data-acao="sim">Mudar para ${dataBR(ponto)}</button>
      <button class="botao-borda" data-acao="fechar-folha">Deixar como está</button>`,
    acoes: { sim: () => {
      const g = app.grupo();
      app.fecharFolha();
      const linhas = Dados.vista().contas;
      app.salvar(depois.map(c => Dados.op.alterar('contas', c.nome, Object.assign({}, linhas.find(l => l.nome === c.nome), { dataSaldo: ponto }), g)), n === 1 ? 'Data da conta acertada' : 'Datas das contas acertadas');
      app.redesenhar();
    } }
  });
}

/* -------------------------------------------------------------- problemas */

function problemas(app) {
  const ps = app.ctx.problemas, abre = p => {
    if (p.aba === 'lancamentos' && p.chave) return `data-acao="abrir-item" data-codigo="${esc(p.chave)}"`;
    const rota = p.aba === 'recorrencias' && p.chave ? 'recorrencia/' + p.chave : p.aba === 'planejados' || p.aba === 'planos' ? ondeCorrigir(app.ctx, p.aba, p.chave) : '';
    return rota && `data-acao="ir" data-rota="${esc(rota)}"`;
  };
  return `<div class="tela sem-barra">${topoVolta('Problemas da planilha', 'mais')}
    ${ps.length ? `<p class="explica">Estas linhas ficam fora das contas até serem corrigidas, na planilha ou aqui. As de lançamento, de recorrência e de plano dá para abrir e corrigir no app.</p><div class="lista opcoes">${ps.map(p => `<button class="item" ${abre(p)}>
      <span class="meio"><span class="nome">${esc(p.nome || p.chave || '(sem nome)')}</span><span class="lbl">aba ${esc(NOMES_ABAS[p.aba])}, linha ${p.linha || '?'}: ${esc(p.motivos.join('; '))}</span></span></button>`).join('')}</div>` : nadaAqui('Nenhum problema. Tudo o que está na planilha entra nas contas.')}
  </div>`;
}

/* ---------------------------------------------------------------- telas */

export function render(app) {
  if (app.rota === 'categorias') return categorias(app);
  if (app.rota === 'cadastro') return cadastro(app);
  if (app.rota === 'conta') return formConta(app, false);
  if (app.rota === 'cartao') return formConta(app, true);
  if (app.rota === 'configuracoes') return configuracoes(app);
  return problemas(app);
}

export function aoDigitar(app, alvo, ev) {
  const campo = alvo.dataset.campo;
  const f = app.rota === 'configuracoes' ? app.formCfg : app.formCad;
  if (!f) return;
  if (alvo.tagName === 'SELECT' || alvo.type === 'date') {
    if (ev.type !== 'change') return;
    f[campo] = alvo.value;
    app.redesenhar();
    return;
  }
  f[campo] = alvo.value;
}

export const acoes = {
  categoria(app, alvo) { folhaCategoria(app, alvo.dataset.nome); },
  'nova-categoria'(app) { folhaNovaCategoria(app); },
  dono(app, alvo) { if (app.formCad.dono === alvo.dataset.valor) return; app.formCad.dono = alvo.dataset.valor; app.formCad.contaPaga = ''; app.redesenhar(); },
  tipo(app, alvo) { app.formCad.tipo = alvo.dataset.valor; app.redesenhar(); },
  ativo(app) { const f = app.formCad; if ('ativo' in f) f.ativo = !f.ativo; else f.ativa = !f.ativa; app.redesenhar(); },
  'salvar-cadastro'(app, alvo) { salvarCadastro(app, alvo.dataset.cartao === '1'); },
  'quem-deve'(app, alvo) { app.formCfg.quemDeve = alvo.dataset.valor; app.redesenhar(); },
  'salvar-config'(app) { salvarConfig(app); },
  avisos(app) {
    if (Avisos.situacao() !== 'ligado') { Avisos.ligar(app); return; }
    Avisos.desligar();
    app.redesenhar();
    app.recado('Avisos desligados neste celular');
  },
  'trocar-pessoa'(app) {
    app.pessoa = app.outra;
    Dados.guardarPreferencia('pessoa', app.pessoa);
    app.formCfg = null;
    app.recado('Agora este celular está como ' + app.pessoa + '.');
    app.redesenhar();
    Avisos.conferir(app);
  },
  // Sair apaga a cópia deste celular. O que ainda não chegou à planilha se perde,
  // por isso pergunta antes e avisa quando há mudança esperando.
  sair(app) {
    const pend = Dados.quantasPendentes();
    app.abrirFolha({
      html: `<h2>Sair deste celular?</h2>
        <p class="explica">Para entrar de novo, vai ser preciso escolher quem é e digitar a chave do casal.</p>
        ${pend ? `<div class="faixa-erro"><span>${pend === 1 ? '1 mudança ainda não chegou' : pend + ' mudanças ainda não chegaram'} à planilha e se ${pend === 1 ? 'perde' : 'perdem'} se você sair agora. Conecte o celular à internet e espere salvar.</span></div>` : ''}
        <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio perigo" data-acao="sim">Sair</button></div>`,
      acoes: {
        sim: async () => {
          app.fecharFolha();
          if (Dados.preferencia('avisos') === 'sim') Avisos.desligar();
          await Dados.sair();
          app.pessoa = null;
          app.ir('inicio', { trocar: true });
        }
      }
    });
  }
};
