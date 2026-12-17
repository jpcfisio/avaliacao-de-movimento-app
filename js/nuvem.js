// Conta e nuvem (Supabase, região São Paulo): login por e-mail e senha, sessão guardada neste aparelho e chamadas
// à API por fetch. A chave abaixo é pública por natureza (vai dentro de todo app que usa o Supabase); quem protege
// os dados são as regras do banco (supabase/esquema.sql): cada conta só vê o que é dela, e só depois de liberada.
export const NUVEM = "https://kfxajzbmilnlizfpjymr.supabase.co";
const CHAVE = "sb_publishable_8EFQcVjKJctlURFO1rjkbw_BGtDhDnb";
const GUARDA = "am-sessao";
const chavePerfil = id => `am-perfil:${id}`;

export class ErroNuvem extends Error {
  constructor(msg, status = 0, codigo = "") { super(msg); this.status = status; this.codigo = codigo; }
  get semInternet() { return this.codigo === "offline"; }
}
const semRede = () => new ErroNuvem(navigator.onLine === false ? "Sem internet. Conecte-se e tente de novo." : "Não consegui falar com o servidor. Confira a internet e tente de novo.", 0, "offline");

// ------------------------------------------------------------------ sessão
let sessao = lerSessao();
const ouvintes = new Set();
export const aoMudarConta = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };
function lerSessao() {
  try { const s = JSON.parse(localStorage.getItem(GUARDA)); return s?.access_token && s?.refresh_token && s?.user?.id ? s : null; } catch { return null; }
}
function avisarConta(antes) { const agora = sessao?.user?.id || null; if (agora !== antes) for (const fn of ouvintes) fn(conta()); }
function gravarSessao(s) {
  const antes = sessao?.user?.id || null;
  sessao = s;
  try { if (s) localStorage.setItem(GUARDA, JSON.stringify(s)); else localStorage.removeItem(GUARDA); } catch { /* sem armazenamento */ }
  avisarConta(antes);
}
// outra aba entrou, saiu ou renovou a sessão
addEventListener("storage", e => { if (e.key === GUARDA) { const antes = sessao?.user?.id || null; sessao = lerSessao(); avisarConta(antes); } });

export const conta = () => (sessao ? { id: sessao.user.id, email: sessao.user.email } : null);
// validade contada pelo relógio deste aparelho (expires_in), para não errar se o relógio dele estiver adiantado ou atrasado
const validade = (emSeg, absoluto) => (Number(emSeg) > 0 ? Math.floor(Date.now() / 1000) + Number(emSeg) : Number(absoluto) || Math.floor(Date.now() / 1000) + 3600);
const deResposta = d => ({ access_token: d.access_token, refresh_token: d.refresh_token,
  expires_at: validade(d.expires_in, d.expires_at), user: { id: d.user.id, email: d.user.email } });
const limparEmail = e => String(e || "").trim().toLowerCase();

// ------------------------------------------------------------------ mensagens em português
const MSG = {
  invalid_credentials: "E-mail ou senha incorretos.",
  user_already_exists: "Este e-mail já tem cadastro. Entre com a sua senha, ou peça ao administrador uma senha temporária.",
  email_exists: "Este e-mail já tem cadastro. Entre com a sua senha, ou peça ao administrador uma senha temporária.",
  weak_password: "Senha fraca: use pelo menos 8 caracteres, com letras e números.",
  email_address_invalid: "E-mail inválido.",
  over_request_rate_limit: "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.",
  over_email_send_rate_limit: "Muitos e-mails pedidos agora. Espere uma hora e tente de novo.",
  email_address_not_authorized: "Não dá para mandar e-mail para este endereço. Peça ao administrador uma senha temporária.",
  same_password: "A senha nova precisa ser diferente da atual.",
  user_not_found: "Conta não encontrada.",
  session_not_found: "Sua sessão terminou. Entre de novo.",
  refresh_token_not_found: "Sua sessão terminou. Entre de novo.",
  refresh_token_already_used: "Sua sessão terminou. Entre de novo.",
  signup_disabled: "Os cadastros estão fechados no momento.",
  validation_failed: "Confira o e-mail e a senha.",
  42501: "Sem permissão: o seu acesso não está liberado.",
};
function traduzir(status, d) {
  const cod = String(d?.error_code || d?.code || "");
  if (MSG[cod]) return new ErroNuvem(MSG[cod], status, cod);
  const msg = String(d?.msg || d?.message || d?.error_description || d?.error || "");
  if (/invalid login credentials/i.test(msg)) return new ErroNuvem(MSG.invalid_credentials, status, "invalid_credentials");
  if (/already (registered|exists)/i.test(msg)) return new ErroNuvem(MSG.user_already_exists, status, "user_already_exists");
  if (/at least \d+ characters|password should/i.test(msg)) return new ErroNuvem("A senha precisa ter pelo menos 8 caracteres.", status, "weak_password");
  if (/invalid format|valid email|email address .* invalid/i.test(msg)) return new ErroNuvem(MSG.email_address_invalid, status, "email_address_invalid");
  if (/row-level security|permission denied/i.test(msg)) return new ErroNuvem(MSG[42501], status, "42501");
  if (/jwt|token/i.test(msg) && (status === 401 || status === 403)) return new ErroNuvem("Sua sessão terminou. Entre de novo.", status, "jwt");
  if (status === 429) return new ErroNuvem(MSG.over_request_rate_limit, status, "rate");
  if (status >= 500) return new ErroNuvem("O servidor não respondeu agora. Tente de novo em instantes.", status, "servidor");
  if (/not.?found/i.test(msg) || /not_found|404/.test(String(d?.error || d?.statusCode || ""))) return new ErroNuvem("Não encontrado.", status, "not_found");
  return new ErroNuvem(msg || `Erro ${status} na nuvem.`, status, cod);   // as funções do banco já respondem em português
}

