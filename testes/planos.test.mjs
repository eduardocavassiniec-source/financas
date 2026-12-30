// Planos na planilha e na fila do celular: a aba nova, o celular que ainda está com a tela de
// antes e os dois mexendo no mesmo gasto.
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
// As colunas que os planos trouxeram para as abas que já existiam.
const NOVAS = { 'planejados': ['plano', 'como vai ser', 'sai ou entra', 'meses depois do plano', 'no lugar de', 'encerrada'], 'lançamentos': ['plano'] };

class Celular {
  constructor(amb, quem) { this.amb = amb; this.quem = quem; this.estado = S.estadoVazio(); }
  pedir(corpo) { const r = this.amb.pedir(Object.assign({ chave: CHAVE, quem: this.quem, grupos: this.somas() }, corpo)); assert.ok(r.ok, r.mensagem); return r; }
  somas() { return S.somasConhecidas(this.estado); }
  ler() { const r = this.pedir({ acao: 'ler' }); S.aplicarDiferenca(this.estado, r.abas); return r; }
  fazer(ops) { S.adicionar(this.estado, ops); return this; }
  enviar() { const r = this.pedir({ ops: S.loteParaEnviar(this.estado), acao: 'gravar' }); r.sobraram = S.concluirEnvio(this.estado, r); return r; }
  linha(aba, chave) { return S.vista(this.estado)[aba].find(l => l[S.CHAVE[aba]] === chave); }
  mudar(aba, chave, dados, g) { const l = this.linha(aba, chave); return S.opAlterar(this.estado, aba, chave, Object.assign({}, l, dados), g, l); }
  ctx(hoje) { return R.criarContexto(S.abasParaRegras(S.vista(this.estado)), hoje || '2026-12-04'); }
}
// A tela de antes dos planos: não sabe da aba nova nem das colunas.
class Antigo extends Celular {
  somas() { const s = S.somasConhecidas(this.estado); delete s.planos; return s; }
  fazer(ops) { ops.forEach(o => { if (o.dados) (o.aba === 'planejados' ? ['plano', 'jeito', 'sentido', 'meses', 'troca', 'encerrada'] : ['plano']).forEach(c => { delete o.dados[c]; }); }); return super.fazer(ops); }
}

function montar() {
  const amb = criarAmbiente({ respostasUI: [CHAVE], agora: '2026-12-04T10:00:00' });
  amb.contexto.preparar();
  amb.contexto.definirChave();
  const edu = new Celular(amb, 'Eduardo'), geo = new Celular(amb, 'Geovana');
  edu.ler();
  edu.fazer([
    S.opInserir('contas', { nome: 'Inter Eduardo', tipo: 'conta corrente', dono: 'Eduardo', saldoInicial: 5000, dataSaldo: '2026-12-01', ativa: 'sim' }, 'c'),
    S.opInserir('contas', { nome: 'Nubank Geovana', tipo: 'conta corrente', dono: 'Geovana', saldoInicial: 3000, dataSaldo: '2026-12-01', ativa: 'sim' }, 'c'),
    S.opInserir('cartoes', { nome: 'C6 Geovana', dono: 'Geovana', limite: 6000, fechamento: 5, vencimento: 12, contaPaga: 'Nubank Geovana', ativo: 'sim' }, 'c')
  ]);
  assert.deepEqual(edu.enviar().conflitos, []);
  geo.ler();
  return { amb, edu, geo };
}

const plano = o => Object.assign({ codigo: R.novoCodigo('N'), nome: 'Mudança', tipo: 'organizar', situacao: 'simulação', mes: '2027-05', deQuem: 'Casal' }, o);
const gasto = (dono, o) => Object.assign({ codigo: R.novoCodigo('P'), nome: 'Frete', categoria: 'Compras', valor: 800, deQuem: 'Casal', ligado: 'não', plano: dono ? dono.codigo : '', jeito: 'uma vez', sentido: 'sai', meses: 0 }, o);
const solto = o => Object.assign({ codigo: R.novoCodigo('P'), nome: 'Sofá', categoria: 'Compras', valor: 4500, data: '2026-12-20', conta: 'C6 Geovana', parcelas: 6, deQuem: 'Casal', ligado: 'sim' }, o);
const despesa = o => Object.assign({ codigo: R.novoCodigo('L'), data: '2026-12-04', tipo: 'despesa', nome: 'Carrefour', categoria: 'Alimentação', valor: 400, conta: 'Inter Eduardo', deQuem: 'Casal', parteE: 200, parteG: 200, situacao: 'efetivado' }, o);
const inserir = (aba, dados, g) => S.opInserir(aba, dados, g);
const col = (amb, aba, nome) => amb.aba(aba).cabecalho().indexOf(nome) + 1;
const linhaDe = (amb, aba, codigo) => amb.aba(aba).dados.findIndex(r => r[0] === codigo) + 1;
const celula = (amb, aba, codigo, nome) => amb.aba(aba).celula(linhaDe(amb, aba, codigo), col(amb, aba, nome));

