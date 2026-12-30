// Conferir: o que está diferente entre o app e o banco de quem está com o celular, uma linha para
// cada diferença, com o que dá para fazer nela. Quem compara é js/conferir.js, e quem abre o que
// veio do banco e guarda as decisões, js/conferencia.js. Nada é gravado sem um toque.

import { R, esc, moeda as moedaSolta, dataCurta, dataBR, mesCurto } from '../formato.js';
import { topoVolta, opcoesSelect, listaDeContas } from './comum.js';
import { partesNoValor } from '../divisao.js';
import * as Conferencia from '../conferencia.js';
import * as Lancar from './lancar.js';
import * as Acoes from '../acoes.js';
import * as Planos from '../planos.js';
import * as Dados from '../dados.js';

const C = () => Conferencia.contas();
// Aqui o valor vai no meio de frases, e o R$ não fica sozinho no fim da linha.
const moeda = cent => moedaSolta(cent).replace(' ', '\u00a0');
const quanto = xs => moeda(Math.abs(C().somaDe(xs)));
const vezes = n => (n > 1 ? n + 'x' : 'à vista');
const nomeDoLado = x => (x.lido ? C().nomeParaMostrar(x.texto) : x.nome || 'Sem nome');
const primeiraFatura = x => x.fat1 || x.fatura;
const SUGESTAO = 'sugestão, dá para mudar';

/* ------------------------------------------------------------ a lista */

// As diferenças que estão na tela, na ordem dela: cada botão diz o número da sua.
let naTela = [];

function dia(app, data) {
  const mes = R.mesDe(data);
  return `<span class="dia"><small>${mes === R.mesDe(app.hoje) ? 'dia' : esc(R.mesCurto(mes).split('/')[0])}</small><strong>${+data.slice(8)}</strong></span>`;
}

// "Banco Azul, conta". Com duas contas ou dois cartões ligados, vale o nome que cada um tem no app.
function onde(res, nome) {
  const { ctx, contas } = res.estado, cartao = x => !!ctx.cartoes[x], iguais = contas.filter(x => cartao(x) === cartao(nome));
  if (!contas.includes(nome) || iguais.length > 1) return nome;
  return Conferencia.banco().nome + ', ' + (cartao(nome) ? 'cartão' : 'conta');
}

const entra = x => (x.ehCartao ? C().valorDe(x) < 0 : C().valorDe(x) > 0);
const linhas = textos => textos.filter(Boolean).map(t => `<span class="lbl">${t}</span>`).join('');

function botaoDaLinha(app, x, nome, textos, botao) {
  return `<button class="falta dif" data-acao="abrir" data-n="${naTela.push(x) - 1}">${dia(app, x.data)}
    <span class="texto"><span class="nome">${esc(nome)}</span>${linhas(textos)}</span><span class="botao-borda pilula">${botao}</span></button>`;
}

function linhaDaFalta(app, res, x) {
  const s = C().sugerir(res, x), mais = entra(x.mov);
  return botaoDaLinha(app, x, s.nome + (x.vezes > 1 ? ', ' + x.vezes + ' vezes' : ''), [
    `<span class="num${mais ? ' verde' : ''}">${mais ? '+ ' : ''}${moeda(Math.abs(x.c))}</span>${x.parcelas > 1 ? ' em ' + x.parcelas + 'x' : ''}`, esc(onde(res, x.conta)), x.gemeo ? 'o banco mostra 2 iguais' : ''
  ], !s.confirma ? 'Lançar' : s.tipo === 'receita' ? 'Recebi' : 'Paguei');
}

// O que muda de um lado para o outro: o título da linha, o que está no app e o que está no banco.
function osDoisLados(res, d) {
  const [b] = d.movs, [a] = d.itens, nome = nomeDoLado(a), titulo = nome + ', ' + quanto(d.movs), tipo = x => (x.ehCartao ? 'cartão' : 'conta');
  if (d.movs.length + d.itens.length > 2) {
    const n = a.n > 1 ? ', ' + a.n + 'x' : '', varios = d.itens.length > 1 ? ', em ' + d.itens.length + ' lançamentos' : '';
    return [`${nomeDoLado(d.itens.length > 1 ? b : a)}${n}: ${d.dif > 0 ? 'faltam' : 'sobram'} ${moeda(Math.abs(d.dif))}`, quanto(d.itens) + varios, quanto(d.movs)];
  }
  if (d.como === 'outra data') return [titulo, dataCurta(a.data), dataCurta(b.data)];
  if (d.como === 'outra fatura') return [titulo, 'fatura de ' + mesCurto(primeiraFatura(a)), 'fatura de ' + mesCurto(primeiraFatura(b))];
  if (d.como === 'outra conta') return [titulo, res.estado.contas.includes(a.conta) && a.ehCartao !== b.ehCartao ? tipo(a) : a.conta, a.ehCartao !== b.ehCartao && !a.fora ? tipo(b) : onde(res, b.conta)];
  if (d.como === 'outras parcelas') return [titulo, vezes(a.n), vezes(b.n)];
  return [nome, quanto([a]), quanto([b])];
}

