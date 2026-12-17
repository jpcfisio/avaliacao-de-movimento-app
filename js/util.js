// Utilidades da interface: texto seguro, datas locais, números com vírgula, avisos e downloads.
import { f } from "./motor/biomec.js";
export { f };

// tudo que vem do banco ou do usuário entra no HTML escapado
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// data local de hoje, "AAAA-MM-DD" (nunca toISOString, que é UTC)
const p2 = n => String(n).padStart(2, "0");
export const isoLocal = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hoje = () => isoLocal();
export const agora = () => new Date().toISOString();
export const dataBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "sem data");
export const horaBR = iso => { if (!iso) return ""; const d = new Date(iso); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export function idade(nasc, ref = hoje()) {
  if (!nasc) return null;
  const [a, m, d] = nasc.split("-").map(Number), [ra, rm, rd] = ref.split("-").map(Number);
  let i = ra - a; if (rm < m || (rm === m && rd < d)) i--;
  return i >= 0 && i < 130 ? i : null;
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

// número com unidade ("12,5°", "15 cm")
export function fu(v, unid = "", casas = 1) {
  const t = f(v, casas);
  if (t === "—") return t;
  return unid ? `${t}${["°", "%", ""].includes(unid) ? "" : " "}${unid}` : t;
}
export const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
export const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// rótulos e cores de status (mesmos do laudo da skill)
export const ST = { ok: "ok", atencao: "atenção", alterado: "alterado", sem_dado: "sem dado", info: "informativo" };
export const COR = { ok: "#3E9A45", atencao: "#C98A00", alterado: "#D23B3B", sem_dado: "#888888", info: "#555555" };

// aviso rápido no rodapé da tela
let tAviso = null;
export function avisar(msg, tipo = "") {
  let el = document.getElementById("aviso");
  if (!el) { el = document.createElement("div"); el.id = "aviso"; el.setAttribute("role", "status"); document.body.append(el); }
  el.textContent = msg; el.className = `aviso mostrar ${tipo}`;
  clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("mostrar"), 4200);
}

// baixar um arquivo; dentro do Claude usa a ponte de downloads, se houver
export async function baixar(blob, nome) {
  const ponte = globalThis.claude?.use ? globalThis.claude.use("downloads") : null;
  if (ponte?.save) { try { await ponte.save(blob, nome); return; } catch { /* segue para o link */ } }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const nomeArquivo = t => String(t || "arquivo").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 80);

// espera um evento uma vez (com prazo)
export function evento(alvo, nome, prazo = 15000) {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => { alvo.removeEventListener(nome, h); falha(new Error(`tempo esgotado esperando ${nome}`)); }, prazo);
    const h = e => { clearTimeout(t); ok(e); };
    alvo.addEventListener(nome, h, { once: true });
  });
}
export const esperar = ms => new Promise(r => setTimeout(r, ms));
