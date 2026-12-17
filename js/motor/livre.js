// Avaliação livre: ângulos de todas as articulações, nos dois lados, a partir dos 33 pontos do corpo, com o
// paciente em qualquer posição (em pé, sentado, em decúbito dorsal, ventral ou lateral, em quatro apoios).
// Os ângulos entre dois segmentos usam só o próprio corpo como referência e valem com o corpo em qualquer
// direção na imagem; as inclinações em relação à vertical só fazem sentido com o tronco em pé e somem quando
// o paciente está deitado. Além das medidas (mínimo, máximo, amplitude e média), reconhece o movimento feito
// (articulação, lado e sentido), conta as repetições e compara a amplitude com a referência normal (AAOS) e
// com o outro lado. Cada medida é calculada num quadro (p: 66 números, x e y de cada ponto em pixels, com y
// para baixo) e serve ao vivo, no replay, no goniômetro, na comparação de vídeos e na análise de um vídeo
// inteiro (com os pontos limpos e suavizados). Nada aqui depende do navegador.
import { Pose, LADO, ErroAnalise, picos } from "./pose.js";
import * as np from "./np.js";
import { MOVIMENTOS } from "./adm.js";
export { ARTICULACOES, MOVIMENTOS, MOVIMENTO, EM_BREVE, posicaoDe } from "./adm.js";

const G = 180 / Math.PI;
const fin = Number.isFinite;
export const MAO = { E: { mindinho: 17, indicador: 19 }, D: { mindinho: 18, indicador: 20 } };
export const VISTAS = ["sagital", "frontal"];
export const NOME_VISTA = { sagital: "sagital (de lado)", frontal: "frontal (de frente ou de costas)" };
export const NOME_L = { D: "direito", E: "esquerdo", G: "" };

const pto = (p, i) => [p[2 * i], p[2 * i + 1]];
const meio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];   // a - b
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cruz = (a, b) => a[0] * b[1] - a[1] * b[0];
const norma = a => Math.hypot(a[0], a[1]);
const unid = a => { const n = norma(a); return n > 0 ? [a[0] / n, a[1] / n] : [NaN, NaN]; };
const neg = a => [-a[0], -a[1]];
const mais = (a, v, k = 1) => [a[0] + v[0] * k, a[1] + v[1] * k];
const okP = a => fin(a[0]) && fin(a[1]);

// ângulo com sinal de u para v, em graus; s (+1 ou -1) escolhe qual sentido é positivo
function giro(u, v, s = 1) {
  const c = u[0] * v[1] - u[1] * v[0], d = u[0] * v[0] + u[1] * v[1];
  if (!fin(c) || !fin(d) || (c === 0 && d === 0)) return NaN;
  return Math.atan2(c * s, d) * G;
}
// ângulo entre dois vetores, de 0 a 180
function entre(u, v) {
  const n = Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]);
  if (!(n > 0)) return NaN;
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / n))) * G;
}
// ângulo de v medido a partir da direção zero (0°), positivo para o lado da direção pos (as duas unitárias)
function naBase(v, zero, pos) {
  const x = dot(v, zero), y = dot(v, pos);
  if (!fin(x) || !fin(y) || (x === 0 && y === 0)) return NaN;
  return Math.atan2(y, x) * G;
}
// inclinação da linha base -> topo em relação à vertical; positiva no sentido s da imagem
function daVertical(base, topo, s) {
  const dx = topo[0] - base[0], dy = topo[1] - base[1];
  if (!fin(dx) || !fin(dy) || !s) return NaN;
  return Math.atan2(dx * s, -dy) * G;
}
// inclinação de uma linha em relação à horizontal; positiva quando o ponto "dir" (lado direito) está mais baixo
function daHorizontal(esq, dir) {
  const dx = Math.abs(dir[0] - esq[0]), dy = dir[1] - esq[1];
  if (!fin(dx) || !fin(dy)) return NaN;
  return Math.atan2(dy, dx || 1e-6) * G;
}

// ------------------------------------------------------------------ referência do próprio corpo
const L = (l, k) => LADO[l][k];
const OUTRO = l => (l === "D" ? "E" : "D");
// eixo do corpo: do meio dos quadris ao meio dos ombros (para a cabeça). perp: o eixo girado 90° na imagem
// (com o tronco em pé, aponta para a direita da imagem)
export function eixoCorpo(p) {
  if (!p) return null;
  const s = meio(pto(p, 11), pto(p, 12)), h = meio(pto(p, 23), pto(p, 24));
  const ax = sub(s, h), n = norma(ax);
  if (!fin(n) || n < 1) return null;
  const u = [ax[0] / n, ax[1] / n];
  return { s, h, n, u, perp: [-u[1], u[0]] };
}
// frente do corpo (unitária), a partir da direção d do quadro
const frenteDe = (e, d) => (e && d ? [e.perp[0] * d, e.perp[1] * d] : null);

// d: +1 se a frente do corpo fica no sentido de "perp" (de lado e em pé: olhando para a direita da imagem),
// -1 no sentido contrário. Vale com o corpo em qualquer direção (em pé, sentado ou deitado), por três sinais:
// a ponta do pé fica à frente da perna, o joelho dobra para trás e o nariz fica à frente das orelhas
export function direcaoQuadro(p) {
  if (!p) return 0;
  let v = 0;
  for (const l of ["E", "D"]) {
    const q = pto(p, L(l, "quadril")), j = pto(p, L(l, "joelho")), t = pto(p, L(l, "tornozelo"));
    const perna = sub(t, j), l2 = dot(perna, perna);
    const pe = sub(pto(p, L(l, "pe")), pto(p, L(l, "calcanhar")));
    if (fin(l2) && l2 > 1) { const k = -cruz(perna, pe) / l2; if (fin(k)) v += Math.max(-1, Math.min(1, k)); }
    const coxa = sub(j, q), a = entre(coxa, perna);
    if (fin(a) && a > 25) v += Math.sign(cruz(coxa, perna)) * Math.min(1, (a - 25) / 20);
  }
  const e = eixoCorpo(p);
  if (e) {
    const k = dot(sub(pto(p, 0), meio(pto(p, 7), pto(p, 8))), e.perp) / e.n;
    if (fin(k) && Math.abs(k) > 0.03) v += 0.5 * Math.sign(k);
  }
  return fin(v) && Math.abs(v) > 0.12 ? Math.sign(v) : 0;
}
// r: +1 se o lado direito do paciente fica no sentido de "perp" (em pé: à direita da imagem, de costas),
// -1 no sentido contrário (de frente)
export function direitaQuadro(p) {
  if (!p) return 0;
  const w = sub(pto(p, 24), pto(p, 23)), e = eixoCorpo(p);
  const v = e ? cruz(e.u, w) : w[0];
  return fin(v) && v !== 0 ? Math.sign(v) : 0;
}
// para baixo ao longo do tronco e para fora do corpo, no lado l (vista de frente ou de costas)
function baseLateral(p, l, k) {
  const e = eixoCorpo(p);
  if (!e) return null;
  const s = Math.sign(dot(sub(pto(p, L(l, k)), pto(p, L(OUTRO(l), k))), e.perp));
  if (!s) return null;
  return { baixo: neg(e.u), fora: [e.perp[0] * s, e.perp[1] * s], e };
}

// ------------------------------------------------------------------ posição do paciente
// "em" completa frases: flexão do joelho em decúbito ventral, abdução do ombro em pé
export const POSTURAS = {
  em_pe: { nome: "em pé", em: "em pé" },
  sentado: { nome: "sentada", em: "na posição sentada" },
  decubito_dorsal: { nome: "decúbito dorsal (de barriga para cima)", em: "em decúbito dorsal" },
  decubito_ventral: { nome: "decúbito ventral (de barriga para baixo)", em: "em decúbito ventral" },
  decubito_lateral: { nome: "decúbito lateral (de lado)", em: "em decúbito lateral" },
  quatro_apoios: { nome: "quatro apoios", em: "em quatro apoios" },
};
export const DEITADO = new Set(["decubito_dorsal", "decubito_ventral", "decubito_lateral", "quatro_apoios"]);
export const nomePostura = k => POSTURAS[k]?.nome || "";

function sentadoQuadro(p, e) {
  let sim = 0, nao = 0;
  for (const l of ["E", "D"]) {
    const q = pto(p, L(l, "quadril")), j = pto(p, L(l, "joelho")), t = pto(p, L(l, "tornozelo"));
    const coxa = sub(j, q), lc = norma(coxa), lp = norma(sub(t, j));
    if (!fin(lc) || !fin(lp) || lp < 1) continue;
    const inc = entre(coxa, neg(e.u));   // coxa em relação ao tronco: ~90° sentado, ~0° em pé
    if ((inc > 55 && inc < 130) || lc < 0.55 * lp) sim++; else nao++;
  }
  return sim > 0 && nao === 0;
}
// posição num quadro: tronco em pé (em pé ou sentado), deitado (de costas, de bruços ou de lado) ou em quatro
// apoios. d: direção do quadro (frente do corpo); vista: sagital ou frontal
export function posturaQuadro(p, d, vista) {
  const e = eixoCorpo(p);
  if (!e) return null;
  const incl = Math.acos(Math.max(-1, Math.min(1, -e.u[1]))) * G;   // tronco: 0° em pé, 90° deitado
  if (incl <= 40) return sentadoQuadro(p, e) ? "sentado" : "em_pe";
  if (incl < 55 || incl > 125) return null;
  const abaixo = (a, b) => (p[2 * a + 1] - p[2 * b + 1]) / e.n;   // quanto a está abaixo de b, em troncos
  const joelhos = (abaixo(25, 23) + abaixo(26, 24)) / 2, punhos = (abaixo(15, 11) + abaixo(16, 12)) / 2;
  if (joelhos > 0.45 && punhos > 0.45) return "quatro_apoios";
  if (vista === "frontal") return "decubito_lateral";
  if (!d) return null;
  return d * e.perp[1] < 0 ? "decubito_dorsal" : "decubito_ventral";   // frente do corpo para cima: de costas
}
// posição de cada quadro de um vídeo e a que mais aparece
export function posturaSerie(xy, n, ctx, vista) {
  const por = new Array(n).fill(null), cont = {};
  for (let t = 0; t < n; t++) {
    const k = posturaQuadro(quadro(xy, t), ctx.d[t], vista);
    por[t] = k;
    if (k) cont[k] = (cont[k] || 0) + 1;
  }
  const ord = Object.entries(cont).sort((a, b) => b[1] - a[1]);
  const total = ord.reduce((s, [, c]) => s + c, 0);
  return { por, dominante: ord[0]?.[0] || null, fracao: total ? Math.round(1000 * ord[0][1] / total) / 1000 : 0,
    outras: ord.slice(1).filter(([, c]) => c / total >= 0.15).map(([k]) => k) };
}