function linhaDoDiferente(app, res, d) {
  const [titulo, noApp, noBanco] = osDoisLados(res, d);
  return botaoDaLinha(app, d, titulo, ['App: ' + esc(noApp), 'Banco: ' + esc(noBanco)], C().corrigir(res, d) ? 'Corrigir' : 'Ver');
}

function linhaDoSumido(app, res, x) {
  return botaoDaLinha(app, x, nomeDoLado(x.item), [quanto([x.item]) + (x.item.n > 1 ? ' em ' + x.item.n + 'x' : ''), esc(onde(res, x.conta)), x.gemeo ? 'no app há 2 iguais' : ''], 'Ver');
}

// Um lado da compra em poucas palavras: "Farmácia, R$ 45,90", "Cinema R$ 40,00 + Pipoca R$ 22,00"
// ou "R$ 1.877,37, em 12 lançamentos". O dia e a conta só aparecem quando são outros.
function lado(res, xs, ref) {
  const [x] = xs, noDia = xs.every(y => y.data === ref.data) || !x.data ? '' : ', em ' + dataCurta(x.data), naConta = x.conta === ref.conta ? '' : ', ' + onde(res, x.conta);
  if (xs.length === 1) return nomeDoLado(x) + ', ' + quanto(xs) + (x.n > 1 ? ' em ' + x.n + 'x' : '') + noDia + naConta;
  if (xs.length > 3) return quanto(xs) + ', em ' + xs.length + (x.lido ? ' movimentos' : ' lançamentos') + noDia;
  return xs.map((y, i) => (i && nomeDoLado(y) === nomeDoLado(xs[i - 1]) ? '' : nomeDoLado(y) + ' ') + quanto([y])).join(' + ') + noDia;
}

const doisLados = (res, x) => `<span class="lado"><span class="lbl">App:</span> ${esc(lado(res, x.itens, x.movs[0]))}</span><span class="lado"><span class="lbl">Banco:</span> ${esc(lado(res, x.movs, x.movs[0]))}</span>`;

function linhaDaPergunta(app, res, x) {
  const n = naTela.push(x) - 1, botao = (acao, texto) => `<button class="botao-borda pilula" data-acao="${acao}" data-n="${n}">${texto}</button>`;
  return `<div class="falta dif">${dia(app, x.data)}<div class="texto">${doisLados(res, x)}<div class="fila">${botao('mesma', 'Sim')}${botao('outra', 'Não')}</div></div></div>`;
}

function linhaDoJuntado(app, res, x) {
  return `<div class="falta dif">${dia(app, x.data)}<div class="texto">${doisLados(res, x)}</div><button class="botao-borda pilula" data-acao="separar" data-n="${naTela.push(x) - 1}">Desfazer</button></div>`;
}

const GRUPOS = [
  ['falta', 'Falta no app', linhaDaFalta], ['perguntas', 'É a mesma compra?', linhaDaPergunta], ['diferente', 'Está diferente', linhaDoDiferente],
  ['sumiu', 'Não achei no banco', linhaDoSumido], ['juntei', 'Juntei', linhaDoJuntado, 'A soma bateu com o banco.']
];

/* ----------------------------------------------------- quando ela parou */

const PASSPORT = '<a href="https://meu.pluggy.ai" target="_blank" rel="noopener">meu.pluggy.ai</a>';
const O_QUE_FAZER = {
  autorizar: b => `O ${b} pediu a autorização de novo. Renove a conexão em ${PASSPORT}.`,
  'chave vencida': () => `O Client Secret venceu. Gere outro em ${PASSPORT}, em Acesso à API, e ligue o banco de novo pelo menu da planilha.`,
  'chave recusada': () => `A Pluggy não aceitou o Client ID com o Client Secret. Confira os dois em ${PASSPORT}, em Acesso à API, e ligue o banco de novo pelo menu da planilha.`,
  'conexão sumiu': b => `A Pluggy não achou mais a conexão com o ${b}. Conecte de novo em ${PASSPORT} e ligue o banco pelo menu da planilha, com o itemId novo.`,
  'sem conta': b => `Não achei no app a conta do ${b}. Ligue o banco de novo pelo menu da planilha.`,
  leitura: () => 'A planilha não leu mais o banco depois desse dia. No menu dela, toque em Conferir com o banco agora para ver o motivo.',
  banco: b => `O ${b} não mandou mais nada depois desse dia. Se continuar assim, renove a conexão em ${PASSPORT}.`,
  vence: () => `Renove em ${PASSPORT} para a conferência não parar.`
};

