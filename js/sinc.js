// Sincronização com a nuvem. O aparelho é a fonte do dia a dia (funciona sem internet); a nuvem guarda a cópia da
// conta e leva as mudanças aos outros aparelhos. Em cada paciente ou avaliação vale a mudança mais recente
// ("atualizado"); apagar num aparelho apaga nos outros. Imagens sobem sempre; vídeos, se a opção estiver ligada.
// Arquivos que faltam num aparelho são baixados quando a tela precisa deles.
import * as db from "./db.js";
import * as N from "./nuvem.js";

const LIMITE_ARQUIVO = 50 * 1024 * 1024;   // limite por arquivo no plano grátis
const LOTE_BYTES = 1_500_000, PAGINA = { pacientes: 200, avaliacoes: 40 };
const TABELAS = [["pacientes", "p"], ["avaliacoes", "a"]];

export const estado = { rodando: false, ultimo: null, erro: null, pendentes: 0, fase: "" };
const ouvintes = new Set();
export const aoMudarEstado = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };
const anunciar = () => { for (const fn of ouvintes) { try { fn({ ...estado }); } catch (e) { console.warn(e); } } };
const fase = t => { estado.fase = t; anunciar(); };

const iso = s => new Date(s).toISOString();
const versao = r => r?.atualizado || r?.criado || "2000-01-01T00:00:00.000Z";
const ms = s => (s ? Date.parse(s) || 0 : 0);   // sem data = 0 (Date.parse("0") daria o ano 2000)

let ligado = false, proxima = null, deNovo = false, varrerArquivos = false;
export function ligar() {
  if (ligado) return;
  ligado = true;
  db.fonteNuvem(id => N.baixarArquivo(id));
  db.aoMudar(() => agendar(2500));
  addEventListener("online", () => agendar(500));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - (estado.ultimo || 0) > 60000) agendar(300); });
  setInterval(() => agendar(0), 5 * 60 * 1000);
  agendar(0);
}
function agendar(espera) { if (!ligado) return; clearTimeout(proxima); proxima = setTimeout(() => { sincronizar(); }, espera); }
// depois de ligar a opção dos vídeos: confere de novo todos os arquivos
export function conferirArquivos() { varrerArquivos = true; agendar(0); }

export async function sincronizar() {
  if (!ligado || !N.conta() || !N.perfilGuardado()?.aprovado) return;
  if (estado.rodando) { deNovo = true; return; }
  estado.rodando = true; estado.erro = null; anunciar();
  let mudouAlgo = false;
  try {
    if (navigator.onLine === false) throw new N.ErroNuvem("sem internet", 0, "offline");
    const p = await N.atualizarPerfil();
    if (!p?.aprovado) { dispatchEvent(new CustomEvent("acesso-mudou")); return; }
    await enviar();
    mudouAlgo = await receber();
    await ajustesComNuvem(p);
    estado.ultimo = Date.now();
  } catch (e) {
    if (!e.semInternet) console.warn("sincronização:", e);
    estado.erro = e.semInternet ? "Sem internet: as mudanças ficam neste aparelho e sobem quando a conexão voltar." : `Não consegui sincronizar agora: ${e.message}`;
  } finally {
    estado.rodando = false; estado.fase = "";
    await contarPendentes().catch(() => {});
    anunciar();
    if (mudouAlgo) dispatchEvent(new CustomEvent("dados-da-nuvem"));
    if (deNovo) { deNovo = false; agendar(800); }
  }
}

export async function contarPendentes() {
  const marcas = await db.sincTodos();
  estado.pendentes = marcas.filter(m => m.id.startsWith("s:") || m.id.startsWith("xp:") || m.id.startsWith("xa:")).length;
  return estado.pendentes;
}