// ------------------------------------------------------------------ catálogo
// Cada família: um ângulo por lado (lados: true) ou um valor do corpo todo. Em cada vista: o nome, o que o
// sinal quer dizer, a conta, os pontos usados (para conferir se estavam visíveis) e o goniômetro (eixo, braço
// fixo, braço móvel, a direção do zero e os pontos anatômicos). Com mov, a família entra no reconhecimento do
// movimento: o nome do movimento para cada sentido, a referência normal (ref) e o segmento que se move.
// gravidade: inclinação em relação à vertical ou à horizontal (só com o tronco em pé). posturas: só nessas.
// Referências: amplitude ativa de adultos, AAOS (em Norkin & White, Measurement of Joint Motion).
export const GRUPOS = [["sup", "Membro superior"], ["tronco", "Tronco e cabeça"], ["inf", "Membro inferior"]];
const tres = (a, b, c, nomes) => (okP(a) && okP(b) && okP(c) ? { prox: a, eixo: b, dist: c, zero: unid(sub(b, a)), nomes } : null);
const comZero = (eixo, zero, dist, nomes) => (okP(eixo) && okP(dist) && okP(zero) ? { prox: null, eixo, dist, zero, nomes } : null);
export const FAMILIAS = [
  { id: "ombro", grupo: "sup", lados: true, ancora: (p, l) => pto(p, L(l, "ombro")),
    sagital: { nome: "Ombro", medida: "flexão", pos: "flexão", neg: "extensão", sinal: "flexão (+) e extensão (−) do braço em relação ao tronco",
      mov: ["flexão", "extensão"], ref: { pos: 180, neg: 60 }, movel: l => [L(l, "ombro"), L(l, "cotovelo")],
      segs: l => [[L(l, "quadril"), L(l, "ombro")], [L(l, "ombro"), L(l, "cotovelo")]],
      pontos: l => [L(l, "quadril"), L(l, "ombro"), L(l, "cotovelo")],
      f: (p, l, c) => { const o = pto(p, L(l, "ombro")); return giro(sub(pto(p, L(l, "quadril")), o), sub(pto(p, L(l, "cotovelo")), o), -c.d); },
      gonio: (p, l) => { const o = pto(p, L(l, "ombro")), q = pto(p, L(l, "quadril")); return okP(o) && okP(q) ? { prox: q, eixo: o, dist: pto(p, L(l, "cotovelo")), zero: unid(sub(q, o)), nomes: ["Trocânter maior", "Acrômio", "Epicôndilo lateral"] } : null; } },
    frontal: { nome: "Ombro", medida: "abdução", pos: "abdução", neg: "adução", sinal: "abdução (+) e adução (−) do braço em relação à linha média do tronco; 0° = braço junto ao corpo",
      mov: ["abdução", "adução"], ref: { pos: 180 }, movel: l => [L(l, "ombro"), L(l, "cotovelo")], segs: l => [[L(l, "ombro"), L(l, "cotovelo")]],
      pontos: l => [11, 12, 23, 24, L(l, "cotovelo")],
      f: (p, l) => {
        const b = baseLateral(p, l, "ombro");
        if (!b) return NaN;
        const a = naBase(sub(pto(p, L(l, "cotovelo")), pto(p, L(l, "ombro"))), b.baixo, b.fora);
        return a < -120 ? a + 360 : a;   // braço acima da cabeça, passando do meio: continua a abdução
      },
      gonio: (p, l) => { const b = baseLateral(p, l, "ombro"); return b ? comZero(pto(p, L(l, "ombro")), b.baixo, pto(p, L(l, "cotovelo")), ["Linha média do tronco", "Acrômio", "Epicôndilo do úmero"]) : null; } } },
  { id: "ombro_rot", grupo: "sup", lados: true, ancora: (p, l) => pto(p, L(l, "cotovelo")),
    sagital: { nome: "Ombro", medida: "rotação", pos: "rotação externa", neg: "rotação interna",
      sinal: "rotação externa (+, antebraço para a cabeça) e interna (−, para os pés), com o braço abduzido a 90° e o cotovelo a 90°; só é medida quando o braço aponta para a câmera",
      mov: ["rotação externa", "rotação interna"], ref: { pos: 90, neg: 70 }, movel: l => [L(l, "cotovelo"), L(l, "punho")], segs: l => [[L(l, "cotovelo"), L(l, "punho")]],
      pontos: l => [L(l, "ombro"), L(l, "cotovelo"), L(l, "punho")],
      f: (p, l, c) => {
        const e = eixoCorpo(p), fr = frenteDe(e, c.d);
        if (!fr) return NaN;
        const co = pto(p, L(l, "cotovelo")), ante = sub(pto(p, L(l, "punho")), co);
        const braco = norma(sub(co, pto(p, L(l, "ombro")))), la = norma(ante);
        if (!(la > 0) || !(braco < 0.6 * la)) return NaN;   // o braço precisa apontar para a câmera (abduzido a 90°)
        return naBase(ante, fr, e.u);
      },
      gonio: (p, l, c) => { const fr = frenteDe(eixoCorpo(p), c.d); return fr ? comZero(pto(p, L(l, "cotovelo")), fr, pto(p, L(l, "punho")), ["Frente do corpo", "Olécrano", "Processo estiloide da ulna"]) : null; } } },
  { id: "cotovelo", grupo: "sup", lados: true, ancora: (p, l) => pto(p, L(l, "cotovelo")),
    todas: { nome: "Cotovelo", medida: "flexão", sinal: "0° = estendido; no plano da imagem",
      mov: ["flexão", "extensão"], ref: { pos: 150, neg: 0 }, movel: l => [L(l, "cotovelo"), L(l, "punho")],
      segs: l => [[L(l, "ombro"), L(l, "cotovelo")], [L(l, "cotovelo"), L(l, "punho")]],
      pontos: l => [L(l, "ombro"), L(l, "cotovelo"), L(l, "punho")],
      f: (p, l) => { const c0 = pto(p, L(l, "cotovelo")); return entre(sub(c0, pto(p, L(l, "ombro"))), sub(pto(p, L(l, "punho")), c0)); },
      gonio: (p, l) => tres(pto(p, L(l, "ombro")), pto(p, L(l, "cotovelo")), pto(p, L(l, "punho")), ["Acrômio", "Epicôndilo lateral", "Processo estiloide do rádio"]) } },
  { id: "punho", grupo: "sup", lados: true, estimativa: true, ancora: (p, l) => pto(p, L(l, "punho")),
    todas: { nome: "Punho", medida: "desvio", sinal: "mão em relação ao antebraço, no plano da imagem (estimativa: o modelo marca poucos pontos da mão)",
      pontos: l => [L(l, "cotovelo"), L(l, "punho"), MAO[l].mindinho, MAO[l].indicador], segs: l => [[L(l, "cotovelo"), L(l, "punho")]],
      f: (p, l) => { const pu = pto(p, L(l, "punho")); return entre(sub(pu, pto(p, L(l, "cotovelo"))), sub(meio(pto(p, MAO[l].mindinho), pto(p, MAO[l].indicador)), pu)); },
      gonio: (p, l) => tres(pto(p, L(l, "cotovelo")), pto(p, L(l, "punho")), meio(pto(p, MAO[l].mindinho), pto(p, MAO[l].indicador)), ["Antebraço", "Punho", "Mão (estimada)"]) } },
  { id: "pescoco", grupo: "tronco", lados: false, ancora: p => meio(pto(p, 7), pto(p, 8)),
    sagital: { nome: "Pescoço", medida: "flexão", pos: "flexão", neg: "extensão", sinal: "flexão (+, queixo para o peito) e extensão (−) da cabeça em relação ao tronco; a amplitude conta a partir da posição inicial",
      mov: ["flexão", "extensão"], ref: { pos: 45, neg: 45 }, adm: "excursao", movel: () => [7, 0],
      pontos: () => [0, 2, 5, 7, 8, 11, 12, 23, 24],
      f: (p, l, c) => {
        const e = eixoCorpo(p), fr = frenteDe(e, c.d);
        if (!fr) return NaN;
        const face = meio(pto(p, 0), meio(pto(p, 2), pto(p, 5)));   // entre o nariz e os olhos: perto de 0° com a cabeça neutra
        return naBase(sub(face, meio(pto(p, 7), pto(p, 8))), fr, neg(e.u));
      },
      gonio: (p, l, c) => { const fr = frenteDe(eixoCorpo(p), c.d); return fr ? comZero(meio(pto(p, 7), pto(p, 8)), fr, meio(pto(p, 0), meio(pto(p, 2), pto(p, 5))), ["Frente do tronco", "Meato acústico externo", "Nariz"]) : null; } },
    frontal: { nome: "Pescoço", medida: "inclinação lateral", pos: "inclinação para a direita", neg: "inclinação para a esquerda",
      sinal: "orelha direita para o ombro direito (+) ou esquerda para o esquerdo (−): linha das orelhas em relação à linha dos ombros",
      mov: ["inclinação lateral", "inclinação lateral"], movSuf: ["para a direita", "para a esquerda"], ref: { pos: 45, neg: 45 }, adm: "excursao", movel: () => [7, 8], segs: () => [[7, 8]],
      pontos: () => [7, 8, 11, 12],
      f: (p, l, c) => giro(sub(pto(p, 12), pto(p, 11)), sub(pto(p, 8), pto(p, 7)), c.r || -1),
      gonio: p => { const m = meio(pto(p, 7), pto(p, 8)); return comZero(m, unid(sub(pto(p, 12), pto(p, 11))), pto(p, 8), ["Linha dos ombros", "Cabeça", "Orelha direita"]); } } },
  { id: "cabeca", grupo: "tronco", lados: false, gravidade: true, ancora: p => pto(p, 0),
    sagital: { nome: "Cabeça", medida: "anteriorização", sinal: "orelha à frente (+) ou atrás (−) do ombro, em relação à vertical",
      pontos: () => [7, 8, 11, 12], f: (p, l, c) => daVertical(meio(pto(p, 11), pto(p, 12)), meio(pto(p, 7), pto(p, 8)), c.d),
      gonio: p => comZero(meio(pto(p, 11), pto(p, 12)), [0, -1], meio(pto(p, 7), pto(p, 8)), ["Vertical", "Acrômio", "Orelha"]) },
    frontal: { nome: "Cabeça", medida: "inclinação lateral", sinal: "para a direita (+) ou para a esquerda (−) do paciente: linha dos olhos em relação à horizontal",
      pontos: () => [2, 5], f: p => daHorizontal(pto(p, 2), pto(p, 5)) } },
  { id: "tronco", grupo: "tronco", lados: false, gravidade: true, ancora: p => meio(meio(pto(p, 11), pto(p, 12)), meio(pto(p, 23), pto(p, 24))),
    sagital: { nome: "Tronco", medida: "inclinação", pos: "inclinação à frente", neg: "inclinação para trás", sinal: "à frente (+) ou para trás (−): linha quadris → ombros em relação à vertical",
      mov: ["inclinação", "inclinação"], movSuf: ["à frente", "para trás"], movel: () => [23, 11],
      pontos: () => [11, 12, 23, 24], f: (p, l, c) => daVertical(meio(pto(p, 23), pto(p, 24)), meio(pto(p, 11), pto(p, 12)), c.d),
      gonio: p => comZero(meio(pto(p, 23), pto(p, 24)), [0, -1], meio(pto(p, 11), pto(p, 12)), ["Vertical", "Trocânter maior", "Acrômio"]) },
    frontal: { nome: "Tronco", medida: "inclinação lateral", pos: "inclinação para a direita", neg: "inclinação para a esquerda", sinal: "para a direita (+) ou para a esquerda (−) do paciente, em relação à vertical",
      mov: ["inclinação lateral", "inclinação lateral"], movSuf: ["para a direita", "para a esquerda"], movel: () => [23, 11],
      pontos: () => [11, 12, 23, 24], f: (p, l, c) => daVertical(meio(pto(p, 23), pto(p, 24)), meio(pto(p, 11), pto(p, 12)), c.r),
      gonio: p => comZero(meio(pto(p, 23), pto(p, 24)), [0, -1], meio(pto(p, 11), pto(p, 12)), ["Vertical", "Meio da pelve", "Meio dos ombros"]) } },
  { id: "ombros", grupo: "tronco", lados: false, gravidade: true, ancora: p => meio(pto(p, 11), pto(p, 12)),
    frontal: { nome: "Linha dos ombros", medida: "inclinação", sinal: "ombro direito mais baixo (+) ou esquerdo mais baixo (−)",
      pontos: () => [11, 12], f: p => daHorizontal(pto(p, 11), pto(p, 12)) } },
  { id: "pelve", grupo: "tronco", lados: false, gravidade: true, ancora: p => meio(pto(p, 23), pto(p, 24)),
    frontal: { nome: "Pelve", medida: "obliquidade", sinal: "lado direito mais baixo (+) ou esquerdo mais baixo (−)",
      pontos: () => [23, 24], f: p => daHorizontal(pto(p, 23), pto(p, 24)) } },
  { id: "quadril", grupo: "inf", lados: true, ancora: (p, l) => pto(p, L(l, "quadril")),
    sagital: { nome: "Quadril", medida: "flexão", pos: "flexão", neg: "extensão", sinal: "flexão (+) e extensão (−): ângulo entre o tronco e a coxa",
      mov: ["flexão", "extensão"], ref: { pos: 120, neg: 30 }, movel: l => [L(l, "quadril"), L(l, "joelho")],
      segs: l => [[L(l, "ombro"), L(l, "quadril")], [L(l, "quadril"), L(l, "joelho")]],
      pontos: l => [L(l, "ombro"), L(l, "quadril"), L(l, "joelho")],
      f: (p, l, c) => { const q = pto(p, L(l, "quadril")); return giro(sub(q, pto(p, L(l, "ombro"))), sub(pto(p, L(l, "joelho")), q), -c.d); },
      gonio: (p, l) => tres(pto(p, L(l, "ombro")), pto(p, L(l, "quadril")), pto(p, L(l, "joelho")), ["Acrômio (linha do tronco)", "Trocânter maior", "Epicôndilo lateral"]) },
    frontal: { nome: "Quadril", medida: "abdução", pos: "abdução", neg: "adução", sinal: "abdução (+, joelho para fora) e adução (−) da coxa em relação à linha da pelve",
      mov: ["abdução", "adução"], ref: { pos: 45, neg: 30 }, movel: l => [L(l, "quadril"), L(l, "joelho")], segs: l => [[L(l, "quadril"), L(l, "joelho")]],
      pontos: l => [23, 24, L(l, "joelho")],
      f: (p, l) => { const b = basePelve(p, l); if (!b) return NaN; const cx = sub(pto(p, L(l, "joelho")), b.q); return Math.atan2(-dot(cx, b.m), dot(cx, b.e)) * G; },
      gonio: (p, l) => { const b = basePelve(p, l); return b ? { prox: b.o, eixo: b.q, dist: pto(p, L(l, "joelho")), zero: b.e, nomes: ["EIAS do outro lado", "EIAS", "Patela"] } : null; } } },
  { id: "quadril_rot", grupo: "inf", lados: true, posturas: ["sentado", "decubito_ventral"], ancora: (p, l) => pto(p, L(l, "joelho")),
    frontal: { nome: "Quadril", medida: "rotação", pos: "rotação interna", neg: "rotação externa",
      sinal: "rotação interna (+, pé para fora) e externa (−, pé para dentro), na posição sentada ou de bruços, com o joelho a 90°: perna em relação à vertical",
      mov: ["rotação interna", "rotação externa"], ref: { pos: 45, neg: 45 }, movel: l => [L(l, "joelho"), L(l, "tornozelo")], segs: l => [[L(l, "joelho"), L(l, "tornozelo")]],
      pontos: l => [23, 24, L(l, "joelho"), L(l, "tornozelo")],
      f: (p, l) => {
        const perna = sub(pto(p, L(l, "tornozelo")), pto(p, L(l, "joelho")));
        const fora = Math.sign(p[2 * L(l, "quadril")] - p[2 * L(OUTRO(l), "quadril")]);   // lado de fora, na imagem
        if (!okP(perna) || !fora) return NaN;
        return Math.atan2(perna[0] * fora, Math.abs(perna[1])) * G;
      },
      gonio: (p, l) => { const j = pto(p, L(l, "joelho")), t = pto(p, L(l, "tornozelo")); return comZero(j, [0, t[1] >= j[1] ? 1 : -1], t, ["Vertical", "Patela", "Meio dos maléolos"]); } } },
  { id: "coxa", grupo: "inf", lados: true, segmento: true, fem: true, gravidade: true, ancora: (p, l) => meio(pto(p, L(l, "quadril")), pto(p, L(l, "joelho"))),
    sagital: { nome: "Coxa", medida: "inclinação", sinal: "joelho à frente (+) ou atrás (−) do quadril, em relação à vertical",
      pontos: l => [L(l, "quadril"), L(l, "joelho")], segs: l => [[L(l, "quadril"), L(l, "joelho")]],
      f: (p, l, c) => { const q = pto(p, L(l, "quadril")), j = pto(p, L(l, "joelho")); const dx = j[0] - q[0], dy = j[1] - q[1]; return fin(dx) && fin(dy) && c.d ? Math.atan2(dx * c.d, dy) * G : NaN; },
      gonio: (p, l) => comZero(pto(p, L(l, "quadril")), [0, 1], pto(p, L(l, "joelho")), ["Vertical", "Trocânter maior", "Epicôndilo lateral"]) } },
  { id: "joelho", grupo: "inf", lados: true, ancora: (p, l) => pto(p, L(l, "joelho")),
    sagital: { nome: "Joelho", medida: "flexão", pos: "flexão", neg: "hiperextensão", sinal: "flexão (+) e hiperextensão (−); 0° = estendido",
      mov: ["flexão", "extensão"], ref: { pos: 135, neg: 0 }, movel: l => [L(l, "joelho"), L(l, "tornozelo")],
      segs: l => [[L(l, "quadril"), L(l, "joelho")], [L(l, "joelho"), L(l, "tornozelo")]],
      pontos: l => [L(l, "quadril"), L(l, "joelho"), L(l, "tornozelo")],
      f: (p, l, c) => { const j = pto(p, L(l, "joelho")); return giro(sub(j, pto(p, L(l, "quadril"))), sub(pto(p, L(l, "tornozelo")), j), c.d); },
      gonio: (p, l) => tres(pto(p, L(l, "quadril")), pto(p, L(l, "joelho")), pto(p, L(l, "tornozelo")), ["Trocânter maior", "Epicôndilo lateral", "Maléolo lateral"]) },
    frontal: { nome: "Joelho", medida: "valgo", pos: "valgo", neg: "varo", sinal: "valgo (+, joelho para dentro) e varo (−): ângulo de projeção no plano frontal (FPPA)",
      segs: l => [[L(l, "quadril"), L(l, "joelho")], [L(l, "joelho"), L(l, "tornozelo")]],
      pontos: l => [L(l, "quadril"), L(l, "joelho"), L(l, "tornozelo")],
      f: (p, l) => {
        const h = pto(p, L(l, "quadril")), k = pto(p, L(l, "joelho")), a = pto(p, L(l, "tornozelo")), o = pto(p, L(OUTRO(l), "quadril"));
        const ang = entre(sub(k, h), sub(a, k));
        if (!fin(ang)) return NaN;
        const t = sub(a, h), lado = cruz(t, sub(k, h)), medial = cruz(t, sub(o, h));   // de que lado da linha quadril-tornozelo está o joelho
        if (!fin(lado) || !fin(medial)) return NaN;
        return ang * ((Math.sign(lado) * Math.sign(medial)) || 1);
      },
      gonio: (p, l) => tres(pto(p, L(l, "quadril")), pto(p, L(l, "joelho")), pto(p, L(l, "tornozelo")), ["EIAS", "Patela", "Centro do tornozelo"]) } },
  { id: "tibia", grupo: "inf", lados: true, segmento: true, fem: true, gravidade: true, ancora: (p, l) => meio(pto(p, L(l, "joelho")), pto(p, L(l, "tornozelo"))),
    sagital: { nome: "Tíbia", medida: "inclinação", sinal: "joelho à frente (+) ou atrás (−) do tornozelo, em relação à vertical",
      pontos: l => [L(l, "joelho"), L(l, "tornozelo")], segs: l => [[L(l, "joelho"), L(l, "tornozelo")]], f: (p, l, c) => daVertical(pto(p, L(l, "tornozelo")), pto(p, L(l, "joelho")), c.d),
      gonio: (p, l) => comZero(pto(p, L(l, "tornozelo")), [0, -1], pto(p, L(l, "joelho")), ["Vertical", "Maléolo lateral", "Cabeça da fíbula"]) } },
  { id: "tornozelo", grupo: "inf", lados: true, ancora: (p, l) => pto(p, L(l, "tornozelo")),
    sagital: { nome: "Tornozelo", medida: "dorsiflexão", pos: "dorsiflexão", neg: "flexão plantar", sinal: "dorsiflexão (+) e flexão plantar (−); 0° = pé a 90° da perna",
      mov: ["dorsiflexão", "flexão plantar"], ref: { pos: 20, neg: 50 }, movel: l => [L(l, "calcanhar"), L(l, "pe")],
      segs: l => [[L(l, "joelho"), L(l, "tornozelo")], [L(l, "calcanhar"), L(l, "pe")]],
      pontos: l => [L(l, "joelho"), L(l, "tornozelo"), L(l, "calcanhar"), L(l, "pe")],
      f: (p, l) => 90 - entre(sub(pto(p, L(l, "joelho")), pto(p, L(l, "tornozelo"))), sub(pto(p, L(l, "pe")), pto(p, L(l, "calcanhar")))),
      gonio: (p, l) => {
        const j = pto(p, L(l, "joelho")), t = pto(p, L(l, "tornozelo")), pe = sub(pto(p, L(l, "pe")), pto(p, L(l, "calcanhar")));
        const su = unid(sub(j, t)), fu = unid(pe);
        if (!okP(su) || !okP(fu)) return null;
        let z = [-su[1], su[0]]; if (dot(z, fu) < 0) z = neg(z);   // perpendicular à perna, para o lado da ponta do pé
        return { prox: j, eixo: t, dist: mais(t, fu, norma(pe)), zero: z, nomes: ["Cabeça da fíbula", "Maléolo lateral", "5º metatarso"] };
      } } },
  { id: "pe", grupo: "inf", lados: true, segmento: true, gravidade: true, ancora: (p, l) => pto(p, L(l, "pe")),
    sagital: { nome: "Pé", medida: "inclinação", sinal: "ponta do pé para cima (+) ou calcanhar para cima (−), em relação ao chão",
      pontos: l => [L(l, "calcanhar"), L(l, "pe")], segs: l => [[L(l, "calcanhar"), L(l, "pe")]],
      f: (p, l) => { const c0 = pto(p, L(l, "calcanhar")), t = pto(p, L(l, "pe")); const dx = Math.abs(t[0] - c0[0]), dy = c0[1] - t[1]; return fin(dx) && fin(dy) ? Math.atan2(dy, dx || 1e-6) * G : NaN; },
      gonio: (p, l) => { const c0 = pto(p, L(l, "calcanhar")), t = pto(p, L(l, "pe")); return comZero(c0, [Math.sign(t[0] - c0[0]) || 1, 0], t, ["Horizontal", "Calcâneo", "Ponta do pé"]); } } },
];
// pelve: quadril do lado, o outro, a direção medial e a perpendicular à pelve apontando para os pés
function basePelve(p, l) {
  const q = pto(p, L(l, "quadril")), o = pto(p, L(OUTRO(l), "quadril"));
  const m = sub(o, q), n = norma(m);
  if (!(n > 0)) return null;
  let e = [-m[1] / n, m[0] / n];
  const ax = eixoCorpo(p);
  if (ax ? dot(e, ax.u) > 0 : e[1] < 0) e = neg(e);
  return { q, o, m: [m[0] / n, m[1] / n], e };
}
export const FAMILIA = Object.fromEntries(FAMILIAS.map(F => [F.id, F]));
const virg = v => String(Math.round(v * 10) / 10).replace(".", ",");
export function valorTexto(a, v) {
  if (!fin(v)) return "—";
  if (a.pos && a.neg && Math.round(v * 10) !== 0) return `${virg(Math.abs(v))}° de ${v > 0 ? a.pos : a.neg}`;
  return `${virg(v).replace("-", "−")}°`;
}