function avisoDaParada(p, nome) {
  if (!p) return '';
  const titulo = p.por === 'vence' ? `A autorização do ${nome} vence em ${dataCurta(p.em)}` : `A conferência parou em ${dataCurta(p.em)}`;
  return `<div class="faixa-alerta"><p><strong>${esc(titulo)}.</strong> ${O_QUE_FAZER[p.por](esc(nome))}</p></div>`;
}

/* ---------------------------------------------------------------- a tela */

function quando(app, data) {
  const dias = R.ehData(data) ? R.difDias(data, app.hoje) : 0;
  return dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : 'em ' + dataCurta(data);
}

export function render(app) {
  const b = Conferencia.banco();
  naTela = [];
  if (!b) return `<div class="tela sem-barra">${topoVolta('Conferir')}${app.linhaSituacao()}<p class="explica">Nenhum banco ligado ainda. Ele é ligado no menu App financeiro da planilha.</p></div>`;
  const res = Conferencia.resultado(app), lido = String(b.lido || '').slice(0, 10);
  // O aviso do celular abre o app antes de a leitura de hoje chegar: em vez de dizer que não há
  // nada, espera por ela. Se não vier nada novo, mostra o que tem.
  const chegando = !!res && !res.total && lido < app.hoje && Dados.situacao.tipo === 'sincronizando', esperando = !res || chegando;
  if (chegando) Dados.esperarSincronia().then(() => { if (app.rota === 'conferir' && !app.folhaAberta) app.render(false); });
  if (!res) Conferencia.carregar().then(() => { if (app.rota === 'conferir') app.render(false); }, e => { Dados.registrarErro('conferência', e); app.recado(e.message, 5000); });
  const p = Conferencia.problema(app), perdida = p && p.por === 'sem conta';
  const rotulo = `<p class="rotulo">${esc(b.nome)}${perdida ? '' : ', conferido ' + (p && p.por !== 'vence' ? 'até ' + dataCurta(p.em) : quando(app, lido))}</p>`;
  if (esperando) return `<div class="tela sem-barra">${topoVolta('Conferir', 'inicio', '', `<section class="resumo">${rotulo}</section>`)}<div class="centro" role="status" aria-label="Conferindo"><span class="girador verde"></span></div></div>`;

  // Sem saber qual é a conta, nada foi comparado: não diz que bate.
  const n = res.total, numero = `<p class="numero medio${n ? '' : ' longo'}">${n ? (n === 1 ? '1 diferença' : n + ' diferenças') : 'Nenhuma diferença'}</p>
      <p class="sub">${n ? 'O resto bate com o banco' : 'O app bate com o banco'}</p>`;
  const resumo = `<section class="resumo" aria-label="Conferência com o banco">${rotulo}${perdida ? '' : numero}</section>`;
  const grupos = GRUPOS.filter(([k]) => res[k].length).map(([k, titulo, linha, explica]) => `<section class="cartao" aria-label="${titulo}">
      <div><div class="titulo-lado"><h2>${titulo}</h2><p class="num">${res[k].length}</p></div>${explica ? `<p class="lbl">${explica}</p>` : ''}</div>
      <div class="faltas">${res[k].map(x => linha(app, res, x)).join('')}</div></section>`).join('');
  return `<div class="tela sem-barra conferir">${topoVolta('Conferir', 'inicio', '', resumo)}
    ${app.linhaSituacao()}${avisoDaParada(p, b.nome)}${grupos}
    <div>${n ? '<p class="lbl">Nada muda no app sem o seu toque.</p>' : ''}${Conferencia.decisoes(app).length ? '<button class="botao-texto resolvidos" data-acao="resolvidos">Ver o que já foi resolvido</button>' : ''}</div>
  </div>`;
}

/* ------------------------------------------------------------- gravar */

// A diferença como ela está agora. Com a folha aberta, o outro celular pode ter lançado a compra,
// e aí não há mais o que fazer nela.
function agora(app, x) {
  const res = Conferencia.resultado(app), chave = y => y.tipo + C().refsDe(y).join(' ');
  for (const [k] of GRUPOS) { const y = res[k].find(z => z === x || chave(z) === chave(x)); if (y) return { res, x: y }; }
  app.fecharFolha();
  app.render(false);
  app.recado('Isto já foi resolvido.');
  return null;
}

function gravar(app, ops, recado) {
  app.fecharFolha();
  // A lista sobe quando a linha sai: um segundo toque no mesmo lugar pegaria a de baixo.
  app.ignorarToques(500);
  Acoes.salvarComDesfazer(app, ops, recado, 'Voltou para a lista');
}

function decidir(app, x, tipo, extra, recado) {
  const a = agora(app, x);
  if (a) gravar(app, [Conferencia.decisao(app, app.grupo(), tipo, tipo === 'certo' ? [] : a.x.movs, tipo === 'ignora' ? [] : a.x.itens, extra)], recado);
  return !!a;
}

