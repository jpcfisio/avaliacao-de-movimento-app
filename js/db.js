// Banco local (IndexedDB): tudo fica neste aparelho. Pacientes, avaliações (resultados no formato da
// skill), vídeos e imagens (Blobs) e ajustes. Backup e restauração em arquivo .json.
import { uid, agora } from "./util.js";

const NOME = "avaliacao-de-movimento", VERSAO = 1;
let conexao = null;

function abrir() {
  if (conexao) return conexao;
  conexao = new Promise((ok, falha) => {
    const r = indexedDB.open(NOME, VERSAO);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("pacientes")) db.createObjectStore("pacientes", { keyPath: "id" });
      if (!db.objectStoreNames.contains("avaliacoes")) {
        const s = db.createObjectStore("avaliacoes", { keyPath: "id" });
        s.createIndex("paciente", "paciente");
      }
      if (!db.objectStoreNames.contains("arquivos")) db.createObjectStore("arquivos", { keyPath: "id" });
      if (!db.objectStoreNames.contains("ajustes")) db.createObjectStore("ajustes", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { conexao = null; falha(r.error); };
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

// ------------------------------------------------------------------ pacientes
export const pacientes = () => tx("pacientes", "readonly", s => req(s.getAll())).then(l => l.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
export const paciente = id => tx("pacientes", "readonly", s => req(s.get(id)));
export async function salvarPaciente(p) {
  const x = { ...p, id: p.id || uid(), criado: p.criado || agora(), atualizado: agora() };
  await tx("pacientes", "readwrite", s => req(s.put(x)));
  return x;
}
export async function apagarPaciente(id) {
  const avs = await avaliacoes(id);
  const blobs = avs.flatMap(idsArquivos);
  await tx(["pacientes", "avaliacoes", "arquivos"], "readwrite", (sp, sa, sf) => {
    sp.delete(id);
    for (const a of avs) sa.delete(a.id);
    for (const b of blobs) sf.delete(b);
  });
}

// ------------------------------------------------------------------ avaliações
// {id, paciente, data (AAAA-MM-DD), criado, tipo: video|calculo|bateria, teste, nome, resultado, video, replay, quadros, origem}
export const avaliacoes = pid => tx("avaliacoes", "readonly", s => req(pid ? s.index("paciente").getAll(pid) : s.getAll()))
  .then(l => l.sort((a, b) => (a.data === b.data ? (a.criado < b.criado ? -1 : 1) : (a.data < b.data ? -1 : 1))));
export const avaliacao = id => tx("avaliacoes", "readonly", s => req(s.get(id)));
export async function salvarAvaliacao(a) {
  const x = { ...a, id: a.id || uid(), criado: a.criado || agora(), atualizado: agora() };
  await tx("avaliacoes", "readwrite", s => req(s.put(x)));
  return x;
}
// vídeo e imagens de uma avaliação (quadros-chave, momentos marcados e medidas do goniômetro)
export function imagensDe(a) {
  return [...Object.values(a.quadros || {}), ...(a.momentos || []).map(m => m.imagem), ...(a.goniometria || []).map(g => g.imagem), ...(a.comparacoes || []).map(c => c.imagem)].filter(Boolean);
}
function idsArquivos(a) { return [...(a.video ? [a.video] : []), ...(a.foto ? [a.foto] : []), ...imagensDe(a)]; }
export async function apagarAvaliacao(id) {
  const a = await avaliacao(id);
  if (!a) return;
  await tx(["avaliacoes", "arquivos"], "readwrite", (sa, sf) => { sa.delete(id); for (const b of idsArquivos(a)) sf.delete(b); });
}

// ------------------------------------------------------------------ arquivos (vídeos e imagens)
export async function guardarArquivo(blob, tipo = blob.type) {
  const id = uid();
  await tx("arquivos", "readwrite", s => req(s.put({ id, blob, tipo, criado: agora() })));
  return id;
}
export const arquivo = id => (id ? tx("arquivos", "readonly", s => req(s.get(id))).then(r => r?.blob || null) : Promise.resolve(null));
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
export async function apagarArquivo(id) { if (id) await tx("arquivos", "readwrite", s => req(s.delete(id))); }

// ------------------------------------------------------------------ ajustes
export const PADRAO = { profissional: "", registro: "", servico: "", metodo: "Avaliação de movimento", desfocar: true, precisao: "normal" };
export async function ajustes() { const r = await tx("ajustes", "readonly", s => req(s.get("geral"))); return { ...PADRAO, ...(r || {}) }; }
export async function salvarAjustes(a) { await tx("ajustes", "readwrite", s => req(s.put({ ...a, id: "geral" }))); }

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
      const r = await tx("arquivos", "readonly", s => req(s.get(id)));
      if (r) arqs[id] = { tipo: r.tipo, dados: await b64(r.blob) };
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
  await tx(["pacientes", "avaliacoes", "arquivos"], "readwrite", (sp, sa, sf) => {
    for (const p of d.pacientes || []) { sp.put(p); np++; }
    for (const a of d.avaliacoes || []) { sa.put(a); na++; }
    for (const [id, x] of Object.entries(d.arquivos || {})) sf.put({ id, blob: deB64(x.dados, x.tipo), tipo: x.tipo, criado: agora() });
  });
  if (d.ajustes) { const { id, ...resto } = d.ajustes; await salvarAjustes(resto); }
  return { pacientes: np, avaliacoes: na };
}

// espaço usado (quando o navegador informa)
export async function espaco() {
  try { const e = await navigator.storage.estimate(); return e; } catch { return null; }
}
export async function persistir() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