// definição da família numa vista (ou null se não se mede nela). Com a posição do paciente, tira as
// inclinações em relação à vertical quando está deitado e as medidas que só valem em certas posições
export function def(F, vista, postura = null) {
  const d = F?.todas || F?.[vista] || null;
  if (!d) return null;
  if (F.posturas && !F.posturas.includes(postura)) return null;
  if (postura && F.gravidade && DEITADO.has(postura)) return null;
  return d;
}
export const familiasDa = (vista, postura = null) => FAMILIAS.filter(F => def(F, vista, postura));
export const nomeFam = (F, vista) => { const d = def(F, vista) || F.todas || F[vista]; return d ? `${d.nome} (${d.medida})` : F.id; };

// sugestões do que mostrar no vídeo em cada vista
export const PADRAO = { sagital: ["quadril", "joelho", "tornozelo", "tronco"], frontal: ["joelho", "quadril", "pelve", "tronco"] };
export const CONJUNTOS = {
  inf: { nome: "Membro inferior", sagital: ["quadril", "joelho", "tornozelo", "tronco"], frontal: ["quadril", "joelho", "pelve", "tronco", "quadril_rot"] },
  sup: { nome: "Membro superior", sagital: ["ombro", "cotovelo", "ombro_rot", "tronco"], frontal: ["ombro", "cotovelo", "ombros", "tronco"] },
  tronco: { nome: "Tronco e cabeça", sagital: ["pescoco", "cabeca", "tronco", "quadril"], frontal: ["pescoco", "cabeca", "ombros", "tronco", "pelve"] },
  tudo: { nome: "Tudo" },
};
export function padrao(vista, postura = null) {
  const ids = (PADRAO[vista] || PADRAO.sagital).filter(id => def(FAMILIA[id], vista, postura));
  if (ids.length >= 2) return ids;
  return ["quadril", "joelho", "tornozelo", "ombro"].filter(id => def(FAMILIA[id], vista, postura));
}
export function conjunto(chave, vista, postura = null) {
  if (chave === "tudo") return familiasDa(vista, postura).map(F => F.id);
  const ids = (CONJUNTOS[chave]?.[vista] || PADRAO[vista] || []).filter(id => def(FAMILIA[id], vista, postura));
  return ids.length ? ids : padrao(vista, postura);
}