const SEM_AVISO = '<p class="lbl">Está certo assim tira da lista e não avisa de novo.</p>';
const cabeca = (nome, sub) => `<div><h2>${esc(nome)}</h2>${sub ? `<p class="lbl">${esc(sub)}</p>` : ''}</div>`;
const links = (...bs) => `<div class="links">${bs.filter(Boolean).map(([acao, texto]) => `<button class="botao-texto" data-acao="${acao}">${texto}</button>`).join('')}</div>`;
const noBanco = b => (b.ehCartao ? 'Na fatura: ' : 'No extrato: ') + C().textoParaMostrar(b.texto);

/* --------------------------------------------------------- Falta no app */

// O texto de cada linha da folha. A que tem "opcoes" muda com um toque.
function camposDaFolha(app, f, x) {
  const { ctx } = app, cartao = ctx.cartoes[f.conta], campos = [], por = (chave, rotulo, valor, ajuda, opcoes, atual) => campos.push({ chave, rotulo, valor, ajuda: ajuda || '', opcoes, atual });
  const sugere = chave => (f.mudou[chave] ? '' : SUGESTAO), it = x.pendencia, pct = f.divisao.modo === 'pct' && Math.round(f.divisao.pct);
  if (f.nomeNovo) por('nome', 'Nome', f.nome, sugere('nome'));
  por('valor', 'Valor', (entra(x.mov || x.movs[0]) ? '+ ' : '') + moeda(f.valorCent), f.parcelas > 1 ? f.parcelas + 'x de ' + moeda(Math.floor(f.valorCent / f.parcelas))
    : x.vezes > 1 ? 'os ' + x.vezes + ' somados' : it && it._c !== f.valorCent ? 'previsto ' + moeda(it._c) : f.negativo ? 'voltou' : '');
  por('data', 'Data', dataCurta(f.data), it ? (it.tipo === 'receita' ? 'previsto para ' : 'vence ') + dataCurta(it.data) : '');
  if (cartao && f.fat1) por('fat1', 'Fatura', mesCurto(f.fat1), 'pela data seria ' + mesCurto(R.faturaDaData(cartao, f.data)));
  if (f.tipo === 'pagamento de fatura') {
    const mes = R.mesDe(f.data), faturas = ctx.listaCartoes.filter(c => c.ativo && c.dono === ctx.contas[f.conta].dono).flatMap(c => [-1, 0, 1].map(k => ({ valor: c.nome + '|' + R.somaMesesAoMes(mes, k), texto: c.nome + ', ' + mesCurto(R.somaMesesAoMes(mes, k)) })));
    por('conta', 'Sai da conta', f.conta);
    por('fatura', 'Fatura', f.destino + ', ' + mesCurto(f.fat1), sugere('fatura'), faturas, f.destino + '|' + f.fat1);
  } else if (f.tipo === 'transferência' || f.tipo === 'acerto') {
    const veio = entra(x.mov), outra = veio ? 'conta' : 'destino', { dono } = ctx.contas[veio ? f.destino : f.conta], acerto = f.tipo === 'acerto';
    const servem = listaDeContas(app, (c, ehCartao) => !ehCartao && !c.ehVR && c.nome !== (veio ? f.destino : f.conta) && (acerto ? c.dono !== dono : c.dono === dono), !acerto);
    // Só há o que escolher na conta do outro lado, e quando ela pode ser mais de uma.
    const lado = (chave, rotulo) => { const escolhe = chave === outra && (servem.length > 1 || !f[chave]); por(chave, rotulo, f[chave] || 'Escolha', escolhe && f[chave] ? sugere(chave) : '', escolhe && servem, f[chave]); };
    lado('conta', acerto ? 'Sai de' : 'De');
    lado('destino', acerto ? 'Entra em' : 'Para');
  } else {
    const quem = v => (v === app.pessoa ? 'Eu' : v), cats = ctx.listaCategorias.filter(c => c.tipo === f.tipo && (c.ativa || c.nome === f.categoria)).map(c => c.nome);
    por('conta', f.tipo === 'receita' ? 'Entra em' : cartao ? 'Cartão' : 'Conta', f.conta);
    if (it) return campos;
    por('categoria', 'Categoria', f.categoria || 'Escolha', f.categoria ? sugere('categoria') : '', cats, f.categoria);
    por('deQuem', 'De quem', quem(f.deQuem) + (f.deQuem === 'Casal' && pct ? ' ' + pct + '/' + (100 - pct) : ''), sugere('deQuem'), [app.pessoa, 'Casal', app.outra].map(v => ({ valor: v, texto: quem(v) })), f.deQuem);
  }
  return campos;
}

