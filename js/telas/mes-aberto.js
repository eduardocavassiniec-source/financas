// O mês em detalhe: com quanto ele começa, cada parte do que entra, do que sai e do que é
// guardado, e com quanto fecha. Tocar numa parte mostra o que há nela, e tocar num item
// abre o lançamento, a fatura ou a categoria. O VR vai à parte, porque não entra no saldo.

import { R, esc, moeda, dataCurta, ICONE } from '../formato.js';
import { textoDeCentavos } from '../valor.js';
import { topoVolta, linhaMesVisao, nadaAqui, comArtigo, doDono } from './comum.js';
import { acharGasto } from '../planos.js';
import * as Acoes from '../acoes.js';

const soNome = mes => R.nomeDoMes(mes).split(' de ')[0];
const sinal = lado => (lado === 'entra' ? '+ ' : '\u2212 ');
const linha = (nome, valor, classe = '') => `<p class="ma-linha${classe}"><span>${esc(nome)}</span><span class="num">${valor}</span></p>`;

// Por que o gasto pela média tira esse valor do saldo: a média, o que já foi gasto dela e
// o que costuma ir no VR.
function sobreAMedia(app, p) {
  if (p.doSaldo < 0) return `sai do seu VR, e a parte ${doDono(app.outra)} volta para você`;
  const noVR = p.falta - p.doSaldo, comeco = app.quemVe ? 'a sua parte da média de ' : p.lancado > 0 ? `faltam ${moeda(p.falta)} da média de ` : 'média de ';
  return comeco + moeda(p.media) + (noVR > 0 ? `, com ${moeda(noVR)} no VR` : '');
}

// O nome, a linha de baixo e o que o toque abre.
function oQueE(app, p, i) {
  if (i.media) return [i.nome, sobreAMedia(app, i.media), `data-acao="ir" data-rota="categoria/${esc(encodeURIComponent(i.media.nome))}"`];
  if (i.cartao) {
    const n = R.faturaDoCartao(app.ctx, i.cartao, i.fatura).itens.length;
    return [i.nome, `${dataCurta(i.data)} · ${n} ${n === 1 ? 'lançamento' : 'lançamentos'}`, `data-acao="ver-fatura" data-cartao="${esc(i.cartao)}" data-mes="${esc(i.fatura)}"`];
  }
  if (i.juntar) return [i.nome, 'falta guardar para o plano', `data-acao="ir" data-rota="plano/${esc(encodeURIComponent(i.juntar))}"`];
  if (i.pessoa) return ['Falta guardar', `${i.guarda}% do que ${app.quemVe ? 'você' : comArtigo(i.pessoa)} recebe`, ''];
  if (i.divida) return [app.mes > app.hoje.slice(0, 7) ? 'Parcelas de compras já feitas' : p.lado === 'entra' ? `O que ${comArtigo(app.outra)} deve a você hoje` : `O que você deve ${app.outra === 'Geovana' ? 'à Geovana' : 'ao Eduardo'} hoje`, '', ''];
  if (!i.codigo) return [i.nome, '', ''];
  const parte = Math.abs(i.v) === Math.abs(i.inteiro) ? '' : p.nome !== 'Acerto entre vocês' ? 'sua parte de ' + moeda(Math.abs(i.inteiro)) : p.lado === 'entra' ? 'a parte ' + doDono(app.outra) : 'a sua parte';
  const gasto = i.plano && acharGasto(app.ctx, i.plano), plano = gasto && !gasto._plano.solto ? gasto._plano.nome : '';
  return [i.nome, [plano, i.mesSo ? '' : dataCurta(i.data), parte || (plano ? '' : i.conta)].filter(Boolean).join(' · '), `data-acao="abrir-item" data-codigo="${esc(i.codigo)}"`];
}

function item(app, p, i) {
  const [nome, sub, abre] = oQueE(app, p, i), tag = abre ? 'button' : 'div';
  // O que vai no sentido contrário da parte leva o sinal, para a soma fazer sentido.
  const valor = (i.v < 0 ? sinal(p.lado === 'entra' ? 'sai' : 'entra') : '') + textoDeCentavos(Math.abs(i.v));
  return `<${tag} class="ma-item" ${abre}><span class="texto"><span>${esc(nome)}</span>${sub ? `<span class="lbl">${esc(sub).replace(/R\$ /g, 'R$\u00a0')}</span>` : ''}</span><span class="num">${valor}</span></${tag}>`;
}