// ------------------------------------------------------------------ login
async function auth(caminho, corpo, { token: tk = null, metodo = "POST" } = {}) {
  const h = { apikey: CHAVE, "Content-Type": "application/json" };
  if (tk) h.Authorization = `Bearer ${tk}`;
  let r;
  try { r = await fetch(`${NUVEM}/auth/v1${caminho}`, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
  catch { throw semRede(); }
  const d = await r.json().catch(() => null);
  if (!r.ok) throw traduzir(r.status, d);
  return d;
}
export async function entrar(email, senha) {
  gravarSessao(deResposta(await auth("/token?grant_type=password", { email: limparEmail(email), password: senha })));
  return conta();
}
export async function cadastrar({ email, senha, nome, registro = "" }) {
  const d = await auth("/signup", { email: limparEmail(email), password: senha, data: { nome: String(nome || "").trim(), registro: String(registro || "").trim() } });
  if (!d?.access_token) throw new ErroNuvem("Cadastro recebido, mas a entrada não abriu. Entre com o seu e-mail e senha.", 200, "sem_sessao");
  gravarSessao(deResposta(d));
  return conta();
}
export function sair() {
  const t = sessao?.access_token;
  gravarSessao(null);
  if (t) fetch(`${NUVEM}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: CHAVE, Authorization: `Bearer ${t}` } }).catch(() => {});
}
export async function trocarSenha(nova) { await auth("/user", { password: nova }, { token: await token(), metodo: "PUT" }); }
// e-mail com link para criar senha nova (no plano grátis só chega ao e-mail do dono do projeto no Supabase)
export const enderecoApp = () => location.href.split("#")[0].split("?")[0];
export async function pedirLinkSenha(email) { await auth(`/recover?redirect_to=${encodeURIComponent(enderecoApp())}`, { email: limparEmail(email) }); }
// volta do link do e-mail: "#access_token=...&type=recovery" (ou "#error=...")
export async function capturarRetorno() {
  const h = location.hash.slice(1);
  if (!/(^|&)(access_token|error|error_code)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  history.replaceState(null, "", location.pathname + location.search);   // tira os tokens do endereço
  if (p.get("error") || p.get("error_code")) {
    const cod = p.get("error_code") || "";
    return { erro: cod === "otp_expired" ? "O link expirou ou já foi usado. Peça um novo." : (p.get("error_description") || "O link não funcionou.").replace(/\+/g, " ") };
  }
  const at = p.get("access_token"), rt = p.get("refresh_token");
  if (!at || !rt) return null;
  const u = await auth("/user", undefined, { token: at, metodo: "GET" });
  gravarSessao({ access_token: at, refresh_token: rt, expires_at: validade(p.get("expires_in"), p.get("expires_at")), user: { id: u.id, email: u.email } });
  return { tipo: p.get("type") || "" };
}

// token válido (renova 1 minuto antes de vencer; uma aba por vez)
export async function token() {
  if (!sessao) return null;
  if (sessao.expires_at * 1000 - Date.now() > 60000) return sessao.access_token;
  await renovar();
  return sessao?.access_token || null;
}
let renovando = null;
function renovar(falhou = null) {
  if (!renovando) {
    const fazer = () => trocarToken(falhou);
    renovando = (navigator.locks?.request ? navigator.locks.request("am-sessao", fazer) : fazer()).finally(() => { renovando = null; });
  }
  return renovando;
}
async function trocarToken(falhou) {
  const atual = lerSessao();
  if (!atual) { gravarSessao(null); return; }
  if (atual.access_token !== falhou && atual.expires_at * 1000 - Date.now() > 60000) { sessao = atual; return; }   // outra aba já renovou
  let r;
  try { r = await fetch(`${NUVEM}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: CHAVE, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: atual.refresh_token }) }); }
  catch { throw semRede(); }
  const d = await r.json().catch(() => null);
  if (r.ok && d?.access_token) { gravarSessao(deResposta(d)); return; }
  if (r.status >= 400 && r.status < 500 && r.status !== 429) { gravarSessao(null); throw new ErroNuvem("Sua sessão terminou. Entre de novo.", 401, "sessao_terminou"); }
  throw traduzir(r.status, d);
}