function campoDaFolha(c) {
  if (c.chave === 'nome') {
    return `<label class="campo" data-linha="nome"><span class="rot">Nome</span><span class="val digita"><input class="texto" type="text" data-folha="nome" value="${esc(c.valor)}" autocomplete="off" enterkeyhint="done" aria-label="Nome"><span class="ajuda">${esc(c.ajuda)}</span></span></label><div class="sugestoes" data-sugestoes></div>`;
  }
  const dentro = `<span class="rot">${c.rotulo}</span><span class="val"><span>${esc(c.valor)}</span><span class="ajuda">${esc(c.ajuda)}</span></span>`;
  return !c.opcoes ? `<div class="campo" data-linha="${c.chave}">${dentro}</div>`
    : `<label class="campo" data-linha="${c.chave}">${dentro}<select class="sobre" data-folha="${c.chave}" aria-label="${c.rotulo}">${opcoesSelect(c.opcoes, c.atual, c.atual ? '' : 'Escolha')}</select></label>`;
}

// A folha com o lançamento já preenchido. "outros" são os lançamentos que já existem e fazem
// parte da mesma compra.
function folhaDeLancar(app, x, s, { sub, outros = [], sim = 'Lançar', nao, naoFaz, nota, abaixo = [], fazer = () => ({}) }) {
  const f = Object.assign(Lancar.preenchido(app, s), { nomeNovo: s.nomeNovo, mudou: {} }), inteiro = f.tipo !== 'pagamento de fatura' && !x.pendencia;
  const pintar = el => {
    el.querySelector('h2').textContent = f.nome.trim() || 'Sem nome';
    camposDaFolha(app, f, x).forEach(c => {
      const linha = el.querySelector(`[data-linha="${c.chave}"]`), val = linha && linha.querySelector('.val');
      if (!val) return;
      if (c.chave !== 'nome') val.firstElementChild.textContent = c.valor;
      val.lastElementChild.textContent = c.ajuda;
      if (c.opcoes) linha.querySelector('select').value = c.atual;
    });
  };
  const falhou = (el, erro) => {
    el.querySelectorAll('.campo.erro').forEach(e => e.classList.remove('erro'));
    el.querySelector('[data-folha="erro"]').textContent = erro ? erro.texto : '';
    const linha = erro && el.querySelector(`[data-linha="${erro.campo}"]`);
    if (linha) { linha.classList.add('erro'); linha.scrollIntoView({ block: 'center' }); }
  };
  // O que voltou para a conta e já foi mandado ao outro aparece no banco, e vira outra linha.
  const serve = el => { const erro = Lancar.oQueFalta(app, Object.assign({}, f, { mandou: false })); if (erro) falhou(el, erro); return !erro; };
  // O nome que já foi usado traz a categoria e de quem é, como no Lançar.
  const usarNome = (el, nome) => { Lancar.preencherPeloNome(app, nome, f); el.querySelector('[data-folha="nome"]').value = f.nome; pintar(el); };
  app.abrirFolha({
    manter: true,
    html: `${cabeca(f.nome, sub)}<div class="form">${camposDaFolha(app, f, x).map(campoDaFolha).join('')}</div>
      <p class="erro-texto" data-folha="erro"></p>
      <div class="pilha"><button class="botao" data-acao="sim">${sim}</button><button class="botao-borda" data-acao="nao">${nao}</button></div>
      <p class="lbl">${nota}</p>${links(...abaixo, inteiro && ['inteiro', 'Mudar mais coisas'])}`,
    aoMontar: el => {
      // Tudo o que muda a altura da folha acontece ao digitar: quem sai do nome tocando num
      // botão perderia o toque se ele andasse nessa hora.
      el.addEventListener('input', ev => {
        if (ev.target.dataset.folha !== 'nome') return;
        f.nome = ev.target.value;
        f.mudou.nome = true;
        el.querySelector('[data-sugestoes]').innerHTML = Lancar.sugestoesDeNome(app, f);
        falhou(el, null);
        pintar(el);
      });
      el.addEventListener('change', ev => {
        const { folha } = ev.target.dataset, { value } = ev.target;
        if (!folha) return;
        if (folha === 'nome') {
          const usado = R.ultimoUso(app.ctx, value.trim(), app.pessoa);
          if (usado && f._escolheuNome !== usado.nome) usarNome(el, usado.nome);
          return;
        }
        falhou(el, null);
        f.tocado[folha] = f.mudou[folha] = true;
        if (folha === 'fatura') [f.destino, f.fat1] = value.split('|');
        else f[folha] = value;
        if (folha === 'deQuem') f.divisao = { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 };
        pintar(el);
      });
    },
    acoes: Object.assign({
      sugestao: (alvo, ev, el) => { usarNome(el, alvo.dataset.nome); el.querySelector('[data-sugestoes]').innerHTML = ''; },
      sim: (alvo, ev, el) => {
        const a = serve(el) && agora(app, x);
        if (!a) return;
        // A conta do mês mudou com a folha aberta: mostra como ela ficou.
        const it = x.pendencia && a.x.pendencia;
        if (x.pendencia && (!it || it.codigo !== x.pendencia.codigo)) { abrirFalta(app, a.res, a.x); return; }
        const ops = opsDaFolha(app, f, it);
        gravar(app, ops.concat(Conferencia.ligarAoBanco(app, ops, a.x.movs, outros)), it ? 'Confirmado' : 'Lançado');
      },
      nao: naoFaz,
      inteiro: () => {
        app.fecharFolha();
        f.comOBanco = ops => Conferencia.ligarAoBanco(app, ops, x.movs, outros);
        Lancar.abrir(app, f);
      }
    }, fazer(f, serve))
  });
}

