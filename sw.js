/* Che nota è?: il gioco funziona anche senza internet.
   - Tiene una copia completa dei file del gioco (solo questi, solo nella sua cartella) in una cache "chenota-<numero>".
   - Apre sempre la copia: così si apre subito, anche senza rete, e una partita non viene mai interrotta.
   - Quando c'è internet, a ogni apertura guarda se index.html è cambiato. Se sì, scarica tutti i file in una copia nuova
     e completa; dalla prossima apertura si usa quella, e la copia vecchia si toglie.
   - Non tocca mai i profili (stanno nel localStorage della pagina, non qui) e non cancella dati di altri siti:
     toglie solo le proprie copie vecchie, quelle che si chiamano "chenota-<numero>". */
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'fonts/lexend-latin.woff2', 'fonts/lexend-latin-ext.woff2'];
const HERE = new URL('./', self.location).href;
const OURS = k => /^chenota-\d+$/.test(k);

// la copia in uso: la più recente che è completa (ha il segno "__completa")
async function current() {
  const ks = (await caches.keys()).filter(OURS).sort((a, b) => b.slice(8) - a.slice(8));
  for (const k of ks) { const c = await caches.open(k); if (await c.match('__completa')) return c }
  return null;
}
// una copia nuova di tutti i file; se manca anche un solo file non si usa, e resta quella di prima
let busy = null;
function fill() {
  if (busy) return busy;
  busy = (async () => {
    const got = [];
    for (const f of FILES) { const r = await fetch(new Request(f, {cache: 'no-cache'})); if (!r.ok) throw new Error(f); got.push([f, await r.blob(), new Headers(r.headers)]) }
    const name = 'chenota-' + Date.now(), c = await caches.open(name);
    for (const [f, b, h] of got) await c.put(f, new Response(b, {headers: h}));
    await c.put('__completa', new Response('1'));
    // le copie vecchie si tolgono: una pagina già aperta continua con quello che ha
    for (const k of await caches.keys()) if (OURS(k) && k !== name) await caches.delete(k);
  })().finally(() => { busy = null });
  return busy;
}

self.addEventListener('install', e => { e.waitUntil(fill()) });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()) });

self.addEventListener('fetch', e => {
  const req = e.request;
  // solo le richieste GET dei file di questa cartella; tutto il resto passa com'è
  if (req.method !== 'GET' || !req.url.startsWith(HERE)) return;
  const path = new URL(req.url).pathname, page = req.mode === 'navigate' || path.endsWith('/index.html') || req.url === HERE;
  // la pagina: ./, ./index.html e ./?x sono la stessa pagina
  const key = page ? 'index.html' : req;
  e.respondWith((async () => {
    const c = await current(), old = c && await c.match(key, {ignoreSearch: page});
    // quando si apre la pagina si guarda, intanto, se c'è una versione nuova
    if (page) e.waitUntil(check(c).catch(() => {}));
    if (old) return old;
    const r = await fetch(req);
    if (c && r.ok && !page) await c.put(req, r.clone()).catch(() => {});
    return r;
  })());
});

// c'è una versione nuova? si confronta index.html con quello della copia
async function check(c) {
  const r = await fetch(new Request('index.html', {cache: 'no-cache'}));
  if (!r.ok) return;
  const now = await r.text(), was = c && await c.match('index.html');
  if (!was || now !== await was.text()) await fill();
}