// ------------------------------------------------------------------ API (banco e arquivos)
// vetores tipados (o esqueleto do replay) viajam em base64: {__ta: "Int16Array", b64: "..."}
const TIPOS = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };
function base64(u) { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function deBase64(t) { const s = atob(t); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
export function paraJSON(k, v) {
  if (ArrayBuffer.isView(v) && TIPOS[v.constructor.name]) return { __ta: v.constructor.name, b64: base64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  return v;
}
export function deJSON(k, v) {
  if (v && typeof v === "object" && typeof v.__ta === "string" && typeof v.b64 === "string" && TIPOS[v.__ta]) {
    const T = TIPOS[v.__ta], u = deBase64(v.b64);
    return new T(u.buffer, 0, Math.floor(u.byteLength / T.BYTES_PER_ELEMENT));
  }
  return v;
}

async function api(caminho, { metodo = "GET", corpo, cab = {}, resposta = "json", deNovo = true } = {}) {
  const t = await token();
  if (!t) throw new ErroNuvem("Entre na sua conta.", 401, "sem_sessao");
  const h = { apikey: CHAVE, Authorization: `Bearer ${t}`, ...cab };
  let body = corpo;
  if (typeof corpo === "string") h["Content-Type"] = "application/json";
  else if (corpo !== undefined && !(corpo instanceof Blob)) { body = JSON.stringify(corpo, paraJSON); h["Content-Type"] = "application/json"; }
  let r;
  try { r = await fetch(NUVEM + caminho, { method: metodo, headers: h, body }); } catch { throw semRede(); }
  if (!r.ok) {
    const d = await r.json().catch(() => null);
    // token vencido: o banco responde 401; a parte de arquivos às vezes responde 400/403 "InvalidJWT"
    const vencido = r.status === 401 || ((r.status === 400 || r.status === 403) && /jwt/i.test(`${d?.error || ""} ${d?.message || ""}`));
    if (vencido && deNovo) { await renovar(t); return api(caminho, { metodo, corpo, cab, resposta, deNovo: false }); }
    throw traduzir(r.status, d);
  }
  if (resposta === "blob") return r.blob();
  const txt = await r.text();
  return txt ? JSON.parse(txt, deJSON) : null;
}
export const rest = (caminho, op) => api(`/rest/v1/${caminho}`, op);
export const rpc = (nome, args = {}) => api(`/rest/v1/rpc/${nome}`, { metodo: "POST", corpo: args });

// perfil da conta (nome, registro, liberado, administrador); a última resposta fica guardada para usar sem internet
export function perfilGuardado() {
  const c = conta();
  if (!c) return null;
  try { return JSON.parse(localStorage.getItem(chavePerfil(c.id))); } catch { return null; }
}
export async function atualizarPerfil() {
  const c = conta();
  if (!c) return null;
  const l = await rest(`perfis?id=eq.${c.id}&select=*`);
  const p = l?.[0] || null;
  if (p) localStorage.setItem(chavePerfil(c.id), JSON.stringify({ ...p, verificado: Date.now() }));
  else localStorage.removeItem(chavePerfil(c.id));
  return p;
}
export const esquecerPerfil = id => localStorage.removeItem(chavePerfil(id));

// arquivos: pasta privada da conta no bucket "arquivos"
export async function enviarArquivo(id, blob) {
  const c = conta();
  await api(`/storage/v1/object/arquivos/${c.id}/${encodeURIComponent(id)}`, { metodo: "POST", corpo: blob, cab: { "Content-Type": blob.type || "application/octet-stream", "x-upsert": "true" } });
}
export async function baixarArquivo(id) {
  const c = conta();
  if (!c) return null;
  try { return await api(`/storage/v1/object/authenticated/arquivos/${c.id}/${encodeURIComponent(id)}`, { resposta: "blob" }); }
  catch (e) { if (e.codigo === "not_found" || e.status === 404 || e.status === 400) return null; throw e; }
}
export async function apagarArquivos(ids) {
  const c = conta();
  if (c && ids.length) await api("/storage/v1/object/arquivos", { metodo: "DELETE", corpo: { prefixes: ids.map(i => `${c.id}/${i}`) } });
}
