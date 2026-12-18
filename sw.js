// Service worker: guarda o app para abrir sem internet. Gerado por gerar_sw.py; a versão muda quando
// qualquer arquivo do app muda, e então o navegador baixa tudo de novo e apaga o cache antigo.
const VERSAO = "6d2a55a06d";
const APP = `app-${VERSAO}`, PESADOS = "modelos-v1";
const ARQUIVOS = [
"./",
"index.html",
"manifest.webmanifest",
"css/app.css",
"js/analise.js",
"js/aovivo.js",
"js/app.js",
"js/catalogo.js",
"js/db.js",
"js/desenho.js",
"js/exemplo.js",
"js/figuras.js",
"js/graficos.js",
"js/laudo.js",
"js/laudo_condicao.js",
"js/motor/adm.js",
"js/motor/analisar.js",
"js/motor/bateria.js",
"js/motor/biomec.js",
"js/motor/calculadora.js",
"js/motor/ciclo.js",
"js/motor/condicoes.js",
"js/motor/conteudo.js",
"js/motor/evolucao.js",
"js/motor/livre.js",
"js/motor/mao.js",
"js/motor/np.js",
"js/motor/pose.js",
"js/motor/protocolos/ckcuest.js",
"js/motor/protocolos/corrida.js",
"js/motor/protocolos/elevacao_calcanhar.js",
"js/motor/protocolos/lunge_test.js",
"js/motor/protocolos/marcha.js",
"js/motor/protocolos/ombro_elevacao.js",
"js/motor/protocolos/salto_vertical.js",
"js/motor/protocolos/saltos_horizontais.js",
"js/motor/protocolos/step_down.js",
"js/motor/protocolos/y_balance.js",
"js/motor/questionarios.js",
"js/nuvem.js",
"js/pdf_forca.js",
"js/rastreio.js",
"js/relogio.js",
"js/sinc.js",
"js/telas/avaliar.js",
"js/telas/camera.js",
"js/telas/comparar.js",
"js/telas/comum.js",
"js/telas/condicao.js",
"js/telas/conta.js",
"js/telas/documentos.js",
"js/telas/goniometro.js",
"js/telas/livre.js",
"js/telas/mao.js",
"js/telas/medidas.js",
"js/telas/pacientes.js",
"js/telas/resultado.js",
"js/util.js",
"conteudo/achados.json",
"conteudo/baterias.json",
"conteudo/condicoes.json",
"conteudo/questionarios.json",
"conteudo/testes.json",
"fontes/Archivo-ExtraBold.ttf",
"fontes/Archivo-Regular.ttf",
"fontes/Archivo-SemiBold.ttf",
"fontes/Archivo-Titulo.ttf",
"icones/icone-180.png",
"icones/icone-192.png",
"icones/icone-512.png",
"icones/icone-maskable-512.png",
"icones/icone.svg",
"vendor/mediapipe/vision_bundle.mjs"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== PESADOS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  // modelos (do corpo e da mão), o wasm do MediaPipe e o leitor de PDF (pasta com a versão): grandes e fixos,
  // ficam guardados depois do primeiro uso
  if (/\/(modelos|vendor\/mediapipe\/wasm|vendor\/pdfjs-[\d.]+|exemplos)\//.test(u.pathname)) {
    e.respondWith(caches.open(PESADOS).then(async c => {
      const achado = await c.match(r);
      if (achado) return achado;
      const resp = await fetch(r);
      if (resp.ok && resp.status === 200) c.put(r, resp.clone());
      return resp;
    }));
    return;
  }
  // páginas: rede primeiro (pega a versão nova), cache sem internet
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).catch(() => caches.match("./", { ignoreSearch: true })));
    return;
  }
  // resto do app: cache primeiro, rede se faltar
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(achado => achado || fetch(r).then(resp => {
    if (resp.ok && resp.status === 200) { const copia = resp.clone(); caches.open(APP).then(c => c.put(r, copia)); }
    return resp;
  })));
});
