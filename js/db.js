// Banco local (IndexedDB): pacientes, avaliações (resultados no formato da skill), vídeos e imagens (Blobs) e ajustes.
// Cada conta tem o próprio banco neste aparelho. Toda mudança fica marcada na loja "sinc" para a sincronização
// (sinc.js) levar à nuvem; apagar deixa uma "lápide" para apagar também nos outros aparelhos. Backup em arquivo .json.
import { uid, agora } from "./util.js";

const BASE = "avaliacao-de-movimento", VERSAO = 2;
let nome = null, conexao = null;

// cada conta usa o próprio banco ("avaliacao-de-movimento--<id da conta>"); null = ninguém conectado
export function usarConta(id) {
  const novo = id ? `${BASE}--${id}` : null;
  if (novo === nome) return;
  if (conexao) conexao.then(c => c.close()).catch(() => {});
  conexao = null; nome = novo;
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}

function criarLojas(db) {
  if (!db.objectStoreNames.contains("pacientes")) db.createObjectStore("pacientes", { keyPath: "id" });
  if (!db.objectStoreNames.contains("avaliacoes")) {
    const s = db.createObjectStore("avaliacoes", { keyPath: "id" });
    s.createIndex("paciente", "paciente");
  }
  if (!db.objectStoreNames.contains("arquivos")) db.createObjectStore("arquivos", { keyPath: "id" });
  if (!db.objectStoreNames.contains("ajustes")) db.createObjectStore("ajustes", { keyPath: "id" });
  if (!db.objectStoreNames.contains("sinc")) db.createObjectStore("sinc", { keyPath: "id" });
}

function abrir() {
  if (!nome) return Promise.reject(new Error("Entre na sua conta para ver os dados."));
  if (conexao) return conexao;
  const n = nome;
  conexao = new Promise((ok, falha) => {
    const r = indexedDB.open(n, VERSAO);
    r.onupgradeneeded = () => criarLojas(r.result);
    r.onsuccess = () => {
      const c = r.result;
      c.onversionchange = () => { c.close(); if (nome === n) conexao = null; };   // outra aba apagou ou atualizou o banco
      ok(c);
    };
    r.onerror = () => { if (nome === n) conexao = null; falha(r.error); };
  });
  return conexao;
}

async function tx(loja, modo, fn) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const t = db.transaction(loja, modo);
    let saida;
    t.oncomplete = () => ok(saida);
    t.onerror = () => falha(t.error);
    t.onabort = () => falha(t.error || new Error("transação cancelada"));
    const lojas = Array.isArray(loja) ? loja.map(l => t.objectStore(l)) : [t.objectStore(loja)];
    Promise.resolve(fn(...lojas)).then(v => { saida = v; });
  });
}
const req = r => new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });

// quem quer saber das mudanças (a sincronização)
const ouvintes = new Set();
export const aoMudar = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };
const mudou = tipo => { for (const fn of ouvintes) { try { fn(tipo); } catch (e) { console.warn(e); } } };

// marcas na loja "sinc": "s:p:<id>" / "s:a:<id>" = mudou aqui e ainda não subiu; "xp:", "xa:", "xf:<id>" = lápides
// (apagado aqui; apagar na nuvem); "f:<id>" = arquivo já está na nuvem; "ultimo:<tabela>" = até onde já recebeu
const sujo = (ss, pref, rec) => ss.put({ id: `s:${pref}:${rec.id}`, v: rec.atualizado });
function lapide(ss, tipo, rid, quando, extra = {}) {
  ss.delete(`s:${tipo}:${rid}`);
  ss.put({ id: `x${tipo}:${rid}`, tipo, rid, quando, ...extra });
}
const lapideArquivo = (ss, fid, quando) => { ss.delete(`f:${fid}`); ss.put({ id: `xf:${fid}`, tipo: "f", rid: fid, quando }); };

