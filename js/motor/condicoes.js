// Avaliação por condição clínica: região → condição → testes clínicos (clusters e sinais de alerta), testes
// funcionais, testes físicos (amplitude e força) e questionários. Junta a avaliação da condição com as
// avaliações do paciente que ela usa (medidas, vídeos, força, questionários e amplitude no vídeo) e monta o
// resultado integrado com as recomendações. Conteúdo em conteudo/condicoes.json.
// A avaliação da condição guarda: formulario = {lado, cirurgia, clinicos: {id: pos|neg|nf}, adm: {mov: {D, E}},
// ligados: {chave: id da avaliação | "nenhum"}}. Sem ligação escolhida, vale a avaliação mais recente do
// paciente até a data da condição (até 60 dias antes).
import { MOVIMENTOS } from "./adm.js";
import { FAMILIA } from "./livre.js";
import { questionario, mudanca } from "./questionarios.js";
import { ficha } from "./conteudo.js";

let K = { regioes: [], condicoes: {}, testes_clinicos: {}, forca: {}, referencias: {} };
export function usarCondicoes(k) { if (k) K = { regioes: [], condicoes: {}, testes_clinicos: {}, forca: {}, referencias: {}, ...k }; }
export const regioes = () => K.regioes.filter(r => (r.condicoes || []).some(c => K.condicoes[c]));
export const regiao = id => K.regioes.find(r => r.id === id) || null;
export const condicao = id => (Object.hasOwn(K.condicoes, id) ? { id, ...K.condicoes[id] } : null);
export const condicoesDa = rid => (regiao(rid)?.condicoes || []).map(condicao).filter(Boolean);
export const regiaoDaCondicao = cid => K.regioes.find(r => (r.condicoes || []).includes(cid)) || null;
export const testeClinico = id => (Object.hasOwn(K.testes_clinicos, id) ? { id, ...K.testes_clinicos[id] } : null);
export const movForca = id => (Object.hasOwn(K.forca, id) ? { id, ...K.forca[id] } : null);
export const listarForca = () => Object.keys(K.forca);
export const textoRef = id => K.referencias?.[id] || id;

export const JANELA_DIAS = 60;
const fin = v => typeof v === "number" && Number.isFinite(v);
const r1 = v => (fin(v) ? Math.round(v * 10) / 10 : null);
const dias = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
export const ladoLetra = l => ({ direita: "D", esquerda: "E" }[l] || null);
const NOME_LADO = { D: "direito", E: "esquerdo" };
const PIOR = { alterado: 3, atencao: 2, ok: 1, info: 0 };
const pior = (...st) => st.filter(Boolean).sort((a, b) => (PIOR[b] || 0) - (PIOR[a] || 0))[0] || "info";

// ------------------------------------------------------------------ amplitude: movimento do catálogo e referência
export function movADM(id) {
  const m = MOVIMENTOS.find(x => x.id === id);
  if (!m) return null;
  const F = FAMILIA[m.fam], d = F ? (F.todas || F[m.vista]) : null;
  const ref = d?.ref ? (d.ref[m.sentido > 0 ? "pos" : "neg"] ?? null) : null;
  return { id: m.id, nome: m.frase ? m.frase[0].toUpperCase() + m.frase.slice(1) : m.nome, art: m.art, fam: m.fam, sentido: m.sentido, ref };
}
// amplitude medida no vídeo (avaliação livre) para o movimento: maior valor de cada lado, preferindo o confiável
function admVideo(M, livres) {
  const lados = {};
  for (const r of livres) for (const m of r.resultado?.movimentos || []) {
    if (m.id !== M.fam || (M.sentido && m.dir !== M.sentido) || m.modo === "excursao") continue;
    const cands = [{ lado: m.lado, adm: m.adm, conf: m.confiavel !== false }];
    if (m.outro?.moveu) cands.push({ lado: m.outro.lado, adm: m.outro.adm, conf: m.outro.confiavel !== false });
    for (const c of cands) {
      if (!fin(c.adm) || !["D", "E"].includes(c.lado)) continue;
      const a = lados[c.lado];
      if (!a || (c.conf && !a.conf) || (c.conf === a.conf && c.adm > a.adm)) lados[c.lado] = { ...c, data: r.data, rec: r.id };
    }
  }
  return lados;
}