const chaveDaParte = p => p.lado + ' ' + p.nome;
function parte(app, p) {
  const chave = chaveDaParte(p), aberta = (app._partesAbertas || {})[chave];
  return `<details class="ma-parte" data-parte="${esc(chave)}"${aberta ? ' open' : ''}><summary class="ma-linha"><span><span class="cas-chave cas-${p.lado}"></span>${esc(p.nome)}</span><span class="num">${sinal(p.lado)}${textoDeCentavos(p.v)}</span><span class="chevron">${ICONE.baixo}</span></summary>
    <div class="ma-itens">${p.itens.map(i => item(app, p, i)).join('')}</div></details>`;
}

// A sobra do mês anterior só existe no VR que acumula: na visão do casal, a linha diz de quem é.
function cartaoVR(app, vr, passado) {
  const menos = v => '\u2212 ' + textoDeCentavos(v), comSinal = v => (v < 0 ? menos(-v) : textoDeCentavos(v));
  return `<section class="cartao" aria-label="VR"><div><h2>VR</h2><p class="lbl">fora do saldo, porque não paga conta nem fatura</p></div>
    <div>${vr.antes ? linha(`${vr.antes < 0 ? 'Faltou em' : 'Veio de'} ${soNome(R.somaMesesAoMes(app.mes, -1))}${app.quemVe ? '' : ', no da Geovana'}`, comSinal(vr.antes)) : ''}${vr.ajuste ? linha('Ajuste do saldo', comSinal(vr.ajuste)) : ''}${linha(passado ? 'Entrou' : 'Entra', textoDeCentavos(vr.entra))}${vr.gasto ? linha(passado ? 'Gasto' : 'Já lançado', menos(vr.gasto)) : ''}${vr.media.map(m => linha(m.nome + ', pela média', menos(m.v))).join('')}
      ${linha(vr.resta < 0 ? (passado ? 'Passou' : 'Deve faltar') : passado ? 'Sobrou' : 'Deve sobrar', moeda(Math.abs(vr.resta)), ' forte')}</div></section>`;
}

export function render(app) {
  const m = R.mesAberto(app.ctx, app.mes, app.quemVe), fecha = m && m.passado ? 'Fechou com' : 'Deve fechar com';
  const topo = topoVolta('O mês em detalhe', 'linha-do-tempo', '', linhaMesVisao(app) + (m ? `<section class="resumo" aria-label="Saldo no fim do mês"><p class="rotulo">${fecha}</p><p class="numero medio">${moeda(m.saldo)}</p></section>` : ''));
  if (!m) return `<div class="tela sem-barra">${topo}${nadaAqui(`O Mês a mês não tem ${soNome(app.mes)}.`)}</div>`;
  return `<div class="tela sem-barra">${topo}
    ${app.linhaSituacao()}
    <section class="cartao" aria-label="A soma do mês"><div>
      ${linha('Começa com', moeda(m.inicio), ' forte')}
      ${m.partes.map(p => parte(app, p)).join('') || '<p class="vazio">Nada entra nem sai neste mês.</p>'}
      ${linha(fecha, moeda(m.saldo), ' forte')}</div>
    </section>
    ${m.vr ? cartaoVR(app, m.vr, m.passado) : ''}
    <button class="botao-texto" data-acao="ver-no-inicio">Ver ${esc(soNome(app.mes))} no Início</button>
  </div>`;
}

// A parte aberta continua aberta ao trocar de mês e na volta de um lançamento.
export function aoMontar(app, raiz) {
  raiz.querySelectorAll('.ma-parte').forEach(d => d.addEventListener('toggle', () => { (app._partesAbertas = app._partesAbertas || {})[d.dataset.parte] = d.open; }));
}

export const acoes = {
  'ver-no-inicio'(app) { app.ir('inicio'); },
  'ver-fatura'(app, alvo) { Acoes.itensDaFatura(app, alvo.dataset.cartao, alvo.dataset.mes); }
};
