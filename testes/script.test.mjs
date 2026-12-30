// Conferência do script da planilha e da cópia no celular, com uma planilha falsa.
// Cobre: correção feita à mão, linha com problema, os dois salvando ao mesmo tempo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { execSync } from 'child_process';

const require = createRequire(import.meta.url);
execSync('node ferramentas/montar-script.js', { cwd: new URL('..', import.meta.url).pathname });
globalThis.Regras = require('../js/regras.js');
const R = globalThis.Regras;
const { criarAmbiente } = require('./planilha-falsa.js');
const S = await import('../js/sincronia.js');

const CHAVE = 'Chave De Teste Local';

class Celular {
  constructor(amb, quem) { this.amb = amb; this.quem = quem; this.estado = S.estadoVazio(); }
  ler() {
    const r = this.amb.pedir({ chave: CHAVE, quem: this.quem, acao: 'ler', grupos: S.somasConhecidas(this.estado) });
    assert.ok(r.ok, r.mensagem);
    S.aplicarDiferenca(this.estado, r.abas);
    return r;
  }
  fazer(ops) { S.adicionar(this.estado, ops); }
  enviar() {
    const lote = S.loteParaEnviar(this.estado);
    if (!lote.length) return null;
    const r = this.amb.pedir({ chave: CHAVE, quem: this.quem, acao: 'gravar', ops: lote, grupos: S.somasConhecidas(this.estado) });
    if (!r.ok) { S.devolverLote(this.estado); return r; }
    r.conflitosRecebidos = S.concluirEnvio(this.estado, r);
    return r;
  }
  vista() { return S.vista(this.estado); }
  linha(aba, chave) { return this.vista()[aba].find(l => l[S.CHAVE[aba]] === chave); }
  ctx(hoje) { return R.criarContexto(S.abasParaRegras(this.vista()), hoje); }
}

function montar() {
  const amb = criarAmbiente({ respostasUI: [CHAVE], agora: '2026-12-04T10:00:00' });
  amb.contexto.onOpen();
  amb.contexto.preparar();
  amb.contexto.definirChave();
  const edu = new Celular(amb, 'Eduardo');
  const geo = new Celular(amb, 'Geovana');
  edu.ler();
  const g = R.novoCodigo('G');
  const cfg = edu.vista().configuracoes;
  const ponto = cfg.find(l => l.chave === 'data do ponto de partida');
  edu.fazer([
    S.opInserir('contas', { nome: 'Inter Eduardo', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 5000, dataSaldo: '2026-12-01', ativa: 'sim' }, g),
    S.opInserir('contas', { nome: 'Nubank Geovana', tipo: 'conta corrente', dono: 'Geovana', saldoInicial: 3000, dataSaldo: '2026-12-01', ativa: 'sim' }, g),
    S.opInserir('cartoes', { nome: 'Nubank Eduardo', dono: 'Eduardo', limite: 12000, fechamento: 28, vencimento: 5, contaPaga: 'Inter Eduardo', ativo: 'sim' }, g),
    S.opInserir('cartoes', { nome: 'C6 Geovana', dono: 'Geovana', limite: 6000, fechamento: 5, vencimento: 12, contaPaga: 'Nubank Geovana', ativo: 'sim' }, g),
    S.opAlterar(edu.estado, 'configuracoes', ponto.chave, Object.assign({}, ponto, { valor: '2026-12-01' }), g)
  ]);
  const r = edu.enviar();
  assert.deepEqual(r.conflitos, []);
  geo.ler();
  return { amb, edu, geo };
}

function despesa(o) {
  return Object.assign({
    codigo: R.novoCodigo('L'), data: '2026-12-04', tipo: 'despesa', nome: 'Carrefour', categoria: 'Alimentação', valor: 400,
    conta: 'Inter Eduardo', destino: '', fatura: '', deQuem: 'Casal', parteE: 200, parteG: 200, situacao: 'efetivado',
    parcela: '', compra: '', recorrencia: '', obs: ''
  }, o);
}

function orcamento(o) {
  return Object.assign({ codigo: R.novoCodigo('O'), categoria: 'Alimentação', dono: 'Casal', limite: 2000, desde: '2026-12', ate: '' }, o);
}

function planejado(o) {
  return Object.assign({ codigo: R.novoCodigo('P'), nome: 'Sofá', categoria: 'Compras', valor: 4500, data: '2026-12-20', conta: 'Nubank Eduardo',
    parcelas: 6, deQuem: 'Casal', pctE: '', obs: '', ligado: 'não', lancamento: '' }, o);
}

const col = (amb, aba, nome) => amb.aba(aba).cabecalho().indexOf(nome) + 1;
const linhaDoCodigo = (amb, aba, codigo) => amb.aba(aba).dados.findIndex(r => r[0] === codigo) + 1;

test('preparar cria as abas, os cabeçalhos, as listas e os gatilhos', () => {
  const amb = criarAmbiente({ respostasUI: [CHAVE] });
  amb.contexto.preparar();
  assert.deepEqual(amb.planilha.getSheets().map(a => a.getName()), ['lançamentos', 'recorrências', 'contas', 'cartões', 'categorias', 'orçamentos', 'planejados', 'planos', 'configurações', 'registro']);
  assert.deepEqual(amb.aba('orçamentos').cabecalho(), ['código', 'categoria', 'dono', 'limite mensal', 'desde', 'até', 'criado por', 'criado em', 'alterado por', 'alterado em']);
  assert.equal(amb.aba('lançamentos').cabecalho().length, 22);
  assert.equal(amb.aba('recorrências').cabecalho()[13], 'lançada até');
  assert.equal(amb.aba('recorrências').cabecalho()[14], 'entra sozinha');
  assert.equal(amb.aba('categorias').getLastRow(), 10);
  assert.equal(amb.aba('configurações').getLastRow(), 10);
  assert.deepEqual(amb.gatilhos.map(g => g.getHandlerFunction()).sort(), ['aoEditar', 'aoMudar', 'rotinaDaManha', 'rotinaDiaria']);
  // O vermelho das linhas com problema é pintado pelo script, sem formatação condicional.
  assert.equal(amb.aba('lançamentos').regras.length, 0);
  // Rodar de novo não duplica nada.
  amb.contexto.preparar();
  assert.equal(amb.aba('categorias').getLastRow(), 10);
  assert.equal(amb.gatilhos.length, 4);
});

test('sem a chave do casal, o script recusa', () => {
  const amb = criarAmbiente({ respostasUI: [CHAVE] });
  amb.contexto.preparar();
  let r = amb.pedir({ chave: 'qualquer', acao: 'ler' });
  assert.equal(r.erro, 'chave');
  assert.match(r.mensagem, /ainda não foi definida/);
  amb.contexto.definirChave();
  r = amb.pedir({ chave: 'errada', acao: 'ler' });
  assert.equal(r.erro, 'chave');
  // A chave aceita maiúsculas, acentos e espaços a mais.
  r = amb.pedir({ chave: '  chave  de teste LOCAL ', acao: 'ler' });
  assert.equal(r.ok, true);
});

test('caso 9: os dois salvando ao mesmo tempo não se sobrescrevem', () => {
  const { amb, edu, geo } = montar();
  const a = despesa({ nome: 'Carrefour' });
  const b = despesa({ nome: 'Uber', categoria: 'Transporte', conta: 'C6 Geovana', valor: 32.4, parteE: 16.2, parteG: 16.2 });
  edu.fazer([S.opInserir('lancamentos', a, 'g1')]);
  geo.fazer([S.opInserir('lancamentos', b, 'g2')]);
  edu.enviar();
  geo.enviar();
  edu.ler();
  assert.ok(edu.linha('lancamentos', a.codigo));
  assert.ok(edu.linha('lancamentos', b.codigo));
  assert.equal(amb.aba('lançamentos').getLastRow(), 3);
  // A Geovana recebe a fatura do C6 preenchida pelo script.
  assert.equal(geo.linha('lancamentos', b.codigo).fatura, '2026-12');
  assert.equal(geo.linha('lancamentos', b.codigo).criadoPor, 'Geovana');

  // Os dois mudam a mesma linha: quem chega depois é avisado e não sobrescreve.
  geo.ler();
  const vEdu = Object.assign({}, edu.linha('lancamentos', a.codigo), { valor: 450, parteE: 225, parteG: 225 });
  const vGeo = Object.assign({}, geo.linha('lancamentos', a.codigo), { valor: 380, parteE: 190, parteG: 190 });
  const c = despesa({ nome: 'Farmácia', categoria: 'Saúde', conta: 'C6 Geovana', valor: 50, parteE: 25, parteG: 25 });
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', a.codigo, vEdu, 'g3')]);
  geo.fazer([S.opAlterar(geo.estado, 'lancamentos', a.codigo, vGeo, 'g4'), S.opInserir('lancamentos', c, 'g5')]);
  edu.enviar();
  const r = geo.enviar();
  assert.equal(r.conflitosRecebidos.length, 1);
  assert.equal(r.conflitosRecebidos[0].motivo, 'mudou');
  assert.equal(r.conflitosRecebidos[0].atual.valor, 450);
  assert.deepEqual(r.aplicados, ['g5']);
  // A cópia dela já mostra a versão do Eduardo, e a farmácia foi gravada.
  assert.equal(geo.linha('lancamentos', a.codigo).valor, 450);
  assert.ok(geo.linha('lancamentos', c.codigo));
  assert.equal(geo.estado.pendentes.length, 0);
  assert.equal(amb.aba('lançamentos').getLastRow(), 4);
});

test('reenvio do mesmo pedido não duplica nem vira conflito', () => {
  const { amb, edu } = montar();
  const a = despesa();
  const op = S.opInserir('lancamentos', a, 'g1');
  edu.amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops: [op] });
  const r = edu.amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops: [op] });
  assert.deepEqual(r.conflitos, []);
  assert.equal(amb.aba('lançamentos').getLastRow(), 2);
  edu.ler();
  const nova = Object.assign({}, edu.linha('lancamentos', a.codigo), { valor: 500, parteE: 250, parteG: 250 });
  const alt = S.opAlterar(edu.estado, 'lancamentos', a.codigo, nova, 'g2');
  edu.amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops: [alt] });
  const r2 = edu.amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops: [alt] });
  assert.deepEqual(r2.conflitos, []);
});

test('caso 7: correção feita à mão na planilha entra no app sem quebrar', () => {
  const { amb, edu, geo } = montar();
  const a = despesa({ valor: 400, parteE: 240, parteG: 160 });
  const cartao = despesa({ nome: 'Amazon', categoria: 'Compras', conta: 'Nubank Eduardo', data: '2026-12-20', valor: 100, parteE: 50, parteG: 50, fatura: '2027-01' });
  edu.fazer([S.opInserir('lancamentos', a, 'g1'), S.opInserir('lancamentos', cartao, 'g1')]);
  edu.enviar();
  geo.ler();
  const lin = linhaDoCodigo(amb, 'lançamentos', a.codigo);

  // Valor mudou à mão: partes na mesma proporção, carimbo do Eduardo.
  amb.definirAgora('2026-12-04T11:00:00');
  amb.editar('lançamentos', lin, col(amb, 'lançamentos', 'valor'), [[500]]);
  geo.ler();
  let l = geo.linha('lancamentos', a.codigo);
  assert.equal(l.valor, 500);
  assert.equal(l.parteE, 300);
  assert.equal(l.parteG, 200);
  assert.equal(l.alteradoPor, 'Eduardo');
  assert.equal(l.alteradoEm, '2026-12-04T11:00:00');

  // "De quem" mudou à mão: partes pela regra de quem é.
  amb.editar('lançamentos', lin, col(amb, 'lançamentos', 'de quem'), [['Eduardo']]);
  geo.ler();
  l = geo.linha('lancamentos', a.codigo);
  assert.deepEqual([l.parteE, l.parteG], [500, 0]);

  // Data mudou no cartão: a fatura é refeita.
  const linC = linhaDoCodigo(amb, 'lançamentos', cartao.codigo);
  amb.editar('lançamentos', linC, col(amb, 'lançamentos', 'data'), [[R.ehData('2026-12-29') && amb.contexto.dataLocal('2026-12-29')]]);
  geo.ler();
  assert.equal(geo.linha('lancamentos', cartao.codigo).fatura, '2027-02');

  // Mudança sem o aviso do Google (localizar e substituir, por exemplo) também entra.
  amb.editar('lançamentos', lin, col(amb, 'lançamentos', 'nome'), [['Carrefour Express']], false);
  geo.ler();
  assert.equal(geo.linha('lancamentos', a.codigo).nome, 'Carrefour Express');

  // Linha apagada à mão some dos celulares.
  amb.aba('lançamentos').deleteRow(linC);
  geo.ler();
  assert.equal(geo.linha('lancamentos', cartao.codigo), undefined);
  assert.ok(geo.linha('lancamentos', a.codigo));

  // Quem mudou a linha no celular depois da correção à mão é avisado.
  const vGeo = Object.assign({}, edu.linha('lancamentos', a.codigo), { obs: 'mudança antiga' });
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', a.codigo, vGeo, 'g9')]);
  const r = edu.enviar();
  assert.equal(r.conflitosRecebidos[0].motivo, 'mudou');
});

test('linha colada sem código, sem partes e sem fatura ganha tudo na próxima leitura', () => {
  const { amb, edu } = montar();
  const sh = amb.aba('lançamentos');
  const cab = sh.cabecalho();
  const nova = cab.map(() => '');
  const por = (nome, v) => { nova[cab.indexOf(nome)] = v; };
  por('data', amb.contexto.dataLocal('2026-12-03'));
  por('tipo', 'despesa');
  por('nome', 'Padaria');
  por('categoria', 'Alimentação');
  por('valor', 30);
  por('conta ou cartão', 'Nubank Eduardo');
  por('de quem', 'Casal');
  por('parcela', "'2/3");
  sh.getRange(2, 1, 1, cab.length).setValues([nova]);
  edu.ler();
  const l = edu.vista().lancamentos[0];
  assert.match(l.codigo, /^L[2-9A-HJ-NP-Z]{8}$/);
  assert.deepEqual([l.parteE, l.parteG], [15, 15]);
  assert.equal(l.fatura, '2027-01');
  assert.equal(l.situacao, 'efetivado');
  assert.equal(l.parcela, '2/3');
  assert.equal(l.criadoPor, 'Eduardo');
  // Copiar e colar uma linha: a cópia ganha código novo.
  amb.editar('lançamentos', 3, 1, [sh.linha(2)]);
  edu.ler();
  const cods = edu.vista().lancamentos.map(x => x.codigo);
  assert.equal(new Set(cods).size, 2);
});

