// Base de conteúdo do método (porta de conteudo.py): achados, fichas dos testes e baterias.
// Liga cada critério do vídeo e cada medida da calculadora a um achado clínico (família) e monta o
// raciocínio: achados ordenados pela força da evidência, hipóteses, testes complementares, plano por
// fases, metas e pontos positivos. Os textos ficam nos JSON da pasta conteudo/.
import { NOME_LADO } from "./pose.js";
import { f } from "./biomec.js";
import * as np from "./np.js";
import { chave as chaveCalc } from "./calculadora.js";
import { achar as acharProtocolo } from "./analisar.js";

export class Erro extends Error {}
// dict.get(k, padrão) do Python: o padrão só vale se a chave não existir (null continua null)
export const get = (o, k, padrao = null) => (o && Object.hasOwn(o, k) ? o[k] : padrao);

let C = null;
export function usarConteudo(obj) { C = obj; }
export function carregar(nome) {
  if (!C || !C[nome]) throw new Erro(`falta o conteúdo ${nome}`);
  return C[nome];
}

export const FASES = ["Controle", "Força", "Integração", "Esporte"];
export const CAMPOS = ["nome", "simples", "legenda", "paciente", "por_que", "positivo", "treinador", "aluno", "hipoteses",
  "complementares", "exercicios", "meta"];
export const UNID_REP = { rep: ["repetição", "repetições"], apoio: ["apoio", "apoios"], ciclo: ["ciclo", "ciclos"],
  tentativa: ["tentativa", "tentativas"], salto: ["salto", "saltos"], alcance: ["alcance", "alcances"] };

// mudança mínima detectável publicada: abaixo disso a diferença entre sessões pode ser erro de medida
export const MDC_CRITERIO = {
  "valgo*": [8.0, "Munro et al. 2012 (FPPA 2D: 7,5-8,9°)"],
  tibia: [5.0, "lunge test: 5° (apostila)"],
  toques: [4.0, "CKCUEST: 3-4 toques (apostila)"],
};
export const MDC_MEDIDA = {
  "ybt_anterior_*": [5.9, "Y-Balance anterior: 5,9% do membro (apostila)"],
  "ybt_posteromedial_*": [7.8, "Y-Balance posteromedial: 7,8% (apostila)"],
  "ybt_posterolateral_*": [7.6, "Y-Balance posterolateral: 7,6% (apostila)"],
  "lunge_cm_*": [2.0, "lunge test: 2 cm (apostila)"],
  ckcuest_toques: [4.0, "CKCUEST: 3-4 toques (apostila)"],
  "sspt_*": [46.0, "SSPT: 43-46 cm (apostila)"],
};

// fnmatch.fnmatchcase do Python
const _re = new Map();
function traduzir(pat) {
  let i = 0, res = "";
  const n = pat.length;
  while (i < n) {
    const c = pat[i++];
    if (c === "*") { res += "[\\s\\S]*"; while (pat[i] === "*") i++; }
    else if (c === "?") res += "[\\s\\S]";
    else if (c === "[") {
      let j = i;
      if (j < n && pat[j] === "!") j++;
      if (j < n && pat[j] === "]") j++;
      while (j < n && pat[j] !== "]") j++;
      if (j >= n) res += "\\[";
      else {
        let dentro = pat.slice(i, j).replace(/\\/g, "\\\\");
        i = j + 1;
        if (dentro[0] === "!") dentro = "^" + dentro.slice(1);
        else if (dentro[0] === "^") dentro = "\\" + dentro;
        res += "[" + dentro + "]";
      }
    } else res += c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  }
  return res;
}
export function fnmatchcase(nome, pat) {
  let re = _re.get(pat);
  if (!re) { re = new RegExp("^(?:" + traduzir(String(pat)) + ")$"); _re.set(pat, re); }
  return re.test(String(nome));
}

export function mdc(cid, medida = false) {
  for (const [k, v] of Object.entries(medida ? MDC_MEDIDA : MDC_CRITERIO)) if (fnmatchcase(String(cid), k)) return v;
  return null;
}