// o que medir, quando a pessoa escolhe: a família, a vista certa para filmar, o nome curto e como filmar
export const ALVOS = [
  { id: "joelho_flex", fam: "joelho", vista: "sagital", nome: "Joelho: flexão e extensão", curto: "flexão ou extensão do joelho",
    dica: "Câmera de lado, na altura do joelho, com quadril, joelho e tornozelo na imagem. Em decúbito (de bruços ou de barriga para cima), a câmera fica ao lado da maca." },
  { id: "quadril_flex", fam: "quadril", vista: "sagital", nome: "Quadril: flexão e extensão", curto: "flexão ou extensão do quadril",
    dica: "Câmera de lado, com o tronco e a perna inteira na imagem. De barriga para cima, a câmera fica ao lado da maca, na altura do quadril." },
  { id: "quadril_abd", fam: "quadril", vista: "frontal", nome: "Quadril: abdução e adução", curto: "abdução ou adução do quadril",
    dica: "Câmera de frente (ou de costas), com a pelve e as duas pernas na imagem. Em decúbito lateral, a câmera fica de frente para o paciente; de barriga para cima, só com a câmera no alto, olhando para baixo." },
  { id: "quadril_rot", fam: "quadril_rot", vista: "frontal", nome: "Quadril: rotação interna e externa (na posição sentada ou de bruços, joelho a 90°)", curto: "rotação do quadril",
    dica: "Joelho a 90°. Sentado na beira da maca, a câmera fica de frente para a perna; de bruços, nos pés da maca. A perna inteira na imagem." },
  { id: "tornozelo", fam: "tornozelo", vista: "sagital", nome: "Tornozelo: dorsiflexão e flexão plantar", curto: "dorsiflexão ou flexão plantar",
    dica: "Câmera de lado, na altura do tornozelo, com o joelho, o calcanhar e a ponta do pé na imagem." },
  { id: "ombro_flex", fam: "ombro", vista: "sagital", nome: "Ombro: flexão e extensão", curto: "flexão ou extensão do ombro",
    dica: "Câmera de lado, com o tronco e o braço inteiro na imagem, também com o braço acima da cabeça. O lado medido fica virado para a câmera." },
  { id: "ombro_abd", fam: "ombro", vista: "frontal", nome: "Ombro: abdução e adução", curto: "abdução do ombro",
    dica: "Câmera de frente (ou de costas), com o tronco e os dois braços na imagem, também com os braços acima da cabeça." },
  { id: "ombro_rot", fam: "ombro_rot", vista: "sagital", nome: "Ombro: rotação interna e externa (braço a 90°)", curto: "rotação do ombro",
    dica: "Braço a 90° de abdução e cotovelo a 90°. Câmera de lado, na linha do braço, com o antebraço inteiro na imagem. Em pé, na posição sentada ou de barriga para cima." },
  { id: "cotovelo", fam: "cotovelo", vista: "sagital", nome: "Cotovelo: flexão e extensão", curto: "flexão ou extensão do cotovelo",
    dica: "Câmera de lado, com ombro, cotovelo e punho na imagem." },
  { id: "pescoco_flex", fam: "pescoco", vista: "sagital", nome: "Pescoço: flexão e extensão", curto: "flexão ou extensão do pescoço",
    dica: "Câmera de lado, com a cabeça e os ombros na imagem e a orelha à mostra." },
  { id: "pescoco_incl", fam: "pescoco", vista: "frontal", nome: "Pescoço: inclinação lateral", curto: "inclinação lateral do pescoço",
    dica: "Câmera de frente (ou de costas), com a cabeça e os ombros na imagem." },
  { id: "tronco_flex", fam: "tronco", vista: "sagital", nome: "Tronco: inclinação à frente e para trás", curto: "inclinação do tronco",
    dica: "Câmera de lado, com o corpo inteiro na imagem." },
  { id: "tronco_incl", fam: "tronco", vista: "frontal", nome: "Tronco: inclinação lateral", curto: "inclinação lateral do tronco",
    dica: "Câmera de frente (ou de costas), com o corpo inteiro na imagem." },
];
// ALVOS: a escolha antiga (articulação e plano, os dois sentidos), que vale para as avaliações já guardadas;
// os movimentos do catálogo (motor/adm.js) têm o sentido e as posições
export const ALVO = Object.fromEntries([
  ...ALVOS.map(a => [a.id, { ...a, sentido: 0, titulo: a.nome.split(" (")[0] }]),
  ...MOVIMENTOS.filter(m => !m.mao).map(m => [m.id, { ...m, curto: m.frase, titulo: m.frase[0].toUpperCase() + m.frase.slice(1) }]),
]);
// medida que só vale em certas posições (rotação do quadril: sentado ou de bruços): fora delas, usa a primeira
export function posturaDoAlvo(postura, alvoId, vista) {
  const a = ALVO[alvoId], F = a && a.vista === vista ? FAMILIA[a.fam] : null;
  return F?.posturas && !F.posturas.includes(postura) ? F.posturas[0] : postura;
}
// referência das amplitudes normais
export const REF_ADM = "American Academy of Orthopaedic Surgeons. Joint motion: method of measuring and recording. Chicago: AAOS; 1965. Valores em: Norkin CC, White DJ. Measurement of joint motion: a guide to goniometry. 5th ed. Philadelphia: F.A. Davis; 2016.";