test('caso 8: linha com problema fica fora das contas até ser corrigida', () => {
  const { amb, edu } = montar();
  const a = despesa({ valor: 400, parteE: 200, parteG: 200 });
  const b = despesa({ nome: 'Uber', categoria: 'Transporte', valor: 40, parteE: 20, parteG: 20 });
  edu.fazer([S.opInserir('lancamentos', a, 'g1'), S.opInserir('lancamentos', b, 'g1')]);
  edu.enviar();
  // Parte digitada errada à mão: a soma não bate.
  amb.editar('lançamentos', linhaDoCodigo(amb, 'lançamentos', a.codigo), col(amb, 'lançamentos', 'parte Eduardo'), [[150]]);
  edu.ler();
  let c = edu.ctx('2026-12-04');
  assert.equal(c.problemas.length, 1);
  assert.match(c.problemas[0].motivos[0], /soma das partes/);
  assert.equal(c.linhas.length, 1);
  assert.equal(R.divida(c).total, 2000);
  // Corrigida, volta para as contas.
  amb.editar('lançamentos', linhaDoCodigo(amb, 'lançamentos', a.codigo), col(amb, 'lançamentos', 'parte Eduardo'), [[200]]);
  edu.ler();
  c = edu.ctx('2026-12-04');
  assert.equal(c.problemas.length, 0);
  assert.equal(R.divida(c).total, 22000);
  // O script também lista o problema no menu da planilha.
  amb.editar('lançamentos', linhaDoCodigo(amb, 'lançamentos', b.codigo), col(amb, 'lançamentos', 'categoria'), [['Mercadinho']]);
  amb.contexto.verProblemas();
  assert.match(amb.ui.alertas.at(-1)[1], /categoria "Mercadinho" que não existe/);
});

test('renomear categoria pelo app ou na planilha troca o nome em todas as linhas', () => {
  const { amb, edu, geo } = montar();
  const a = despesa({ categoria: 'Lazer', nome: 'Cinema' });
  edu.fazer([S.opInserir('lancamentos', a, 'g1')]);
  edu.enviar();
  edu.fazer([S.opRenomear(edu.estado, 'categorias', 'Lazer', 'Passeios', 'g2')]);
  // Antes de enviar, a tela já mostra o nome novo.
  assert.equal(edu.linha('lancamentos', a.codigo).categoria, 'Passeios');
  edu.enviar();
  geo.ler();
  assert.equal(geo.linha('lancamentos', a.codigo).categoria, 'Passeios');
  assert.ok(geo.linha('categorias', 'Passeios'));
  // Na planilha, uma célula.
  const lin = amb.aba('categorias').dados.findIndex(r => r[0] === 'Passeios') + 1;
  amb.editar('categorias', lin, 1, [['Lazer e passeios']]);
  geo.ler();
  assert.equal(geo.linha('lancamentos', a.codigo).categoria, 'Lazer e passeios');
});

test('recorrência no cartão: o script cria na data e não recria o que foi apagado', () => {
  const { amb, edu, geo } = montar();
  const rec = {
    codigo: R.novoCodigo('R'), nome: 'Netflix', tipo: 'despesa', categoria: 'Assinaturas', conta: 'Nubank Eduardo',
    deQuem: 'Casal', pctE: 50, frequencia: 'mensal', inicio: '2026-12-02', fim: '', valor: 44.9, valorE: 'fixo', anterior: '', lancadaAte: '', obs: ''
  };
  edu.fazer([S.opInserir('recorrencias', rec, 'g1')]);
  edu.enviar();
  // Próxima leitura do dia roda a rotina, que cria a ocorrência de 02/12.
  geo.ler();
  let ls = geo.vista().lancamentos.filter(l => l.recorrencia === rec.codigo);
  assert.equal(ls.length, 1);
  assert.equal(ls[0].data, '2026-12-02');
  assert.equal(ls[0].fatura, '2027-01');
  assert.equal(ls[0].criadoPor, 'automático');
  assert.equal(geo.linha('recorrencias', rec.codigo).lancadaAte, '2026-12-02');
  // Apagaram de propósito: no dia seguinte, não volta.
  amb.aba('lançamentos').deleteRow(linhaDoCodigo(amb, 'lançamentos', ls[0].codigo));
  amb.definirAgora('2026-12-05T08:00:00');
  geo.ler();
  assert.equal(geo.vista().lancamentos.filter(l => l.recorrencia === rec.codigo).length, 0);
  // Em 02/01 a rotina diária cria a de janeiro.
  amb.definirAgora('2027-01-02T04:30:00');
  amb.contexto.rotinaDiaria();
  geo.ler();
  ls = geo.vista().lancamentos.filter(l => l.recorrencia === rec.codigo);
  assert.deepEqual(ls.map(l => l.data), ['2027-01-02']);
  assert.equal(geo.linha('recorrencias', rec.codigo).lancadaAte, '2027-01-02');
});

test('sem internet: mudanças seguidas ficam juntas e vão de uma vez', () => {
  const { amb, edu } = montar();
  const a = despesa();
  edu.fazer([S.opInserir('lancamentos', a, 'g1')]);
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', a.codigo, Object.assign({}, a, { valor: 410, parteE: 205, parteG: 205 }), 'g2')]);
  assert.equal(edu.estado.pendentes.length, 1);
  assert.equal(edu.linha('lancamentos', a.codigo).valor, 410);
  const b = despesa({ nome: 'Errado' });
  edu.fazer([S.opInserir('lancamentos', b, 'g3')]);
  edu.fazer([S.opApagar(edu.estado, 'lancamentos', b.codigo, 'g4')]);
  assert.equal(edu.estado.pendentes.length, 1);
  edu.enviar();
  assert.equal(amb.aba('lançamentos').getLastRow(), 2);
  assert.equal(edu.linha('lancamentos', a.codigo).valor, 410);
  // Mudança feita enquanto a anterior estava a caminho não vira conflito.
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', a.codigo, Object.assign({}, edu.linha('lancamentos', a.codigo), { valor: 420, parteE: 210, parteG: 210 }), 'g5')]);
  const lote = S.loteParaEnviar(edu.estado);
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', a.codigo, Object.assign({}, edu.linha('lancamentos', a.codigo), { valor: 430, parteE: 215, parteG: 215 }), 'g6')]);
  const r = amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops: lote, grupos: S.somasConhecidas(edu.estado) });
  S.concluirEnvio(edu.estado, r);
  const r2 = edu.enviar();
  assert.deepEqual(r2.conflitos, []);
  assert.equal(edu.linha('lancamentos', a.codigo).valor, 430);
});

test('apagar dados de teste limpa a planilha e os celulares', () => {
  const { amb, edu, geo } = montar();
  edu.fazer([S.opInserir('lancamentos', despesa(), 'g1'), S.opInserir('orcamentos', orcamento(), 'g1'), S.opInserir('planejados', planejado(), 'g1')]);
  edu.enviar();
  geo.ler();
  assert.equal(geo.vista().lancamentos.length, 1);
  assert.equal(geo.vista().orcamentos.length, 1);
  assert.equal(geo.vista().planejados.length, 1);
  amb.contexto.apagarDadosDeTeste();
  geo.ler();
  const v = geo.vista();
  assert.equal(v.lancamentos.length, 0);
  assert.equal(v.orcamentos.length, 0);
  assert.equal(v.planejados.length, 0);
  assert.equal(v.contas.length, 0);
  assert.equal(v.categorias.length, 9);
  assert.equal(v.config.ponto, '');
});

test('linha com problema fica vermelha na planilha, e a cor sai quando corrigem', () => {
  const { amb, edu } = montar();
  const aba = amb.aba('lançamentos');
  const VERMELHO = '#fbe3e1';
  const corDaLinha = codigo => {
    const r = linhaDoCodigo(amb, 'lançamentos', codigo);
    return aba.getRange(r, 1, 1, aba.getLastColumn()).getBackgrounds()[0];
  };
  // Planilha da versão anterior: regra de cor antiga e nenhuma marca de linhas vermelhas.
  // A regra, que a planilha em português não aceitou, sai sozinha na primeira gravação.
  delete amb.props.LINHAS_VERMELHAS;
  const antiga = amb.contexto.SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND(COUNTIF(INDIRECT("\'categorias\'!A:A"),$E2)=0)').setBackground('#FBE3E1').build();
  aba.setConditionalFormatRules([antiga]);

  const boa = despesa({ nome: 'Padaria' }), outra = despesa({ nome: 'Feira', valor: 80, parteE: 40, parteG: 40 });
  edu.fazer([S.opInserir('lancamentos', boa, 'g1'), S.opInserir('lancamentos', outra, 'g1')]);
  edu.enviar();
  assert.equal(aba.regras.length, 0, 'a regra antiga saiu');
  assert.ok(corDaLinha(boa.codigo).every(c => c === '#ffffff'));
  // Sem nada para mudar, o script não reescreve cor nenhuma (planilha grande fica rápida).
  aba.pinturas = 0;
  amb.contexto.destacarProblemas(amb.planilha);
  assert.equal(aba.pinturas, 0);

  // Cor feita à mão em outra linha fica onde está.
  const rOutra = linhaDoCodigo(amb, 'lançamentos', outra.codigo);
  aba.getRange(rOutra, 4).setBackground('#FFF2CC');

  // Parte do Eduardo errada, digitada na planilha: a linha toda fica vermelha.
  amb.editar('lançamentos', linhaDoCodigo(amb, 'lançamentos', boa.codigo), col(amb, 'lançamentos', 'parte Eduardo'), [[320]]);
  assert.ok(corDaLinha(boa.codigo).every(c => c === VERMELHO), 'partes erradas pintam a linha');

  // Categoria apagada também, caso que a regra antiga deixava passar.
  amb.editar('lançamentos', rOutra, col(amb, 'lançamentos', 'categoria'), [['']]);
  assert.equal(corDaLinha(outra.codigo)[0], VERMELHO, 'categoria vazia pinta a linha');
  amb.editar('lançamentos', rOutra, col(amb, 'lançamentos', 'categoria'), [['Alimentação']]);
  const depois = corDaLinha(outra.codigo);
  assert.equal(depois[0], '#ffffff', 'corrigida na planilha, a cor sai');
  assert.equal(depois[3], '#fff2cc', 'a cor feita à mão continua');

  // Corrigida pelo app: a cor sai na gravação.
  edu.ler();
  const atual = edu.linha('lancamentos', boa.codigo);
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', boa.codigo, Object.assign({}, atual, { parteE: 200, parteG: 200 }), 'g2')]);
  const r = edu.enviar();
  assert.deepEqual(r.conflitos, []);
  assert.ok(corDaLinha(boa.codigo).every(c => c === '#ffffff'), 'corrigida pelo app, a cor sai');

  // Conta com nome errado em outra aba também pinta.
  const contas = amb.aba('contas');
  amb.editar('contas', 2, col(amb, 'contas', 'tipo'), [['poupança']]);
  assert.equal(contas.getRange(2, 1).getBackgrounds()[0][0], VERMELHO, 'problema em contas também pinta');

  // Apagar os dados de teste não deixa linha vazia pintada.
  amb.editar('lançamentos', linhaDoCodigo(amb, 'lançamentos', boa.codigo), col(amb, 'lançamentos', 'parte Eduardo'), [[320]]);
  amb.contexto.apagarDadosDeTeste();
  assert.ok(aba.getRange(2, 1, 5, 1).getBackgrounds().every(r => r[0] !== VERMELHO), 'nenhuma linha vazia fica vermelha');
  assert.ok(contas.getRange(2, 1, 3, 1).getBackgrounds().every(r => r[0] !== VERMELHO));
});

test('nada mudou: o script responde sem abrir a planilha, e qualquer mudança troca a versão', () => {
  const { amb, edu, geo } = montar();
  const Aba = amb.aba('lançamentos').constructor;
  const ler = (cel, versaoDados) => amb.pedir({ chave: CHAVE, quem: cel.quem, acao: 'ler', grupos: S.somasConhecidas(cel.estado), versaoDados });
  let r = ler(edu, '');
  const v1 = r.versaoDados;
  assert.ok(v1, 'a leitura completa devolve a versão');
  Aba.leituras = 0;
  r = ler(edu, v1);
  assert.equal(r.semMudanca, true);
  assert.equal(Aba.leituras, 0, 'o caminho rápido não lê aba nenhuma');

  // A Geovana salva: a versão muda e o Eduardo recebe a linha nova.
  const feira = despesa({ nome: 'Feira', conta: 'Nubank Geovana', valor: 80, parteE: 40, parteG: 40 });
  geo.fazer([S.opInserir('lancamentos', feira, 'g1')]);
  const rg = geo.enviar();
  assert.ok(rg.versaoDados && rg.versaoDados !== v1);
  r = ler(edu, v1);
  assert.ok(!r.semMudanca);
  S.aplicarDiferenca(edu.estado, r.abas);
  assert.ok(edu.linha('lancamentos', feira.codigo), 'a linha da Geovana chegou');
  const v2 = r.versaoDados;
  assert.equal(ler(edu, v2).semMudanca, true);

  // Edição à mão na planilha troca a versão.
  amb.editar('lançamentos', linhaDoCodigo(amb, 'lançamentos', feira.codigo), col(amb, 'lançamentos', 'valor'), [[90]]);
  r = ler(edu, v2);
  assert.ok(!r.semMudanca, 'edição à mão aparece');
  const v3 = r.versaoDados;
  // Configuração mudada à mão também.
  amb.editar('configurações', 2, 2, [[60]]);
  r = ler(edu, v3);
  assert.ok(!r.semMudanca, 'configuração mudada à mão aparece');
  const v4 = r.versaoDados;
  // Linha apagada à mão chega pelo gatilho de mudança; mudança só de cor, não.
  amb.contexto.aoMudar({ changeType: 'FORMAT' });
  assert.equal(ler(edu, v4).semMudanca, true);
  amb.contexto.aoMudar({ changeType: 'REMOVE_ROW' });
  r = ler(edu, v4);
  assert.ok(!r.semMudanca, 'linha apagada à mão aparece');

  // Dia novo: a rotina do dia precisa rodar, então não tem caminho rápido.
  const v5 = r.versaoDados;
  amb.definirAgora('2026-12-05T07:00:00');
  r = ler(edu, v5);
  assert.ok(!r.semMudanca, 'no dia seguinte, a primeira leitura é completa');
  assert.equal(ler(edu, r.versaoDados).semMudanca, true);
});

