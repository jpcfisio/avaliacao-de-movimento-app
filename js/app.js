// Início do app: carrega a base de conteúdo, registra o service worker e troca de tela pelo endereço (#/...).
import { usarConteudo } from "./motor/conteudo.js";
import { esc, $$, avisar } from "./util.js";
import * as db from "./db.js";
import { LOGO } from "./telas/comum.js";

const rotas = [];
const rota = (padrao, carregar) => rotas.push({ re: new RegExp(`^${padrao.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), carregar });
rota("/", () => import("./telas/pacientes.js").then(m => m.inicio));
rota("/paciente/novo", () => import("./telas/pacientes.js").then(m => m.formulario));
rota("/paciente/:id/editar", () => import("./telas/pacientes.js").then(m => m.formulario));
rota("/paciente/:id", () => import("./telas/pacientes.js").then(m => m.pagina));
rota("/avaliar", () => import("./telas/avaliar.js").then(m => m.escolher));
rota("/teste/:cod", () => import("./telas/avaliar.js").then(m => m.preparar));
rota("/camera/:cod", () => import("./telas/camera.js").then(m => m.camera));
rota("/medidas/:chave", () => import("./telas/medidas.js").then(m => m.medidas));
rota("/bateria/:bid", () => import("./telas/medidas.js").then(m => m.bateria));
rota("/resultado/:id", () => import("./telas/resultado.js").then(m => m.resultado));
rota("/laudo/:pid/:data", () => import("./telas/documentos.js").then(m => m.laudo));
rota("/devolutiva/:pid/:data", () => import("./telas/documentos.js").then(m => m.devolutiva));
rota("/caso/:pid/:data", () => import("./telas/documentos.js").then(m => m.caso));
rota("/relatorio-bateria/:id", () => import("./telas/documentos.js").then(m => m.relatorioBateria));
rota("/evolucao/:pid", () => import("./telas/documentos.js").then(m => m.evolucao));
rota("/biblioteca", () => import("./telas/documentos.js").then(m => m.biblioteca));
rota("/biblioteca/:cod", () => import("./telas/documentos.js").then(m => m.aula));
rota("/ajustes", () => import("./telas/documentos.js").then(m => m.ajustes));
rota("/livre", () => import("./telas/livre.js").then(m => m.hub));
rota("/livre/camera", () => import("./telas/livre.js").then(m => m.camera));
rota("/goniometro", () => import("./telas/goniometro.js").then(m => m.goniometro));
rota("/comparar", () => import("./telas/comparar.js").then(m => m.comparar));

let sair = null;   // limpeza da tela atual (câmera, vídeos)
async function navegar() {
  const bruto = location.hash.slice(1) || "/";
  const [caminho, qs] = bruto.split("?");
  const q = Object.fromEntries(new URLSearchParams(qs || ""));
  const main = document.getElementById("tela");
  if (sair) { try { await sair(); } catch (e) { console.warn(e); } sair = null; }
  const r = rotas.map(r => ({ r, m: r.re.exec(caminho) })).find(x => x.m);
  const sec = caminho.split("/")[1] || "";
  for (const a of $$(".nav a")) a.toggleAttribute("aria-current", a.dataset.nav === ({ "": "inicio", paciente: "inicio", avaliar: "avaliar", teste: "avaliar", camera: "avaliar", medidas: "avaliar", bateria: "avaliar", livre: "livre", goniometro: "livre", comparar: "livre", biblioteca: "biblioteca", ajustes: "ajustes" }[sec] || ""));
  for (const a of $$(".nav a[aria-current]")) a.setAttribute("aria-current", "page");
  if (!r) { main.innerHTML = `<section class="band"><div class="miolo"><h1>Página não encontrada</h1><p><a href="#/">Voltar ao início</a></p></div></section>`; return; }
  try {
    const tela = await r.r.carregar();
    const p = Object.fromEntries(Object.entries(r.m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
    const fim = await tela(main, p, q);
    sair = typeof fim === "function" ? fim : null;
    if (!q.manter) window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    main.innerHTML = `<section class="band"><div class="miolo"><h1>Algo deu errado</h1><div class="erro-caixa"><p>${esc(e.message || e)}</p></div><p><a class="botao" href="#/">Voltar ao início</a></p></div></section>`;
  }
}

async function iniciar() {
  document.querySelector(".marca").insertAdjacentHTML("afterbegin", LOGO);
  try {
    const [achados, testes, baterias] = await Promise.all(["achados", "testes", "baterias"].map(n =>
      fetch(new URL(`../conteudo/${n}.json`, import.meta.url)).then(r => { if (!r.ok) throw new Error(`conteudo/${n}.json`); return r.json(); })));
    usarConteudo({ achados, testes, baterias });
  } catch (e) {
    document.getElementById("tela").innerHTML = `<section class="band"><div class="miolo"><h1>Não consegui carregar a base de conteúdo</h1><p>Abra o app por um endereço http(s) (servidor local ou hospedagem), não direto do arquivo. Detalhe: ${esc(e.message)}</p></div></section>`;
    return;
  }
  addEventListener("hashchange", navegar);
  addEventListener("beforeprint", () => { for (const d of $$("details")) { if (!d.open) { d.open = true; d.dataset.fechar = "1"; } } });
  addEventListener("afterprint", () => { for (const d of $$("details[data-fechar]")) { d.open = false; delete d.dataset.fechar; } });
  await navegar();
  if ("serviceWorker" in navigator && location.protocol !== "file:" && !globalThis.claude) {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("service worker:", e));
  }
  db.persistir();
  if (!window.isSecureContext) avisar("Abra o app por https (ou localhost) para usar a câmera.", "erro");
}
iniciar();