// ------------------------------------------------------------------ medir um quadro
// Segmento que aponta para a câmera fica curto na imagem e o ângulo no plano da imagem deixa de valer.
// Tamanho esperado de cada segmento em relação ao tronco (meio dos ombros ao meio dos quadris), pelas
// proporções de Winter: num quadro solto, o segmento com menos de 45% do esperado não conta
const ESPERADO = { "11-13": 0.65, "12-14": 0.65, "13-15": 0.5, "14-16": 0.5, "23-25": 0.85, "24-26": 0.85, "25-27": 0.85, "26-28": 0.85,
  "29-31": 0.5, "30-32": 0.5, "11-23": 1, "12-24": 1, "7-8": 0.28 };
const chaveSeg = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const compSeg = (p, a, b) => Math.hypot(p[2 * a] - p[2 * b], p[2 * a + 1] - p[2 * b + 1]);
function encurtado(p, segs, tronco) {
  if (!segs || !(tronco > 0)) return false;
  return segs.some(([a, b]) => { const e = ESPERADO[chaveSeg(a, b)]; return e && compSeg(p, a, b) < 0.45 * e * tronco; });
}
// devolve {id: {D, E} ou {G}} para as famílias pedidas (todas da vista, se ids for nulo)
export function medirQuadro(p, vista, c, ids = null, postura = null) {
  const out = {};
  if (!p) return out;
  const tronco = eixoCorpo(p)?.n;
  const um = (d0, l) => (encurtado(p, d0.segs?.(l), tronco) ? NaN : d0.f(p, l, c));
  for (const F of familiasDa(vista, postura)) {
    if (ids && !ids.includes(F.id)) continue;
    const d0 = def(F, vista, postura);
    out[F.id] = F.lados ? { D: um(d0, "D"), E: um(d0, "E") } : { G: um(d0, null) };
  }
  return out;
}

// rótulos para desenhar no vídeo: [{x, y, texto, lado}] (coordenadas da imagem dos pontos); exceto: "id:lado"
// que já aparece no goniômetro
export function rotulosQuadro(p, vista, c, ids, { vis = null, minVis = 0.2, postura = null, exceto = null, valores = null } = {}) {
  const out = [];
  if (!p) return out;
  const m = valores || medirQuadro(p, vista, c, ids, postura);
  for (const id of ids) {
    const F = FAMILIA[id], v = m[id];
    if (!F || !v) continue;
    for (const l of F.lados ? ["D", "E"] : ["G"]) {
      const val = v[l];
      if (!fin(val) || exceto === `${id}:${l}`) continue;
      if (vis && def(F, vista, postura).pontos(l === "G" ? null : l).some(i => vis[i] < minVis)) continue;
      const [x, y] = F.ancora(p, l === "G" ? null : l);
      if (fin(x) && fin(y)) out.push({ x, y, texto: `${Math.round(val)}°`, lado: l === "G" ? "C" : l, id });
    }
  }
  return out;
}

// goniômetro de uma família num quadro: {prox, eixo, dist, zero, nomes, valor} (prox nulo: o braço fixo segue o zero)
export function goniometroQuadro(p, vista, c, id, lado, postura = null) {
  const F = FAMILIA[id], d0 = def(F, vista, postura);
  if (!p || !d0?.gonio) return null;
  const l = F.lados ? lado : null;
  const g = d0.gonio(p, l, c);
  if (!g || !okP(g.eixo) || !okP(g.dist) || !okP(g.zero)) return null;
  return { ...g, valor: d0.f(p, l, c), id, lado: F.lados ? lado : "G" };
}

// ------------------------------------------------------------------ contexto ao vivo
// a direção (vista de lado) e a posição mudam pouco: decide pela maioria dos últimos quadros
export class Contexto {
  constructor(n = 20) { this.n = n; this.hd = []; this.hr = []; this.hp = []; this.d = 1; this.r = -1; this.postura = null; }
  atualizar(p, vista = null) {
    const d = direcaoQuadro(p), r = direitaQuadro(p);
    if (d) { this.hd.push(d); if (this.hd.length > this.n) this.hd.shift(); }
    if (r) { this.hr.push(r); if (this.hr.length > this.n) this.hr.shift(); }
    const sd = this.hd.reduce((a, b) => a + b, 0), sr = this.hr.reduce((a, b) => a + b, 0);
    if (sd) this.d = Math.sign(sd);
    if (sr) this.r = Math.sign(sr);
    if (vista) {
      const k = posturaQuadro(p, this.d, vista);
      if (k) { this.hp.push(k); if (this.hp.length > 30) this.hp.shift(); }
      const cont = {};
      for (const x of this.hp) cont[x] = (cont[x] || 0) + 1;
      const melhor = Object.entries(cont).sort((a, b) => b[1] - a[1])[0];
      if (melhor && melhor[1] >= Math.min(8, this.hp.length)) this.postura = melhor[0];
    }
    return { d: this.d, r: this.r, postura: this.postura };
  }
}