// ------------------------------------------------------------------ enviar
async function enviar() {
  const dono = N.conta().id;
  let marcas = await db.sincTodos();
  const lap = t => marcas.filter(m => m.id.startsWith(`x${t}:`));
  // 1) apagados aqui
  for (const [tabela, t] of [["avaliacoes", "a"], ["pacientes", "p"]]) {
    const ls = lap(t);
    if (!ls.length) continue;
    fase("Apagando na nuvem…");
    await subir(tabela, ls.map(m => ({ dono, id: m.rid, ...(t === "a" ? { paciente: m.paciente || null } : {}), dados: {}, atualizado: m.quando, apagado: true })));
    await db.sincApagar(...ls.map(m => m.id));
  }
  const lf = lap("f");
  if (lf.length) {
    for (let i = 0; i < lf.length; i += 100) await N.apagarArquivos(lf.slice(i, i + 100).map(m => m.rid));
    await db.sincApagar(...lf.map(m => m.id));
  }
  // 2) arquivos das avaliações que mudaram (ou de todas, depois de ligar a opção dos vídeos)
  const aj = await db.ajustes();
  const conferidos = marcas.some(m => m.id === "videos-conferidos");
  const varrer = varrerArquivos || (aj.videosNuvem && !conferidos);
  const naNuvem = new Set(marcas.filter(m => m.id.startsWith("f:")).map(m => m.id.slice(2)));
  const grandes = new Set(marcas.filter(m => m.id.startsWith("g:")).map(m => m.id.slice(2)));
  const sujasA = new Set(marcas.filter(m => m.id.startsWith("s:a:")).map(m => m.id.slice(4)));
  const avsArq = varrer ? await db.todos("avaliacoes") : (await Promise.all([...sujasA].map(id => db.avaliacao(id)))).filter(Boolean);
  const subirArqs = [];
  for (const a of avsArq) {
    const ids = [...db.imagensDe(a), ...(a.foto ? [a.foto] : []), ...(aj.videosNuvem && a.video ? [a.video] : [])];
    for (const id of ids) if (!naNuvem.has(id) && !grandes.has(id)) subirArqs.push(id);
  }
  let k = 0;
  for (const id of new Set(subirArqs)) {
    k++; fase(`Enviando arquivos (${k} de ${subirArqs.length})…`);
    const r = await db.arquivoLocal(id);
    if (!r?.blob) continue;   // não está neste aparelho (veio de outro e ainda não foi aberto)
    if (r.blob.size > LIMITE_ARQUIVO) { await db.sincGravar({ id: `g:${id}`, v: r.blob.size }); continue; }
    try { await N.enviarArquivo(id, r.blob); }
    catch (e) {
      if (/exceeded|too large|payload|maximum/i.test(e.message) || e.status === 413) { await db.sincGravar({ id: `g:${id}`, v: r.blob.size }); continue; }
      throw e;
    }
    await db.sincGravar({ id: `f:${id}`, v: 1 });
  }
  varrerArquivos = false;
  if (varrer && aj.videosNuvem) await db.sincGravar({ id: "videos-conferidos", v: 1 });
  if (!aj.videosNuvem && conferidos) await db.sincApagar("videos-conferidos");
  // 3) pacientes e avaliações que mudaram aqui
  marcas = await db.sincTodos();
  for (const [tabela, t] of TABELAS) {
    const sujos = marcas.filter(m => m.id.startsWith(`s:${t}:`));
    if (!sujos.length) continue;
    fase(`Enviando ${tabela === "pacientes" ? "pacientes" : "avaliações"} (${sujos.length})…`);
    const recs = (await Promise.all(sujos.map(m => db.registro(tabela, m.id.slice(4))))).filter(Boolean);
    const semRegistro = sujos.filter(m => !recs.some(r => r.id === m.id.slice(4)));
    if (semRegistro.length) await db.sincApagar(...semRegistro.map(m => m.id));
    const linhas = recs.map(r => ({ dono, id: r.id, ...(t === "a" ? { paciente: r.paciente || null } : {}), dados: r, atualizado: versao(r), apagado: false }));
    const gravados = await subir(tabela, linhas);
    for (const r of recs) if (gravados.has(r.id)) await db.sincLimpar(`s:${t}:${r.id}`, r.atualizado);
    // a nuvem já tinha uma versão mais nova (de outro aparelho): ela vence e vem para cá
    const recusados = recs.filter(r => !gravados.has(r.id)).map(r => r.id);
    for (let i = 0; i < recusados.length; i += 50) {
      const ls = await N.rest(`${tabela}?select=id,dados,atualizado,apagado,servidor&id=in.(${recusados.slice(i, i + 50).map(encodeURIComponent).join(",")})`);
      for (const l of ls) await aplicar(tabela, t, l);
    }
  }
}

