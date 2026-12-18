// Questionários (medidas relatadas pelo paciente): itens, pontuação, faixa de leitura e mudança mínima
// importante. O conteúdo fica em conteudo/questionarios.json. Questionário sem os itens no app (texto
// validado ainda não incluído, ou de uso licenciado) recebe o escore calculado no formulário oficial.

let Q = {};
export function usarQuestionarios(q) { Q = q || {}; }
export const questionario = cod => (cod && !String(cod).startsWith("_") && Object.hasOwn(Q, cod) ? Q[cod] : null);
export const listarQuestionarios = () => Object.entries(Q).filter(([k]) => !k.startsWith("_"));

const fin = v => typeof v === "number" && Number.isFinite(v);
const arred = (v, c = 1) => (fin(v) ? Math.round(v * 10 ** c) / 10 ** c : null);

// itens em ordem: [{i, secao, texto, escala}]
export function itensDe(q) {
  const out = [];
  let i = 0;
  for (const s of q.secoes || []) for (const it of s.itens || []) out.push({ i: i++, secao: s, texto: typeof it === "string" ? it : it.texto, escala: it.escala || s.escala || q.escala });
  return out;
}
// como o questionário é respondido: itens (um por um), livre (atividades do paciente) ou escore (digitar o resultado)
export const modoDe = q => (q.livre ? "livre" : (q.so_escore || !itensDe(q).length ? "escore" : "itens"));

// faixa de leitura do escore total
export function faixa(q, v) {
  if (!fin(v)) return null;
  for (const f of q.faixas || []) if (v <= f.ate + 1e-9) return f;
  return (q.faixas || []).at(-1) || null;
}

// entrada: {respostas: {i: valor}, atividades: [{nome, nota}], escores: {id: valor}}
// saída: {total, texto, unid, sub: [{id, nome, valor, unid}], faixa, n, faltam, valido, aviso}
export function pontuar(q, entrada = {}) {
  const P = q.pontuacao || {}, casas = P.casas ?? 1, unid = q.unidade || "";
  const out = { total: null, unid, sub: [], faixa: null, n: 0, faltam: 0, valido: false, aviso: "" };
  const modo = modoDe(q);
  if (modo === "escore") {
    const E = entrada.escores || {}, defs = q.escores || [];
    const v = id => (fin(E[id]) ? E[id] : null);
    let total = v("total");
    if (P.total === "ponderado") {
      const partes = defs.filter(d => !d.total && d.peso);
      const ok = partes.filter(d => v(d.id) !== null);
      if (ok.length === partes.length && partes.length) {
        const calc = ok.reduce((s, d) => s + v(d.id) * d.peso, 0) / ok.reduce((s, d) => s + d.peso, 0);
        if (total === null) total = calc;
        else if (Math.abs(total - calc) > 1.5) out.aviso = `O total digitado (${arred(total, casas)}) não bate com as subescalas (${arred(calc, casas)}). Confira o formulário.`;
      }
    } else if (P.total === "wosi") {
      const bruto = v("bruto");
      if (bruto !== null) {
        const pct = 100 * (2100 - bruto) / 2100;
        if (total === null) total = pct;
        else if (Math.abs(total - pct) > 1.5) out.aviso = `A porcentagem digitada (${arred(total, casas)}%) não bate com a soma dos itens (${arred(pct, casas)}%). Confira o formulário.`;
      }
    }
    for (const d of defs) {
      const val = d.total ? total : v(d.id);
      if (val !== null) out.sub.push({ id: d.id, nome: d.nome, valor: arred(val, casas), unid: d.unid || "" });
      if (val !== null && (val < (d.min ?? -Infinity) || val > (d.max ?? Infinity))) out.aviso = `${d.nome}: ${val} fora da faixa de ${d.min} a ${d.max}.`;
    }
    out.total = arred(total, casas);
    out.valido = out.total !== null && !out.aviso.includes("fora da faixa");
    out.n = out.sub.length;
  } else {
    let vals = [];
    if (modo === "livre") vals = (entrada.atividades || []).filter(a => a && String(a.nome || "").trim() && fin(a.nota)).map(a => a.nota);
    else {
      const its = itensDe(q), R = entrada.respostas || {};
      vals = its.map(it => (fin(R[it.i]) ? R[it.i] : null));
      out.faltam = vals.filter(x => x === null).length;
      vals = vals.filter(x => x !== null);
    }
    out.n = vals.length;
    if (P.tipo === "media" && vals.length >= (P.minimo || 1)) out.total = arred(vals.reduce((s, x) => s + x, 0) / vals.length, casas);
    else if (P.tipo === "soma" && vals.length && out.faltam <= (P.max_faltas ?? 0)) out.total = arred(vals.reduce((s, x) => s + x, 0), casas);
    else if (P.tipo === "pct" && vals.length && out.faltam <= (P.max_faltas ?? 0)) {
      const mx = (q.escala?.max ?? 10) * vals.length;
      out.total = arred(100 * vals.reduce((s, x) => s + x, 0) / mx, casas);
    }
    out.valido = out.total !== null;
    if (!out.valido && out.n) out.aviso = "Faltam respostas para calcular o escore.";
  }
  out.faixa = faixa(q, out.total);
  out.texto = out.total === null ? "—" : `${String(out.total).replace(".", ",")}${unid.startsWith("/") || unid === "%" ? unid : ` ${unid}`}`;
  return out;
}

// leitura da mudança entre duas aplicações: {dif, melhora, importante, texto}
export function mudanca(q, antes, depois) {
  if (!fin(antes) || !fin(depois)) return null;
  const dif = depois - antes, melhor = q.sentido === "maior_melhor" ? dif > 0 : dif < 0;
  const importante = fin(q.mcid) ? Math.abs(dif) >= q.mcid : null;
  const n = String(arred(Math.abs(dif), 1)).replace(".", ",");
  const t = dif === 0 ? "sem mudança" : `${melhor ? "melhorou" : "piorou"} ${n}${q.unidade?.startsWith("/") || q.unidade === "%" ? "" : ` ${q.unidade || ""}`.trimEnd()}`;
  return { dif, melhor: dif === 0 ? null : melhor, importante, texto: importante === null ? t : `${t} (${importante ? "acima" : "abaixo"} da mudança mínima importante de ${String(q.mcid).replace(".", ",")})` };
}

// resultado guardado na avaliação do tipo "questionario"
export function resultadoQuestionario(cod, entrada) {
  const q = questionario(cod);
  if (!q) throw new Error(`questionário desconhecido: ${cod}`);
  const p = pontuar(q, entrada);
  return { teste: cod, nome: q.nome, sigla: q.sigla || q.nome, total: p.total, texto: p.texto, unid: p.unid, sub: p.sub, n: p.n, faltam: p.faltam,
    faixa: p.faixa ? { rot: p.faixa.rot, st: p.faixa.st } : null, sentido: q.sentido, mcid: q.mcid ?? null, aviso: p.aviso, modo: modoDe(q), referencias: q.refs || [] };
}