// ------------------------------------------------------------------ pacientes
export const pacientes = () => tx("pacientes", "readonly", s => req(s.getAll())).then(l => l.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
export const paciente = id => tx("pacientes", "readonly", s => req(s.get(id)));
export async function salvarPaciente(p) {
  const x = { ...p, id: p.id || uid(), criado: p.criado || agora(), atualizado: agora() };
  await tx(["pacientes", "sinc"], "readwrite", (s, ss) => { s.put(x); sujo(ss, "p", x); });
  mudou("pacientes");
  return x;
}
export async function apagarPaciente(id) {
  const avs = await avaliacoes(id);
  const blobs = avs.flatMap(idsArquivos);
  const quando = agora();
  await tx(["pacientes", "avaliacoes", "arquivos", "sinc"], "readwrite", (sp, sa, sf, ss) => {
    sp.delete(id);
    lapide(ss, "p", id, quando);
    for (const a of avs) { sa.delete(a.id); lapide(ss, "a", a.id, quando, { paciente: a.paciente }); }
    for (const b of blobs) { sf.delete(b); lapideArquivo(ss, b, quando); }
  });
  mudou("pacientes");
}

// ------------------------------------------------------------------ avaliações
// {id, paciente, data (AAAA-MM-DD), criado, tipo: video|calculo|bateria|livre|mao|condicao|questionario, teste, nome, resultado, video, replay, quadros, anexos, origem}
export const avaliacoes = pid => tx("avaliacoes", "readonly", s => req(pid ? s.index("paciente").getAll(pid) : s.getAll()))
  .then(l => l.sort((a, b) => (a.data === b.data ? (a.criado < b.criado ? -1 : 1) : (a.data < b.data ? -1 : 1))));
export const avaliacao = id => tx("avaliacoes", "readonly", s => req(s.get(id)));
export async function salvarAvaliacao(a) {
  const x = { ...a, id: a.id || uid(), criado: a.criado || agora(), atualizado: agora() };
  await tx(["avaliacoes", "sinc"], "readwrite", (s, ss) => { s.put(x); sujo(ss, "a", x); });
  mudou("avaliacoes");
  return x;
}
// imagens e anexos de uma avaliação (quadros-chave, momentos marcados, goniômetro, comparações e PDFs anexados):
// vão para a nuvem, entram no backup e saem junto quando a avaliação é apagada
export function imagensDe(a) {
  return [...Object.values(a.quadros || {}), ...(a.momentos || []).map(m => m.imagem), ...(a.goniometria || []).map(g => g.imagem), ...(a.comparacoes || []).map(c => c.imagem), ...(a.anexos || []).map(x => x.id)].filter(Boolean);
}
export function idsArquivos(a) { return [...(a.video ? [a.video] : []), ...(a.foto ? [a.foto] : []), ...imagensDe(a)]; }
export async function apagarAvaliacao(id) {
  const a = await avaliacao(id);
  if (!a) return;
  const quando = agora();
  await tx(["avaliacoes", "arquivos", "sinc"], "readwrite", (sa, sf, ss) => {
    sa.delete(id);
    lapide(ss, "a", id, quando, { paciente: a.paciente });
    for (const b of idsArquivos(a)) { sf.delete(b); lapideArquivo(ss, b, quando); }
  });
  mudou("avaliacoes");
}

// ------------------------------------------------------------------ arquivos (vídeos e imagens)
export async function guardarArquivo(blob, tipo = blob.type) {
  const id = uid();
  await tx("arquivos", "readwrite", s => req(s.put({ id, blob, tipo, criado: agora() })));
  return id;
}
// arquivo que não está neste aparelho vem da nuvem (quando a sincronização está ligada) e fica guardado aqui
let daNuvem = null;
export const fonteNuvem = fn => { daNuvem = fn; };
const buscando = new Map();
export const arquivoLocal = id => (id ? tx("arquivos", "readonly", s => req(s.get(id))) : Promise.resolve(null));
export async function arquivo(id) {
  if (!id) return null;
  const r = await arquivoLocal(id);
  if (r?.blob) return r.blob;
  if (!daNuvem) return null;
  if (!buscando.has(id)) {
    buscando.set(id, (async () => {
      const b = await daNuvem(id).catch(e => { console.warn("arquivo da nuvem:", e.message); return null; });
      if (b) await tx(["arquivos", "sinc"], "readwrite", (sf, ss) => { sf.put({ id, blob: b, tipo: b.type, criado: agora() }); ss.put({ id: `f:${id}`, v: 1 }); });
      return b;
    })().finally(() => buscando.delete(id)));
  }
  return buscando.get(id);
}
const urls = new Map();
export async function urlArquivo(id) {   // URL de objeto reaproveitada enquanto a página estiver aberta
  if (!id) return null;
  if (urls.has(id)) return urls.get(id);
  const b = await arquivo(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}
// várias URLs de uma vez: no aparelho novo, até 4 downloads da nuvem ao mesmo tempo
export async function urlsArquivos(ids, paralelo = 4) {
  const lista = [...new Set(ids.filter(Boolean))], m = new Map();
  let i = 0;
  const trabalhar = async () => { while (i < lista.length) { const id = lista[i++]; const u = await urlArquivo(id); if (u) m.set(id, u); } };
  await Promise.all(Array.from({ length: Math.min(paralelo, lista.length) }, trabalhar));
  return m;
}
export async function apagarArquivo(id) {
  if (!id) return;
  await tx(["arquivos", "sinc"], "readwrite", (sf, ss) => { sf.delete(id); lapideArquivo(ss, id, agora()); });
  mudou("arquivos");
}

// ------------------------------------------------------------------ ajustes
export const PADRAO = { profissional: "", registro: "", servico: "", metodo: "Avaliação de movimento", desfocar: true, precisao: "normal", videosNuvem: false };
export async function ajustes() { const r = await tx("ajustes", "readonly", s => req(s.get("geral"))); return { ...PADRAO, ...(r || {}) }; }
// junta com o que já está guardado (cada tela muda só os campos dela)
export async function salvarAjustes(a, { daNuvem: veioDaNuvem = false } = {}) {
  const { id, ...resto } = a;
  const atual = await tx("ajustes", "readonly", s => req(s.get("geral"))) || {};
  await tx("ajustes", "readwrite", s => req(s.put({ ...atual, ...resto, id: "geral", atualizado: veioDaNuvem ? (resto.atualizado || agora()) : agora() })));
  if (!veioDaNuvem) mudou("ajustes");
}

// ------------------------------------------------------------------ para a sincronização (sinc.js)
export const todos = loja => tx(loja, "readonly", s => req(s.getAll()));
export const registro = (loja, id) => tx(loja, "readonly", s => req(s.get(id)));
export const sincTodos = () => tx("sinc", "readonly", s => req(s.getAll()));
export const sincLer = chave => tx("sinc", "readonly", s => req(s.get(chave)));
export const sincGravar = (...regs) => tx("sinc", "readwrite", s => { for (const r of regs) s.put(r); });
export const sincApagar = (...chaves) => tx("sinc", "readwrite", s => { for (const k of chaves) s.delete(k); });
// tira a marca de "mudou" só se o registro não mudou de novo enquanto subia
export const sincLimpar = (chave, v) => tx("sinc", "readwrite", s => { const r = s.get(chave); r.onsuccess = () => { if (r.result && r.result.v === v) s.delete(chave); }; });
// registro mais novo vindo da nuvem: grava sem mudar "atualizado" e sem pedir nova sincronização
export async function gravarDaNuvem(loja, rec) {
  const pref = loja === "pacientes" ? "p" : "a";
  await tx([loja, "sinc"], "readwrite", (s, ss) => { s.put(rec); ss.delete(`s:${pref}:${rec.id}`); ss.delete(`x${pref}:${rec.id}`); });
}
// registro apagado em outro aparelho: apaga aqui sem deixar lápide
export async function apagarDaNuvem(loja, id) {
  const pref = loja === "pacientes" ? "p" : "a";
  const rec = await registro(loja, id);
  const blobs = loja === "avaliacoes" && rec ? idsArquivos(rec) : [];
  await tx([loja, "arquivos", "sinc"], "readwrite", (s, sf, ss) => {
    s.delete(id); ss.delete(`s:${pref}:${id}`);
    for (const b of blobs) { sf.delete(b); ss.delete(`f:${b}`); }
  });
}

// ------------------------------------------------------------------ dados de antes do login
// o app guardava tudo num banco só por aparelho; na primeira entrada ele pode ir para a conta
async function abrirBruto(n) {
  return new Promise((ok, falha) => { const r = indexedDB.open(n); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
}
const apagarBanco = n => new Promise(ok => { const r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
export async function baseAntiga() {
  try {
    if (indexedDB.databases) { const l = await indexedDB.databases(); if (!l.some(d => d.name === BASE)) return null; }
    const c = await abrirBruto(BASE);
    try {
      if (!c.objectStoreNames.contains("pacientes")) { c.close(); await apagarBanco(BASE); return null; }
      const contar = loja => new Promise((ok, falha) => { const r = c.transaction(loja).objectStore(loja).count(); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
      const n = { pacientes: await contar("pacientes"), avaliacoes: await contar("avaliacoes") };
      return n.pacientes || n.avaliacoes ? n : null;
    } finally { c.close(); }
  } catch (e) { console.warn("banco antigo:", e); return null; }
}
export async function trazerBaseAntiga() {
  const c = await abrirBruto(BASE);
  const ler = (loja, chave) => new Promise((ok, falha) => {
    if (!c.objectStoreNames.contains(loja)) { ok(chave === undefined ? [] : null); return; }
    const s = c.transaction(loja).objectStore(loja);
    const r = chave === undefined ? s.getAll() : s.get(chave);
    r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
  });
  const chavesArq = c.objectStoreNames.contains("arquivos") ? await new Promise((ok, falha) => { const r = c.transaction("arquivos").objectStore("arquivos").getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); }) : [];
  const [ps, avs, aj] = [await ler("pacientes"), await ler("avaliacoes"), await ler("ajustes", "geral")];
  for (const k of chavesArq) {   // um arquivo por vez: vídeos podem ser grandes
    const f = await ler("arquivos", k);
    if (f) await tx("arquivos", "readwrite", s => req(s.put(f)));
  }
  const atuais = new Map([...(await todos("pacientes")), ...(await todos("avaliacoes"))].map(r => [r.id, r]));
  const maisNovo = r => !atuais.has(r.id) || (atuais.get(r.id).atualizado || "") < (r.atualizado || "");
  await tx(["pacientes", "avaliacoes", "sinc"], "readwrite", (sp, sa, ss) => {
    for (const p of ps) if (maisNovo(p)) { const x = { ...p, atualizado: p.atualizado || agora() }; sp.put(x); sujo(ss, "p", x); }
    for (const a of avs) if (maisNovo(a)) { const x = { ...a, atualizado: a.atualizado || agora() }; sa.put(x); sujo(ss, "a", x); }
  });
  // ajustes antigos (serviço, método, preferências) preenchem o que a conta ainda tem vazio ou no padrão
  if (aj) {
    const { id, atualizado, ...antigo } = aj;
    const atual = await ajustes(), novos = {};
    for (const [k, v] of Object.entries(antigo)) {
      if (v === undefined || v === null || v === "") continue;
      if (atual[k] === undefined || atual[k] === null || atual[k] === "" || atual[k] === PADRAO[k]) novos[k] = v;
    }
    if (Object.keys(novos).length) await salvarAjustes(novos);
  }
  c.close();
  await apagarBanco(BASE);
  mudou("tudo");
  return { pacientes: ps.length, avaliacoes: avs.length };
}
export const apagarBaseAntiga = () => apagarBanco(BASE);
// sair e apagar a cópia desta conta neste aparelho (os dados continuam na nuvem)
export async function apagarBancoDaConta(idConta) { usarConta(null); await apagarBanco(`${BASE}--${idConta}`); }

// ------------------------------------------------------------------ backup
const b64 = async blob => {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
};
const deB64 = (t, tipo) => { const s = atob(t); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], { type: tipo }); };
const tipado = v => (ArrayBuffer.isView(v) ? { __tipo: v.constructor.name, d: Array.from(v) } : v);
const destipar = (k, v) => (v && typeof v === "object" && v.__tipo && Array.isArray(v.d) && globalThis[v.__tipo] ? new globalThis[v.__tipo](v.d) : v);

export async function exportar({ videos = false } = {}) {
  const ps = await pacientes(), avs = await avaliacoes();
  const arqs = {};
  for (const a of avs) {
    const ids = imagensDe(a);
    if (a.foto) ids.push(a.foto);
    if (videos && a.video) ids.push(a.video);
    for (const id of ids) {
      const b = await arquivo(id);   // traz da nuvem o que faltar neste aparelho
      if (b) arqs[id] = { tipo: b.type, dados: await b64(b) };
    }
  }
  const corpo = { formato: "avaliacao-de-movimento", versao: 1, exportado: agora(), ajustes: await ajustes(),
    pacientes: ps, avaliacoes: avs.map(a => (videos ? a : { ...a, video: null })), arquivos: arqs };
  return new Blob([JSON.stringify(corpo, (k, v) => tipado(v))], { type: "application/json" });
}

export async function importar(arquivoJson) {
  const d = JSON.parse(await arquivoJson.text(), destipar);
  if (d.formato !== "avaliacao-de-movimento") throw new Error("arquivo não é um backup deste app");
  let np = 0, na = 0;
  const quando = agora();
  await tx(["pacientes", "avaliacoes", "arquivos", "sinc"], "readwrite", (sp, sa, sf, ss) => {
    for (const p of d.pacientes || []) { const x = { ...p, atualizado: p.atualizado || quando }; sp.put(x); sujo(ss, "p", x); np++; }
    for (const a of d.avaliacoes || []) { const x = { ...a, atualizado: a.atualizado || quando }; sa.put(x); sujo(ss, "a", x); na++; }
    for (const [id, x] of Object.entries(d.arquivos || {})) sf.put({ id, blob: deB64(x.dados, x.tipo), tipo: x.tipo, criado: quando });
  });
  if (d.ajustes) { const { id, atualizado, ...resto } = d.ajustes; await salvarAjustes(resto); }
  mudou("tudo");
  return { pacientes: np, avaliacoes: na };
}

// espaço usado (quando o navegador informa)
export async function espaco() {
  try { const e = await navigator.storage.estimate(); return e; } catch { return null; }
}
export async function persistir() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