export const MUSCULOS = {
  quadriceps: ["quadriceps"], isquiotibiais: ["isquiotibia"],
  abducao_do_quadril: ["abdutores", "abducao do quadril"], rotacao_externa: ["rotadores externos", "rotacao externa"],
  rotacao_interna: ["rotacao interna"], flexores_plantares: ["flexores plantares", "panturrilha"],
  preensao: ["preensao"],
};

const semMeta = o => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));
export const achados = () => semMeta(carregar("achados"));
export const fases = () => carregar("achados")._fases || {};
export const fichas = () => semMeta(carregar("testes"));
export const baterias = () => semMeta(carregar("baterias"));

export function norm(t) {
  return String(t).toLowerCase().normalize("NFKD").replace(/\p{Mn}/gu, "").trim();
}
export function juntar(itens, e = "e") {
  const xs = itens.filter(x => x).map(String);
  if (xs.length <= 1) return xs.join("");
  return xs.slice(0, -1).join(", ") + ` ${e} ` + xs[xs.length - 1];
}

// (código, ficha) pelo código do teste em vídeo, pelo nome na calculadora ou por apelido
export function ficha(codigo) {
  const F = fichas();
  const c = String(codigo ?? "").trim();
  if (Object.hasOwn(F, c)) return [c, F[c]];
  for (const [k, v] of Object.entries(F)) if ((v.calculadora || []).includes(c.toLowerCase())) return [k, v];
  const k2 = chaveCalc(c);
  for (const [k, v] of Object.entries(F)) if ((v.calculadora || []).includes(k2) || k2 === k) return [k, v];
  const m = acharProtocolo(c);
  if (m && Object.hasOwn(F, m.CODIGO)) return [m.CODIGO, F[m.CODIGO]];
  return [null, null];
}

function casa(chave, mapa) {
  if (Object.hasOwn(mapa, chave)) return mapa[chave];
  for (const [k, v] of Object.entries(mapa)) if ((k.includes("*") || k.includes("?")) && fnmatchcase(chave, k)) return v;
  return null;
}
export function familia_check(teste, cid) { const [, fi] = ficha(teste); return fi ? casa(cid, fi.mapa || {}) : null; }
export function familia_medida(teste, mid) { const [, fi] = ficha(teste); return fi && mid ? casa(mid, fi.mapa_medidas || {}) : null; }
export function lado_de_id(mid) {
  mid = String(mid ?? "");
  if (mid.endsWith("_direita")) return "D";
  if (mid.endsWith("_esquerda")) return "E";
  return null;
}

// tipo de um resultado do sistema: vídeo (analisar), cálculo (calcular) ou bateria
export function tipoDe(d) {
  if ("reps" in d && "resumo" in d) return "video";
  if ("bateria" in d && "criterios" in d) return "bateria";
  if ("medidas" in d) return "calculo";
  return null;
}
// prepara um resultado guardado no app: _tipo, _arquivo (id do registro) e _data (data da sessão, AAAA-MM-DD)
export function preparar(d, arquivo = null, data = null) {
  const x = { ...d, _tipo: tipoDe(d) };
  if (arquivo !== null) x._arquivo = arquivo;
  if (data) x._data = data;
  return x;
}