// ------------------------------------------------------------------ ligação com as outras avaliações
const FILTRO = {
  medida: cod => r => r.tipo === "calculo" && r.teste === cod,
  video: cod => r => r.tipo === "video" && (ficha(r.teste)[0] || r.teste) === (ficha(cod)[0] || cod),
  questionario: cod => r => r.tipo === "questionario" && r.teste === cod,
  forca: () => r => r.tipo === "calculo" && r.teste === "forca",
};
export const chaveLigacao = (tipo, cod) => `${tipo}:${cod}`;
export function candidatos(rec, recs, tipo, cod) {
  const ok = FILTRO[tipo](cod);
  return recs.filter(r => r.id !== rec.id && ok(r) && r.data <= rec.data && dias(r.data, rec.data) <= JANELA_DIAS)
    .sort((a, b) => (a.data === b.data ? (a.criado < b.criado ? -1 : 1) : (a.data < b.data ? -1 : 1)));
}
export function ligado(rec, recs, tipo, cod) {
  const lig = rec.formulario?.ligados?.[chaveLigacao(tipo, cod)];
  if (lig === "nenhum") return null;
  if (lig) { const r = recs.find(x => x.id === lig && FILTRO[tipo](cod)(x)); if (r) return r; }
  return candidatos(rec, recs, tipo, cod).at(-1) || null;
}

// ------------------------------------------------------------------ testes clínicos e clusters
// rótulo do resultado: o cluster que só confirma (sem "afasta") e não fecha fica "não confirmado"
export const rotuloCluster = c => (c.resultado === "negativo" ? (c.afasta ? "negativo" : "não confirmado") : c.resultado);
export function avaliarCluster(cl, res) {
  const st = cl.testes.map(t => res[t] || "nf");
  const pos = st.filter(s => s === "pos").length, feitos = st.filter(s => s !== "nf").length, faltam = cl.testes.length - feitos;
  let resultado = "incompleto";
  if (pos >= cl.minimo) resultado = "positivo";
  else if (pos + faltam < cl.minimo) resultado = "negativo";
  return { ...cl, pos, feitos, total: cl.testes.length, resultado, texto: resultado === "positivo" ? cl.texto_pos : (resultado === "negativo" ? cl.texto_neg : `Faltam ${faltam} ${faltam === 1 ? "teste" : "testes"} para fechar o cluster.`) };
}
function clinicos(cond, f) {
  const E = cond.etapas?.clinicos || {}, res = f.clinicos || {};
  const itens = (E.testes || []).map(testeClinico).filter(Boolean).map(t => ({ ...t, res: res[t.id] || "nf" }));
  const clusters = (E.clusters || []).map(c => avaliarCluster(c, res));
  const alertas = itens.filter(t => t.tipo === "alerta" && t.res === "pos");
  return { titulo: E.titulo || "Testes clínicos", itens, clusters, alertas, feitos: itens.filter(t => t.res !== "nf").length, total: itens.length,
    principal: clusters.find(c => c.principal) || clusters[0] || null };
}

