// Guarda as telas no celular para o app abrir na hora, mesmo sem internet.
// A cada publicação, mude a VERSAO (a mesma de js/config.js): é ela que faz
// os celulares baixarem a versão nova.
const VERSAO = '2026-12-28.1';
const CACHE = 'financas-' + VERSAO;
const ARQUIVOS = [
  './', 'index.html', 'estilo.css', 'manifest.webmanifest',
  'js/regras.js', 'js/app.js', 'js/config.js', 'js/formato.js', 'js/icones.js', 'js/meses.js', 'js/vr.js', 'js/valor.js', 'js/dados.js', 'js/sincronia.js', 'js/acoes.js', 'js/mudar-recorrencia.js', 'js/repeticao.js', 'js/recorrentes.js', 'js/divisao.js', 'js/repetir-lancamento.js',
  'js/telas/comum.js', 'js/telas/inicio.js', 'js/telas/lancamentos.js', 'js/telas/contas.js', 'js/telas/mais.js',
  'js/telas/divida.js', 'js/telas/lancar.js', 'js/telas/recorrencias.js', 'js/telas/recorrentes-do-mes.js', 'js/telas/cadastros.js', 'js/telas/ponto.js',
  'js/telas/entrada.js', 'js/telas/categoria.js', 'js/telas/planejados.js', 'js/telas/linha-do-tempo.js',
  'fontes/Figtree.woff2',
  'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/atalho-lancar-96.png'
];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('financas-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', ev => {
  const url = new URL(ev.request.url);
  if (ev.request.method !== 'GET' || url.origin !== self.location.origin) return;
  ev.respondWith(caches.match(ev.request, { ignoreSearch: true }).then(r => r || fetch(ev.request)));
});