// suavização leve dos pontos ao vivo (média móvel exponencial por coordenada)
export class Suave {
  constructor(alfa = 0.5) { this.alfa = alfa; this.p = null; }
  passo(p) {
    if (!p) { this.p = null; return null; }
    if (!this.p) { this.p = Float64Array.from(p); return this.p; }
    for (let i = 0; i < p.length; i++) {
      const v = p[i];
      if (!fin(v)) this.p[i] = NaN;
      else this.p[i] = fin(this.p[i]) ? this.p[i] + (v - this.p[i]) * this.alfa : v;
    }
    return this.p;
  }
}

// razão largura/tronco de um quadro: largura dos ombros e dos quadris medida na perpendicular ao tronco (vale
// com o corpo em qualquer direção na imagem). > 0,32 frontal, < 0,2 sagital
export function razaoVista(p) {
  const e = eixoCorpo(p);
  if (!e) return NaN;
  const lo = Math.abs(dot(sub(pto(p, 12), pto(p, 11)), e.perp)), lq = Math.abs(dot(sub(pto(p, 24), pto(p, 23)), e.perp));
  return fin(lo) && fin(lq) ? (lo + lq) / 2 / Math.max(e.n, 1) : NaN;
}
export const vistaDaRazao = r => (r >= 0.26 ? "frontal" : "sagital");
// vista de um vídeo inteiro: mediana da razão de todos os quadros
export function vistaSerie(xy, n) {
  const r = [];
  for (let t = 0; t < n; t++) { const v = razaoVista(quadro(xy, t)); if (fin(v)) r.push(v); }
  const m = r.length ? np.mediana(Float64Array.from(r)) : NaN;
  return { razao: m, vista: !fin(m) ? "obliqua" : (m > 0.32 ? "frontal" : (m < 0.2 ? "sagital" : "obliqua")) };
}

// ------------------------------------------------------------------ séries de um vídeo inteiro
// pontos em Int16 (décimos de pixel; ausente = -32768), como o replay guarda
export function compactarXY(xy) {
  const out = new Int16Array(xy.length);
  for (let i = 0; i < xy.length; i++) out[i] = fin(xy[i]) ? Math.max(-32767, Math.min(32767, Math.round(xy[i] * 10))) : -32768;
  return out;
}
export function descompactarXY(c) {
  const out = new Float64Array(c.length);
  for (let i = 0; i < c.length; i++) out[i] = c[i] === -32768 ? NaN : c[i] / 10;
  return out;
}
export const quadro = (xy, t) => xy.subarray(t * 66, t * 66 + 66);

// direção por quadro: maioria numa janela de ~1 s, para seguir quem vai e volta
export function contextoSerie(xy, n, fps) {
  const d0 = new Int8Array(n), r0 = new Int8Array(n);
  for (let t = 0; t < n; t++) { const p = quadro(xy, t); d0[t] = direcaoQuadro(p); r0[t] = direitaQuadro(p); }
  const somaD = d0.reduce((a, b) => a + b, 0), somaR = r0.reduce((a, b) => a + b, 0);
  const gd = Math.sign(somaD) || 1, gr = Math.sign(somaR) || -1;
  const h = Math.max(1, Math.round(fps * 0.5));
  const d = new Int8Array(n), r = new Int8Array(n);
  let sd = 0, sr = 0;
  for (let t = 0; t < Math.min(n, h); t++) { sd += d0[t]; sr += r0[t]; }
  for (let t = 0; t < n; t++) {
    if (t + h < n) { sd += d0[t + h]; sr += r0[t + h]; }
    if (t - h - 1 >= 0) { sd -= d0[t - h - 1]; sr -= r0[t - h - 1]; }
    d[t] = Math.sign(sd) || (t ? d[t - 1] : gd);
    r[t] = Math.sign(sr) || (t ? r[t - 1] : gr);
  }
  return { d, r, global: { d: gd, r: gr } };
}

// todas as séries da vista (e da posição): [{id, lado, serie: Float64Array}]
export function seriesLivre(xy, n, fps, vista, ctx = null, postura = null) {
  const C = ctx || contextoSerie(xy, n, fps);
  const fams = familiasDa(vista, postura);
  const S = [];
  for (const F of fams) for (const l of F.lados ? ["D", "E"] : ["G"]) S.push({ id: F.id, lado: l, f: def(F, vista, postura).f, serie: new Float64Array(n) });
  for (let t = 0; t < n; t++) {
    const p = quadro(xy, t), c = { d: C.d[t], r: C.r[t] };
    for (const s of S) s.serie[t] = s.f(p, s.lado === "G" ? null : s.lado, c);
  }
  // segmento apontando para a câmera: o ângulo no plano da imagem não vale nesses quadros (menos de 50% do
  // comprimento típico do segmento no vídeo, ou menos de 45% do esperado para o tamanho do tronco)
  const tronco = Float64Array.from({ length: n }, (_, t) => eixoCorpo(quadro(xy, t))?.n ?? NaN);
  const tipico = new Map();
  for (const s of S) {
    const segs = def(FAMILIA[s.id], vista, postura).segs?.(s.lado === "G" ? null : s.lado) || [];
    for (const [a, b] of segs) {
      const k = chaveSeg(a, b);
      if (!tipico.has(k)) {
        const comp = Float64Array.from({ length: n }, (_, t) => compSeg(quadro(xy, t), a, b));
        const v = comp.filter(fin);
        tipico.set(k, { comp, ref: v.length ? np.percentil(v, 95) : NaN, esp: ESPERADO[k] || 0 });
      }
      const { comp, ref, esp } = tipico.get(k);
      for (let t = 0; t < n; t++) {
        if ((ref > 0 && !(comp[t] >= 0.5 * ref)) || (esp && tronco[t] > 0 && comp[t] < 0.45 * esp * tronco[t])) s.serie[t] = NaN;
      }
    }
  }
  return S.map(({ id, lado, serie }) => ({ id, lado, serie }));
}

// mínimo, máximo, amplitude e média de uma série (NaN = quadro sem dado)
export function resumoSerie(y, fps) {
  let mn = Infinity, mx = -Infinity, imn = -1, imx = -1, soma = 0, k = 0;
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    if (!fin(v)) continue;
    k++; soma += v;
    if (v < mn) { mn = v; imn = i; }
    if (v > mx) { mx = v; imx = i; }
  }
  if (!k) return { min: null, max: null, amplitude: null, media: null, i_min: null, i_max: null, t_min: null, t_max: null, validos: 0 };
  const r1 = v => Math.round(v * 10) / 10;
  return { min: r1(mn), max: r1(mx), amplitude: r1(mx - mn), media: r1(soma / k), i_min: imn, i_max: imx,
    t_min: Math.round(imn / fps * 1000) / 1000, t_max: Math.round(imx / fps * 1000) / 1000, validos: Math.round(1000 * k / y.length) / 1000 };
}

