// Guarda as telas no celular para o app abrir na hora, mesmo sem internet.
// A cada publicação, mude a VERSAO (a mesma de js/config.js): é ela que faz
// os celulares baixarem a versão nova.
const VERSAO = '2026-12-29.6';
const CACHE = 'financas-' + VERSAO;
const ARQUIVOS = [
  './', 'index.html', 'estilo.css', 'manifest.webmanifest',
  'js/regras.js', 'js/app.js', 'js/config.js', 'js/formato.js', 'js/icones.js', 'js/meses.js', 'js/vr.js', 'js/valor.js', 'js/dados.js', 'js/sincronia.js', 'js/acoes.js', 'js/mudar-recorrencia.js', 'js/repeticao.js', 'js/recorrentes.js', 'js/divisao.js', 'js/repetir-lancamento.js', 'js/planos.js', 'js/avisos.js', 'js/conferir.js', 'js/conferencia.js',
  'js/telas/comum.js', 'js/telas/inicio.js', 'js/telas/lancamentos.js', 'js/telas/contas.js', 'js/telas/mais.js',
  'js/telas/divida.js', 'js/telas/lancar.js', 'js/telas/recorrencias.js', 'js/telas/recorrentes-do-mes.js', 'js/telas/cadastros.js', 'js/telas/ponto.js',
  'js/telas/entrada.js', 'js/telas/categoria.js', 'js/telas/planos.js', 'js/telas/plano.js', 'js/telas/plano-form.js', 'js/telas/linha-do-tempo.js', 'js/telas/mes-aberto.js', 'js/telas/tetos.js', 'js/telas/conferir.js',
  'fontes/Figtree.woff2',
  'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/atalho-lancar-96.png', 'icones/aviso-96.png'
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

// Aviso que chegou: quem escreveu foi o script da planilha. Os iPhones mais novos mostram e
// abrem sozinhos, sem passar por aqui. Todo aviso tem de aparecer, senão o celular corta.
self.addEventListener('push', ev => {
  let n = {};
  try { n = ev.data.json().notification || {}; } catch (e) { /* sem texto */ }
  ev.waitUntil(self.registration.showNotification(n.title || 'Finanças do casal', {
    body: n.body || 'Tem novidade no app.', lang: n.lang || 'pt-BR', icon: 'icones/icone-192.png', badge: 'icones/aviso-96.png',
    // O aviso novo toma o lugar do que tem a mesma etiqueta, e avisa de novo.
    tag: n.tag || '', renotify: !!n.tag, data: { endereco: n.navigate || './' }
  }));
});

// O toque abre o que o aviso mostra, no app que já está aberto ou num novo.
self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const endereco = new URL((ev.notification.data || {}).endereco || './', self.registration.scope).href;
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(janelas => {
    if (!janelas.length) return self.clients.openWindow(endereco);
    janelas[0].postMessage({ tipo: 'abrir', endereco });
    return janelas[0].focus();
  }));
});