test('recorrência na conta marcada "entra sozinha" vira linha na data, sem confirmação', () => {
  const { amb, edu } = montar();
  const vr = { nome: 'VR Eduardo', tipo: 'VR', dono: 'Eduardo', saldoInicial: 150, dataSaldo: '2026-12-01', ativa: 'sim' };
  const base = { tipo: 'receita', categoria: 'VR', conta: 'VR Eduardo', deQuem: 'Eduardo', pctE: 100, frequencia: 'mensal', fim: '', anterior: '', lancadaAte: '', obs: '' };
  const auto = Object.assign({ codigo: R.novoCodigo('R'), nome: 'Crédito VR', inicio: '2026-12-04', valor: 600, valorE: 'fixo', automatica: 'sim' }, base);
  const estimada = Object.assign({ codigo: R.novoCodigo('R'), nome: 'Bônus', inicio: '2026-12-04', valor: 100, valorE: 'estimado', automatica: 'sim' }, base, { conta: 'Inter Eduardo', categoria: 'Salário' });
  edu.fazer([S.opInserir('contas', vr, 'g1'), S.opInserir('recorrencias', auto, 'g1'), S.opInserir('recorrencias', estimada, 'g1')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  // A gravação de recorrência pede a rotina de novo; a próxima leitura cria a linha.
  edu.ler();
  const linhas = edu.vista().lancamentos.filter(l => l.recorrencia === auto.codigo);
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].situacao, 'efetivado');
  assert.equal(linhas[0].criadoPor, 'automático');
  assert.equal(linhas[0].fatura, '');
  assert.equal(edu.linha('recorrencias', auto.codigo).lancadaAte, '2026-12-04');
  // Valor estimado precisa de alguém conferir: não entra sozinho.
  assert.equal(edu.vista().lancamentos.filter(l => l.recorrencia === estimada.codigo).length, 0);
  // E não aparece em "falta pagar e receber".
  const c = edu.ctx('2026-12-04');
  assert.ok(!R.faltaPagarReceber(c, '2026-12').some(it => it.recorrencia === auto.codigo));
  assert.ok(R.faltaPagarReceber(c, '2026-12').some(it => it.recorrencia === estimada.codigo));
});

test('coluna nova: planilha antiga funciona sem ela e ganha a coluna sozinha', () => {
  const { amb, edu } = montar();
  const rec = amb.aba('recorrências');
  const colAuto = rec.cabecalho().indexOf('entra sozinha') + 1;
  // Simula a planilha de antes desta versão: sem a coluna.
  rec.definir(1, colAuto, '');
  const r1 = { codigo: R.novoCodigo('R'), nome: 'Aluguel', tipo: 'despesa', categoria: 'Moradia', conta: 'Inter Eduardo', deQuem: 'Casal', pctE: 50, frequencia: 'mensal', inicio: '2026-12-10', fim: '', valor: 2500, valorE: 'fixo', anterior: '', lancadaAte: '', obs: '' };
  edu.fazer([S.opInserir('recorrencias', r1, 'g1')]);
  const r = edu.enviar();
  assert.ok(r.ok, r.mensagem);
  assert.ok(rec.cabecalho().includes('entra sozinha'), 'a coluna voltou, no fim');
  // Celular de versão antiga, que não manda o campo, não apaga o "sim".
  amb.editar('recorrências', 2, rec.cabecalho().indexOf('entra sozinha') + 1, [['sim']]);
  edu.ler();
  const antiga = Object.assign({}, edu.linha('recorrencias', r1.codigo), { valor: 2600 });
  delete antiga.automatica;
  const resp = amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'gravar', ops: [{ aba: 'recorrencias', tipo: 'alterar', chave: r1.codigo, dados: antiga, fp: antiga._fp, grupo: 'velho' }], grupos: {} });
  assert.deepEqual(resp.conflitos, []);
  edu.ler();
  assert.equal(edu.linha('recorrencias', r1.codigo).automatica, 'sim');
  assert.equal(edu.linha('recorrencias', r1.codigo).valor, 2600);
});

test('erros ficam anotados na aba registro', () => {
  const { amb } = montar();
  const reg = amb.aba('registro');
  assert.deepEqual(reg.cabecalho(), ['quando', 'onde', 'quem', 'o que aconteceu', 'detalhe']);
  // Erro do celular, mandado pelo app.
  let r = amb.pedir({ chave: CHAVE, quem: 'Geovana', acao: 'registrar', onde: 'tela', mensagem: 'TypeError: x is undefined', detalhe: 'at render' });
  assert.ok(r.ok);
  assert.deepEqual(reg.linha(2).slice(1, 4), ['celular: tela', 'Geovana', 'TypeError: x is undefined']);
  // Falha dentro do script: alguém renomeou o cabeçalho de uma coluna.
  const lanc = amb.aba('lançamentos'), colValor = col(amb, 'lançamentos', 'valor');
  lanc.definir(1, colValor, 'preço');
  r = amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'ler', grupos: {} });
  assert.equal(r.ok, false);
  assert.match(r.mensagem, /sumiu a coluna: valor/);
  assert.deepEqual(reg.linha(3).slice(1, 4), ['app: ler', 'Eduardo', 'Na aba "lançamentos" sumiu a coluna: valor.']);
  lanc.definir(1, colValor, 'valor');
  // Fica só com as mais recentes.
  for (let i = 0; i < 420; i++) amb.contexto.registrar('teste', 'erro ' + i);
  assert.ok(reg.getLastRow() <= 401);
  assert.equal(reg.linha(reg.getLastRow())[3], 'erro 419');
});

test('apagar os dados de teste zera as configurações, mas guarda a mensagem de boas-vindas', () => {
  const { amb, edu } = montar();
  const cfg = amb.aba('configurações');
  const linhaDe = rotulo => cfg.dados.findIndex(r => String(r[0]).toLowerCase() === rotulo.toLowerCase()) + 1;
  // Preparar já cria a linha da mensagem, vazia; aqui ela ganha a frase.
  edu.ler();
  const msg = edu.vista().configuracoes.find(l => R.mesmoRotulo(l.chave, 'mensagem de boas-vindas para a Geovana'));
  edu.fazer([S.opAlterar(edu.estado, 'configuracoes', msg.chave, Object.assign({}, msg, { valor: 'Frase de teste para a Geovana ❤️' }), 'g1')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  amb.editar('configurações', linhaDe('divisão padrão (% do Eduardo)'), 2, [[60]]);
  edu.ler();
  assert.equal(R.configDasLinhas(edu.vista().configuracoes).divisaoPadrao, 60, 'a divisão mudada na planilha vale no app');
  amb.contexto.apagarDadosDeTeste();
  assert.equal(cfg.linha(linhaDe('divisão padrão (% do Eduardo)'))[1], 50, 'a divisão volta ao padrão');
  assert.equal(cfg.linha(linhaDe('mensagem de boas-vindas para a Geovana'))[1], 'Frase de teste para a Geovana ❤️', 'a mensagem fica');
  // Preparar de novo não duplica linha de configuração.
  const antes = cfg.getLastRow();
  amb.contexto.preparar();
  assert.equal(cfg.getLastRow(), antes);
});

/* ------------------------------------------- segunda etapa, parte 1 */

test('planilha antiga, sem a aba de orçamentos: o script cria a aba na primeira conversa e não mexe nas outras', () => {
  const { amb, edu } = montar();
  edu.fazer([S.opInserir('lancamentos', despesa(), 'g1')]);
  edu.enviar();
  // Como era a planilha antes do script novo: sem a aba.
  amb.planilha.deleteSheet(amb.aba('orçamentos'));
  const antes = {};
  amb.planilha.getSheets().forEach(a => { antes[a.getName()] = JSON.stringify(a.dados); });
  const r = amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'ler', grupos: {} });
  assert.ok(r.ok, r.mensagem);
  assert.deepEqual(amb.planilha.getSheets().map(a => a.getName()), ['lançamentos', 'recorrências', 'contas', 'cartões', 'categorias', 'orçamentos', 'planejados', 'planos', 'configurações', 'registro']);
  assert.equal(amb.aba('orçamentos').cabecalho()[3], 'limite mensal');
  amb.planilha.getSheets().forEach(a => {
    if (a.getName() !== 'orçamentos' && a.getName() !== 'registro') assert.equal(JSON.stringify(a.dados), antes[a.getName()], 'a aba ' + a.getName() + ' não muda');
  });
  // A lista de categorias da aba nova só tem as de despesa.
  const lista = amb.aba('orçamentos').validacoes.find(v => v.c === col(amb, 'orçamentos', 'categoria'));
  assert.ok(lista && lista.v.lista.includes('Alimentação') && !lista.v.lista.includes('Salário'));
  assert.ok(r.abas.orcamentos, 'a resposta já traz a aba nova');
});

test('a edição à mão também cria a aba que falta, sem erro', () => {
  const { amb } = montar();
  amb.planilha.deleteSheet(amb.aba('orçamentos'));
  amb.editar('categorias', 3, 1, [['Alimentação']]);
  assert.ok(amb.aba('orçamentos'));
  const reg = amb.aba('registro');
  assert.equal(reg ? reg.getLastRow() : 0, reg ? 1 : 0, 'nada no registro de erros');
});

test('orçamento gravado pelo app ganha carimbo e chega no outro celular', () => {
  const { amb, edu, geo } = montar();
  const o = orcamento({ categoria: 'Lazer', dono: 'Eduardo', limite: 300 });
  edu.fazer([S.opInserir('orcamentos', o, 'g1')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  const linha = amb.aba('orçamentos').linha(linhaDoCodigo(amb, 'orçamentos', o.codigo));
  assert.equal(linha[col(amb, 'orçamentos', 'criado por') - 1], 'Eduardo');
  assert.equal(linha[col(amb, 'orçamentos', 'limite mensal') - 1], 300);
  geo.ler();
  const v = geo.linha('orcamentos', o.codigo);
  assert.deepEqual([v.categoria, v.dono, v.limite, v.desde, v.ate], ['Lazer', 'Eduardo', 300, '2026-12', '']);
  // Mudar o limite a partir de fevereiro: fecha a linha antiga e abre outra, numa gravação só.
  const nova = orcamento({ categoria: 'Lazer', dono: 'Eduardo', limite: 450, desde: '2027-02' });
  geo.fazer([
    S.opAlterar(geo.estado, 'orcamentos', o.codigo, Object.assign({}, v, { ate: '2027-01' }), 'g2'),
    S.opInserir('orcamentos', nova, 'g2')
  ]);
  assert.deepEqual(geo.enviar().conflitos, []);
  edu.ler();
  const c = edu.ctx('2026-12-10');
  assert.equal(c.problemas.length, 0);
  assert.equal(R.orcamentoNoMes(c, 'Lazer', 'Eduardo', '2027-01').limite, 300);
  assert.equal(R.orcamentoNoMes(c, 'Lazer', 'Eduardo', '2027-02').limite, 450);
});

test('renomear uma categoria troca o nome também nos orçamentos, pelo app e à mão', () => {
  const { amb, edu, geo } = montar();
  const o = orcamento();
  edu.fazer([S.opInserir('orcamentos', o, 'g1')]);
  edu.enviar();
  edu.fazer([S.opRenomear(edu.estado, 'categorias', 'Alimentação', 'Comida', 'g2')]);
  // Enquanto não salva, o celular já mostra o nome novo no orçamento.
  assert.equal(edu.linha('orcamentos', o.codigo).categoria, 'Comida');
  assert.deepEqual(edu.enviar().conflitos, []);
  const celula = () => amb.aba('orçamentos').linha(linhaDoCodigo(amb, 'orçamentos', o.codigo))[col(amb, 'orçamentos', 'categoria') - 1];
  assert.equal(celula(), 'Comida');
  const linhaCat = amb.aba('categorias').dados.findIndex(r => r[0] === 'Comida') + 1;
  amb.editar('categorias', linhaCat, 1, [['Mercado']]);
  assert.equal(celula(), 'Mercado');
  geo.ler();
  assert.equal(geo.ctx('2026-12-10').problemas.length, 0);
});

test('orçamento colado à mão ganha código e carimbo; linha com problema fica vermelha', () => {
  const { amb, edu } = montar();
  const aba = amb.aba('orçamentos');
  amb.editar('orçamentos', 2, 2, [['Transporte', 'Casal', 400, amb.contexto.dataLocal('2026-12-01'), '']]);
  amb.editar('orçamentos', 3, 2, [['Viagem', 'Casal', 400, amb.contexto.dataLocal('2026-12-01'), '']]);
  assert.match(String(aba.linha(2)[0]), /^O[2-9A-Z]{8}$/);
  assert.equal(aba.linha(2)[col(amb, 'orçamentos', 'alterado por') - 1], 'Eduardo');
  edu.ler();
  const c = edu.ctx('2026-12-10');
  assert.deepEqual(c.problemas.map(p => [p.aba, p.linha, p.motivos[0]]), [['orcamentos', 3, 'categoria "Viagem" que não existe']]);
  assert.equal(aba.getRange(3, 1).getBackgrounds()[0][0], '#fbe3e1');
  assert.equal(aba.getRange(2, 1).getBackgrounds()[0][0], '#ffffff');
  assert.equal(R.orcamentoNoMes(c, 'Transporte', 'Casal', '2026-12').limite, 400);
});

test('celular com a tela antiga continua lendo e gravando com o script novo', () => {
  const { amb, edu } = montar();
  edu.fazer([S.opInserir('orcamentos', orcamento(), 'g1')]);
  edu.enviar();
  // A tela antiga não conhece a aba de orçamentos: não manda as somas dela.
  const somasAntigas = S.somasConhecidas(edu.estado);
  delete somasAntigas.orcamentos;
  let r = amb.pedir({ chave: CHAVE, quem: 'Geovana', acao: 'ler', grupos: {} });
  assert.ok(r.ok);
  r = amb.pedir({ chave: CHAVE, quem: 'Geovana', acao: 'gravar', grupos: somasAntigas, ops: [S.opInserir('lancamentos', despesa({ nome: 'Padaria', valor: 20, parteE: 10, parteG: 10 }), 'g2')] });
  assert.ok(r.ok);
  assert.deepEqual(r.aplicados, ['g2']);
  // A resposta traz a aba nova, que a tela antiga só ignora.
  assert.ok(r.abas.orcamentos.linhas.length === 1);
});

test('cópia antiga guardada no celular, sem a aba de orçamentos, continua funcionando', () => {
  const { edu } = montar();
  const antigo = JSON.parse(JSON.stringify(edu.estado));
  delete antigo.servidor.orcamentos;
  delete antigo.abasDoScript;
  const e = S.completarEstado(antigo);
  assert.deepEqual(e.servidor.orcamentos, {});
  assert.equal(Object.keys(e.servidor.contas).length, 2);
  assert.doesNotThrow(() => S.somasConhecidas(e));
  assert.equal(S.vista(e).orcamentos.length, 0);
  // Até a primeira resposta completa do script, o app não sabe se ele já tem a aba.
  assert.equal(S.scriptConhece(e, 'orcamentos'), false);
  S.aplicarDiferenca(e, { lancamentos: { trocados: [], linhas: [] }, orcamentos: { trocados: [], linhas: [] } });
  assert.equal(S.scriptConhece(e, 'orcamentos'), true);
  // Resposta de um script antigo, sem a aba: o app não deixa mexer em orçamento.
  S.aplicarDiferenca(e, { lancamentos: { trocados: [], linhas: [] } });
  assert.equal(S.scriptConhece(e, 'orcamentos'), false);
});

/* ------------------------------------------- segunda etapa, parte 2 */

test('planilha da parte 1, sem a aba de planejados: o script cria a aba e não mexe nas outras', () => {
  const { amb, edu } = montar();
  edu.fazer([S.opInserir('orcamentos', orcamento(), 'g1')]);
  edu.enviar();
  amb.planilha.deleteSheet(amb.aba('planejados'));
  const antes = {};
  amb.planilha.getSheets().forEach(a => { antes[a.getName()] = JSON.stringify(a.dados); });
  const r = amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'ler', grupos: {} });
  assert.ok(r.ok, r.mensagem);
  assert.deepEqual(amb.planilha.getSheets().map(a => a.getName()), ['lançamentos', 'recorrências', 'contas', 'cartões', 'categorias', 'orçamentos', 'planejados', 'planos', 'configurações', 'registro']);
  assert.deepEqual(amb.aba('planejados').cabecalho().slice(0, 12), ['código', 'nome', 'categoria', 'valor estimado', 'data', 'conta ou cartão', 'parcelas', 'de quem', '% Eduardo', 'observação', 'ligado', 'lançamento']);
  amb.planilha.getSheets().forEach(a => {
    if (a.getName() !== 'planejados' && a.getName() !== 'registro') assert.equal(JSON.stringify(a.dados), antes[a.getName()], 'a aba ' + a.getName() + ' não muda');
  });
  const lista = amb.aba('planejados').validacoes.find(v => v.c === col(amb, 'planejados', 'conta ou cartão'));
  assert.ok(lista && lista.v.lista.includes('Nubank Eduardo') && lista.v.lista.includes('Inter Eduardo'));
  assert.ok(r.abas.planejados);
});

