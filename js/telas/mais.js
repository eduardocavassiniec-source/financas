// Mais: recorrências, planejados, categorias, cadastros, configurações e problemas da planilha.

import { R, esc, ICONE, horaSP } from '../formato.js';
import { aindaAcontece } from '../mudar-recorrencia.js';
import { quantasConfirmadas } from './recorrentes-do-mes.js';
import * as Dados from '../dados.js';
import * as Conferencia from '../conferencia.js';

function opcao(rota, titulo, sub, acao = 'ir') {
  return `<button class="item" data-acao="${acao}" data-rota="${rota}"><span class="meio"><span class="nome">${esc(titulo)}</span>${sub ? `<span class="lbl">${esc(sub)}</span>` : ''}</span><span class="chevron">${ICONE.chevron}</span></button>`;
}

export function render(app) {
  const ctx = app.ctx;
  const nRec = ctx.recs.filter(r => aindaAcontece(ctx, r)).length;
  const mesHoje = app.hoje.slice(0, 7), confirmadas = quantasConfirmadas(app, mesHoje, app.quemVe);
  const nProb = ctx.problemas.length;
  const ponto = ctx.config.ponto;
  const nLig = ctx.planejados.filter(p => p._ligado && !p._lancado).length;
  const nDes = ctx.planejados.filter(p => !p._ligado && !p._lancado).length;
  const subPlan = [nLig ? (nLig === 1 ? '1 ligado' : nLig + ' ligados') : '', nDes ? (nDes === 1 ? '1 desligado' : nDes + ' desligados') : '']
    .filter(Boolean).join(', ') || 'para viagem ou compra grande';
  return `<div class="tela com-topo"><section class="topo" aria-label="Quem é você"><h1>Mais</h1><p class="lbl">Você está como ${esc(app.pessoa)}</p></section>
    <div class="papel">
      ${app.linhaSituacao()}
      <div class="lista opcoes">
        ${opcao('recorrencias', 'Recorrências', confirmadas ? confirmadas + ' em ' + R.nomeDoMes(mesHoje).split(' de ')[0] : nRec === 1 ? '1 ativa' : nRec + ' ativas', 'recorrencias')}
        ${opcao('planejados', 'Planejados', subPlan)}
        ${opcao('categorias', 'Categorias', ctx.listaCategorias.filter(c => c.ativa).length + ' em uso')}
        ${opcao('cadastro', 'Contas e cartões', 'cadastrar, mudar limite, arquivar')}
        ${Conferencia.banco() ? opcao('conferir', 'Conferir com o banco', Conferencia.resumo(app)) : ''}
        ${opcao('configuracoes', 'Configurações', 'divisão padrão, ponto de partida, quem é você')}
        ${opcao('problemas', 'Problemas da planilha', nProb ? (nProb === 1 ? '1 linha fora das contas' : nProb + ' linhas fora das contas') : 'nenhum')}
        ${opcao('ponto', 'Ponto de partida', ponto ? 'feito em ' + ponto.split('-').reverse().join('/') : 'para trocar o Balance pelo app')}
      </div>
      <div class="lista opcoes">
        ${opcao('', 'Atualizar agora', 'traz o que mudou na planilha', 'atualizar')}
        ${opcao('', 'Trazer a planilha inteira de novo', 'se algo parecer fora do lugar', 'releitura')}
        ${opcao('', 'Boas-vindas', 'ver de novo a tela de boas-vindas', 'boas-vindas')}
      </div>
      <p class="lbl centro">Versão ${esc(app.versao)}.${Dados.situacao.quando ? ' Atualizado às ' + horaSP(Dados.situacao.quando) + '.' : ''}</p>
    </div>
  </div>`;
}

export const acoes = {
  // Abre no mês de hoje, que é o da conta mostrada na linha.
  recorrencias(app) { app.mes = app.hoje.slice(0, 7); app.ir('recorrencias'); },
  async releitura(app) {
    await app.atualizarPeloUsuario(() => Dados.releituraCompleta());
    app.recado(Dados.situacao.tipo === 'ok' ? 'Pronto, tudo igual à planilha.' : 'Não deu agora: ' + Dados.situacao.texto);
  },
  'boas-vindas'(app) { import('../app.js').then(m => m.boasVindas(app)); }
};