// ------------------------------------------------------------------ força
const LBF = 4.44822, KGF = 9.80665;
function emNewton(v, unid) {
  const u = String(unid || "").toLowerCase();
  if (/\bn\s*m\b|nm/.test(u)) return null;   // torque: não converte
  if (/kgf|\bkg\b/.test(u)) return v * KGF;
  if (/lbf|\blb/.test(u)) return v * LBF;
  if (/\bn\b|newton/.test(u)) return v;
  return null;
}
// valores {D, E} de um movimento no formulário de força guardado (chave conhecida da calculadora ou medida livre)
export function valoresForca(dados, M) {
  if (!dados || !M) return null;
  const par = v => {
    if (!v) return null;
    if (Array.isArray(v)) return { D: fin(v[0]) ? v[0] : null, E: fin(v[1]) ? v[1] : null };
    const m = x => (Array.isArray(x) ? (x.filter(fin).length ? Math.max(...x.filter(fin)) : null) : (fin(x) ? x : null));
    return { D: m(v.direita ?? v.D), E: m(v.esquerda ?? v.E) };
  };
  if (M.chave && dados[M.chave]) return par(dados[M.chave]);
  if (M.rotulo && dados.medidas?.[M.rotulo]) return par(dados.medidas[M.rotulo]);
  return null;
}
export function lsiDe(vD, vE, L) {
  if (!fin(vD) || !fin(vE) || vD <= 0 || vE <= 0) return null;
  if (L === "D") return 100 * vD / vE;
  if (L === "E") return 100 * vE / vD;
  return 100 * Math.min(vD, vE) / Math.max(vD, vE);
}
const stLSI = v => (!fin(v) ? null : (v >= 90 ? "ok" : (v >= 80 ? "atencao" : "alterado")));
// razão rotação externa:interna (%): 66% a 75% em atletas overhead
const stRazao = v => (!fin(v) ? null : (v >= 66 ? "ok" : (v >= 60 ? "atencao" : "alterado")));
function forca(cond, rec, recs, paciente, L) {
  const ids = cond.etapas?.fisicos?.forca || [];
  const r = ligado(rec, recs, "forca", "forca");
  const out = { rec: r, unidade: r?.resultado?.dados?.unidade || "", itens: [], razao: null, anexos: r?.anexos || [] };
  if (!ids.length) return out;
  const dados = r?.resultado?.dados || null, massa = paciente?.massa;
  for (const id of ids) {
    const M = movForca(id);
    if (!M) continue;
    const v = valoresForca(dados, M);
    const lsi = v ? lsiDe(v.D, v.E, L) : null;
    const rel = {};
    if (v && fin(massa) && massa > 0) for (const l of ["D", "E"]) { const n = fin(v[l]) ? emNewton(v[l], out.unidade) : null; rel[l] = n === null ? null : r1(n / massa); }
    out.itens.push({ id, nome: M.nome, D: v?.D ?? null, E: v?.E ?? null, lsi: r1(lsi), st: stLSI(lsi), rel });
  }
  const re = out.itens.find(i => i.id === "ombro_re"), ri = out.itens.find(i => i.id === "ombro_ri");
  if (re && ri) {
    const raz = {};
    for (const l of ["D", "E"]) raz[l] = fin(re[l]) && fin(ri[l]) && ri[l] > 0 ? r1(100 * re[l] / ri[l]) : null;
    const vals = Object.values(raz).filter(fin);
    if (vals.length) out.razao = { ...raz, stD: stRazao(raz.D), stE: stRazao(raz.E), pior: Math.min(...vals), acometido: L ? raz[L] : null, st: stRazao(Math.min(...vals)) };
  }
  return out;
}

// ------------------------------------------------------------------ amplitude
function adm(cond, rec, recs, L) {
  const ids = cond.etapas?.fisicos?.adm || [];
  const livres = recs.filter(r => r.tipo === "livre" && r.data <= rec.data && dias(r.data, rec.data) <= JANELA_DIAS);
  const manual = rec.formulario?.adm || {};
  return ids.map(movADM).filter(Boolean).map(M => {
    const vid = admVideo(M, livres), man = manual[M.id] || {};
    const lado = {};
    for (const l of ["D", "E"]) {
      if (fin(man[l])) lado[l] = { valor: man[l], fonte: "goniômetro" };
      else if (vid[l]) lado[l] = { valor: r1(vid[l].adm), fonte: vid[l].conf ? "vídeo" : "vídeo (estimado)", rec: vid[l].rec };
      else lado[l] = null;
      if (lado[l] && fin(M.ref) && M.ref > 0) lado[l].pct = Math.round(100 * lado[l].valor / M.ref);
    }
    const dif = lado.D && lado.E ? r1(Math.abs(lado.D.valor - lado.E.valor)) : null;
    const outroL = L === "D" ? "E" : (L === "E" ? "D" : null);
    const deficit = L && lado[L] && lado[outroL] ? r1(lado[outroL].valor - lado[L].valor) : null;
    const pcts = ["D", "E"].map(l => lado[l]?.pct).filter(fin);
    const pctPior = L && fin(lado[L]?.pct) ? lado[L].pct : (pcts.length ? Math.min(...pcts) : null);
    const stPct = !fin(pctPior) ? null : (pctPior >= 90 ? "ok" : (pctPior >= 75 ? "atencao" : "alterado"));
    const perda = fin(deficit) ? deficit : dif;
    const stDif = !fin(perda) ? null : (perda < 10 ? "ok" : (perda < 20 ? "atencao" : "alterado"));
    return { ...M, D: lado.D, E: lado.E, dif, deficit, pct: pctPior, st: pior(stPct, stDif) };
  });
}

