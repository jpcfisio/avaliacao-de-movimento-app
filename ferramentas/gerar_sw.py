# gera sw.js com a lista de arquivos do app (rodar de novo quando mudar arquivos)
import os, sys, json, hashlib
raiz = sys.argv[1]
lista, h = [], hashlib.sha256()
for base in ["index.html", "manifest.webmanifest", "css", "js", "conteudo", "fontes", "icones", "vendor/mediapipe/vision_bundle.mjs"]:
    p = os.path.join(raiz, base)
    arqs = [p] if os.path.isfile(p) else [os.path.join(d, f) for d, _, fs in os.walk(p) for f in fs]
    for a in sorted(arqs):
        rel = os.path.relpath(a, raiz).replace(os.sep, "/")
        if rel.endswith((".md", ".txt", ".py")): continue
        lista.append(rel)
        h.update(rel.encode()); h.update(open(a, "rb").read())
versao = h.hexdigest()[:10]
sw = f'''// Service worker: guarda o app para abrir sem internet. Gerado por gerar_sw.py; a versão muda quando
// qualquer arquivo do app muda, e então o navegador baixa tudo de novo e apaga o cache antigo.
const VERSAO = "{versao}";
const APP = `app-${{VERSAO}}`, PESADOS = "modelos-v1";
const ARQUIVOS = {json.dumps(["./"] + lista, ensure_ascii=False, indent=0)};

self.addEventListener("install", e => {{
  e.waitUntil(caches.open(APP).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
}});
self.addEventListener("activate", e => {{
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== PESADOS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
}});
self.addEventListener("fetch", e => {{
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  // modelos (do corpo e da mão), o wasm do MediaPipe e o leitor de PDF (pasta com a versão): grandes e fixos,
  // ficam guardados depois do primeiro uso
  if (/\\/(modelos|vendor\\/mediapipe\\/wasm|vendor\\/pdfjs-[\\d.]+|exemplos)\\//.test(u.pathname)) {{
    e.respondWith(caches.open(PESADOS).then(async c => {{
      const achado = await c.match(r);
      if (achado) return achado;
      const resp = await fetch(r);
      if (resp.ok && resp.status === 200) c.put(r, resp.clone());
      return resp;
    }}));
    return;
  }}
  // páginas: rede primeiro (pega a versão nova), cache sem internet
  if (r.mode === "navigate") {{
    e.respondWith(fetch(r).catch(() => caches.match("./", {{ ignoreSearch: true }})));
    return;
  }}
  // resto do app: cache primeiro, rede se faltar
  e.respondWith(caches.match(r, {{ ignoreSearch: true }}).then(achado => achado || fetch(r).then(resp => {{
    if (resp.ok && resp.status === 200) {{ const copia = resp.clone(); caches.open(APP).then(c => c.put(r, copia)); }}
    return resp;
  }})));
}});
'''
open(os.path.join(raiz, "sw.js"), "w").write(sw)
print(versao, len(lista), "arquivos")