// datas como "AAAA-MM-DD" (ordenam como texto)
const p2 = n => String(n).padStart(2, "0");
function isoValida(a, m, d) {
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${String(a).padStart(4, "0")}-${p2(m)}-${p2(d)}` : null;
}
export function lerData(t) {
  t = String(t).trim();
  let m;
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) return isoValida(+m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(t))) { const y = +m[3]; return isoValida(y < 69 ? 2000 + y : 1900 + y, +m[2], +m[1]); }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) return isoValida(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t))) return isoValida(+m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t))) return isoValida(+m[3], +m[2], +m[1]);
  return null;
}
export const dataBR = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null;

export function data_de(d) {
  const t = (d.opcoes || {}).data || d.data;
  if (t) { const x = lerData(t); if (x) return x; }
  return d._data ? (lerData(d._data) || String(d._data).slice(0, 10)) : null;
}
export function data_sessao(resultados) {
  const ds = resultados.filter(d => (d.opcoes || {}).data || d.data).map(data_de).filter(x => x);
  return ds.length ? dataBR(ds.sort()[ds.length - 1]) : null;
}
export function paciente_de(resultados) {
  for (const d of resultados) { const p = (d.opcoes || {}).paciente || d.paciente; if (p) return p; }
  return null;
}
export function nome_teste(d) {
  const [, fi] = ficha(d.teste);
  if (d._tipo === "calculo") return d.nome || (fi || {}).nome || d.teste;
  return (fi || {}).nome || d.nome || d.teste;
}

// ------------------------------------------------------------------ raciocínio clínico
// Força da evidência de cada critério: (2 x repetições alteradas + repetições em atenção) / (2 x total),
// vezes (1 + peso/30); lado distante da câmera vale metade; medida da calculadora alterada vale 1,5 e em
// atenção 0,75. Um achado que aparece em mais de um teste ganha 25% por teste extra.
export function raciocinio(resultados) {
  const A = achados();
  const evPor = new Map(), okPor = new Map(), feitos = [], semMapa = [];
  const pushMap = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const d of resultados) {
    const tipo = d._tipo;
    if (tipo === "bateria") continue;
    let [cod] = ficha(d.teste);
    cod = cod || d.teste;
    const nomeT = nome_teste(d);
    if (!feitos.includes(nomeT)) feitos.push(nomeT);
    if (tipo === "video") {
      const un = get(d, "unidade_rep", "rep");
      const pesos = {};
      for (const r of d.reps || []) for (const c of r.checks || []) pesos[c.id] = Math.max(pesos[c.id] ?? 0, c.peso || 0);
      const arqs = d.arquivos || {};
      for (const [l, s] of Object.entries((d.resumo || {}).lados || {})) {
        const flag = {};
        for (const a of s.achados || []) flag[a.id] = a;
        const metr = s.metricas || {};
        const ids = [...Object.keys(metr), ...Object.keys(flag).filter(k => !(k in metr))];
        for (const cid of ids) {
          const fid = familia_check(cod, cid);
          if (!fid || !Object.hasOwn(A, fid)) {
            if (cid in flag) semMapa.push(`${nomeT}: ${flag[cid].nome}`);
            continue;
          }
          if (A[fid].informativo) continue;
          const mt = metr[cid] || {};
          if (cid in flag) {
            const a = flag[cid];
            const n = Math.max(1, s.repeticoes || 1);
            let forca = (2.0 * a.alterado + (a.reps - a.alterado)) / (2.0 * n);
            if (s.confiavel === false) forca *= 0.5;
            pushMap(evPor, fid, {
              tipo: "video", teste: nomeT, codigo: cod, criterio: a.nome, id: cid, lado: l,
              reps: a.reps, de: get(s, "repeticoes"), alterado: a.alterado, unidade: un,
              media: get(mt, "media"), max: get(mt, "max"), min: get(mt, "min"), unid: get(mt, "unid", ""),
              peso: pesos[cid] ?? 0, confiavel: get(s, "confiavel", true),
              imagem: arqs.quadro_pior ?? null, arquivo: d._arquivo ?? null,
              forca: np.round(forca * (1.0 + (pesos[cid] ?? 0) / 30.0), 3) });
          } else if ((pesos[cid] ?? 0) > 0) {
            if (!okPor.has(fid)) okPor.set(fid, []);
            if (!okPor.get(fid).includes(nomeT)) okPor.get(fid).push(nomeT);
          }
        }
      }
    } else {
      for (const m of d.medidas || []) {
        const mid = m.id;
        const fid = familia_medida(cod, mid);
        if (!fid || !Object.hasOwn(A, fid) || A[fid].informativo) continue;
        const st = m.status;
        if (st === "alterado" || st === "atencao") {
          pushMap(evPor, fid, { tipo: "medida", teste: nomeT, codigo: cod, criterio: m.nome, id: mid,
            lado: lado_de_id(mid), valor: get(m, "valor"), unid: get(m, "unid", ""), ref: get(m, "ref", ""),
            status: st, arquivo: d._arquivo ?? null, forca: st === "alterado" ? 1.5 : 0.75 });
        } else if (st === "ok") {
          if (!okPor.has(fid)) okPor.set(fid, []);
          if (!okPor.get(fid).includes(nomeT)) okPor.get(fid).push(nomeT);
        }
      }
    }
  }
  const lista = [];
  for (const [fid, evs] of evPor) {
    const a = A[fid];
    const testes = [];
    for (const e of evs) if (!testes.includes(e.teste)) testes.push(e.teste);
    let soma = 0;
    for (const e of evs) soma += e.forca;
    const score = soma * (1.0 + 0.25 * (testes.length - 1));
    const lados = ["D", "E"].filter(l => evs.some(e => e.lado === l));
    const grave = evs.some(e => (e.alterado || 0) > 0 || e.status === "alterado");
    const x = { id: fid };
    for (const k of CAMPOS) x[k] = a[k] ?? null;
    Object.assign(x, { evidencias: estavel(evs, e => -e.forca), score: np.round(score, 2), testes, lados,
      gravidade: grave ? "alterado" : "atencao" });
    lista.push(x);
  }
  const ordenada = estavel(lista, x => -x.score);
  let feitosN = feitos.map(t => norm(t).split(" (")[0]).filter(t => !t.startsWith("forca"));
  for (const d of resultados) {
    if (d._tipo !== "calculo") continue;
    for (const m of d.medidas || []) {
      const mid = String(m.id || "");
      for (const [ch, palavras] of Object.entries(MUSCULOS))
        if (mid.startsWith("forca_" + ch)) feitosN = feitosN.concat(palavras.filter(w => !feitosN.includes(w)));
    }
  }
  for (const x of ordenada)
    x.complementares = (x.complementares || []).map(c => ({ texto: c, feito: feitosN.some(fn => fn && norm(c).includes(fn)) }));
  const positivos = [];
  for (const [fid, t] of okPor)
    if (!evPor.has(fid) && A[fid].positivo) positivos.push({ id: fid, nome: A[fid].nome, simples: A[fid].simples ?? null, positivo: A[fid].positivo ?? null, testes: t });
  return { achados: ordenada, positivos: estavel(positivos, p => -p.testes.length), testes: feitos, sem_mapa: semMapa };
}
function estavel(arr, chave) {
  return arr.map((x, i) => [x, i]).sort((a, b) => (chave(a[0]) - chave(b[0])) || (a[1] - b[1])).map(x => x[0]);
}

export const SUPERIOR = new Set(["ombro_elevacao", "ckcuest", "ybt_uq", "sspt", "smbt", "ash", "gird"]);
const FORCA_SUPERIOR = ["rotacao", "re_ri", "preensao", "ombro", "cotovelo", "punho"];

// 'braço' nos testes de membro superior, 'perna' nos de membro inferior, 'lado' se não der para saber
export function membro(codigo, mid = null) {
  const c = String(codigo ?? "");
  if (SUPERIOR.has(c)) return "braço";
  if (c === "forca") {
    if (!mid) return "lado";
    return FORCA_SUPERIOR.some(k => String(mid).includes(k)) ? "braço" : "perna";
  }
  return c ? "perna" : "lado";
}
const GENERO = { perna: ["direita", "esquerda"], "braço": ["direito", "esquerdo"], lado: ["direito", "esquerdo"] };
export function lado_txt(l, codigo = null, mid = null) {
  if (l !== "D" && l !== "E") return "";
  const m = membro(codigo, mid);
  return `${m} ${GENERO[m][l === "D" ? 0 : 1]}`;
}
export function lados_txt(x, prefixo = null) {
  const ls = ["D", "E"].filter(l => (x.lados || []).includes(l));
  if (!ls.length) return "";
  if (prefixo === null) {
    const ms = new Set((x.evidencias || []).filter(e => e.lado === "D" || e.lado === "E").map(e => membro(e.codigo, e.id)));
    prefixo = ms.size === 1 ? [...ms][0] : "lado";
  }
  if (!GENERO[prefixo]) prefixo = "lado";
  const [d, e] = GENERO[prefixo];
  if (ls.length === 2) return `${prefixo}s ${d} e ${e}`;
  return `${prefixo} ${ls[0] === "D" ? d : e}`;
}

// linha "Onde" em linguagem simples: um item por teste e lado (o critério mais frequente)
export function onde(evs, maxItens = 3) {
  const grupos = new Map();
  for (const e of evs) {
    const k = `${e.teste}\u0000${e.lado}`;
    const g = grupos.get(k);
    if (g === undefined || (e.reps || 0) > (g.reps || 0)) grupos.set(k, e);
  }
  return juntar([...grupos.values()].slice(0, maxItens).map(e => descrever(e, "paciente")));
}

// uma linha de evidência. profissional: números completos; paciente: linguagem simples
export function descrever(ev, publico = "profissional") {
  const lado = NOME_LADO[ev.lado];
  if (ev.tipo === "video") {
    const [sing, plur] = UNID_REP[ev.unidade] || ["repetição", "repetições"];
    const de = ev.de || 0;
    const vez = de === 1 ? `na única ${sing}` : `em ${Math.trunc(ev.reps)} de ${Math.trunc(de)} ${plur}`;
    if (publico !== "profissional") {
      const lt = lado_txt(ev.lado, ev.codigo, ev.id);
      return `${ev.teste}${lt ? `, ${lt}` : ""}, ${vez}`;
    }
    let num = "";
    if (ev.media !== null && ev.media !== undefined) {
      const u = ev.unid || "";
      const sep = (u === "°" || u === "%" || u === "") ? "" : " ";
      num = ` · média ${f(ev.media)}${sep}${u}`;
      if (ev.max !== null && ev.max !== undefined && de > 1) num += ` (${f(ev.min)} a ${f(ev.max)})`;
    }
    const alt = ev.alterado ? ` (${Math.trunc(ev.alterado)} alterada${ev.alterado > 1 ? "s" : ""})` : "";
    const dist = ev.confiavel === false ? " · lado distante da câmera, estimado" : "";
    return `${ev.teste}${lado ? ` · ${lado}` : ""} · ${ev.criterio}: alerta ${vez}${alt}${num}${dist}`;
  }
  const u = ev.unid || "";
  const v = ev.valor !== null && ev.valor !== undefined ? `${f(ev.valor)}${(u === "°" || u === "%" || u === "") ? "" : " "}${u}` : "—";
  if (publico !== "profissional") return `${ev.teste}: ${ev.criterio} ${v}`;
  return `${ev.teste} · ${ev.criterio}: ${v} (${ev.status === "alterado" ? "alterado" : "atenção"})${ev.ref ? ` · ${ev.ref}` : ""}`;
}

export const FASES_PUBLICO = { paciente: ["Controle", "Força"], atleta: null, treinador: ["Integração", "Esporte"],
  profissional: FASES, aluno: FASES };

// exercícios para os principais achados, na ordem das fases. Atleta: começa no controle se o achado
// estiver alterado, senão na força
export function plano(lista, publico = "paciente", maxAchados = 2, porAchado = 2) {
  const saida = [], vistos = new Set();
  for (const x of lista.slice(0, maxAchados)) {
    const fs = FASES_PUBLICO[publico] || (x.gravidade === "alterado" ? ["Controle", "Força", "Integração"] : ["Força", "Integração", "Esporte"]);
    let n = 0;
    for (const fase of fs) {
      if (n >= porAchado) break;
      const e = (x.exercicios || []).find(e => e.fase === fase && !vistos.has(e.nome));
      if (e) { vistos.add(e.nome); saida.push({ achado: x.simples || x.nome, familia: x.id, ...e }); n++; }
    }
  }
  return saida;
}