// ------------------------------------------------------------------ testes funcionais
function resumoFuncional(r) {
  if (!r) return { medidas: [], st: null };
  if (r.tipo === "calculo") {
    const ms = (r.resultado?.medidas || []).filter(m => m.valor !== null && m.valor !== undefined);
    return { medidas: ms, st: ms.some(m => m.status === "alterado") ? "alterado" : (ms.some(m => m.status === "atencao") ? "atencao" : (ms.length ? "ok" : null)) };
  }
  const lados = Object.entries(r.resultado?.resumo?.lados || {});
  const ach = lados.flatMap(([, s]) => s.achados || []);
  return { lados: lados.map(([l, s]) => ({ lado: l, nota: s.nota, achados: (s.achados || []).map(a => a.nome || a.id || String(a)) })), st: ach.some(a => a.alterado) ? "alterado" : (ach.length ? "atencao" : "ok") };
}
function funcionais(cond, rec, recs, semanas) {
  return (cond.etapas?.funcionais || []).map(item => {
    const tipo = item.video ? "video" : "medida", cod = item.video || item.medida;
    const r = ligado(rec, recs, tipo, cod);
    const cedo = fin(semanas) && fin(item.desde) && semanas < item.desde;
    return { tipo, cod, desde: item.desde ?? null, cedo, rec: r, ...resumoFuncional(r) };
  });
}

// ------------------------------------------------------------------ questionários
function questionarios(cond, rec, recs) {
  return (cond.etapas?.questionarios || []).map(cod => {
    const q = questionario(cod);
    if (!q) return null;
    const r = ligado(rec, recs, "questionario", cod);
    const res = r?.resultado || null;
    let anterior = null;
    if (r && fin(res?.total)) {
      const antes = recs.filter(x => x.tipo === "questionario" && x.teste === cod && x.id !== r.id && fin(x.resultado?.total) && (x.data < r.data || (x.data === r.data && x.criado < r.criado)))
        .sort((a, b) => (a.data < b.data ? -1 : 1)).at(-1);
      if (antes) anterior = { rec: antes, res: antes.resultado, mudanca: mudanca(q, antes.resultado.total, res.total) };
    }
    return { cod, q, rec: r, res, anterior };
  }).filter(Boolean);
}

// ------------------------------------------------------------------ regras das recomendações
function avaliarRegra(se, V) {
  return (se || []).every(([v, op, alvo]) => {
    const x = V[v];
    if (x === undefined || x === null || (typeof x === "number" && !Number.isFinite(x))) return false;
    switch (op) {
      case "==": return x === alvo;
      case "!=": return x !== alvo;
      case "<": return x < alvo;
      case "<=": return x <= alvo;
      case ">": return x > alvo;
      case ">=": return x >= alvo;
      default: return false;
    }
  });
}
export const ROTULO_REC = { alerta: "Atenção", raciocinio: "Raciocínio clínico", conduta: "Conduta", educacao: "Educação do paciente", retorno: "Retorno", forca: "Força",
  mobilidade: "Amplitude", funcional: "Teste funcional", questionario: "Questionário", fase: "Fase da reabilitação" };