function opsDaFolha(app, f, it) {
  if (it && it.planejado) return Planos.opsDeConfirmar(app, it, { valorCent: f.valorCent, data: f.data, parcelas: f.parcelas, conta: f.conta, categoria: f.categoria });
  if (it) return Acoes.opsDeConfirmacao(app, it, f.valorCent, f.data);
  if (f.tipo === 'pagamento de fatura') return [Acoes.opDoPagamento(app, { data: f.data, valor: R.real(f.valorCent), conta: f.conta, cartao: f.destino, mes: f.fat1 })];
  return Lancar.opsDoForm(app, Object.assign({}, f, { mandou: false }));
}

function abrirFalta(app, res, x) {
  const s = C().sugerir(res, x), it = x.pendencia, grupo = x.vezes > 1, soltos = C().candidatos(res, x).length;
  const extrato = grupo ? `${noBanco(x.mov)}, ${x.vezes} vezes: ${x.movs.map(b => quanto([b])).join(' + ')}` : noBanco(x.mov);
  const igual = x.gemeo ? ' O banco mostra 2 iguais, e o app tem só um.' : '';
  folhaDeLancar(app, x, s, {
    sub: extrato + (igual && '.') + igual, sim: !it ? 'Lançar' : it.tipo === 'receita' ? 'Recebi' : 'Paguei', nao: 'Não lançar', nota: 'Não lançar tira da lista e não avisa de novo.',
    naoFaz: () => decidir(app, x, 'ignora', null, 'Não vai para o app'),
    abaixo: [it && ['separado', 'Não é essa conta'], grupo && ['um-a-um', 'Lançar um por um'], soltos && ['ja-esta', 'Já está no app']],
    fazer: (f, serve) => ({
      // O banco cobrou outra coisa parecida com a conta do mês: vira um lançamento à parte.
      separado: () => abrirFalta(app, res, Object.assign({}, x, { pendencia: null })),
      'ja-esta': () => juntarCom(app, x),
      'um-a-um': (alvo, ev, el) => {
        const a = serve(el) && agora(app, x);
        if (!a) return;
        const g = app.grupo();
        gravar(app, a.x.movs.flatMap(b => Lancar.opsDoForm(app, Object.assign({}, f, { valorCent: Math.abs(b.c), mandou: false }))).map(o => Object.assign(o, { grupo: g })), a.x.vezes + ' lançamentos feitos');
      }
    })
  });
}

/* ------------------------------------------------------- Está diferente */

const COMO_FICA = {
  data: (a, r) => ['Data no app', dataBR(r.de), dataBR(r.para), r.linhas[0].dados.fatura ? 'e passa para a fatura de ' + mesCurto(r.linhas[0].dados.fatura) : ''],
  fatura: (a, r) => ['Fatura no app', mesCurto(r.de), mesCurto(r.para), r.linhas[0].dados.data ? 'e a data passa para ' + dataCurta(r.linhas[0].dados.data) : ''],
  valor: (a, r) => ['Valor no app', moeda(r.de), moeda(r.para), a.linha.deQuem === 'Casal' ? 'com a mesma divisão' : ''],
  conta: (a, r) => ['Conta no app', r.de, r.para, r.linhas[0].dados.fatura ? 'na fatura de ' + mesCurto(r.linhas[0].dados.fatura) : ''],
  parcelas: (a, r) => ['Parcelas no app', vezes(r.de), vezes(r.para), r.para > 1 ? moeda(Math.floor(r.refazer.valorCent / r.para)) + ' cada' : '']
};

function opsDeCorrigir(app, r) {
  if (r.refazer) return Lancar.opsDeRefazer(app, r.refazer);
  const g = app.grupo();
  return r.linhas.map(({ linha: l, dados }) => {
    const novo = Object.assign({}, l._bruta, dados);
    if (r.oque === 'valor' && (l.tipo === 'despesa' || l.tipo === 'receita')) {
      const p = partesNoValor(R.cent(dados.valor), l, app.ctx.config.divisaoPadrao, l._dono);
      Object.assign(novo, { parteE: R.real(p.e), parteG: R.real(p.g) });
    }
    return Dados.op.alterar('lancamentos', l.codigo, Acoes.linha(novo), g, l._bruta);
  });
}