// ------------------------------------------------------------------ reconhecimento do movimento
const r1 = v => (fin(v) ? Math.round(v * 10) / 10 : null);
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
// posição inicial (mediana dos primeiros 0,4 s com dado), o extremo em cada sentido e o sentido de maior excursão
function excursao(y, fps, dirFixo = 0) {
  const idx = [];
  for (let i = 0; i < y.length; i++) if (fin(y[i])) idx.push(i);
  if (idx.length < Math.max(5, 0.25 * y.length)) return null;
  const nIni = Math.max(3, Math.round(0.4 * fps));
  const ini = np.mediana(Float64Array.from(idx.slice(0, nIni), i => y[i]));
  let mx = -Infinity, mn = Infinity, imx = -1, imn = -1;
  for (const i of idx) { const v = y[i]; if (v > mx) { mx = v; imx = i; } if (v < mn) { mn = v; imn = i; } }
  const exP = mx - ini, exN = ini - mn;
  const dir = dirFixo || (exP >= exN ? 1 : -1);
  return { ini, dir, ex: Math.max(0, dir > 0 ? exP : exN), pico: dir > 0 ? mx : mn, i: dir > 0 ? imx : imn, validos: idx.length / y.length };
}
// repetições: picos no sentido do movimento com pelo menos 35% da excursão (e 8°), a 0,5 s uns dos outros
function repeticoes(y, r, fps) {
  const z = Float64Array.from(y, v => (fin(v) ? r.dir * (v - r.ini) : NaN));
  const pk = picos(z, fps, 0.5, Math.max(8, 0.35 * r.ex)).filter(i => z[i] >= 0.5 * r.ex);
  return pk.length ? pk : [r.i];
}
// frase do movimento: "Flexão do joelho direito", "Inclinação lateral do pescoço para a direita"
export function fraseMovimento(m, { posicao = false } = {}) {
  const lado = m.lado === "D" || m.lado === "E" ? ` ${ladoDe(m.id, m.lado)}` : "";
  return `${cap(m.mov)} do ${(m.nome || "").toLowerCase()}${lado}${m.suf ? ` ${m.suf}` : ""}${posicao && POSTURAS[m.postura] ? ` ${POSTURAS[m.postura].em}` : ""}`;
}
// a amplitude em relação à referência: {texto, pct} (pct nulo quando a referência é o zero, como na extensão do joelho)
export function comparaReferencia(m) {
  if (m.ref === null || m.ref === undefined) return { texto: "", pct: null };
  if (m.ref === 0) {   // extensão até o zero anatômico
    const falta = m.dir < 0 ? m.pico : null;
    if (falta === null) return { texto: "", pct: null };
    if (falta > 3) return { texto: `faltaram ${Math.round(falta)}° para a extensão completa`, pct: null };
    if (falta < -3) return { texto: `passou ${Math.round(-falta)}° da extensão (hiperextensão)`, pct: null };
    return { texto: "extensão completa", pct: null };
  }
  if (m.modo !== "excursao" && Math.sign(m.pico) !== m.dir) return { texto: `não passou do zero (terminou em ${valorTexto(m, m.pico)})`, pct: null };
  const pct = m.adm > 0 ? Math.round(100 * m.adm / m.ref) : 0;
  return { texto: `${pct}% da referência (${m.ref}°)`, pct };
}
// amplitude para mostrar: {graus, de} ("128°", "de flexão"). Na excursão (pescoço), o quanto saiu da posição
// inicial; nas outras, a posição final em relação ao zero anatômico (sem sinal quando o sentido tem nome)
export function amplitudeMov(m) {
  if (m.modo === "excursao") return { graus: fin(m.adm) ? m.adm : null, de: m.mov ? `de ${m.mov}` : "" };
  const v = m.pico;
  if (!fin(v)) return { graus: null, de: "" };
  if (m.pos && m.neg && Math.round(v) !== 0) return { graus: Math.abs(v), de: `de ${v > 0 ? m.pos : m.neg}` };
  return { graus: v, de: "" };
}
// movimentos feitos no vídeo: para cada articulação e lado que se moveu, o sentido, a posição final (pico), a
// amplitude clínica (adm), a referência, as repetições e o outro lado. alvo: só essa família
// sentido: só esse (+1 o positivo da família, −1 o negativo), com o alvo; 0: o maior. Nas medidas do corpo todo
// (sem lados: pescoço e tronco), os dois sentidos entram, cada um com o outro (oposto): para a direita e para a
// esquerda, à frente e para trás
export function reconhecerMovimentos(S, angulos, { fps, vista, postura = null, xy = null, alvo = null, sentido = 0, perto = null, max = 5 } = {}) {
  const ang = new Map((angulos || []).map(a => [`${a.id}:${a.lado}`, a]));
  const cands = [];
  const admDe = (D, r) => (D.adm === "excursao" ? r.ex : (r.dir > 0 ? r.pico : -r.pico));
  for (const s of S) {
    const F = FAMILIA[s.id], D = def(F, vista, postura);
    if (!D?.mov || F.estimativa || F.segmento) continue;
    if (alvo && s.id !== alvo) continue;
    const dirs = alvo && sentido ? [sentido] : (s.lado === "G" ? [1, -1] : [0]);
    const rs = dirs.map(dv => excursao(s.serie, fps, dv)).filter(Boolean);
    for (const r of rs) {
      if (!(r.ex >= 12)) continue;
      const k = r.dir > 0 ? 0 : 1;
      const ref = D.ref ? (D.ref[r.dir > 0 ? "pos" : "neg"] ?? null) : null;
      const adm = admDe(D, r);
      const pk = repeticoes(s.serie, r, fps);
      const vals = pk.map(i => s.serie[i]).filter(fin);
      const a = ang.get(`${s.id}:${s.lado}`) || {};
      const m = {
        id: s.id, lado: s.lado, nome: D.nome, medida: D.medida, pos: D.pos || null, neg: D.neg || null, mov: D.mov[k], suf: D.movSuf?.[k] || "",
        dir: r.dir, ini: r1(r.ini), pico: r1(r.pico), i_pico: r.i, t_pico: Math.round(r.i / fps * 1000) / 1000, excursao: r1(r.ex),
        adm: r1(adm), ref, modo: D.adm === "excursao" ? "excursao" : "absoluto", postura,
        reps: pk.length, picos: vals.map(r1), media_picos: vals.length ? r1(vals.reduce((x, y) => x + y, 0) / vals.length) : null,
        confiavel: a.confiavel !== false, motivo: a.motivo || "", plano: null, outro: null,
      };
      m.ref_pct = comparaReferencia(m).pct;
      // segmento que se move: se encurta muito na imagem, o movimento saiu do plano da câmera
      if (xy && D.movel) {
        const [i1, i2] = D.movel(s.lado === "G" ? null : s.lado), comp = [];
        for (let t = 0; t < s.serie.length; t++) { const v = Math.hypot(xy[t * 66 + 2 * i1] - xy[t * 66 + 2 * i2], xy[t * 66 + 2 * i1 + 1] - xy[t * 66 + 2 * i2 + 1]); if (fin(v)) comp.push(v); }
        if (comp.length >= 5) {
          const c = Float64Array.from(comp), alto = np.percentil(c, 95);
          m.plano = alto > 0 ? Math.round(100 * np.percentil(c, 5) / alto) / 100 : null;
        }
      }
      m.score = r.ex / Math.sqrt((ref > 0 ? ref : 90) * 90) * (m.confiavel ? 1 : 0.6) * (m.plano !== null && m.plano < 0.6 ? 0.7 : 1);
      const o = rs.length === 2 ? rs.find(x => x !== r) : null;
      if (o) m.oposto = { dir: o.dir, mov: D.mov[o.dir > 0 ? 0 : 1], suf: D.movSuf?.[o.dir > 0 ? 0 : 1] || "", pico: r1(o.pico), excursao: r1(o.ex), adm: r1(admDe(D, o)),
        ref: D.ref ? (D.ref[o.dir > 0 ? "pos" : "neg"] ?? null) : null, moveu: o.ex >= 12 };
      cands.push(m);
    }
  }
  // o outro lado, no mesmo sentido
  for (const m of cands) {
    if (m.lado === "G") continue;
    const so = S.find(s => s.id === m.id && s.lado === OUTRO(m.lado));
    const r = so ? excursao(so.serie, fps, m.dir) : null;
    if (!r) continue;
    const a = ang.get(`${m.id}:${OUTRO(m.lado)}`) || {};
    const D = def(FAMILIA[m.id], vista, postura);
    const adm = D.adm === "excursao" ? r.ex : (m.dir > 0 ? r.pico : -r.pico);
    m.outro = { lado: OUTRO(m.lado), pico: r1(r.pico), excursao: r1(r.ex), adm: r1(adm), moveu: r.ex >= Math.max(12, 0.4 * m.excursao), confiavel: a.confiavel !== false,
      perto: perto ? OUTRO(m.lado) === perto : null };
  }
  cands.sort((a, b) => b.score - a.score);
  return cands.filter(m => m.score >= 0.12).slice(0, max).map(({ score, ...m }) => m);
}

// movimento ao vivo: guarda o máximo e o mínimo de cada articulação desde o último "zerar" e mostra a que mais
// se moveu (como um goniômetro com memória do pico)
export class MovimentoAoVivo {
  constructor() { this.zerar(); }
  zerar() { this.est = new Map(); this.atual = null; }
  // alvo: só essa família; sentido: só esse sentido (+1 ou −1; 0: o que mais se moveu)
  passo(m, vista, postura, alvo = null, sentido = 0) {
    for (const F of familiasDa(vista, postura)) {
      const D = def(F, vista, postura);
      if (!D.mov || F.estimativa || F.segmento || (alvo && F.id !== alvo)) continue;
      for (const l of F.lados ? ["D", "E"] : ["G"]) {
        const v = m?.[F.id]?.[l];
        if (!fin(v)) continue;
        const k = `${F.id}:${l}`;
        let st = this.est.get(k);
        if (!st) { st = { id: F.id, lado: l, buf: [], ini: [], mx: -Infinity, mn: Infinity, agora: NaN }; this.est.set(k, st); }
        st.buf.push(v); if (st.buf.length > 5) st.buf.shift();
        const med = np.mediana(Float64Array.from(st.buf));
        if (st.ini.length < 8) st.ini.push(med);
        st.agora = med; st.mx = Math.max(st.mx, med); st.mn = Math.min(st.mn, med);
      }
    }
    // nota de cada articulação: excursão desde o começo em relação à referência
    const notas = [];
    for (const st of this.est.values()) {
      const D = def(FAMILIA[st.id], vista, postura);
      if (!D?.mov || (alvo && st.id !== alvo)) continue;
      const ini = np.mediana(Float64Array.from(st.ini)), exP = st.mx - ini, exN = ini - st.mn;
      const dir = alvo && sentido ? sentido : (exP >= exN ? 1 : -1), ex = Math.max(0, dir > 0 ? exP : exN);
      const ref = D.ref?.[dir > 0 ? "pos" : "neg"] ?? null;
      notas.push({ st, D, dir, ex, ini, ref, nota: ex / Math.sqrt((ref > 0 ? ref : 90) * 90) });
    }
    notas.sort((a, b) => b.nota - a.nota);
    const melhor = notas.find(x => x.ex >= (alvo ? 0 : 10));
    const atual = this.atual && notas.find(x => x.st === this.atual.st);
    // só troca de articulação quando a nova se move bem mais; parada (com alvo), só quando a outra se move de fato,
    // para o nome não ficar trocando de lado com o ruído
    const PARADO = 8;
    this.atual = !melhor ? (atual || null)
      : !atual || melhor.st === atual.st ? melhor
      : atual.ex < PARADO ? (melhor.ex >= PARADO ? melhor : atual)
      : (melhor.nota > 1.3 * atual.nota ? melhor : atual);
    if (!this.atual) return null;
    const { st, D, dir, ini, ref, ex } = this.atual;
    const pico = dir > 0 ? st.mx : st.mn, k = dir > 0 ? 0 : 1;
    const adm = D.adm === "excursao" ? Math.abs(pico - ini) : (dir > 0 ? pico : -pico);
    const out = { id: st.id, lado: st.lado, nome: D.nome, pos: D.pos || null, neg: D.neg || null, mov: D.mov[k], suf: D.movSuf?.[k] || "", dir, agora: st.agora, pico, ini, adm, ref, postura };
    out.modo = D.adm === "excursao" ? "excursao" : "absoluto";
    // parado: a articulação ainda não saiu do lugar (menos de 8° desde o começo); o sentido e o máximo seriam ruído
    out.parado = ex < PARADO;
    out.ref_texto = out.parado ? "" : comparaReferencia(out).texto;
    return out;
  }
}