// ------------------------------------------------------------------ integrar
export function integrar({ rec, recs, paciente }) {
  const f = rec.formulario || {};
  const cond = condicao(rec.condicao || rec.resultado?.condicao);
  if (!cond) throw new Error("condição não encontrada no conteúdo do app");
  const reg = regiaoDaCondicao(cond.id);
  const lado = f.lado || paciente?.acometido || null, L = ladoLetra(lado);
  const semanas = cond.pos_op && f.cirurgia ? Math.floor(dias(f.cirurgia, rec.data) / 7) : null;
  const fase = cond.pos_op && fin(semanas) && semanas >= 0 ? (cond.fases || []).find(x => semanas < x.ate) || null : null;
  const C = clinicos(cond, f);
  const FU = funcionais(cond, rec, recs, semanas);
  const A = adm(cond, rec, recs, L);
  const FO = forca(cond, rec, recs, paciente, L);
  const QS = questionarios(cond, rec, recs);

  // variáveis das regras
  const V = { alertas: C.alertas.length, semanas, cluster: C.principal?.resultado ?? null };
  for (const c of C.clusters) V[`cluster.${c.id}`] = c.resultado;
  for (const t of C.itens) V[`teste.${t.id}`] = t.res;
  for (const i of FO.itens) { V[`forca.${i.id}.lsi`] = i.lsi; V[`forca.${i.id}.D`] = i.D; V[`forca.${i.id}.E`] = i.E; }
  if (FO.razao) V.razao_re_ri = FO.razao.acometido ?? FO.razao.pior;
  for (const a of A) { V[`adm.${a.id}.pct`] = a.pct; V[`adm.${a.id}.dif`] = a.deficit ?? a.dif; }
  for (const q of QS) if (q.res) V[`q.${q.cod}`] = q.res.total;
  for (const fu of FU) for (const m of fu.medidas || []) if (m.id) V[`func.${m.id}`] = m.valor;

  const recs_ = [];
  const add = (tipo, texto, st = "info", ref = null) => recs_.push({ tipo, texto, st, ref });
  // 1) alertas primeiro
  for (const t of C.alertas) add("alerta", `${t.nome}: ${t.como}`, "alterado");
  for (const c of C.clusters) if (c.alerta && c.resultado === "positivo") add("alerta", `${c.nome}: ${c.texto_pos}`, "alterado", c.ref);
  if (fase) add("fase", `${fase.nome}: ${fase.texto}`, "info", cond.fases_ref || null);
  // 2) regras da condição
  for (const r of cond.recomendacoes || []) if (avaliarRegra(r.se, V)) add(r.tipo || "conduta", r.texto, r.tipo === "alerta" ? "alterado" : "info", r.ref || null);
  // 3) achados das medidas
  for (const i of FO.itens) if (i.st && i.st !== "ok") add("forca", `${i.nome}: ${L ? `o lado ${NOME_LADO[L]} (acometido) tem ${String(i.lsi).replace(".", ",")}% da força do outro lado` : `simetria de ${String(i.lsi).replace(".", ",")}% entre os lados`} (meta ≥ 90%).`, i.st);
  if (FO.razao) {
    const baixos = ["D", "E"].filter(l => FO.razao[`st${l}`] && FO.razao[`st${l}`] !== "ok");
    if (baixos.length) add("forca", `Razão rotação externa:interna abaixo de 66% (${baixos.map(l => `lado ${NOME_LADO[l]}${l === L ? ", acometido," : ""} ${String(FO.razao[l]).replace(".", ",")}%`).join("; ")}): rotadores externos fracos em relação aos internos (referência de 66% a 75% em atletas overhead).`, pior(...baixos.map(l => FO.razao[`st${l}`])));
  }
  for (const a of A) if (a.st && a.st !== "ok") {
    const partes = [];
    if (fin(a.pct)) partes.push(`${a.pct}% da referência (${a.ref}°)`);
    if (fin(a.deficit) && a.deficit >= 10) partes.push(`${String(a.deficit).replace(".", ",")}° a menos que o outro lado`);
    else if (!L && fin(a.dif) && a.dif >= 10) partes.push(`${String(a.dif).replace(".", ",")}° de diferença entre os lados`);
    add("mobilidade", `${a.nome}: ${partes.join("; ") || "reduzida"}.`, a.st);
  }
  for (const fu of FU) if (fu.rec && fu.st && fu.st !== "ok") {
    const valor = m => (fin(m.valor) ? ` ${String(r1(m.valor)).replace(".", ",")}${m.unid ? (m.unid === "%" ? "%" : ` ${m.unid}`) : ""}` : "");
    const nomes = fu.tipo === "medida"
      ? (fu.medidas || []).filter(m => m.status === "alterado" || m.status === "atencao").slice(0, 3).map(m => `${m.nome}${valor(m)}, ${m.status === "alterado" ? "fora da referência" : "perto do limite da referência"}`)
      : (fu.lados || []).flatMap(l => l.achados).slice(0, 3);
    add("funcional", `${fu.rec.nome || fu.cod}: ${nomes.length ? nomes.join("; ") : "abaixo da referência"}.`, fu.st);
  }
  for (const q of QS) if (q.res?.faixa && q.res.faixa.st !== "ok") add("questionario", `${q.q.nome} ${q.res.texto}: ${q.res.faixa.rot}.`, q.res.faixa.st);

  // progresso e pendências
  const P = {
    clinicos: [C.feitos, C.total],
    funcionais: [FU.filter(x => x.rec).length, FU.length],
    fisicos: [A.filter(a => a.D || a.E).length + (FO.itens.some(i => fin(i.D) || fin(i.E)) ? 1 : 0), A.length + (FO.itens.length ? 1 : 0)],
    questionarios: [QS.filter(q => q.res).length, QS.length],
  };
  const pend = [];
  const faltam = (n, total) => `${n === 1 ? "falta 1" : `faltam ${n}`} de ${total}`;
  if (C.total && C.feitos < C.total) pend.push(`${C.titulo.toLowerCase()}: ${faltam(C.total - C.feitos, C.total)}`);
  const fuF = FU.filter(x => !x.rec && !x.cedo);
  if (fuF.length) pend.push(`testes funcionais: ${faltam(fuF.length, FU.length)}`);
  const admF = A.filter(a => !a.D && !a.E);
  if (admF.length) pend.push(`amplitude: ${admF.map(a => a.nome.toLowerCase()).join(", ")}`);
  if (FO.itens.length && !FO.itens.some(i => fin(i.D) || fin(i.E)) && !(cond.etapas?.fisicos?.forca_desde && fin(semanas) && semanas < cond.etapas.fisicos.forca_desde)) pend.push("força");
  const qF = QS.filter(q => !q.res);
  if (qF.length) pend.push(`questionários: ${qF.map(q => q.q.sigla || q.q.nome).join(", ")}`);

  const refs = [...new Set([...(cond.refs || []), ...C.itens.map(t => t.ref).filter(Boolean), ...C.clusters.map(c => c.ref).filter(Boolean), ...recs_.map(r => r.ref).filter(Boolean)])].map(textoRef);
  return { cond, regiao: reg, lado, L, semanas, fase, clinicos: C, funcionais: FU, adm: A, forca: FO, questionarios: QS, recomendacoes: recs_, pendencias: pend, progresso: P, vars: V, referencias: refs };
}

// resumo curto guardado na avaliação (lista do paciente)
export function resumoCondicao(I) {
  const partes = [];
  const c = I.clinicos.principal;
  if (c && c.resultado !== "incompleto") partes.push(`${c.nome}: ${rotuloCluster(c)} (${c.pos} de ${c.total})`);
  const nA = I.clinicos.alertas.length;
  if (nA) partes.push(nA === 1 ? "1 sinal de alerta" : `${nA} sinais de alerta`);
  if (I.fase) partes.push(I.fase.nome.split(" (")[0].toLowerCase());
  for (const q of I.questionarios) if (q.res) partes.push(`${q.q.sigla || q.q.nome} ${q.res.texto}`);
  const st = pior(...I.recomendacoes.map(r => r.st), c?.resultado === "positivo" ? "atencao" : null);
  return { texto: partes.join(" · "), st };
}