function abrirDiferente(app, res, d) {
  const r = C().corrigir(res, d), [b] = d.movs, [a] = d.itens, [titulo, noApp, banco] = osDoisLados(res, d);
  const certo = () => decidir(app, d, 'junta', { dif: d.dif, aceita: true }, 'Fica como está'), outra = () => decidir(app, d, 'separa', null, 'Agora são duas');
  if (r && r.lancar) {
    folhaDeLancar(app, d, r.lancar, {
      sub: `${titulo}. App: ${noApp}. Banco: ${banco}.`, outros: d.itens, sim: 'Lançar o que falta', nao: 'Está certo assim', nota: 'Está certo assim tira da lista e não avisa de novo.', naoFaz: certo,
      abaixo: [['outra', 'Não é a mesma compra']], fazer: () => ({ outra })
    });
    return;
  }
  const [rotulo, de, para, ajuda] = r ? COMO_FICA[r.oque](a, r) : ['App', noApp, banco, ''];
  const linha = (nome, valor, extra) => `<div class="campo"><span class="rot">${nome}</span><span class="val"><span>${esc(valor)}</span>${extra ? `<span class="ajuda">${esc(extra)}</span>` : ''}</span></div>`;
  app.abrirFolha({
    manter: true,
    html: `${cabeca(nomeDoLado(a), noBanco(b) + (r && r.oque === 'valor' ? '' : ', ' + quanto(d.movs)))}
      <div class="form">${linha(rotulo, de)}${linha(r ? 'Vai ficar' : 'Banco', para, ajuda)}</div>
      <div class="pilha">${r ? '<button class="botao" data-acao="corrigir">Corrigir</button>' : ''}<button class="botao-borda" data-acao="certo">Está certo assim</button></div>
      ${SEM_AVISO}${links(['outra', 'Não é a mesma compra'], ['abrir', 'Abrir o lançamento'])}`,
    acoes: {
      certo, outra,
      corrigir: () => { const y = agora(app, d), novo = y && C().corrigir(y.res, y.x); if (novo) gravar(app, opsDeCorrigir(app, novo), 'Corrigido'); },
      abrir: () => { app.fecharFolha(); Acoes.folhaDoItem(app, a.linha.codigo); }
    }
  });
}

/* --------------------------------------------------- Não achei no banco */

function abrirSumido(app, res, x) {
  const a = x.item, compra = a.n > 1 && !!a.compra, ate = res.estado.ate[x.conta], soltos = C().candidatos(res, x).length;
  const opcao = (acao, texto) => `<button class="opcao${acao === 'apagar' ? ' perigo' : ''}" data-acao="${acao}">${texto}</button>`;
  app.abrirFolha({
    html: `${cabeca(nomeDoLado(a), `${quanto([a])}${a.n > 1 ? ' em ' + a.n + 'x' : ''}, ${dataBR(a.data)}, ${onde(res, x.conta)}`)}
      <p class="explica">${x.gemeo ? `No app há dois iguais, e o banco mostra um só. Este pode ter sido lançado em dobro.` : `O banco já mostrou os movimentos até ${dataCurta(ate)}, e este não apareceu. A conta, o valor ou o dia podem ser outros.`}</p>
      <div class="opcoes-folha">${opcao('editar', compra ? 'Editar a compra inteira' : 'Editar')}${soltos ? opcao('juntar', 'Juntar com um movimento do banco') : ''}${opcao('apagar', compra ? 'Apagar a compra inteira' : 'Apagar')}</div>
      <div class="pilha"><button class="botao-borda" data-acao="certo">Está certo assim</button></div>${SEM_AVISO}`,
    acoes: {
      editar: () => { app.fecharFolha(); Lancar.editar(app, a.linha.codigo, compra ? 'compra' : 'linha'); },
      juntar: () => juntarCom(app, x),
      apagar: () => Acoes.apagar(app, compra ? app.ctx.todas.filter(l => l.compra === a.compra) : [a.linha], compra ? 'a compra inteira, com ' + a.itens.length + ' parcelas' : 'este lançamento'),
      certo: () => decidir(app, x, 'certo', null, 'Fica como está')
    }
  });
}

/* ------------------------------------------------------- juntar à mão */