// upsert em lotes de até ~1,5 MB; devolve os ids que a nuvem gravou (os outros já tinham versão mais nova lá)
async function subir(tabela, linhas) {
  const gravados = new Set();
  let lote = [], tam = 0;
  const mandar = async () => {
    if (!lote.length) return;
    const r = await N.rest(`${tabela}?select=id`, { metodo: "POST", corpo: `[${lote.join(",")}]`, cab: { Prefer: "resolution=merge-duplicates,return=representation" } });
    for (const x of r || []) gravados.add(x.id);
    lote = []; tam = 0;
  };
  for (const l of linhas) {
    const j = JSON.stringify(l, N.paraJSON);
    if (tam + j.length > LOTE_BYTES) await mandar();
    lote.push(j); tam += j.length;
  }
  await mandar();
  return gravados;
}

// ------------------------------------------------------------------ receber
async function receber() {
  let mudou = false;
  for (const [tabela, t] of TABELAS) {
    const marca = await db.sincLer(`ultimo:${tabela}`);
    let desde = marca?.v ? new Date(ms(marca.v) - 120000).toISOString() : null;   // 2 min de folga
    let maior = marca?.v || null, n = 0;
    for (;;) {
      const filtro = desde ? `&servidor=gt.${encodeURIComponent(desde)}` : "";
      const ls = await N.rest(`${tabela}?select=id,dados,atualizado,apagado,servidor${filtro}&order=servidor.asc&limit=${PAGINA[tabela]}`);
      for (const l of ls) { if (await aplicar(tabela, t, l)) mudou = true; }
      n += ls.length;
      if (ls.length) { maior = ls[ls.length - 1].servidor; desde = maior; fase(`Recebendo ${tabela === "pacientes" ? "pacientes" : "avaliações"} (${n})…`); }
      if (ls.length < PAGINA[tabela]) break;
    }
    if (maior && maior !== marca?.v) await db.sincGravar({ id: `ultimo:${tabela}`, v: maior });
  }
  return mudou;
}

// aplica uma linha da nuvem neste aparelho; devolve true se mudou algo aqui
async function aplicar(tabela, t, l) {
  const vn = iso(l.atualizado);
  const lapide = await db.sincLer(`x${t}:${l.id}`);
  if (lapide && ms(lapide.quando) >= ms(vn)) return false;   // apagado aqui depois: a lápide sobe no próximo envio
  const local = await db.registro(tabela, l.id);
  if (l.apagado) {
    if (local && ms(versao(local)) > ms(vn)) return false;   // mudou aqui depois de apagado lá: sobe de novo
    if (local) { await db.apagarDaNuvem(tabela, l.id); return true; }
    return false;
  }
  if (local && ms(versao(local)) > ms(vn)) return false;   // a daqui é mais nova: sobe no próximo envio
  if (local && ms(versao(local)) === ms(vn)) { await db.sincLimpar(`s:${t}:${l.id}`, local.atualizado); return false; }
  if (!l.dados || !l.dados.id) return false;
  await db.gravarDaNuvem(tabela, { ...l.dados, atualizado: l.dados.atualizado || vn });
  return true;
}

// ------------------------------------------------------------------ ajustes (nome e registro nos documentos)
async function ajustesComNuvem(perfil) {
  const local = await db.ajustes();
  const nuvem = perfil.ajustes || {};
  const tl = ms(local.atualizado), tn = ms(nuvem.atualizado);
  if (!tl && !tn) {   // primeira vez: nome e registro do cadastro vão para os documentos
    if (perfil.nome || perfil.registro) await db.salvarAjustes({ profissional: local.profissional || perfil.nome || "", registro: local.registro || perfil.registro || "" });
    return;
  }
  if (tn > tl) { await db.salvarAjustes({ ...nuvem }, { daNuvem: true }); return; }
  if (tl > tn) {
    const { id, ...aj } = local;
    await N.rest(`perfis?id=eq.${perfil.id}`, { metodo: "PATCH", corpo: { ajustes: aj, nome: aj.profissional || perfil.nome, registro: aj.registro || perfil.registro }, cab: { Prefer: "return=minimal" } });
  }
}