// Volta a planilha para como ela era: sem a aba e sem as colunas dos planos.
function comoEraAntes(amb) {
  amb.planilha.deleteSheet(amb.aba('planos'));
  Object.keys(NOVAS).forEach(nome => {
    const aba = amb.aba(nome), tirar = NOVAS[nome].map(c => aba.cabecalho().indexOf(c)).sort((a, b) => b - a);
    aba.dados.forEach(l => tirar.forEach(i => { if (i < l.length) l.splice(i, 1); }));
  });
}

test('planilha de antes dos planos: a aba e as colunas entram sozinhas, nenhuma linha muda e nenhuma impressão muda', () => {
  const { amb, edu } = montar();
  edu.fazer([inserir('planejados', solto(), 'a'), inserir('planejados', solto({ nome: 'Viagem', ligado: 'não' }), 'b'), inserir('lancamentos', despesa(), 'd')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  comoEraAntes(amb);
  const antes = {}, fps = {};
  ['planejados', 'lançamentos'].forEach(n => { antes[n] = amb.aba(n).dados.map(l => JSON.stringify(l)); });
  ['planejados', 'lancamentos'].forEach(a => Object.values(edu.estado.servidor[a]).forEach(l => { fps[l.codigo] = l._fp; }));
  amb.props.VERSAO_DADOS = 'outra';
  const r = new Celular(amb, 'Geovana').ler();
  Object.keys(NOVAS).forEach(n => {
    const agora = amb.aba(n), cab = agora.cabecalho();
    assert.deepEqual(cab.slice(-NOVAS[n].length), NOVAS[n], 'as colunas entram no fim da aba ' + n);
    agora.dados.slice(1).forEach((l, i) => assert.equal(JSON.stringify(l.slice(0, cab.length - NOVAS[n].length)), antes[n][i + 1], 'linha de ' + n));
  });
  assert.ok(amb.aba('planos'));
  r.abas.planejados.linhas.concat(r.abas.lancamentos.linhas).forEach(l => assert.equal(l._fp, fps[l.codigo], 'a impressão não muda: ' + l.nome));
  assert.deepEqual(new Celular(amb, 'Eduardo').ler().abas.planos.linhas, []);
});

test('gravação na fila de antes do script novo entra sem conflito', () => {
  const { amb, edu, geo } = montar();
  const p = solto(), l = despesa();
  edu.fazer([inserir('planejados', p, 'a'), inserir('lancamentos', l, 'b')]);
  edu.enviar();
  geo.ler();
  geo.fazer([geo.mudar('planejados', p.codigo, { valor: 4000 }, 'x'), geo.mudar('lancamentos', l.codigo, { valor: 300, parteE: 150, parteG: 150 }, 'y')]);
  comoEraAntes(amb);
  const r = geo.enviar();
  assert.deepEqual([r.aplicados, r.conflitos], [['x', 'y'], []]);
  assert.equal(celula(amb, 'planejados', p.codigo, 'valor estimado'), 4000);
});

test('tela de antes com script novo: não recebe os planos nem os gastos deles, e o que é dela continua', () => {
  const { amb, edu } = montar();
  const n = plano({ situacao: 'valendo' }), g = gasto(n), s = solto(), l = despesa({ plano: g.codigo });
  edu.fazer([inserir('planos', n, 'a'), inserir('planejados', g, 'a'), inserir('planejados', s, 'b'), inserir('lancamentos', l, 'c')]);
  assert.deepEqual(edu.enviar().conflitos, []);
  const velha = new Antigo(amb, 'Geovana'), r = velha.ler();
  assert.equal(r.abas.planos, undefined);
  assert.deepEqual(r.abas.planejados.linhas.map(x => x.codigo), [s.codigo]);
  // Nada muda de novo na segunda leitura: as somas batem com o que ela tem.
  assert.deepEqual(velha.ler().abas.planejados.trocados, []);
  // Ela muda o valor do lançamento que é de um plano: o código do plano continua lá.
  const op = velha.mudar('lancamentos', l.codigo, { valor: 410, parteE: 205, parteG: 205 }, 'v');
  velha.fazer([op]);
  assert.deepEqual(velha.enviar().conflitos, []);
  assert.deepEqual([celula(amb, 'lançamentos', l.codigo, 'valor'), celula(amb, 'lançamentos', l.codigo, 'plano')], [410, g.codigo]);
  // O mesmo pedido mandado de novo, porque a resposta se perdeu, não vira conflito.
  const outra = velha.pedir({ acao: 'gravar', ops: [Object.assign({}, op, { base: undefined })] });
  assert.deepEqual([outra.aplicados, outra.conflitos], [['v'], []]);
  // Quando a tela nova chega nesse celular, os planos vêm inteiros.
  const nova = new Celular(amb, 'Geovana');
  nova.estado = velha.estado;
  nova.ler();
  assert.deepEqual(nova.ctx().planos.map(p => [p.nome, p._valendo, p.gastos.length]), [['Mudança', true, 1], ['Sofá', true, 1]]);
});

test('tela nova com script de antes: os gastos soltos continuam, e o app sabe que não pode criar plano', () => {
  const { amb, edu } = montar();
  edu.fazer([inserir('planejados', solto(), 'a')]);
  edu.enviar();
  const estado = JSON.parse(JSON.stringify(edu.estado));
  delete estado.servidor.planos;
  const e = S.completarEstado(estado);
  S.guardarAbasDoScript(e, { lancamentos: 1, planejados: 1 });
  assert.deepEqual([S.scriptConhece(e, 'planos'), S.scriptConhece(e, 'planejados')], [false, true]);
  const c = R.criarContexto(S.abasParaRegras(S.vista(e)), '2026-12-04');
  assert.deepEqual(c.planos.map(p => [p.nome, p.solto, p._valendo]), [['Sofá', true, true]]);
  assert.ok(amb);
});

test('os dois confirmando o mesmo gasto ao mesmo tempo: entra um só', () => {
  const { amb, edu, geo } = montar();
  const n = plano({ situacao: 'valendo' }), g = gasto(n);
  edu.fazer([inserir('planos', n, 'a'), inserir('planejados', g, 'a')]);
  edu.enviar();
  geo.ler();
  const confirmar = (cel, conta) => {
    const l = despesa({ nome: 'Frete', categoria: 'Compras', valor: 750, parteE: 375, parteG: 375, conta, plano: g.codigo });
    return cel.fazer([inserir('lancamentos', l, 'conf' + cel.quem), cel.mudar('planejados', g.codigo, { lancamento: l.codigo }, 'conf' + cel.quem)]).enviar();
  };
  assert.deepEqual(confirmar(edu, 'Inter Eduardo').conflitos, []);
  const r = confirmar(geo, 'Nubank Geovana');
  assert.deepEqual([r.aplicados, r.sobraram.map(x => [x.aba, x.motivo])], [[], [['planejados', 'mudou']]]);
  assert.equal(amb.aba('lançamentos').getLastRow(), 2);
  assert.equal(R.resumoDoPlano(geo.ctx(), geo.ctx().planos[0]).saiu, 75000);
});

test('os dois confirmando o mesmo mês de um gasto de todo mês: entra um só', () => {
  const { amb, edu, geo } = montar();
  const n = plano({ situacao: 'valendo', mes: '2026-12' }), g = gasto(n, { jeito: 'todo mês', nome: 'Curso' });
  edu.fazer([inserir('planos', n, 'a'), inserir('planejados', g, 'a')]);
  edu.enviar();
  geo.ler();
  const confirmar = (cel, valor) => cel.fazer([inserir('lancamentos', despesa({ codigo: 'L' + g.codigo + '202612', nome: 'Curso', categoria: 'Compras', valor, parteE: valor / 2, parteG: valor / 2, plano: g.codigo }), 'm' + cel.quem)]).enviar();
  assert.deepEqual(confirmar(edu, 800).conflitos, []);
  assert.deepEqual(confirmar(geo, 780).conflitos.map(x => x.motivo), ['existe']);
  assert.equal(amb.aba('lançamentos').getLastRow(), 2);
  assert.deepEqual(R.planejadosVirtuais(edu.ctx(), '2026-12-01', '2027-01-31').map(i => i.data), ['2027-01-31']);
});

test('renomear conta, cartão e categoria leva o nome novo para os planos', () => {
  const { amb, edu } = montar();
  const e = plano({ nome: 'Apartamento', tipo: 'escolher', categoria: 'Moradia' }), n = plano(), g = gasto(n, { conta: 'C6 Geovana', parcelas: 4 }), h = gasto(n, { conta: 'Inter Eduardo', categoria: 'Moradia' });
  edu.fazer([inserir('planos', e, 'a'), inserir('planos', n, 'a'), inserir('planejados', g, 'a'), inserir('planejados', h, 'a')]);
  edu.enviar();
  edu.fazer([S.opRenomear(edu.estado, 'cartoes', 'C6 Geovana', 'Preto', 'r1'), S.opRenomear(edu.estado, 'contas', 'Inter Eduardo', 'Laranjinha', 'r2'), S.opRenomear(edu.estado, 'categorias', 'Moradia', 'Casa', 'r3')]);
  const confere = () => assert.deepEqual([edu.linha('planejados', g.codigo).conta, edu.linha('planejados', h.codigo).conta, edu.linha('planejados', h.codigo).categoria, edu.linha('planos', e.codigo).categoria], ['Preto', 'Laranjinha', 'Casa', 'Casa']);
  confere();
  assert.deepEqual(edu.enviar().conflitos, []);
  edu.ler();
  confere();
  assert.deepEqual([celula(amb, 'planos', e.codigo, 'categoria'), edu.ctx().problemas], ['Casa', []]);
  // Trocado à mão, na própria planilha, também.
  amb.editar('categorias', linhaDe(amb, 'categorias', 'Casa'), 1, [['Lar']]);
  assert.equal(celula(amb, 'planos', e.codigo, 'categoria'), 'Lar');
});

test('plano escrito à mão ganha código e nasce como simulação; linha com problema fica vermelha', () => {
  const { amb, edu } = montar(), aba = amb.aba('planos');
  amb.editar('planos', 2, 2, [['Reforma', 'organizar', '']]);
  amb.editar('planos', 3, 2, [['Viagem', 'juntar', '']]);
  assert.match(String(aba.linha(2)[0]), /^N[2-9A-Z]{8}$/);
  assert.deepEqual([aba.celula(2, col(amb, 'planos', 'situação')), aba.celula(2, col(amb, 'planos', 'alterado por'))], ['simulação', 'Eduardo']);
  edu.ler();
  const c = edu.ctx();
  assert.deepEqual(c.planos.map(p => [p.nome, p._valendo]), [['Reforma', false]]);
  assert.deepEqual(c.problemas.map(p => [p.aba, p.linha]), [['planos', 3]]);
  assert.deepEqual([aba.getRange(2, 1).getBackgrounds()[0][0], aba.getRange(3, 1).getBackgrounds()[0][0]], ['#ffffff', '#fbe3e1']);
  amb.contexto.verProblemas();
  assert.match(amb.ui.alertas.pop()[1], /Aba planos, linha 3 \(Viagem\)/);
});

test('mexer no mesmo plano em celulares diferentes: coisas diferentes se juntam', () => {
  const { amb, edu, geo } = montar(), n = plano();
  edu.fazer([inserir('planos', n, 'a')]);
  edu.enviar();
  geo.ler();
  edu.fazer([edu.mudar('planos', n.codigo, { mes: '2027-07' }, 'e')]);
  edu.enviar();
  geo.fazer([geo.mudar('planos', n.codigo, { situacao: 'valendo' }, 'g')]);
  // O primeiro envio volta com a linha nova, e o segundo vai por cima dela.
  geo.enviar();
  assert.deepEqual(geo.enviar().conflitos, []);
  const [p] = geo.ctx().planos;
  assert.deepEqual([p.mes, p._valendo, celula(amb, 'planos', n.codigo, 'situação')], ['2027-07', true, 'valendo']);
});

test('apagar dados de teste leva os planos junto', () => {
  const { amb, edu } = montar(), n = plano();
  edu.fazer([inserir('planos', n, 'a'), inserir('planejados', gasto(n), 'a')]);
  edu.enviar();
  amb.contexto.apagarDadosDeTeste();
  assert.deepEqual([amb.aba('planos').getLastRow(), amb.aba('planejados').getLastRow()], [1, 1]);
});
