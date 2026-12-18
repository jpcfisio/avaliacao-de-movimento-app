// Início do app: carrega a base de conteúdo, confere a conta (só entra quem o administrador liberou), liga a
// sincronização com a nuvem, registra o service worker e troca de tela pelo endereço (#/...).
import { usarConteudo } from "./motor/conteudo.js";
import { esc, $$, avisar } from "./util.js";
import * as db from "./db.js";
import * as N from "./nuvem.js";
import * as S from "./sinc.js";
import { LOGO } from "./telas/comum.js";

const rotas = [];
const rota = (padrao, carregar) => rotas.push({ re: new RegExp(`^${padrao.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), carregar });
const conta = nome => () => import("./telas/conta.js").then(m => m[nome]);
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
rota("/livre/mao", () => import("./telas/mao.js").then(m => m.cameraMao));
rota("/goniometro", () => import("./telas/goniometro.js").then(m => m.goniometro));
rota("/comparar", () => import("./telas/comparar.js").then(m => m.comparar));
const cond = nome => () => import("./telas/condicao.js").then(m => m[nome]);
rota("/condicao", cond("regioes"));
rota("/condicao/:regiao", cond("condicoes"));
rota("/condicao/:regiao/:cond", cond("nova"));
rota("/clinica/:id", cond("clinica"));
rota("/forca", cond("forca"));
rota("/questionario/:cod", cond("questionario"));
rota("/laudo-condicao/:id", () => import("./telas/documentos.js").then(m => m.laudoCondicao));
rota("/entrar", conta("entrar"));
rota("/cadastro", conta("cadastro"));
rota("/esqueci", conta("esqueci"));
rota("/nova-senha", conta("novaSenha"));
rota("/acessos", conta("acessos"));

// quem vê o quê: sem conta, só entrar e criar conta; conta ainda não liberada, a tela de espera; Acessos, só o administrador
const PUBLICAS = new Set(["/entrar", "/cadastro", "/esqueci"]);
function portao(caminho) {
  const c = N.conta(), p = N.perfilGuardado();
  document.body.classList.toggle("sem-acesso", !c || !p?.aprovado);
  document.body.classList.toggle("admin", !!(c && p?.aprovado && p.admin));
  if (!c) return PUBLICAS.has(caminho) ? null : "entrar";
  if (PUBLICAS.has(caminho)) return "inicio";
  if (caminho === "/nova-senha") return null;
  if (!p?.aprovado) return "aguardando";
  if (caminho === "/acessos" && !p.admin) return "inicio";
  return null;
}

let sair = null;   // limpeza da tela atual (câmera, vídeos)
async function navegar({ manterRolagem = false } = {}) {
  const bruto = location.hash.slice(1) || "/";
  const [caminho, qs] = bruto.split("?");
  const q = Object.fromEntries(new URLSearchParams(qs || ""));
  const main = document.getElementById("tela");
  const rolagem = window.scrollY;
  if (sair) { try { await sair(); } catch (e) { console.warn(e); } sair = null; }
  const desvio = portao(caminho);
  if (desvio === "inicio") { location.replace("#/"); return; }
  const r = desvio ? { r: { carregar: conta(desvio) }, m: { groups: {} } } : rotas.map(r => ({ r, m: r.re.exec(caminho) })).find(x => x.m);
  const sec = caminho.split("/")[1] || "";
  for (const a of $$(".nav a")) a.toggleAttribute("aria-current", a.dataset.nav === ({ "": "inicio", paciente: "inicio", avaliar: "avaliar", teste: "avaliar", camera: "avaliar", medidas: "avaliar", bateria: "avaliar", condicao: "avaliar", clinica: "avaliar", forca: "avaliar", questionario: "avaliar", livre: "livre", goniometro: "livre", comparar: "livre", biblioteca: "biblioteca", ajustes: "ajustes", acessos: "acessos" }[sec] || ""));
  for (const a of $$(".nav a[aria-current]")) a.setAttribute("aria-current", "page");
  if (!r) { main.innerHTML = `<section class="band"><div class="miolo"><h1>Página não encontrada</h1><p><a href="#/">Voltar ao início</a></p></div></section>`; return; }
  const lento = setTimeout(() => document.body.classList.add("carregando"), 400);
  try {
    const tela = await r.r.carregar();
    const p = Object.fromEntries(Object.entries(r.m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
    const fim = await tela(main, p, q);
    sair = typeof fim === "function" ? fim : null;
    voltaCondicao(main, caminho, q);
    if (manterRolagem) window.scrollTo(0, rolagem);
    else if (!q.manter) window.scrollTo(0, 0);
    if (!manterRolagem) main.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    main.innerHTML = `<section class="band"><div class="miolo"><h1>Algo deu errado</h1><div class="erro-caixa"><p>${esc(e.message || e)}</p></div><p><a class="botao" href="#/">Voltar ao início</a></p></div></section>`;
  } finally { clearTimeout(lento); document.body.classList.remove("carregando"); }
}

// enquanto faz um teste que a avaliação por condição usa, o caminho de volta para ela (some ao voltar ao início)
const COM_VOLTA = new Set(["teste", "medidas", "resultado", "livre", "goniometro", "forca", "questionario"]);
function voltaCondicao(main, caminho, q) {
  let a = null;
  try { if (caminho === "/") { sessionStorage.removeItem("condicao-ativa"); return; } a = JSON.parse(sessionStorage.getItem("condicao-ativa") || "null"); } catch { return; }
  const sec = caminho.split("/")[1] || "";
  if (!a?.id || !COM_VOLTA.has(sec) || caminho === "/livre/camera" || caminho === "/livre/mao" || (q.p && q.p !== a.p) || q.c) return;
  main.insertAdjacentHTML("afterbegin", `<div class="volta-cond so-tela"><a href="#/clinica/${encodeURIComponent(a.id)}${a.aba ? `?aba=${encodeURIComponent(a.aba)}` : ""}">← Voltar para a avaliação: <b>${esc(a.nome || "condição")}</b></a></div>`);
}

// dados novos vindos de outro aparelho: redesenha as listas (não mexe em telas com formulário, câmera ou vídeo)
const REDESENHAR = /^\/($|paciente\/[^/]+$|evolucao\/)/;
function aoReceberDados() {
  const caminho = (location.hash.slice(1) || "/").split("?")[0];
  const digitando = document.activeElement?.matches?.("input, textarea, select");
  if (REDESENHAR.test(caminho) && !caminho.endsWith("/editar") && !digitando) navegar({ manterRolagem: true });
}

const espera = ms => new Promise(ok => setTimeout(ok, ms));
async function iniciar() {
  document.querySelector(".marca").insertAdjacentHTML("afterbegin", LOGO);
  try {
    const [[achados, testes, baterias, condicoes, questionarios], K, Q] = await Promise.all([
      Promise.all(["achados", "testes", "baterias", "condicoes", "questionarios"].map(n =>
        fetch(new URL(`../conteudo/${n}.json`, import.meta.url)).then(r => { if (!r.ok) throw new Error(`conteudo/${n}.json`); return r.json(); }))),
      import("./motor/condicoes.js"), import("./motor/questionarios.js")]);
    usarConteudo({ achados, testes, baterias });
    K.usarCondicoes(condicoes);
    Q.usarQuestionarios(questionarios);
  } catch (e) {
    document.getElementById("tela").innerHTML = `<section class="band"><div class="miolo"><h1>Não consegui carregar a base de conteúdo</h1><p>Abra o app por um endereço http(s) (servidor local ou hospedagem), não direto do arquivo. Detalhe: ${esc(e.message)}</p></div></section>`;
    return;
  }
  // volta do link de senha nova enviado por e-mail
  let retorno = null;
  try { retorno = await N.capturarRetorno(); } catch (e) { retorno = { erro: e.message }; }
  if (retorno?.tipo === "recovery") location.replace("#/nova-senha");
  else if (retorno?.erro) location.replace(`#/entrar?erro=${encodeURIComponent(retorno.erro)}`);
  // conta: banco local da pessoa e situação do acesso (com internet, confere na nuvem; sem, usa a última resposta)
  if (N.conta()) {
    db.usarConta(N.conta().id);
    const p = await Promise.race([N.atualizarPerfil().catch(e => (e.semInternet ? undefined : null)), espera(5000)]);
    if (p === null && N.conta() && navigator.onLine !== false && !N.perfilGuardado()) avisar("Não consegui conferir o seu acesso agora.", "erro");
  }
  // entrou ou saiu (nesta aba ou em outra): começa de novo, limpo
  // (replaceState não dispara a troca de tela; assim nada aparece com a conta antiga antes de recarregar)
  N.aoMudarConta(() => { history.replaceState(null, "", `${location.pathname}${location.search}#/`); location.reload(); });
  addEventListener("acesso-mudou", () => navegar());
  addEventListener("dados-da-nuvem", aoReceberDados);
  addEventListener("hashchange", () => navegar());
  addEventListener("beforeprint", () => { for (const d of $$("details")) { if (!d.open) { d.open = true; d.dataset.fechar = "1"; } } });
  addEventListener("afterprint", () => { for (const d of $$("details[data-fechar]")) { d.open = false; delete d.dataset.fechar; } });
  await navegar();
  if (N.conta() && N.perfilGuardado()?.aprovado) {
    S.ligar();
    N.rpc("marcar_acesso").catch(() => {});
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:" && !globalThis.claude) {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("service worker:", e));
  }
  db.persistir();
  if (!window.isSecureContext) avisar("Abra o app por https (ou localhost) para usar a câmera.", "erro");
}
iniciar();