test('planejado gravado pelo app chega no outro celular, e a confirmação grava o lançamento e o código juntos', () => {
  const { amb, edu, geo } = montar();
  const p = planejado({ ligado: 'sim' });
  edu.fazer([S.opInserir('planejados', p, 'g1')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  geo.ler();
  let c = geo.ctx('2026-12-10');
  assert.equal(c.planejados.length, 1);
  assert.equal(R.resumoDoMes(c, '2026-12', 'casal').gastos.previsto, 75000);
  // A Geovana confirma a compra: as parcelas entram e o planejado guarda o código da compra.
  const compra = R.novoCodigo('C');
  const linhas = R.gerarParcelas({ data: '2026-12-20', valor: 4200, n: 6, cartao: { fechamento: 28, vencimento: 5 }, fracE: 0.5, pagador: 'Eduardo' })
    .map(q => despesa({ data: q.data, nome: 'Sofá', categoria: 'Compras', valor: q.valor, conta: 'Nubank Eduardo', fatura: q.fatura, parteE: q.parteE, parteG: q.parteG, parcela: q.parcela, compra }));
  geo.fazer(linhas.map(l => S.opInserir('lancamentos', l, 'g2')).concat([
    S.opAlterar(geo.estado, 'planejados', p.codigo, Object.assign({}, geo.linha('planejados', p.codigo), { lancamento: compra }), 'g2')
  ]));
  assert.deepEqual(geo.enviar().conflitos, []);
  edu.ler();
  c = edu.ctx('2026-12-10');
  assert.equal(c.planejados[0]._lancado, true);
  assert.equal(R.resumoDoMes(c, '2026-12', 'casal').gastos.total, 70000);
  assert.equal(R.faltaPagarReceber(c, '2026-12').length, 0);
  const linhaPlan = amb.aba('planejados').linha(linhaDoCodigo(amb, 'planejados', p.codigo));
  assert.equal(linhaPlan[col(amb, 'planejados', 'lançamento') - 1], compra);
  assert.equal(linhaPlan[col(amb, 'planejados', 'alterado por') - 1], 'Geovana');
});

test('renomear conta e categoria troca o nome também nos planejados', () => {
  const { amb, edu } = montar();
  const p = planejado();
  edu.fazer([S.opInserir('planejados', p, 'g1')]);
  edu.enviar();
  edu.fazer([S.opRenomear(edu.estado, 'cartoes', 'Nubank Eduardo', 'Roxinho', 'g2'), S.opRenomear(edu.estado, 'categorias', 'Compras', 'Casa', 'g3')]);
  assert.deepEqual([edu.linha('planejados', p.codigo).conta, edu.linha('planejados', p.codigo).categoria], ['Roxinho', 'Casa']);
  assert.deepEqual(edu.enviar().conflitos, []);
  const linha = amb.aba('planejados').linha(linhaDoCodigo(amb, 'planejados', p.codigo));
  assert.deepEqual([linha[col(amb, 'planejados', 'conta ou cartão') - 1], linha[col(amb, 'planejados', 'categoria') - 1]], ['Roxinho', 'Casa']);
  edu.ler();
  assert.equal(edu.ctx('2026-12-10').problemas.length, 0);
});

test('planejado colado à mão ganha código e nasce desligado; linha com problema fica vermelha', () => {
  const { amb, edu } = montar();
  const aba = amb.aba('planejados');
  amb.editar('planejados', 2, 2, [['Viagem de julho', 'Lazer', 16000, amb.contexto.dataLocal('2027-07-10'), 'Inter Eduardo', 1, 'Casal']]);
  amb.editar('planejados', 3, 2, [['Bicicleta', 'Lazer', 1200, amb.contexto.dataLocal('2027-02-10'), 'Itaú', 1, 'Eduardo']]);
  assert.match(String(aba.linha(2)[0]), /^P[2-9A-Z]{8}$/);
  assert.equal(aba.linha(2)[col(amb, 'planejados', 'ligado') - 1], 'não');
  assert.equal(aba.linha(2)[col(amb, 'planejados', 'alterado por') - 1], 'Eduardo');
  edu.ler();
  const c = edu.ctx('2026-12-10');
  assert.deepEqual(c.problemas.map(p => [p.aba, p.linha, p.motivos[0]]), [['planejados', 3, 'conta ou cartão "Itaú" que não existe']]);
  assert.deepEqual([c.planejados[0].nome, c.planejados[0]._ligado], ['Viagem de julho', false]);
  assert.equal(aba.getRange(3, 1).getBackgrounds()[0][0], '#fbe3e1');
  assert.equal(aba.getRange(2, 1).getBackgrounds()[0][0], '#ffffff');
});

test('planejado gravado sem "ligado" ganha "não" na próxima leitura', () => {
  const { amb, edu } = montar();
  edu.fazer([S.opInserir('planejados', planejado({ ligado: '' }), 'g1')]);
  edu.enviar();
  amb.pedir({ chave: CHAVE, quem: 'Eduardo', acao: 'ler', grupos: {} });
  assert.equal(amb.aba('planejados').linha(2)[col(amb, 'planejados', 'ligado') - 1], 'não');
});

test('celular com a tela da parte 1 continua lendo e gravando com o script novo', () => {
  const { amb, edu } = montar();
  edu.fazer([S.opInserir('planejados', planejado(), 'g1')]);
  edu.enviar();
  // A tela da parte 1 não conhece a aba de planejados: não manda as somas dela.
  const somasAntigas = S.somasConhecidas(edu.estado);
  delete somasAntigas.planejados;
  const r = amb.pedir({ chave: CHAVE, quem: 'Geovana', acao: 'gravar', grupos: somasAntigas, ops: [S.opInserir('orcamentos', orcamento(), 'g2')] });
  assert.ok(r.ok);
  assert.deepEqual(r.aplicados, ['g2']);
  // A resposta traz a aba nova, que a tela da parte 1 só ignora.
  assert.equal(r.abas.planejados.linhas.length, 1);
});

test('cópia da parte 1 guardada no celular, sem a aba de planejados, continua funcionando', () => {
  const { edu } = montar();
  const antigo = JSON.parse(JSON.stringify(edu.estado));
  delete antigo.servidor.planejados;
  antigo.abasDoScript = antigo.abasDoScript.filter(a => a !== 'planejados');
  const e = S.completarEstado(antigo);
  assert.deepEqual(e.servidor.planejados, {});
  assert.doesNotThrow(() => S.somasConhecidas(e));
  assert.equal(S.vista(e).planejados.length, 0);
  assert.equal(S.scriptConhece(e, 'planejados'), false);
  assert.equal(S.scriptConhece(e, 'orcamentos'), true);
  S.aplicarDiferenca(e, { lancamentos: { trocados: [], linhas: [] }, orcamentos: { trocados: [], linhas: [] }, planejados: { trocados: [], linhas: [] } });
  assert.equal(S.scriptConhece(e, 'planejados'), true);
  const c = R.criarContexto(S.vista(e), '2026-12-10');
  assert.deepEqual(c.planejados, []);
});

/* ------------------------------------------------- pacote 3 (22/12/2026) */

// As telas de verdade, com um app de mentira: só o que elas usam para gravar.
const Dados = await import('../js/dados.js');
const Cadastros = await import('../js/telas/cadastros.js');
const Lancar = await import('../js/telas/lancar.js');
const Acoes = await import('../js/acoes.js');

function telas(edu, hoje) {
  // As telas leem a cópia do celular pelo dados.js, então ela passa a ser a do Eduardo.
  const estado = Dados.estadoAtual();
  Object.assign(estado, edu.estado);
  edu.estado = estado;
  const app = {
    rota: '', partes: [], pessoa: 'Eduardo', outra: 'Geovana', hoje, ops: null, form: null,
    get ctx() { return edu.ctx(hoje); },
    grupo: () => R.novoCodigo('G'), salvar(ops) { this.ops = ops; }, voltar() {}, ir() {}, redesenhar() {}, recado() {}, ignorarToques() {}
  };
  return app;
}
function gravarDaTela(app, cel) {
  const ops = app.ops;
  app.ops = null;
  assert.ok(ops && ops.length, 'a tela não gravou nada');
  cel.fazer(ops);
  return cel.enviar();
}
// O dados.js guarda pronta a cópia que as telas leem. No app, gravar refaz; aqui, a
// gravação é do teste, então é ele que pede para refazer (sem banco no Node, só isso).
async function relerCopia() {
  const avisar = console.warn;
  console.warn = () => {};
  try { await Dados.carregar(); } finally { console.warn = avisar; }
}
async function preencherCadastro(app, ehCartao, nome, muda) {
  await relerCopia();
  app.rota = ehCartao ? 'cartao' : 'conta';
  app.partes = [nome];
  app.formCad = null;
  Cadastros.render(app);
  Object.assign(app.formCad, muda);
  Cadastros.acoes['salvar-cadastro'](app, { dataset: { cartao: ehCartao ? '1' : '0' } });
}
async function salvarCadastro(app, cel, ehCartao, nome, muda) {
  await preencherCadastro(app, ehCartao, nome, muda);
  return gravarDaTela(app, cel);
}
globalThis.window = globalThis.window || { scrollTo() {} };

test('trocar o nome da conta e do cartão pela tela grava e leva o nome a todas as linhas', async () => {
  const { edu, geo } = montar();
  const app = telas(edu, '2026-12-04');
  const g = R.novoCodigo('G');
  edu.fazer([S.opInserir('lancamentos', { codigo: 'L1', data: '2026-12-02', tipo: 'despesa', nome: 'Uber', categoria: 'Transporte', valor: 40, conta: 'Nubank Eduardo', deQuem: 'Casal', parteE: 20, parteG: 20, situacao: 'efetivado' }, g)]);
  edu.enviar();
  // Só o nome do cartão.
  let r = await salvarCadastro(app, edu, true, 'Nubank Eduardo', { nome: 'Nubank cartão' });
  assert.deepEqual(r.conflitos, []);
  assert.equal(edu.linha('lancamentos', 'L1').conta, 'Nubank cartão');
  assert.equal(edu.linha('cartoes', 'Nubank Eduardo'), undefined);
  // Nome e limite juntos.
  r = await salvarCadastro(app, edu, true, 'Nubank cartão', { nome: 'Nubank roxo', limite: '15.000,00' });
  assert.deepEqual(r.conflitos, []);
  assert.equal(edu.linha('cartoes', 'Nubank roxo').limite, 15000);
  // A conta que paga a fatura também muda de nome no cartão.
  r = await salvarCadastro(app, edu, false, 'Inter Eduardo', { nome: 'Inter conta' });
  assert.deepEqual(r.conflitos, []);
  assert.equal(edu.linha('cartoes', 'Nubank roxo').contaPaga, 'Inter conta');
  // Só o limite continua gravando, e o outro celular recebe tudo.
  r = await salvarCadastro(app, edu, true, 'Nubank roxo', { limite: '9.000,00' });
  assert.deepEqual(r.conflitos, []);
  geo.ler();
  assert.equal(geo.linha('cartoes', 'Nubank roxo').limite, 9000);
  assert.equal(geo.linha('lancamentos', 'L1').conta, 'Nubank roxo');
  assert.deepEqual(geo.ctx('2026-12-04').problemas, []);
});

test('sem internet: duas mudanças seguidas no mesmo cartão guardam as duas', async () => {
  const { edu } = montar();
  const app = telas(edu, '2026-12-04');
  await preencherCadastro(app, true, 'Nubank Eduardo', { limite: '20.000,00' });
  edu.fazer(app.ops);
  // A segunda abre com o limite novo, que ainda não saiu do celular.
  await preencherCadastro(app, true, 'Nubank Eduardo', { nome: 'Nubank cartão', vencimento: '7' });
  edu.fazer(app.ops);
  assert.deepEqual(edu.enviar().conflitos, []);
  const c = edu.linha('cartoes', 'Nubank cartão');
  assert.deepEqual([c.limite, c.vencimento], [20000, 7]);
});

function regraDe(o) {
  return Object.assign({ codigo: 'RT', nome: 'Academia', tipo: 'despesa', categoria: 'Saúde', conta: 'Nubank Eduardo', deQuem: 'Casal', pctE: 50, frequencia: 'mensal', inicio: '2026-12-02', fim: '',
    valor: 100, valorE: 'fixo', anterior: '', lancadaAte: '2026-12-04', automatica: 'não', obs: '' }, o);
}

function compraAVista(edu, o) {
  const dados = Object.assign({ codigo: 'LV', data: '2026-12-02', tipo: 'despesa', nome: 'Geladeira', categoria: 'Compras', valor: 1000, conta: 'Nubank Eduardo',
    fatura: '2027-01', deQuem: 'Casal', parteE: 600, parteG: 400, situacao: 'efetivado', obs: 'loja da esquina' }, o);
  edu.fazer([S.opInserir('lancamentos', dados, R.novoCodigo('G'))]);
  assert.deepEqual(edu.enviar().conflitos, []);
}

test('compra à vista no cartão vira parcelada: a linha é a primeira parcela e as outras entram junto', () => {
  const { edu, geo } = montar();
  const app = telas(edu, '2026-12-04');
  compraAVista(edu, {});
  Lancar.editar(app, 'LV', 'linha');
  assert.ok(Lancar.render(app).includes('data-acao="parcelas"'), 'a edição mostra as parcelas');
  Lancar.acoes.parcelas(app, { dataset: { delta: '1' } });
  Lancar.acoes.parcelas(app, { dataset: { delta: '1' } });
  assert.match(Lancar.render(app), /vira 3 parcelas/);
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  geo.ler();
  const ls = geo.vista().lancamentos.filter(l => l.nome === 'Geladeira').sort((a, b) => (a.data < b.data ? -1 : 1));
  assert.deepEqual(ls.map(l => [l.data, l.parcela, l.fatura, l.valor, l.parteE, l.parteG]), [
    ['2026-12-02', '1/3', '2027-01', 333.34, 200.01, 133.33], ['2027-01-02', '2/3', '2027-02', 333.33, 200, 133.33], ['2027-02-02', '3/3', '2027-03', 333.33, 200, 133.33]
  ]);
  assert.equal(ls[0].codigo, 'LV');
  assert.ok(ls[0].compra && ls.every(l => l.compra === ls[0].compra && l.obs === 'loja da esquina'));
  assert.deepEqual(geo.ctx('2026-12-04').problemas, []);
});

test('compra que nasceu de um planejado continua ligada a ele quando vira parcelada', () => {
  const { edu } = montar();
  const app = telas(edu, '2026-12-04');
  compraAVista(edu, {});
  edu.fazer([S.opInserir('planejados', { codigo: 'P1', nome: 'Geladeira', categoria: 'Compras', valor: 1100, data: '2026-12-02', conta: 'Nubank Eduardo', parcelas: 1, deQuem: 'Casal', pctE: '', obs: '', ligado: 'sim', lancamento: 'LV' }, R.novoCodigo('G'))]);
  assert.deepEqual(edu.enviar().conflitos, []);
  Lancar.editar(app, 'LV', 'linha');
  Lancar.acoes.parcelas(app, { dataset: { delta: '1' } });
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  const p = edu.ctx('2026-12-04').planejados[0];
  assert.equal(p.lancamento, edu.linha('lancamentos', 'LV').compra);
  assert.ok(p._lancado, 'o planejado não volta a esperar confirmação');
});

test('sem mexer nas parcelas, editar a compra à vista continua gravando uma linha só', () => {
  const { edu } = montar();
  const app = telas(edu, '2026-12-04');
  // Fatura corrigida à mão, diferente da que a data indica: continua a corrigida.
  compraAVista(edu, { fatura: '2027-02' });
  Lancar.editar(app, 'LV', 'linha');
  app.form.nome = 'Geladeira nova';
  Lancar.acoes.salvar(app);
  assert.equal(app.ops.length, 1);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  const l = edu.linha('lancamentos', 'LV');
  assert.deepEqual([l.nome, l.fatura, l.parcela, l.compra], ['Geladeira nova', '2027-02', '', '']);
  // Virando parcelada, as parcelas começam na fatura corrigida.
  Lancar.editar(app, 'LV', 'linha');
  Lancar.acoes.parcelas(app, { dataset: { delta: '1' } });
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  assert.deepEqual(edu.vista().lancamentos.filter(x => x.nome === 'Geladeira nova').map(x => x.fatura).sort(), ['2027-02', '2027-03']);
});

test('parcela, recorrência, conta corrente e estorno não ganham o campo de parcelas na edição', () => {
  const { edu } = montar();
  const app = telas(edu, '2026-12-04');
  edu.fazer([S.opInserir('recorrencias', regraDe({ codigo: 'R1' }), R.novoCodigo('G'))]);
  const casos = { LP: { parcela: '2/5', compra: 'C1' }, LR: { recorrencia: 'R1' }, LC: { conta: 'Inter Eduardo', fatura: '' }, LE: { valor: -50, parteE: -25, parteG: -25 } };
  Object.keys(casos).forEach(codigo => compraAVista(edu, Object.assign({ codigo }, casos[codigo])));
  Object.keys(casos).forEach(codigo => {
    Lancar.editar(app, codigo, 'linha');
    assert.ok(!Lancar.render(app).includes('data-acao="parcelas"'), codigo);
  });
});

test('compra inteira: a primeira fatura do banco é escolhida na tela e continua valendo na próxima edição', () => {
  const { edu } = montar();
  const app = telas(edu, '2026-12-04');
  const g = R.novoCodigo('G');
  edu.fazer(R.gerarParcelas({ data: '2026-12-02', valor: 1200, n: 12, cartao: { fechamento: 28, vencimento: 5 }, fracE: 1, pagador: 'Eduardo' }).map((p, k) =>
    S.opInserir('lancamentos', Object.assign({ codigo: 'W' + k, tipo: 'despesa', nome: 'Colchão', categoria: 'Compras', conta: 'Nubank Eduardo', deQuem: 'Eduardo', situacao: 'efetivado', compra: 'CW' }, p), g)));
  assert.deepEqual(edu.enviar().conflitos, []);
  const faturas = () => edu.vista().lancamentos.filter(l => l.compra === 'CW').sort((a, b) => (a.data < b.data ? -1 : 1)).map(l => l.fatura);
  assert.equal(faturas()[0], '2027-01');
  globalThis.document = globalThis.document || { getElementById: () => null, querySelectorAll: () => [] };
  Lancar.editar(app, 'W0', 'compra');
  assert.equal(app.form.fat1, '');
  Lancar.aoDigitar(app, { dataset: { campo: 'fat1' }, value: '2027-02' }, { type: 'change' });
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  assert.equal(faturas()[0], '2027-02');
  assert.equal(faturas()[11], '2028-01');
  // Editar de novo, só o valor: a fatura escolhida fica.
  const primeira = edu.vista().lancamentos.find(l => l.compra === 'CW' && l.parcela === '1/12').codigo;
  Lancar.editar(app, primeira, 'compra');
  assert.equal(app.form.fat1, '2027-02');
  app.form.valorCent = 240000;
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  assert.equal(faturas()[0], '2027-02');
  // Data mudada para longe: a escolha antiga não serve mais, e vale a da data.
  Lancar.editar(app, edu.vista().lancamentos.find(l => l.compra === 'CW' && l.parcela === '1/12').codigo, 'compra');
  Lancar.aoDigitar(app, { dataset: { campo: 'data' }, value: '2026-06-02' }, { type: 'change' });
  assert.equal(app.form.fat1, '');
});

/* ------------------------------------------------- pacote 4 (23/12/2026) */

// As ações do Lançar põem o foco no valor; aqui não há tela.
Object.assign(globalThis.document = globalThis.document || { getElementById: () => null, querySelectorAll: () => [] }, { querySelector: () => null });

const ROTULO_E = 'quanto o Eduardo guarda (% das receitas)', ROTULO_G = 'quanto a Geovana guarda (% das receitas)';

// Deixa a planilha como a versão anterior do script a deixou: sem as duas
// configurações novas, com a lista antiga de tipos e sem a marca desta versão.
function voltarParaScriptAntigo(amb) {
  const cfg = amb.aba('configurações');
  for (let r = cfg.getLastRow(); r > 1; r--) if ([ROTULO_E, ROTULO_G].includes(cfg.linha(r)[0])) cfg.deleteRow(r);
  amb.aba('contas').validacoes = [];
  delete amb.props.CADASTROS;
}

test('script novo na planilha antiga: a primeira conversa completa as configurações e a lista de tipos, uma vez só', () => {
  const { amb, edu, geo } = montar();
  edu.fazer([S.opInserir('lancamentos', despesa(), 'g1')]);
  edu.enviar();
  voltarParaScriptAntigo(amb);
  edu.ler(); geo.ler();
  voltarParaScriptAntigo(amb);
  assert.equal(edu.linha('configuracoes', ROTULO_E).valor, 20);
  const antes = {};
  amb.planilha.getSheets().forEach(a => { antes[a.getName()] = JSON.stringify(a.dados); });
  const linhas = amb.aba('configurações').getLastRow();
  // Gravar também completa, na mesma vez.
  geo.fazer([S.opInserir('lancamentos', despesa({ codigo: 'LX', nome: 'Feira' }), 'g2')]);
  assert.deepEqual(geo.enviar().conflitos, []);
  assert.equal(amb.aba('configurações').getLastRow(), linhas + 2);
  assert.deepEqual([geo.linha('configuracoes', ROTULO_E).valor, geo.linha('configuracoes', ROTULO_G).valor], [20, 20]);
  const tipo = amb.aba('contas').validacoes.find(v => v.c === col(amb, 'contas', 'tipo'));
  assert.deepEqual(Array.from(tipo.v.lista), ['conta corrente', 'VR', 'Reserva']);
  ['recorrências', 'contas', 'cartões', 'categorias', 'planejados'].forEach(n => assert.equal(JSON.stringify(amb.aba(n).dados), antes[n], 'a aba ' + n + ' não muda'));
  // O outro celular recebe as linhas novas, e nada se repete depois.
  edu.ler();
  assert.equal(edu.linha('configuracoes', ROTULO_G).valor, 20);
  amb.editar('configurações', linhas + 1, 2, [[0]]);
  edu.ler(); geo.ler(); amb.contexto.rotinaDiaria(); edu.ler();
  assert.equal(amb.aba('configurações').getLastRow(), linhas + 2);
  assert.equal(R.configDasLinhas(edu.vista().configuracoes).guardaE, 0, 'o valor mudado à mão fica');
  assert.equal(amb.aba('registro') ? amb.aba('registro').getLastRow() : 1, 1, 'nada no registro de erros');
});

test('conta do tipo Reserva: o app cria, a transferência entra e nada fica vermelho', async () => {
  const { amb, edu, geo } = montar();
  const app = telas(edu, '2026-12-04');
  await relerCopia();
  const nova = async (nome, dono) => {
    app.rota = 'conta'; app.partes = ['nova']; app.formCad = null;
    Cadastros.render(app);
    Object.assign(app.formCad, { nome, dono, tipo: 'Reserva', saldoInicial: '0,00', dataSaldo: '2026-12-01' });
    Cadastros.acoes['salvar-cadastro'](app, { dataset: { cartao: '0' } });
    assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  };
  await nova('Reserva E', 'Eduardo');
  edu.fazer([S.opInserir('lancamentos', { codigo: 'LT', data: '2026-12-04', tipo: 'transferência', nome: 'Guardei', categoria: '', valor: 800, conta: 'Inter Eduardo', destino: 'Reserva E',
    fatura: '', deQuem: '', parteE: '', parteG: '', situacao: 'efetivado', parcela: '', compra: '', recorrencia: '', obs: '' }, 'gt')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  geo.ler();
  const c = geo.ctx('2026-12-04');
  assert.deepEqual(c.problemas, []);
  assert.equal(c.contas['Reserva E'].ehReserva, true);
  assert.equal(R.saldoDaConta(c, 'Inter Eduardo', '2026-12-04'), 420000);
  assert.equal(R.linhaDoTempo(c, null).hoje, 720000);
  assert.equal(R.linhaDoTempo(c, null).meses[0].guarda, 80000);
  assert.equal(amb.aba('contas').cor(amb.aba('contas').getLastRow(), 1), '#ffffff');
});

test('configurações: quanto cada um guarda grava pela tela, com ou sem a linha na planilha', async () => {
  const { amb, edu, geo } = montar();
  const app = telas(edu, '2026-12-04');
  const salvar = async muda => {
    await relerCopia();
    app.rota = 'configuracoes'; app.partes = []; app.formCfg = null;
    Cadastros.render(app);
    Object.assign(app.formCfg, muda);
    Cadastros.acoes['salvar-config'](app);
    return gravarDaTela(app, edu);
  };
  assert.deepEqual((await salvar({ guardaE: '15', guardaG: '7,5' })).conflitos, []);
  geo.ler();
  assert.deepEqual(geo.ctx('2026-12-04').config.guarda, { Eduardo: 15, Geovana: 7.5 });
  // Tela nova com o script antigo, que ainda não pôs as linhas: a tela põe.
  const cfg = amb.aba('configurações');
  for (let r = cfg.getLastRow(); r > 1; r--) if ([ROTULO_E, ROTULO_G].includes(cfg.linha(r)[0])) cfg.deleteRow(r);
  edu.ler();
  assert.deepEqual(edu.ctx('2026-12-04').config.guarda, { Eduardo: 20, Geovana: 20 });
  assert.deepEqual((await salvar({ guardaE: '0' })).conflitos, []);
  geo.ler();
  assert.deepEqual(geo.ctx('2026-12-04').config.guarda, { Eduardo: 0, Geovana: 20 });
});

test('apagar a recorrência com os lançamentos, e o Desfazer põe tudo de volta sem repetir', () => {
  const { amb, edu, geo } = montar();
  const regra = { codigo: 'RX', nome: 'Academia', tipo: 'despesa', categoria: 'Assinaturas', valor: 90, conta: 'Nubank Eduardo', deQuem: 'Eduardo', pctE: '', frequencia: 'mensal',
    inicio: '2026-12-03', fim: '', valorE: 'fixo', anterior: '', lancadaAte: '', obs: '' };
  edu.fazer([S.opInserir('recorrencias', regra, 'g1')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  edu.ler();
  const criados = () => edu.vista().lancamentos.filter(l => l.recorrencia === 'RX');
  assert.equal(criados().length, 1, 'no cartão, entrou sozinha');
  const rec = Object.assign({}, edu.linha('recorrencias', 'RX')), lancs = criados().map(l => Object.assign({}, l));
  edu.fazer([S.opApagar(edu.estado, 'recorrencias', 'RX', 'g2')].concat(lancs.map(l => S.opApagar(edu.estado, 'lancamentos', l.codigo, 'g2'))));
  assert.deepEqual(edu.enviar().conflitos, []);
  edu.ler(); geo.ler();
  assert.equal(geo.linha('recorrencias', 'RX'), undefined);
  assert.equal(geo.vista().lancamentos.filter(l => l.recorrencia === 'RX').length, 0, 'não nasce de novo');
  edu.fazer([S.opInserir('recorrencias', rec, 'g3')].concat(lancs.map(l => S.opInserir('lancamentos', l, 'g3'))));
  assert.deepEqual(edu.enviar().conflitos, []);
  edu.ler(); geo.ler();
  assert.equal(geo.linha('recorrencias', 'RX').nome, 'Academia');
  assert.equal(criados().length, 1, 'um só, sem repetir');
  assert.deepEqual(geo.ctx('2026-12-04').problemas, []);
  // Só a regra: o lançamento fica, sem problema, e janeiro não vem.
  edu.fazer([S.opApagar(edu.estado, 'recorrencias', 'RX', 'g4')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  amb.definirAgora('2027-01-05T09:00:00');
  edu.ler();
  assert.equal(criados().length, 1);
  const c = edu.ctx('2027-01-05');
  assert.deepEqual(c.problemas, []);
  assert.deepEqual(R.ocorrenciasVirtuais(c, '2027-01-01', '2027-12-31').filter(i => i.nome === 'Academia'), []);
});

test('apagar a recorrência só leva o que é dela: regra sem código, regra que já saiu e lançamento deixado antes', () => {
  const { edu } = montar();
  const regra = o => Object.assign({ codigo: '', nome: 'Academia', tipo: 'despesa', categoria: 'Assinaturas', valor: 90, conta: 'Inter Eduardo', deQuem: 'Eduardo', pctE: '', frequencia: 'mensal',
    inicio: '2026-12-01', fim: '', valorE: 'fixo', anterior: '', lancadaAte: '', obs: '', automatica: 'não' }, o);
  const vista = edu.vista();
  const comum = despesa({ codigo: 'LCOMUM' });
  const de = (codigo, recorrencia, o) => despesa(Object.assign({ codigo, nome: 'Academia', deQuem: 'Eduardo', valor: 90, parteE: 90, parteG: 0, recorrencia }, o));
  const abrir = (recorrencias, lancamentos, qual) => {
    const feito = { recados: [], folha: null, apagou: null };
    const ctx = R.criarContexto(S.abasParaRegras(Object.assign({}, vista, { recorrencias, lancamentos })), '2026-12-04');
    Acoes.apagarRecorrencia({ ctx, hoje: '2026-12-04', rota: 'recorrencias', recado: t => feito.recados.push(t), fecharFolha: () => {}, abrirFolha: f => { feito.folha = f; },
      apagarComDesfazer: (linhas, regras) => { feito.apagou = [regras.map(r => r.codigo), linhas.map(l => l.codigo)]; } }, qual(ctx));
    return feito;
  };
  // Linha colada na planilha, ainda sem código: nada de levar os lançamentos comuns junto.
  let f = abrir([regra({})], [comum], ctx => ctx.todasRecs[0]);
  assert.equal(f.folha, null);
  assert.deepEqual(f.recados, ['Essa recorrência não está mais na planilha.']);
  // O outro celular apagou enquanto a tela estava aberta.
  f = abrir([], [comum], () => ({ codigo: 'RSUMIU', nome: 'Academia', anterior: '' }));
  assert.equal(f.folha, null);
  // A regra antiga foi apagada e o lançamento dela ficou: apagar a nova não mexe nele.
  f = abrir([regra({ codigo: 'RB', anterior: 'RA' })], [comum, de('LA', 'RA'), de('LB', 'RB')], ctx => ctx.recsPorCodigo.RB);
  assert.match(f.folha.html, /Ela criou 1 lançamento, em 04\/12\/2026/);
  f.folha.acoes.tudo();
  assert.deepEqual(f.apagou, [['RB'], ['LB']]);
  // As duas partes na planilha: vão juntas. Deixando os lançamentos, só o que ainda não aconteceu sai.
  const linhas = [comum, de('LA', 'RA'), de('LB', 'RB'), de('LC', 'RB', { data: '2027-01-04', situacao: 'previsto' })];
  f = abrir([regra({ codigo: 'RA', fim: '2026-12-31' }), regra({ codigo: 'RB', anterior: 'RA', inicio: '2027-01-01' })], linhas, ctx => ctx.recsPorCodigo.RB);
  f.folha.acoes['so-regra']();
  assert.deepEqual(f.apagou, [['RB', 'RA'], ['LC']]);
  f.folha.acoes.tudo();
  assert.deepEqual(f.apagou[1].sort(), ['LA', 'LB', 'LC']);
});

test('Recebi de volta: grava como estorno do gasto, divide a devolução e não vira receita', () => {
  const { edu, geo } = montar();
  const app = telas(edu, '2026-12-04');
  Lancar.novo(app, {});
  Lancar.acoes.tipo(app, { dataset: { valor: 'receita' } });
  assert.match(Lancar.render(app), /Recebi de volta/);
  Lancar.acoes.volta(app, { dataset: { valor: '1' } });
  let tela = Lancar.render(app);
  assert.match(tela, /Valor que voltou/);
  assert.match(tela, /Categoria do gasto/);
  assert.ok(!tela.includes('data-negativo') && !tela.includes('data-acao="parcelas"') && !tela.includes('data-acao="repete"'));
  Object.assign(app.form, { valorCent: 12050, nome: 'Pizzaria', categoria: 'Alimentação', conta: 'Inter Eduardo' });
  Lancar.acoes.mandou(app, { dataset: { valor: 'nao' } });
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  geo.ler();
  const l = geo.vista().lancamentos.find(x => x.nome === 'Pizzaria'), c = geo.ctx('2026-12-04');
  assert.deepEqual([l.tipo, l.valor, l.categoria, l.conta, l.deQuem, l.parteE, l.parteG, l.situacao], ['despesa', -120.5, 'Alimentação', 'Inter Eduardo', 'Casal', -60.25, -60.25, 'efetivado']);
  assert.deepEqual(c.problemas, []);
  // O dinheiro entrou na conta do Eduardo, e metade é da Geovana.
  assert.equal(R.saldoDaConta(c, 'Inter Eduardo', '2026-12-04'), 512050);
  assert.equal(R.divida(c).total, -6025);
  const mes = R.resumoDoMes(c, '2026-12', null);
  assert.deepEqual([mes.receitas.total, mes.gastos.total], [0, -12050]);
  // Voltar para "Dinheiro novo" desfaz o sinal.
  Lancar.novo(app, {});
  Lancar.acoes.tipo(app, { dataset: { valor: 'receita' } });
  Lancar.acoes.volta(app, { dataset: { valor: '1' } });
  Lancar.acoes.volta(app, { dataset: { valor: '' } });
  assert.deepEqual([app.form.tipo, app.form.negativo, app.form.deQuem], ['receita', false, 'Eduardo']);
});

test('reserva escolhida em Transferir não sobra na conta quando o tipo muda', () => {
  const { edu } = montar();
  edu.fazer([S.opInserir('contas', { nome: 'Reserva E', tipo: 'Reserva', dono: 'Eduardo', saldoInicial: 0, dataSaldo: '2026-12-01', ativa: 'sim' }, 'gr')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  const app = telas(edu, '2026-12-04');
  Lancar.novo(app, { tipo: 'transferência' });
  app.form.conta = 'Reserva E';
  assert.match(Lancar.render(app), /value="Reserva E"/);
  Lancar.acoes.tipo(app, { dataset: { valor: 'despesa' } });
  assert.equal(app.form.conta, 'Inter Eduardo');
  assert.ok(!Lancar.render(app).includes('Reserva E'));
});

/* ------------------------------------------------- pacote 5 (23/12/2026) */

const Mudar = await import('../js/mudar-recorrencia.js');

function recorrencia(o) {
  return Object.assign({ codigo: R.novoCodigo('R'), nome: 'Assinatura', tipo: 'despesa', categoria: 'Moradia', conta: 'C6 Geovana', deQuem: 'Casal', pctE: 50, frequencia: 'mensal',
    inicio: '2026-12-02', fim: '', valor: 200, valorE: 'fixo', anterior: '', lancadaAte: '', automatica: 'não', obs: 'plano antigo' }, o);
}

test('juntar mudanças: cada lado mexeu numa coisa, ficam as duas; na mesma coisa, é conflito', () => {
  const base = despesa({ codigo: 'L1' });
  const minha = Object.assign({}, base, { categoria: 'Lazer' }), dela = Object.assign({}, base, { obs: 'festa' });
  const j = S.juntarMudancas('lancamentos', base, minha, dela);
  assert.deepEqual([j.categoria, j.obs], ['Lazer', 'festa']);
  assert.equal(S.juntarMudancas('lancamentos', base, Object.assign({}, base, { valor: 10 }), Object.assign({}, base, { valor: 20 })), null);
  // Valor e divisão andam juntos: misturar os dois quebraria a soma das partes.
  assert.equal(S.juntarMudancas('lancamentos', base, Object.assign({}, base, { valor: 10, parteE: 5, parteG: 5 }), Object.assign({}, base, { deQuem: 'Eduardo', parteE: 400, parteG: 0 })), null);
});

test('a linha mudou na planilha com a tela aberta: a gravação vai de novo por cima, sem perder nada', () => {
  const { edu, geo } = montar();
  edu.fazer([S.opInserir('lancamentos', despesa({ codigo: 'L1' }), 'g1')]); edu.enviar(); geo.ler();
  const vista = edu.linha('lancamentos', 'L1'), dela = geo.linha('lancamentos', 'L1');
  geo.fazer([S.opAlterar(geo.estado, 'lancamentos', 'L1', Object.assign({}, dela, { obs: 'festa' }), 'g2', dela)]);
  assert.deepEqual(geo.enviar().conflitos, []);
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', 'L1', Object.assign({}, vista, { categoria: 'Lazer' }), 'g3', vista)]);
  assert.deepEqual(edu.enviar().conflitosRecebidos, [], 'nada a avisar: ela vai de novo');
  assert.equal(edu.estado.pendentes.length, 1);
  assert.deepEqual(edu.enviar().conflitosRecebidos, []);
  geo.ler();
  assert.deepEqual([geo.linha('lancamentos', 'L1').categoria, geo.linha('lancamentos', 'L1').obs], ['Lazer', 'festa']);
  // Os dois mudaram o valor: avisa, e fica o que está na planilha.
  const v2 = edu.linha('lancamentos', 'L1'), d2 = geo.linha('lancamentos', 'L1');
  geo.fazer([S.opAlterar(geo.estado, 'lancamentos', 'L1', Object.assign({}, d2, { valor: 300, parteE: 150, parteG: 150 }), 'g4', d2)]); geo.enviar();
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', 'L1', Object.assign({}, v2, { valor: 100, parteE: 50, parteG: 50 }), 'g5', v2)]);
  assert.equal(edu.enviar().conflitosRecebidos.length, 1);
  assert.deepEqual([edu.estado.pendentes.length, edu.linha('lancamentos', 'L1').valor], [0, 300]);
});

test('duas mudanças seguidas na mesma linha, a segunda com a primeira a caminho: entram as duas', () => {
  const { edu } = montar();
  edu.fazer([S.opInserir('lancamentos', despesa({ codigo: 'L1' }), 'g1')]); edu.enviar();
  const v1 = edu.linha('lancamentos', 'L1');
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', 'L1', Object.assign({}, v1, { valor: 100, parteE: 50, parteG: 50 }), 'g2', v1)]);
  const v2 = edu.linha('lancamentos', 'L1');
  assert.deepEqual(edu.enviar().conflitosRecebidos, []);
  const op = S.opAlterar(edu.estado, 'lancamentos', 'L1', Object.assign({}, v2, { obs: 'amigos' }), 'g3', v2);
  S.atualizarBase(edu.estado, [op]);
  edu.fazer([op]);
  assert.deepEqual(edu.enviar().conflitosRecebidos, []);
  assert.deepEqual([edu.linha('lancamentos', 'L1').valor, edu.linha('lancamentos', 'L1').obs], [100, 'amigos']);
});

test('recorrência do cartão para a conta: os meses já lançados saem do cartão junto com a regra', () => {
  const { edu } = montar();
  const hoje = '2026-12-04', r = recorrencia({ codigo: 'R1' });
  edu.fazer([S.opInserir('recorrencias', r, 'g1')]); edu.enviar(); edu.ler();
  let ctx = edu.ctx(hoje), rec = ctx.recsPorCodigo.R1;
  assert.deepEqual(ctx.porRecTodas.R1.map(l => [l.data, l.conta, l.fatura]), [['2026-12-02', 'C6 Geovana', '2026-12']]);
  const nova = Object.assign({}, rec._bruta, { conta: 'Inter Eduardo' });
  const inicios = Mudar.opcoesDeInicio(ctx, rec, rec._bruta, nova);
  assert.deepEqual([inicios.proxima, inicios.lancadas], ['2027-01-02', ['2026-12-02']]);
  edu.fazer(Mudar.opsDeMudanca(ctx, { rec, velha: rec._bruta, nova, grupo: 'g2' }).ops);
  assert.deepEqual(edu.enviar().conflitosRecebidos, []);
  edu.ler(); ctx = edu.ctx(hoje);
  assert.deepEqual(ctx.porRecTodas.R1.map(l => [l.data, l.conta, l.fatura, l.situacao]), [['2026-12-02', 'Inter Eduardo', '', 'efetivado']]);
  assert.deepEqual([ctx.recs.length, ctx.problemas.length], [1, 0]);
  // Só os próximos: dezembro fica, e a regra antiga some das ativas.
  rec = ctx.recsPorCodigo.R1;
  edu.fazer(Mudar.opsDeMudanca(ctx, { rec, velha: rec._bruta, nova: Object.assign({}, rec._bruta, { valor: 250 }), desde: '2027-01-02', grupo: 'g3' }).ops);
  edu.enviar(); edu.ler(); ctx = edu.ctx(hoje);
  assert.deepEqual(ctx.recs.filter(x => Mudar.aindaAcontece(ctx, x)).map(x => [x.valor, x.inicio, x.anterior]), [[250, '2027-01-02', 'R1']]);
  assert.equal(ctx.porRecTodas.R1[0].valor, 200);
});

test('Recebi de volta do casal com a parte já mandada: o acerto da parte do outro vai junto', () => {
  const { edu, geo } = montar();
  const app = telas(edu, '2026-12-04');
  Lancar.novo(app, {});
  Lancar.acoes.tipo(app, { dataset: { valor: 'receita' } });
  Lancar.acoes.volta(app, { dataset: { valor: '1' } });
  Object.assign(app.form, { valorCent: 6480, nome: 'Rateio da festa', categoria: 'Alimentação', data: '2026-12-02' });
  Lancar.acoes.salvar(app);
  assert.equal(app.form.erroCampo, 'mandou', 'sem resposta, o Salvar pergunta');
  Lancar.acoes.mandou(app, { dataset: { valor: 'sim' } });
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  geo.ler();
  const a = geo.vista().lancamentos.find(l => l.tipo === 'acerto');
  assert.deepEqual([a.data, a.valor, a.conta, a.destino], ['2026-12-02', 32.4, 'Inter Eduardo', 'Nubank Geovana']);
  assert.deepEqual([R.divida(geo.ctx('2026-12-04')).total, geo.ctx('2026-12-04').problemas.length], [0, 0]);
});

/* ------------------------------------------------- pacote 14 (28/12/2026) */

const rotinaDoDia = (amb, cel, dia) => { amb.definirAgora(dia + 'T10:00:00'); cel.ler(); };
const lancamento = (edu, o) => compraAVista(edu, Object.assign({ codigo: 'LA', nome: 'Academia', categoria: 'Saúde', valor: 99.9, parteE: 49.95, parteG: 49.95, obs: '' }, o));
const doNome = (cel, nome) => cel.vista().lancamentos.filter(l => l.nome === nome).sort((a, b) => (a.data < b.data ? -1 : 1));
// A folha que sobe com uma pergunta: guarda o que veio e deixa tocar.
function comFolha(app) { app.abrirFolha = f => { app.folha = f; }; app.fecharFolha = () => {}; return app; }

test('Repete todo mês ao editar uma compra do cartão: ela é o primeiro mês e os seguintes entram uma vez só', () => {
  const { amb, edu, geo } = montar();
  lancamento(edu, {});
  rotinaDoDia(amb, edu, '2027-02-10');
  const app = comFolha(telas(edu, '2027-02-10'));
  Lancar.editar(app, 'LA', 'linha');
  assert.ok(Lancar.render(app).includes('data-acao="repete"'), 'a edição tem o Repete');
  Lancar.acoes.repete(app);
  assert.match(Lancar.render(app), /os 2 meses depois deste entram sozinhos/);
  Lancar.acoes.salvar(app);
  assert.deepEqual(app.ops.map(o => [o.aba, o.tipo]), [['recorrencias', 'inserir'], ['lancamentos', 'alterar']]);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  edu.ler(); edu.ler(); geo.ler();
  const ls = doNome(geo, 'Academia'), rec = geo.vista().recorrencias[0];
  assert.deepEqual(ls.map(l => [l.data, l.fatura, l.valor, l.parteE, l.recorrencia === rec.codigo]), [['2026-12-02', '2027-01', 99.9, 49.95, true], ['2027-01-02', '2027-02', 99.9, 49.95, true], ['2027-02-02', '2027-03', 99.9, 49.95, true]]);
  assert.equal(ls[0].codigo, 'LA');
  assert.deepEqual([rec.inicio, rec.fim, rec.pctE, rec.valor, geo.ctx('2027-02-10').problemas.length], ['2026-12-02', '', 50, 99.9, 0]);
});

test('Repete todo mês na conta: os meses que passaram esperam confirmação, e a que entra sozinha entra', () => {
  for (const sozinha of [false, true]) {
    const { amb, edu } = montar();
    lancamento(edu, { conta: 'Inter Eduardo', fatura: '' });
    rotinaDoDia(amb, edu, '2027-02-10');
    const app = comFolha(telas(edu, '2027-02-10'));
    Lancar.editar(app, 'LA', 'linha');
    Lancar.acoes.repete(app);
    if (sozinha) Lancar.acoes.automatica(app);
    assert.match(Lancar.render(app), sozinha ? /entram sozinhos/ : /os 2 meses depois deste vão pedir confirmação/);
    Lancar.acoes.salvar(app);
    assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
    edu.ler();
    const ctx = edu.ctx('2027-02-10');
    assert.deepEqual(doNome(edu, 'Academia').map(l => l.data), sozinha ? ['2026-12-02', '2027-01-02', '2027-02-02'] : ['2026-12-02']);
    assert.deepEqual(R.pendentes(ctx, '0000-01-01', '2027-02-10').map(l => l.data), sozinha ? [] : ['2027-01-02', '2027-02-02']);
    assert.equal(ctx.problemas.length, 0);
  }
});

test('Repete com número de vezes: a contagem começa no lançamento editado', () => {
  const { edu } = montar();
  lancamento(edu, {});
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.editar(app, 'LA', 'linha');
  Lancar.acoes.repete(app);
  globalThis.document = globalThis.document || { getElementById: () => null, querySelectorAll: () => [] };
  Object.assign(app.form, { ate: 'vezes', vezes: 6 });
  Lancar.acoes.salvar(app);
  gravarDaTela(app, edu); edu.ler();
  assert.equal(edu.vista().recorrencias[0].fim, '2027-05-02');
  assert.deepEqual(R.ocorrenciasVirtuais(edu.ctx('2026-12-04'), '2026-12-01', '2028-12-31').map(o => o.data), ['2027-01-02', '2027-02-02', '2027-03-02', '2027-04-02', '2027-05-02']);
});

test('o mesmo nome já lançado à mão nos meses seguintes: com o Sim entra na recorrência, com o Não fica fora', () => {
  for (const sim of [true, false]) {
    const { amb, edu } = montar();
    lancamento(edu, {});
    lancamento(edu, { codigo: 'LB', data: '2027-01-05', nome: 'academia ', valor: 105, parteE: 52.5, parteG: 52.5, fatura: '2027-02' });
    lancamento(edu, { codigo: 'LC', data: '2027-01-20', valor: 300, parteE: 150, parteG: 150, fatura: '2027-02' });
    lancamento(edu, { codigo: 'LG', data: '2027-02-03', conta: 'C6 Geovana', deQuem: 'Geovana', parteE: 0, parteG: 99.9, fatura: '2027-02' });
    rotinaDoDia(amb, edu, '2027-02-10');
    const app = comFolha(telas(edu, '2027-02-10'));
    Lancar.editar(app, 'LA', 'linha');
    app.form.deQuem = 'Eduardo';
    Lancar.acoes.repete(app);
    Lancar.acoes.salvar(app);
    assert.equal(app.ops, null, 'pergunta antes de gravar');
    assert.match(app.folha.html, /Este também faz parte\?/);
    assert.match(app.folha.html, /05\/01\/2027/);
    assert.doesNotMatch(app.folha.html, /20\/01\/2027|03\/02\/2027/);
    app.folha.acoes[sim ? 'sim' : 'nao']();
    assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
    edu.ler(); edu.ler();
    const rec = edu.vista().recorrencias[0], b = edu.linha('lancamentos', 'LB');
    const dela = edu.vista().lancamentos.filter(l => l.recorrencia === rec.codigo).map(l => l.data).sort();
    assert.deepEqual(dela, sim ? ['2026-12-02', '2027-01-05', '2027-02-02'] : ['2026-12-02', '2027-01-02', '2027-02-02']);
    assert.deepEqual([b.valor, b.recorrencia, edu.linha('lancamentos', 'LC').recorrencia], [105, sim ? rec.codigo : '', '']);
    assert.equal(edu.ctx('2027-02-10').problemas.length, 0);
  }
});

test('lançamento que sobrou de uma recorrência apagada também pode se repetir', () => {
  const { edu } = montar();
  lancamento(edu, { recorrencia: 'RSUMIU' });
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.editar(app, 'LA', 'linha');
  assert.ok(Lancar.render(app).includes('data-acao="repete"'));
  Lancar.acoes.repete(app);
  Lancar.acoes.salvar(app);
  gravarDaTela(app, edu);
  assert.equal(edu.linha('lancamentos', 'LA').recorrencia, edu.vista().recorrencias[0].codigo);
});

test('editar e salvar não passa centavo de um para o outro, nem no Estornar', () => {
  const { edu } = montar();
  lancamento(edu, { conta: 'Inter Eduardo', fatura: '', valor: 77.77, parteE: 38.89, parteG: 38.88 });
  lancamento(edu, { codigo: 'LT', conta: 'Inter Eduardo', fatura: '', valor: 77.77, parteE: 38.88, parteG: 38.89 });
  const app = comFolha(telas(edu, '2026-12-04')), partes = c => { const l = edu.linha('lancamentos', c); return [l.parteE, l.parteG]; };
  for (let k = 0; k < 4; k++) {
    for (const cod of ['LA', 'LT']) {
      Lancar.editar(app, cod, 'linha');
      assert.match(Lancar.render(app), /Metade para cada/);
      app.form.nome = 'Academia ' + k;
      Lancar.acoes.salvar(app);
      gravarDaTela(app, edu);
    }
  }
  assert.deepEqual([partes('LA'), partes('LT')], [[38.89, 38.88], [38.88, 38.89]]);
  // Valor novo segue meio a meio.
  Lancar.editar(app, 'LA', 'linha');
  app.form.valorCent = 10000;
  Lancar.acoes.salvar(app); gravarDaTela(app, edu);
  assert.deepEqual(partes('LA'), [50, 50]);
  Lancar.novo(app, { estornoDe: 'LT' });
  app.form.mandou = false;
  Lancar.acoes.salvar(app); gravarDaTela(app, edu);
  const e = edu.vista().lancamentos.find(l => l.valor < 0);
  assert.deepEqual([e.valor, e.parteE, e.parteG], [-77.77, -38.88, -38.89]);
});

test('despesa vira receita e volta, sem perder o que estava em cada uma', () => {
  const { edu, geo } = montar();
  lancamento(edu, {});
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.editar(app, 'LA', 'linha');
  const tipo = v => Lancar.acoes.tipo(app, { dataset: { valor: v } });
  tipo('receita');
  assert.deepEqual([app.form.conta, app.form.categoria, app.form.deQuem], ['Inter Eduardo', '', 'Eduardo']);
  tipo('despesa');
  assert.deepEqual([app.form.conta, app.form.categoria, app.form.deQuem], ['Nubank Eduardo', 'Saúde', 'Casal']);
  tipo('receita');
  Lancar.acoes.salvar(app);
  assert.equal(app.form.erroCampo, 'categoria');
  app.form.categoria = 'Salário';
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  geo.ler();
  const l = geo.linha('lancamentos', 'LA');
  assert.deepEqual([l.tipo, l.categoria, l.conta, l.fatura, l.deQuem, l.parteE, l.parteG, l.situacao], ['receita', 'Salário', 'Inter Eduardo', '', 'Eduardo', 99.9, 0, 'efetivado']);
  assert.equal(geo.ctx('2026-12-04').problemas.length, 0);
});

test('a fatura da compra à vista: aparece a que está gravada e dá para trocar', () => {
  const { edu } = montar();
  lancamento(edu, { fatura: '2027-02' });
  const app = comFolha(telas(edu, '2026-12-04')), fatura = () => (Lancar.render(app).match(/<span class="rot">Fatura<\/span><span class="val"><span>([^<]+)<\/span><span class="ajuda">([^<]+)</) || []).slice(1);
  const escolher = m => Lancar.aoDigitar(app, { dataset: { campo: 'fat1' }, value: m }, { type: 'change' }), gravada = () => { Lancar.acoes.salvar(app); gravarDaTela(app, edu); return edu.linha('lancamentos', 'LA').fatura; };
  Lancar.editar(app, 'LA', 'linha');
  assert.deepEqual(fatura(), ['fev/2027', 'pela data seria jan/2027']);
  assert.equal(gravada(), '2027-02', 'sem mexer, fica');
  Lancar.editar(app, 'LA', 'linha'); escolher('2027-01');
  assert.deepEqual(fatura(), ['jan/2027', 'pela data da compra']);
  assert.equal(gravada(), '2027-01');
  Lancar.editar(app, 'LA', 'linha'); escolher('2027-03');
  assert.equal(gravada(), '2027-03');
  // Data nova sem escolher fatura: vai para a que a data indica.
  Lancar.editar(app, 'LA', 'linha');
  Lancar.aoDigitar(app, { dataset: { campo: 'data' }, value: '2026-12-03' }, { type: 'change' });
  assert.equal(gravada(), '2027-01');
});

test('a parcela e o estorno mostram a fatura em que estão, e não a da data', () => {
  const { edu } = montar();
  lancamento(edu, { codigo: 'LP', parcela: '1/2', compra: 'CP', fatura: '2027-03' });
  lancamento(edu, { codigo: 'LE', valor: -50, parteE: -25, parteG: -25, fatura: '2027-04' });
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.editar(app, 'LP', 'linha');
  assert.match(Lancar.render(app), /na fatura de mar\/2027/);
  Lancar.editar(app, 'LE', 'linha');
  assert.match(Lancar.render(app), /na fatura de abr\/2027/);
});

test('trocar a conta de onde saiu o pagamento da fatura: só as do dono do cartão', () => {
  const { edu } = montar();
  edu.fazer([S.opInserir('contas', { nome: 'Outra Eduardo', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 900, dataSaldo: '2026-12-01', ativa: 'sim' }, 'g'),
    S.opInserir('lancamentos', { codigo: 'LF', data: '2026-12-03', tipo: 'pagamento de fatura', nome: 'Pagamento da fatura', valor: 500, conta: 'Inter Eduardo', destino: 'Nubank Eduardo', fatura: '2026-12', situacao: 'efetivado' }, 'g')]);
  edu.enviar();
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.editar(app, 'LF', 'linha');
  const contas = Lancar.render(app).match(/data-campo="conta"[^>]*>(.*?)<\/select>/s)[1];
  assert.ok(contas.includes('Outra Eduardo') && !contas.includes('Geovana') && !contas.includes('value="Nubank Eduardo"'));
  Lancar.aoDigitar(app, { dataset: { campo: 'conta' }, value: 'Outra Eduardo' }, { type: 'change' });
  Lancar.acoes.salvar(app); gravarDaTela(app, edu);
  const ctx = edu.ctx('2026-12-04');
  assert.deepEqual([R.saldoDaConta(ctx, 'Inter Eduardo', '2026-12-04'), R.saldoDaConta(ctx, 'Outra Eduardo', '2026-12-04'), ctx.problemas.length], [500000, 40000, 0]);
  assert.deepEqual([edu.linha('lancamentos', 'LF').fatura, edu.linha('lancamentos', 'LF').destino], ['2026-12', 'Nubank Eduardo']);
});

test('compra parcelada que volta a 1x deixa de ser parcelada, e o planejado continua ligado a ela', () => {
  const { edu } = montar();
  edu.fazer(R.gerarParcelas({ data: '2026-12-02', valor: 300, n: 3, cartao: { fechamento: 28, vencimento: 5 }, fracE: 0.5, pagador: 'Eduardo' }).map((p, k) =>
    S.opInserir('lancamentos', Object.assign({ codigo: 'Q' + k, tipo: 'despesa', nome: 'Sofá', categoria: 'Compras', conta: 'Nubank Eduardo', deQuem: 'Casal', situacao: 'efetivado', compra: 'CQ' }, p), 'g')));
  edu.fazer([S.opInserir('planejados', { codigo: 'P1', nome: 'Sofá', categoria: 'Compras', valor: 300, data: '2026-12-02', conta: 'Nubank Eduardo', parcelas: 3, deQuem: 'Casal', pctE: '', obs: '', ligado: 'sim', lancamento: 'CQ' }, 'g')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.editar(app, 'Q0', 'compra');
  Lancar.acoes.parcelas(app, { dataset: { delta: '-1' } }); Lancar.acoes.parcelas(app, { dataset: { delta: '-1' } });
  Lancar.acoes.salvar(app);
  assert.deepEqual(gravarDaTela(app, edu).conflitos, []);
  const ls = doNome(edu, 'Sofá'), ctx = edu.ctx('2026-12-04');
  assert.deepEqual(ls.map(l => [l.valor, l.parcela, l.compra, l.parteE]), [[300, '', '', 150]]);
  assert.deepEqual([ctx.planejados[0].lancamento, ctx.planejados[0]._lancado], [ls[0].codigo, true]);
  app.abrirFolha = f => { app.folha = f; };
  Acoes.folhaDoItem(app, ls[0].codigo);
  assert.doesNotMatch(app.folha.html, /parcela|compra inteira/);
});

test('linha que guardou o código de compra numa versão antiga é tratada como compra à vista', () => {
  const { edu } = montar();
  lancamento(edu, { compra: 'CVELHO' });
  const app = comFolha(telas(edu, '2026-12-04'));
  Acoes.folhaDoItem(app, 'LA');
  assert.doesNotMatch(app.folha.html, /Editar só esta parcela/);
  Lancar.editar(app, 'LA', 'linha');
  assert.ok(Lancar.render(app).includes('data-acao="repete"'));
  Lancar.acoes.salvar(app); gravarDaTela(app, edu);
  assert.equal(edu.linha('lancamentos', 'LA').compra, '');
});

/* O que dá para escolher ao lançar tem de dar para escolher ao editar. Foi por falta desta
   comparação que o Repete todo mês ficou só no lançamento novo até 28/12/2026. */
const controles = html => new Set([...html.matchAll(/data-campo="([^"]+)"|data-acao="([^"]+)"(?: data-valor="([^"]*)")?/g)].map(m => m[1] || m[2] + (m[3] !== undefined ? ':' + m[3] : '')));
const SO_NO_LANCAR = { // e por quê
  'tipo:transferência': 'tem outros campos', 'tipo:acerto': 'tem outros campos', 'volta:': 'estorno nasce do Estornar', 'volta:1': 'estorno nasce do Estornar'
};
const SO_NO_EDITAR = { apagar: 'o lançamento já existe', fat1: 'o banco já mostrou em que fatura caiu' };

test('Lançar e Editar têm os mesmos campos, em cada tipo e com cada chave ligada', () => {
  const { edu } = montar();
  edu.fazer([S.opInserir('contas', { nome: 'Outra Eduardo', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 900, dataSaldo: '2026-12-01', ativa: 'sim' }, 'g')]); edu.enviar();
  const cartao = { conta: 'Nubank Eduardo', fatura: '2027-01' }, conta = { conta: 'Inter Eduardo', fatura: '' }, sem = { deQuem: '', parteE: '', parteG: '', categoria: '', fatura: '' };
  const TIPOS = {
    'despesa no cartão': cartao, 'despesa na conta': conta, receita: Object.assign({ tipo: 'receita', categoria: 'Salário', deQuem: 'Eduardo', parteE: 99.9, parteG: 0 }, conta),
    transferência: Object.assign({ tipo: 'transferência', conta: 'Inter Eduardo', destino: 'Outra Eduardo' }, sem), acerto: Object.assign({ tipo: 'acerto', conta: 'Inter Eduardo', destino: 'Nubank Geovana' }, sem)
  };
  const JEITOS = { 'como abre': {}, 'em 3 vezes': { parcelas: 3 }, repetindo: { repete: true }, 'repetindo 6 vezes': { repete: true, ate: 'vezes', vezes: 6 },
    'repetindo até uma data': { repete: true, ate: 'data', fim: '2027-06-02' }, 'repetindo com valor que varia': { repete: true, estimado: true }, 'só de um': { deQuem: 'Eduardo' } };
  const app = comFolha(telas(edu, '2026-12-04')), faltas = [];
  Object.entries(TIPOS).forEach(([nome, o], k) => {
    lancamento(edu, Object.assign({ codigo: 'T' + k }, o));
    const gasto = !sem.isPrototypeOf(o) && (!o.tipo || o.tipo === 'receita');
    Object.entries(JEITOS).filter(([j, x]) => (gasto || !Object.keys(x).length) && !(x.parcelas && nome !== 'despesa no cartão')).forEach(([jeito, x]) => {
      Lancar.novo(app, {});
      Object.assign(app.form, { tipo: o.tipo || 'despesa', conta: o.conta, destino: o.destino || '', data: '2026-12-02', valorCent: 9990, nome: 'Academia', categoria: o.categoria === undefined ? 'Saúde' : o.categoria, deQuem: o.deQuem || 'Casal' }, x);
      const novo = controles(Lancar.render(app));
      Lancar.editar(app, 'T' + k, 'linha');
      Object.assign(app.form, x);
      const edita = controles(Lancar.render(app));
      novo.forEach(c => { if (!edita.has(c) && !SO_NO_LANCAR[c] && !(c.startsWith('tipo:') && !gasto)) faltas.push(`${nome}, ${jeito}: falta "${c}" ao editar`); });
      edita.forEach(c => { if (!novo.has(c) && !SO_NO_EDITAR[c]) faltas.push(`${nome}, ${jeito}: falta "${c}" ao lançar`); });
    });
  });
  assert.deepEqual(faltas, []);
});

test('o mês de uma recorrência leva ao formulário inteiro dela, que tem os mesmos campos do Repete', async () => {
  const Recorrencias = await import('../js/telas/recorrencias.js');
  const { edu } = montar();
  edu.fazer([S.opInserir('recorrencias', regraDe({}), 'g')]);
  lancamento(edu, { recorrencia: 'RT' });
  const app = comFolha(telas(edu, '2026-12-04'));
  let rota = '';
  app.ir = r => { rota = r; };
  for (const cod of ['LA', '~RT~2027-01-02']) {
    rota = '';
    Acoes.folhaDoItem(app, cod);
    assert.match(app.folha.html, /Abrir a recorrência completa/);
    app.folha.acoes['ver-regra']();
    assert.equal(rota, 'recorrencia/RT');
  }
  Object.assign(app, { rota: 'recorrencia', partes: ['RT'], formRec: null });
  Recorrencias.render(app);
  Object.assign(app.formRec, { conta: 'Inter Eduardo' });
  const dela = controles(Recorrencias.render(app));
  ['tipo:despesa', 'tipo:receita', 'valor', 'nome', 'categoria', 'conta', 'dequem:Casal', 'inicio', 'ate:', 'ate:vezes', 'ate:data', 'estimado', 'automatica', 'obs'].forEach(c => assert.ok(dela.has(c), c));
});

test('apagar o mês diz o que vai acontecer, e é o que acontece', () => {
  const { amb, edu } = montar();
  edu.fazer([
    S.opInserir('recorrencias', regraDe({ codigo: 'RK' }), 'g'), S.opInserir('recorrencias', regraDe({ codigo: 'RC', conta: 'Inter Eduardo', lancadaAte: '' }), 'g'),
    S.opInserir('recorrencias', regraDe({ codigo: 'RS', conta: 'Inter Eduardo', automatica: 'sim' }), 'g'), S.opInserir('recorrencias', regraDe({ codigo: 'RF', conta: 'Inter Eduardo', inicio: '2026-12-20', lancadaAte: '' }), 'g')
  ]);
  const conta = { conta: 'Inter Eduardo', fatura: '' };
  lancamento(edu, { codigo: 'LK', recorrencia: 'RK' });
  // Mês que ainda vem, mudado à mão no cartão: a rotina não passou por ele.
  lancamento(edu, { codigo: 'LJ', recorrencia: 'RK', data: '2027-01-02', fatura: '2027-02', valor: 150, parteE: 75, parteG: 75 });
  lancamento(edu, Object.assign({ codigo: 'LC', recorrencia: 'RC' }, conta));
  lancamento(edu, Object.assign({ codigo: 'LS', recorrencia: 'RS' }, conta));
  lancamento(edu, Object.assign({ codigo: 'LF', recorrencia: 'RF', data: '2026-12-20', situacao: 'previsto', valor: 80, parteE: 40, parteG: 40 }, conta));
  const app = comFolha(telas(edu, '2026-12-04'));
  const espera = { LK: ['Apagar este mês', 0], LJ: ['Desfazer a mudança deste mês', 1], LC: ['Desfazer a confirmação deste mês', 1], LS: ['Apagar este mês', 0], LF: ['Desfazer a mudança deste mês', 1] };
  Object.keys(espera).forEach(cod => {
    const it = Acoes.itemPorCodigo(app, cod), [rotulo, voltam] = espera[cod], mes = R.mesDe(it.data);
    Acoes.folhaDoItem(app, cod);
    assert.ok(app.folha.html.includes(rotulo), cod + ' na folha');
    Lancar.editar(app, cod, 'linha');
    assert.ok(Lancar.render(app).includes(rotulo), cod + ' no formulário');
    let recado = null;
    app.apagarComDesfazer = (linhas, recs, r) => { recado = r; edu.fazer(linhas.map(l => S.opApagar(edu.estado, 'lancamentos', l.codigo, R.novoCodigo('G'), l._bruta))); };
    Lancar.acoes.apagar(app);
    assert.deepEqual(edu.enviar().conflitos, []);
    edu.ler(); amb.definirAgora('2026-12-05T10:00:00'); edu.ler();
    const v = R.ocorrenciasVirtuais(edu.ctx('2026-12-05'), mes + '-01', R.ultimoDiaDoMes(mes), r => r.codigo === it.recorrencia);
    const linhas = edu.vista().lancamentos.filter(l => l.recorrencia === it.recorrencia && R.mesDe(l.data) === mes);
    assert.deepEqual([v.length, linhas.length, !!recado], [voltam, 0, !!voltam], cod);
  });
});

test('Mudar daqui em diante: a observação vai também para o mês tocado, e a que era só dele fica', () => {
  const { edu } = montar();
  edu.fazer([S.opInserir('recorrencias', regraDe({ conta: 'Inter Eduardo', lancadaAte: '' }), 'g')]);
  lancamento(edu, { conta: 'Inter Eduardo', fatura: '', recorrencia: 'RT' });
  const app = comFolha(telas(edu, '2026-12-04')), mudar = obs => { Lancar.ocorrencia(app, Acoes.itemPorCodigo(app, 'LA'), 'adiante'); app.form.obs = obs; Lancar.acoes.salvar(app); gravarDaTela(app, edu); };
  mudar('plano novo');
  assert.deepEqual([edu.linha('lancamentos', 'LA').obs, edu.linha('recorrencias', 'RT').obs], ['plano novo', 'plano novo']);
  const l = edu.linha('lancamentos', 'LA');
  edu.fazer([S.opAlterar(edu.estado, 'lancamentos', 'LA', Object.assign({}, l, { obs: 'paguei atrasado' }), 'g2', l)]); edu.enviar();
  mudar('outro plano');
  assert.deepEqual([edu.linha('lancamentos', 'LA').obs, edu.linha('recorrencias', 'RT').obs], ['paguei atrasado', 'outro plano']);
  // O previsto mostra a observação da regra, e confirmar não a perde.
  const ops = Acoes.opsDeConfirmacao(app, Acoes.itemPorCodigo(app, '~RT~2027-01-02'), 9990, '2027-01-02');
  assert.equal(ops[0].dados.obs, 'outro plano');
});

test('mensal com fim que vira anual: avisa quando a próxima vez só viria depois do fim', () => {
  const dados = o => Object.assign({}, regraDe({ conta: 'Inter Eduardo', lancadaAte: '', fim: '2027-06-30' }), o);
  const { edu } = montar();
  edu.fazer([S.opInserir('recorrencias', dados({}), 'g')]);
  lancamento(edu, { conta: 'Inter Eduardo', fatura: '', recorrencia: 'RT' });
  const ctx = edu.ctx('2026-12-04'), rec = ctx.recsPorCodigo.RT, tarde = o => Mudar.primeiraDepoisDoFim(ctx, rec, rec._bruta, Object.assign({}, rec._bruta, o));
  assert.equal(tarde({ frequencia: 'anual' }), '2027-12-02');
  assert.equal(tarde({ frequencia: 'anual', fim: '2028-01-31' }), '');
  assert.equal(tarde({ frequencia: 'anual', fim: '' }), '');
  assert.equal(tarde({ valor: 10 }), '');
});

test('a parte do Eduardo em valor exato não pode passar do valor', () => {
  const { edu } = montar();
  const app = comFolha(telas(edu, '2026-12-04'));
  Lancar.novo(app, {});
  Object.assign(app.form, { valorCent: 5000, nome: 'Feira', categoria: 'Alimentação', divisao: { modo: 'valores', pct: 0, parteECent: 8000 } });
  Lancar.acoes.salvar(app);
  assert.deepEqual([app.ops, app.form.erroCampo], [null, 'valor']);
});
