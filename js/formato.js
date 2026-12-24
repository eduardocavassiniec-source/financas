// Como números, datas e textos aparecem na tela.

export { ICONE, iconeDaCategoria } from './icones.js';

export const R = globalThis.Regras;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ESCAPES[c]); }

const FMT_MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function moeda(cent) { return FMT_MOEDA.format((cent || 0) / 100).replace(/\s/g, ' '); }

export function dataBR(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
export function dataCurta(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; }
export function maiuscula(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
export function nomeMes(mes) { return maiuscula(R.nomeDoMes(mes)); }
export function mesCurto(mes) { return R.mesCurto(mes); }

const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export function diaDaSemana(d) { return SEMANA[new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay()]; }

export function rotuloDoDia(d, hoje) {
  const dif = R.difDias(d, hoje);
  if (dif === 0) return 'Hoje, ' + dataCurta(d);
  if (dif === 1) return 'Ontem, ' + dataCurta(d);
  if (dif === -1) return 'Amanhã, ' + dataCurta(d);
  return diaDaSemana(d) + ', ' + dataCurta(d);
}

export function rotuloData(d, hoje) {
  if (d === hoje) return 'Hoje, ' + dataBR(d);
  if (R.difDias(d, hoje) === 1) return 'Ontem, ' + dataBR(d);
  return diaDaSemana(d) + ', ' + dataBR(d);
}

const FMT_HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export function hojeSP() { return FMT_HOJE.format(new Date()); }
const FMT_HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
export function horaSP(data) { return FMT_HORA.format(data); }

// Centavos digitados um a um, como nos apps de banco: 3 0 0 0 0 vira R$ 300,00.
export function centavosDeDigitos(texto) {
  const d = String(texto || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 11);
  return d ? parseInt(d, 10) : 0;
}

// Número digitado com vírgula: "1.234,56" ou "1234,5".
export function lerNumero(texto) {
  const n = R.num(String(texto || '').trim(), null);
  return n === null ? null : n;
}

export function rotuloDeQuem(item) {
  if (item.tipo === 'acerto') return 'acerto';
  if (item.tipo === 'transferência') return 'transferência';
  if (item.tipo === 'ajuste') return 'ajuste';
  if (item.tipo === 'pagamento de fatura') return 'pagamento';
  if (item.deQuem !== 'Casal') return item.deQuem || '';
  const e = item._e, g = item._g, t = e + g;
  if (!t) return 'Casal';
  const pe = Math.round(e / t * 100);
  return pe === 50 ? 'Casal' : 'Casal ' + pe + '/' + (100 - pe);
}