// ------------------------------------------------------------------ análise de um vídeo inteiro
// dados: {n, fps, w, h, xy, z, vis, info} (rastreio de arquivo ou da câmera); op: {vista, postura, alvo, movimento}
export function analisarLivre(dados, op = {}) {
  const P = new Pose(dados, 6.0);
  if (P.cobertura < 0.3) throw new ErroAnalise(`o corpo só foi encontrado em ${np.fixoPy(100 * P.cobertura, 0)}% dos quadros. Filme com o corpo inteiro visível, boa luz e a câmera parada.`);
  const trocas = P.corrigirTrocaPernas();
  const vd = vistaSerie(P.xy, P.n);
  const alvo = ALVO[op.alvo] || null;
  const vista = VISTAS.includes(op.vista) ? op.vista : (alvo ? alvo.vista : (vd.vista === "obliqua" ? vistaDaRazao(vd.razao) : vd.vista));
  // mede a partir dos pontos como o replay guarda (décimos de pixel): o replay mostra os mesmos números
  const xyC = compactarXY(P.xy);
  const r3 = v => (fin(v) ? Math.round(v * 1000) / 1000 : null);
  const base = { n: P.n, fps: P.fps, cobertura: r3(P.cobertura), vista_detectada: vd.vista, razao_vista: r3(vd.razao),
    lado_perto: P.ladoPertoCamera(), vis_pontos: Array.from({ length: 33 }, (_, i) => r3(P.qualidade([i]))), trocas, vista_escolhida: op.vista || null };
  const m = medirLivre(xyC, base, vista, op);
  return { ...m, xyC, P };
}

// mede (ou mede de novo, em outra vista ou posição) a partir dos pontos guardados; base: dados do rastreio;
// op: {movimento, postura (escolhida), alvo}
export function medirLivre(xyC, base, vista, op = {}) {
  const { n, fps } = base;
  const xy = descompactarXY(xyC);
  const ctx = contextoSerie(xy, n, fps);
  const ps = posturaSerie(xy, n, ctx, vista);
  const alvo = ALVO[op.alvo] || null;
  const postura0 = POSTURAS[op.postura] ? op.postura : ps.dominante;
  const postura = posturaDoAlvo(postura0, op.alvo, vista);
  const S = seriesLivre(xy, n, fps, vista, ctx, postura);
  const perto = vista === "sagital" ? base.lado_perto : null;
  const visDe = pts => { const v = pts.map(i => base.vis_pontos?.[i]).filter(fin); return v.length ? Math.round(1000 * v.reduce((a, b) => a + b, 0) / v.length) / 1000 : null; };
  const angulos = S.map(s => {
    const F = FAMILIA[s.id], d0 = def(F, vista, postura);
    const vis = visDe(d0.pontos(s.lado === "G" ? null : s.lado));
    const r = resumoSerie(s.serie, fps);
    const motivos = [];
    if (F.estimativa) motivos.push("estimativa");
    if (perto && s.lado !== "G" && s.lado !== perto) motivos.push("lado mais distante da câmera");
    if (vis !== null && vis < 0.5) motivos.push("pontos pouco visíveis");
    if (r.validos < 0.6) motivos.push("medido em pouco tempo do vídeo");
    return { id: s.id, lado: s.lado, nome: d0.nome, medida: d0.medida, sinal: d0.sinal, ...(d0.pos ? { pos: d0.pos, neg: d0.neg } : {}), grupo: F.grupo, ...r, vis,
      confiavel: !motivos.some(x => x !== "estimativa"), motivo: motivos.join("; ") };
  });
  const doAlvo = alvo && alvo.vista === vista;
  const movimentos = reconhecerMovimentos(S, angulos, { fps, vista, postura, xy, alvo: doAlvo ? alvo.fam : null, sentido: doAlvo ? alvo.sentido || 0 : 0, perto });
  const avisos = [], vd = base.vista_detectada;
  if (vd === "obliqua" && !base.vista_escolhida && !alvo) avisos.push(`A câmera parece estar na diagonal (vista oblíqua). Os ângulos foram medidos como vista ${vista}; filme bem de lado ou bem de frente para medidas mais fiéis.`);
  if (vd !== "obliqua" && vd !== vista) avisos.push(`Os ângulos foram medidos como vista ${vista}, mas o vídeo parece ser ${vd}. Confira a vista: os nomes e os sinais dos ângulos dependem dela.`);
  if (base.cobertura < 0.85) avisos.push(`O corpo não foi encontrado em ${np.fixoPy(100 * (1 - base.cobertura), 0)}% dos quadros.`);
  if (base.trocas > 0) avisos.push(`O rastreamento trocou as pernas em ${base.trocas} quadro${base.trocas > 1 ? "s" : ""}; foram corrigidas automaticamente.`);
  if (perto) avisos.push(`Vista de lado: o lado ${NOME_L[perto]} está mais perto da câmera; o outro lado aparece por trás e é estimado.`);
  if (postura !== postura0) avisos.push(`A ${alvo.curto} só se mede ${FAMILIA[alvo.fam].posturas.map(k => POSTURAS[k].em).join(" ou ")}, com o joelho a 90°: as medidas usam a posição ${nomePostura(postura)}${op.postura ? ` (a escolhida foi ${nomePostura(op.postura)})` : (ps.dominante ? ` (o vídeo parece mostrar a posição ${nomePostura(ps.dominante)})` : "")}.`);
  else if (op.postura && ps.dominante && op.postura !== ps.dominante) avisos.push(`Posição escolhida: ${nomePostura(op.postura)}. O vídeo parece mostrar a posição ${nomePostura(ps.dominante)}.`);
  if (!op.postura && postura === postura0 && ps.outras.length) avisos.push(`O paciente mudou de posição durante o vídeo (${[ps.dominante, ...ps.outras].map(nomePostura).join(", ")}). As medidas usam a posição ${nomePostura(postura)}.`);
  if (postura && DEITADO.has(postura)) avisos.push("Com o paciente em decúbito, só entram os ângulos entre segmentos do corpo; as inclinações em relação à vertical ficam de fora.");
  if (doAlvo && !movimentos.length) avisos.push(`Não encontrei o movimento escolhido (${alvo.curto}) neste vídeo: a articulação se moveu menos de 12° nesse sentido.`);
  if (alvo && !doAlvo) avisos.push(`O movimento escolhido (${alvo.curto}) se mede na vista ${alvo.vista}; o vídeo foi medido na vista ${vista}.`);
  for (const m of movimentos.slice(0, 2)) {
    if (m.plano !== null && m.plano < 0.6) avisos.push(`${fraseMovimento(m)}: o segmento encurtou muito na imagem, sinal de que o movimento saiu do plano da câmera. ${vista === "sagital" ? "Para abdução e adução, filme de frente." : "Para flexão e extensão, filme de lado."}`);
    if (!m.confiavel) avisos.push(`${fraseMovimento(m)}: ${m.motivo}. Para medir este lado, filme com ele virado para a câmera.`);
  }
  // abre o resultado mostrando o movimento reconhecido (ou o escolhido) e o que mais se moveu
  let selecionados = escolherDestaques(angulos, vista, 4, postura);
  const prin = (doAlvo ? alvo.fam : null) || movimentos[0]?.id;
  if (prin && def(FAMILIA[prin], vista, postura)) selecionados = [prin, ...selecionados.filter(id => id !== prin)].slice(0, 4);
  const resultado = {
    livre: true, versao: 2, nome: "Avaliação livre", movimento: String(op.movimento || "").trim(), vista, postura, postura_detectada: ps.dominante,
    postura_escolhida: POSTURAS[op.postura] ? op.postura : null, posturas_video: ps.outras, alvo: alvo ? alvo.id : null, ...base, quadros: n,
    direcao: ctx.global.d, duracao: Math.round(n / fps * 100) / 100, angulos, movimentos, selecionados, avisos,
    referencias: movimentos.some(m => m.ref !== null) ? [REF_ADM] : [],
  };
  return { resultado, ctx, S, xy };
}

// famílias que mais se moveram (para abrir o resultado já mostrando o que importa)
export function escolherDestaques(angulos, vista, max = 4, postura = null) {
  const amp = new Map();
  for (const a of angulos) {
    if (a.amplitude === null || a.validos < 0.25 || FAMILIA[a.id]?.estimativa || FAMILIA[a.id]?.segmento) continue;
    if (a.lado !== "G" && a.confiavel === false && angulos.some(b => b.id === a.id && b.lado !== a.lado && b.confiavel)) continue;
    amp.set(a.id, Math.max(amp.get(a.id) ?? 0, a.amplitude));
  }
  const ordem = [...amp.entries()].filter(([, v]) => v >= 10).sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, max);
  return ordem.length >= 2 ? ordem : padrao(vista, postura);
}

// "direito" ou "direita", conforme a palavra (joelho direito, coxa direita)
export function ladoDe(id, l) {
  if (l !== "D" && l !== "E") return "";
  const fem = FAMILIA[id]?.fem;
  return l === "D" ? (fem ? "direita" : "direito") : (fem ? "esquerda" : "esquerdo");
}
// texto curto de um ângulo para listas e legendas
export const rotuloAngulo = (a, { lado = true } = {}) => `${a.nome} (${a.medida})${lado && a.lado !== "G" ? ` ${ladoDe(a.id, a.lado)}` : ""}`;