// Escolher, do outro lado, o que é a mesma compra. Se não fechar o valor, ela passa para
// "Está diferente", com o que falta.
const CANDIDATOS_A_VISTA = 12;
function juntarCom(app, x) {
  const { res } = agora(app, x) || {};
  if (!res) return;
  const doBanco = x.tipo === 'falta', ref = doBanco ? x.movs : [x.item], alvo = Math.abs(C().somaDe(ref)), lista = C().candidatos(res, x).slice(0, CANDIDATOS_A_VISTA), marcados = new Set();
  const fecha = () => {
    const soma = [...marcados].reduce((s, i) => s + Math.abs(C().valorDe(lista[i])), 0), dif = alvo - soma;
    return !marcados.size ? 'Pode escolher mais de um.' : !dif ? 'Fecha certinho.' : (dif > 0 ? 'Faltam ' : 'Passa ') + moeda(Math.abs(dif)) + ' para fechar com ' + moeda(alvo) + '.';
  };
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Qual é a mesma compra?</h2><p class="lbl">${esc(`${doBanco ? 'No banco' : 'No app'}: ${lado(res, ref, ref[0])}, ${dataCurta(x.data)}`)}</p></div>
      <div class="escolhas">${lista.map((y, i) => `<button class="opcao" data-acao="marcar" data-i="${i}" aria-pressed="false"><span class="meio"><span class="nome">${esc(nomeDoLado(y))}</span><span class="lbl">${dataCurta(y.data)}</span></span><span class="num">${quanto([y])}</span><span class="marca" aria-hidden="true"></span></button>`).join('')}</div>
      <p class="lbl" data-folha="soma" role="status">${fecha()}</p>
      <button class="botao" data-acao="juntar" disabled>Juntar</button>`,
    acoes: {
      marcar: (alvoDoToque, ev, el) => {
        const i = +alvoDoToque.dataset.i;
        if (marcados.has(i)) marcados.delete(i); else marcados.add(i);
        alvoDoToque.setAttribute('aria-pressed', String(marcados.has(i)));
        el.querySelector('[data-folha="soma"]').textContent = fecha();
        el.querySelector('[data-acao="juntar"]').disabled = !marcados.size;
      },
      juntar: () => {
        const a = agora(app, x);
        if (!a) return;
        const ys = [...marcados].sort((i, j) => i - j).map(i => lista[i]), movs = doBanco ? a.x.movs : ys, itens = doBanco ? ys : [a.x.item];
        gravar(app, [Conferencia.decisao(app, app.grupo(), 'junta', movs, itens, null)], 'Juntei');
        depoisDeJuntar(app, movs);
      }
    }
  });
}

// Disse que é a mesma compra, e o valor ou a conta não batem: abre o que falta acertar.
function depoisDeJuntar(app, movs) {
  const res = Conferencia.resultado(app), ids = movs.map(b => b.id), d = res.diferente.find(y => y.movs.some(b => ids.includes(b.id)));
  if (d) abrirDiferente(app, res, d);
}

/* ---------------------------------------------------- o que já foi resolvido */

const RESOLVIDO = { ignora: 'não lançar', certo: 'está certo assim', junta: 'é a mesma compra', separa: 'não é a mesma compra' };
const RESOLVIDOS_A_VISTA = 40;

function verResolvidos(app) {
  const nomes = d => {
    const doApp = d.linhas.map(ls => [ls[0].nome, ls.reduce((s, l) => s + Math.abs(l._c), 0), ls[0].data]);
    const [nome, cent, data] = doApp[0] || [C().nomeParaMostrar(d.movs[0].texto), d.movs.reduce((s, m) => s + Math.abs(R.cent(m.valor)), 0), d.movs[0].data];
    return { nome: nome + (doApp.length > 1 ? ' e mais ' + (doApp.length - 1) : ''), cent: doApp.length > 1 ? doApp.reduce((s, x) => s + x[1], 0) : cent, data };
  };
  app.abrirFolha({
    html: `<div><h2>O que já foi resolvido</h2><p class="lbl">Desfazer põe de volta na lista, se ainda houver diferença.</p></div>
      <div class="faltas">${Conferencia.decisoes(app).slice(0, RESOLVIDOS_A_VISTA).map(d => { const { nome, cent, data } = nomes(d); return `<div class="falta dif">${dia(app, data)}<div class="texto"><span class="nome">${esc(nome)}, ${moeda(cent)}</span><span class="lbl">${RESOLVIDO[d.tipo]}</span></div>
        <button class="botao-borda pilula" data-acao="voltar-atras" data-codigo="${esc(d.codigo)}">Desfazer</button></div>`; }).join('')}</div>`,
    acoes: {
      'voltar-atras': alvo => {
        const l = Dados.vista().conferencia.find(x => x.codigo === alvo.dataset.codigo);
        if (l) gravar(app, [Dados.op.apagar('conferencia', l.codigo, app.grupo(), l)], 'Desfeito');
      }
    }
  });
}

/* --------------------------------------------------------------- toques */

const ABRIR = { falta: abrirFalta, diferente: abrirDiferente, sumiu: abrirSumido };
const daTela = alvo => naTela[+alvo.dataset.n];

export const acoes = {
  abrir(app, alvo) { const a = agora(app, daTela(alvo)); if (a) ABRIR[a.x.tipo](app, a.res, a.x); },
  mesma(app, alvo) { const x = daTela(alvo); if (decidir(app, x, 'junta', null, 'Juntei')) depoisDeJuntar(app, x.movs); },
  outra(app, alvo) { decidir(app, daTela(alvo), 'separa', null, 'Então são duas'); },
  separar(app, alvo) { decidir(app, daTela(alvo), 'separa', null, 'Separei'); },
  resolvidos(app) { verResolvidos(app); }
};
