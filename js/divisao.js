// Que divisão está por trás dos centavos gravados. Um gasto do casal de R$ 77,77 fica
// 38,89 e 38,88: a conta de volta dá 50,01%, e gravar de novo com isso passaria um
// centavo de um para o outro a cada vez.

import { R } from './formato.js';

// A fração do Eduardo num gasto do casal, a partir das partes gravadas. "linhas" traz o
// valor e a parte dele em centavos, sem sinal: uma linha só ou as parcelas da compra.
// Vale o percentual redondo que dá essas partes; sem nenhum, a proporção exata.
export function fracaoDasPartes(linhas, padrao, pagador) {
  const total = linhas.reduce((s, l) => s + l.v, 0), pct = linhas.reduce((s, l) => s + l.e, 0) / total * 100;
  const da = (p, folga) => linhas.every(l => Math.abs(R.dividir(l.v, p / 100, pagador).e - l.e) <= folga);
  // A folga é o centavo que sobra, quando ele ficou com o outro. A divisão de sempre vem antes.
  const achar = redondos => [0, 1].map(folga => redondos.find(p => da(p, folga))).find(p => p !== undefined);
  let achou = achar([padrao, 50]);
  if (achou === undefined) achou = achar([Math.round(pct / 10) * 10, Math.round(pct / 5) * 5, Math.floor(pct), Math.ceil(pct)]);
  return achou !== undefined ? achou / 100 : pct / 100;
}

// As partes de um lançamento que ganhou outro valor, na mesma divisão de antes.
export function partesNoValor(valorCent, l, padrao, pagador) {
  const e = R.cent(l.parteE), g = R.cent(l.parteG), antes = e + g;
  if (valorCent === antes) return { e, g };
  const frac = l.deQuem !== R.CASAL || !antes ? R.fracaoPadrao(l.deQuem, padrao) : fracaoDasPartes([{ v: Math.abs(antes), e: Math.abs(e) }], padrao, pagador);
  return R.dividir(valorCent, frac, pagador);
}
