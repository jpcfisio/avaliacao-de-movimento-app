// Avaliação livre: ângulos de todas as articulações, nos dois lados, a partir dos 33 pontos do corpo.
// Não usa critérios de normalidade: devolve só medidas (mínimo, máximo, amplitude e média) para o
// profissional interpretar. Cada medida é calculada num quadro (p: 66 números, x e y de cada ponto em
// pixels, com y para baixo) e serve ao vivo, no replay, no goniômetro, na comparação de vídeos e na
// análise de um vídeo inteiro (com os pontos limpos e suavizados). Nada aqui depende do navegador.
import { Pose, LADO, ErroAnalise } from "./pose.js";
import * as np from "./np.js";

const G = 180 / Math.PI;
const fin = Number.isFinite;
export const MAO = { E: { mindinho: 17, indicador: 19 }, D: { mindinho: 18, indicador: 20 } };
export const VISTAS = ["sagital", "frontal"];
export const NOME_VISTA = { sagital: "sagital (de lado)", frontal: "frontal (de frente ou de costas)" };
export const NOME_L = { D: "direito", E: "esquerdo", G: "" };

const pto = (p, i) => [p[2 * i], p[2 * i + 1]];
const meio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];   // a - b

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

// ------------------------------------------------------------------ contexto de cada quadro
// d: +1 se a pessoa olha para a direita da imagem, -1 se para a esquerda (vista de lado)
// r: +1 se o lado direito do paciente aparece à direita da imagem (de costas), -1 à esquerda (de frente)
export function direcaoQuadro(p) {
  const pernas = Math.hypot(p[46] - p[54], p[47] - p[55]) + Math.hypot(p[48] - p[56], p[49] - p[57]);
  const pes = (p[62] - p[58]) + (p[64] - p[60]);   // calcanhar -> ponta, dos dois pés
  if (fin(pes) && Math.abs(pes) > 0.04 * (fin(pernas) ? pernas : 400)) return Math.sign(pes);
  const cab = p[0] - (p[14] + p[16]) / 2;          // nariz × meio das orelhas
  return fin(cab) && Math.abs(cab) > 2 ? Math.sign(cab) : 0;
}
export function direitaQuadro(p) {
  const v = p[48] - p[46];   // quadril direito - quadril esquerdo
  return fin(v) && v !== 0 ? Math.sign(v) : 0;
}

// ------------------------------------------------------------------ catálogo
// Cada família: um ângulo por lado (lados: true) ou um valor do corpo todo. Em cada vista, o nome, o que
// o sinal quer dizer, a conta e os pontos usados (para conferir se estavam visíveis).
const L = (l, k) => LADO[l][k];
export const GRUPOS = [["sup", "Membro superior"], ["tronco", "Tronco e cabeça"], ["inf", "Membro inferior"]];
export const FAMILIAS = [
  { id: "ombro", grupo: "sup", lados: true, ancora: (p, l) => pto(p, L(l, "ombro")),
    sagital: { nome: "Ombro", medida: "flexão", pos: "flexão", neg: "extensão", sinal: "flexão (+) e extensão (−) do braço em relação ao tronco",
      pontos: l => [L(l, "quadril"), L(l, "ombro"), L(l, "cotovelo")],
      f: (p, l, c) => { const o = pto(p, L(l, "ombro")); return giro(sub(pto(p, L(l, "quadril")), o), sub(pto(p, L(l, "cotovelo")), o), -c.d); } },
    frontal: { nome: "Ombro", medida: "abdução", sinal: "elevação lateral do braço; 0° = braço junto ao corpo",
      pontos: l => [L(l, "quadril"), L(l, "ombro"), L(l, "cotovelo")],
      f: (p, l) => { const o = pto(p, L(l, "ombro")); return entre(sub(pto(p, L(l, "quadril")), o), sub(pto(p, L(l, "cotovelo")), o)); } } },
  { id: "cotovelo", grupo: "sup", lados: true, ancora: (p, l) => pto(p, L(l, "cotovelo")),
    todas: { nome: "Cotovelo", medida: "flexão", sinal: "0° = estendido; no plano da imagem",
      pontos: l => [L(l, "ombro"), L(l, "cotovelo"), L(l, "punho")],
      f: (p, l) => { const c0 = pto(p, L(l, "cotovelo")); return entre(sub(c0, pto(p, L(l, "ombro"))), sub(pto(p, L(l, "punho")), c0)); } } },
  { id: "punho", grupo: "sup", lados: true, estimativa: true, ancora: (p, l) => pto(p, L(l, "punho")),
    todas: { nome: "Punho", medida: "desvio", sinal: "mão em relação ao antebraço, no plano da imagem (estimativa: o modelo marca poucos pontos da mão)",
      pontos: l => [L(l, "cotovelo"), L(l, "punho"), MAO[l].mindinho, MAO[l].indicador],
      f: (p, l) => { const pu = pto(p, L(l, "punho")); return entre(sub(pu, pto(p, L(l, "cotovelo"))), sub(meio(pto(p, MAO[l].mindinho), pto(p, MAO[l].indicador)), pu)); } } },
  { id: "cabeca", grupo: "tronco", lados: false, ancora: p => pto(p, 0),
    sagital: { nome: "Cabeça", medida: "anteriorização", sinal: "orelha à frente (+) ou atrás (−) do ombro, em relação à vertical",
      pontos: () => [7, 8, 11, 12], f: (p, l, c) => daVertical(meio(pto(p, 11), pto(p, 12)), meio(pto(p, 7), pto(p, 8)), c.d) },
    frontal: { nome: "Cabeça", medida: "inclinação lateral", sinal: "para a direita (+) ou para a esquerda (−) do paciente: linha dos olhos em relação à horizontal",
      pontos: () => [2, 5], f: p => daHorizontal(pto(p, 2), pto(p, 5)) } },
  { id: "tronco", grupo: "tronco", lados: false, ancora: p => meio(meio(pto(p, 11), pto(p, 12)), meio(pto(p, 23), pto(p, 24))),
    sagital: { nome: "Tronco", medida: "inclinação", sinal: "à frente (+) ou para trás (−): linha quadris → ombros em relação à vertical",
      pontos: () => [11, 12, 23, 24], f: (p, l, c) => daVertical(meio(pto(p, 23), pto(p, 24)), meio(pto(p, 11), pto(p, 12)), c.d) },
    frontal: { nome: "Tronco", medida: "inclinação lateral", sinal: "para a direita (+) ou para a esquerda (−) do paciente, em relação à vertical",
      pontos: () => [11, 12, 23, 24], f: (p, l, c) => daVertical(meio(pto(p, 23), pto(p, 24)), meio(pto(p, 11), pto(p, 12)), c.r) } },
  { id: "ombros", grupo: "tronco", lados: false, ancora: p => meio(pto(p, 11), pto(p, 12)),
    frontal: { nome: "Linha dos ombros", medida: "inclinação", sinal: "ombro direito mais baixo (+) ou esquerdo mais baixo (−)",
      pontos: () => [11, 12], f: p => daHorizontal(pto(p, 11), pto(p, 12)) } },
  { id: "pelve", grupo: "tronco", lados: false, ancora: p => meio(pto(p, 23), pto(p, 24)),
    frontal: { nome: "Pelve", medida: "obliquidade", sinal: "lado direito mais baixo (+) ou esquerdo mais baixo (−)",
      pontos: () => [23, 24], f: p => daHorizontal(pto(p, 23), pto(p, 24)) } },
  { id: "quadril", grupo: "inf", lados: true, ancora: (p, l) => pto(p, L(l, "quadril")),
    sagital: { nome: "Quadril", medida: "flexão", pos: "flexão", neg: "extensão", sinal: "flexão (+) e extensão (−): ângulo entre o tronco e a coxa",
      pontos: l => [L(l, "ombro"), L(l, "quadril"), L(l, "joelho")],
      f: (p, l, c) => { const q = pto(p, L(l, "quadril")); return giro(sub(q, pto(p, L(l, "ombro"))), sub(pto(p, L(l, "joelho")), q), -c.d); } },
    frontal: { nome: "Quadril", medida: "abdução", pos: "abdução", neg: "adução", sinal: "abdução (+, joelho para fora) e adução (−) da coxa em relação à linha da pelve",
      pontos: l => [23, 24, L(l, "joelho")],
      f: (p, l) => {
        const q = pto(p, L(l, "quadril")), o = pto(p, L(l === "D" ? "E" : "D", "quadril")), j = pto(p, L(l, "joelho"));
        const m = sub(o, q), n = Math.hypot(m[0], m[1]);   // para o outro quadril (medial)
        if (!(n > 0)) return NaN;
        let e = [-m[1], m[0]]; if (e[1] < 0) e = [-e[0], -e[1]];   // perpendicular à pelve, para baixo
        const cx = sub(j, q);
        return Math.atan2(-(cx[0] * m[0] + cx[1] * m[1]) / n, (cx[0] * e[0] + cx[1] * e[1]) / n) * G;
      } } },
  { id: "coxa", grupo: "inf", lados: true, segmento: true, fem: true, ancora: (p, l) => meio(pto(p, L(l, "quadril")), pto(p, L(l, "joelho"))),
    sagital: { nome: "Coxa", medida: "inclinação", sinal: "joelho à frente (+) ou atrás (−) do quadril, em relação à vertical",
      pontos: l => [L(l, "quadril"), L(l, "joelho")],
      f: (p, l, c) => { const q = pto(p, L(l, "quadril")), j = pto(p, L(l, "joelho")); const dx = j[0] - q[0], dy = j[1] - q[1]; return fin(dx) && fin(dy) && c.d ? Math.atan2(dx * c.d, dy) * G : NaN; } } },
  { id: "joelho", grupo: "inf", lados: true, ancora: (p, l) => pto(p, L(l, "joelho")),
    sagital: { nome: "Joelho", medida: "flexão", pos: "flexão", neg: "hiperextensão", sinal: "flexão (+) e hiperextensão (−); 0° = estendido",
      pontos: l => [L(l, "quadril"), L(l, "joelho"), L(l, "tornozelo")],
      f: (p, l, c) => { const j = pto(p, L(l, "joelho")); return giro(sub(j, pto(p, L(l, "quadril"))), sub(pto(p, L(l, "tornozelo")), j), c.d); } },
    frontal: { nome: "Joelho", medida: "valgo", pos: "valgo", neg: "varo", sinal: "valgo (+, joelho para dentro) e varo (−): ângulo de projeção no plano frontal (FPPA)",
      pontos: l => [L(l, "quadril"), L(l, "joelho"), L(l, "tornozelo")],
      f: (p, l) => {
        const h = pto(p, L(l, "quadril")), k = pto(p, L(l, "joelho")), a = pto(p, L(l, "tornozelo")), ox = p[2 * L(l === "D" ? "E" : "D", "quadril")];
        const ang = entre(sub(k, h), sub(a, k));
        if (!fin(ang) || !fin(ox)) return NaN;
        const t = (k[1] - h[1]) / ((a[1] - h[1]) || 1e-6), xl = h[0] + (a[0] - h[0]) * t;   // x da linha quadril-tornozelo na altura do joelho
        return ang * (Math.sign((k[0] - xl) * Math.sign(ox - h[0])) || 1);
      } } },
  { id: "tibia", grupo: "inf", lados: true, segmento: true, fem: true, ancora: (p, l) => meio(pto(p, L(l, "joelho")), pto(p, L(l, "tornozelo"))),
    sagital: { nome: "Tíbia", medida: "inclinação", sinal: "joelho à frente (+) ou atrás (−) do tornozelo, em relação à vertical",
      pontos: l => [L(l, "joelho"), L(l, "tornozelo")], f: (p, l, c) => daVertical(pto(p, L(l, "tornozelo")), pto(p, L(l, "joelho")), c.d) } },
  { id: "tornozelo", grupo: "inf", lados: true, ancora: (p, l) => pto(p, L(l, "tornozelo")),
    sagital: { nome: "Tornozelo", medida: "dorsiflexão", pos: "dorsiflexão", neg: "flexão plantar", sinal: "dorsiflexão (+) e flexão plantar (−); 0° = pé a 90° da perna",
      pontos: l => [L(l, "joelho"), L(l, "tornozelo"), L(l, "calcanhar"), L(l, "pe")],
      f: (p, l) => 90 - entre(sub(pto(p, L(l, "joelho")), pto(p, L(l, "tornozelo"))), sub(pto(p, L(l, "pe")), pto(p, L(l, "calcanhar")))) } },
  { id: "pe", grupo: "inf", lados: true, segmento: true, ancora: (p, l) => pto(p, L(l, "pe")),
    sagital: { nome: "Pé", medida: "inclinação", sinal: "ponta do pé para cima (+) ou calcanhar para cima (−), em relação ao chão",
      pontos: l => [L(l, "calcanhar"), L(l, "pe")],
      f: (p, l) => { const c0 = pto(p, L(l, "calcanhar")), t = pto(p, L(l, "pe")); const dx = Math.abs(t[0] - c0[0]), dy = c0[1] - t[1]; return fin(dx) && fin(dy) ? Math.atan2(dy, dx || 1e-6) * G : NaN; } } },
];
export const FAMILIA = Object.fromEntries(FAMILIAS.map(F => [F.id, F]));
const virg = v => String(Math.round(v * 10) / 10).replace(".", ",");
export function valorTexto(a, v) {
  if (!fin(v)) return "—";
  if (a.pos && a.neg && Math.round(v * 10) !== 0) return `${virg(Math.abs(v))}° de ${v > 0 ? a.pos : a.neg}`;
  return `${virg(v).replace("-", "−")}°`;
}

// definição da família numa vista (ou null se não se mede nela)
export const def = (F, vista) => F.todas || F[vista] || null;
export const familiasDa = vista => FAMILIAS.filter(F => def(F, vista));
export const nomeFam = (F, vista) => { const d = def(F, vista); return d ? `${d.nome} (${d.medida})` : F.id; };

// sugestões do que mostrar no vídeo em cada vista
export const PADRAO = { sagital: ["quadril", "joelho", "tornozelo", "tronco"], frontal: ["joelho", "quadril", "pelve", "tronco"] };
export const CONJUNTOS = {
  inf: { nome: "Membro inferior", sagital: ["quadril", "joelho", "tornozelo", "tronco"], frontal: ["quadril", "joelho", "pelve", "tronco"] },
  sup: { nome: "Membro superior", sagital: ["ombro", "cotovelo", "tronco", "cabeca"], frontal: ["ombro", "cotovelo", "ombros", "tronco"] },
  tronco: { nome: "Tronco e cabeça", sagital: ["cabeca", "tronco", "quadril"], frontal: ["cabeca", "ombros", "tronco", "pelve"] },
  tudo: { nome: "Tudo" },
};
export function conjunto(chave, vista) {
  if (chave === "tudo") return familiasDa(vista).map(F => F.id);
  return (CONJUNTOS[chave]?.[vista] || PADRAO[vista]).filter(id => def(FAMILIA[id], vista));
}

// ------------------------------------------------------------------ medir um quadro
// devolve {id: {D, E} ou {G}} para as famílias pedidas (todas da vista, se ids for nulo)
export function medirQuadro(p, vista, c, ids = null) {
  const out = {};
  if (!p) return out;
  for (const F of familiasDa(vista)) {
    if (ids && !ids.includes(F.id)) continue;
    const d0 = def(F, vista);
    out[F.id] = F.lados ? { D: d0.f(p, "D", c), E: d0.f(p, "E", c) } : { G: d0.f(p, null, c) };
  }
  return out;
}

// rótulos para desenhar no vídeo: [{x, y, texto, lado}] (coordenadas da imagem dos pontos)
export function rotulosQuadro(p, vista, c, ids, { vis = null, minVis = 0.2 } = {}) {
  const out = [];
  if (!p) return out;
  const m = medirQuadro(p, vista, c, ids);
  for (const id of ids) {
    const F = FAMILIA[id], v = m[id];
    if (!F || !v) continue;
    for (const l of F.lados ? ["D", "E"] : ["G"]) {
      const val = v[l];
      if (!fin(val)) continue;
      if (vis && def(F, vista).pontos(l === "G" ? null : l).some(i => vis[i] < minVis)) continue;
      const [x, y] = F.ancora(p, l === "G" ? null : l);
      if (fin(x) && fin(y)) out.push({ x, y, texto: `${Math.round(val)}°`, lado: l === "G" ? "C" : l, id });
    }
  }
  return out;
}

// ------------------------------------------------------------------ contexto ao vivo
// a direção (vista de lado) muda pouco: decide pela maioria dos últimos quadros
export class Contexto {
  constructor(n = 20) { this.n = n; this.hd = []; this.hr = []; this.d = 1; this.r = -1; }
  atualizar(p) {
    const d = direcaoQuadro(p), r = direitaQuadro(p);
    if (d) { this.hd.push(d); if (this.hd.length > this.n) this.hd.shift(); }
    if (r) { this.hr.push(r); if (this.hr.length > this.n) this.hr.shift(); }
    const sd = this.hd.reduce((a, b) => a + b, 0), sr = this.hr.reduce((a, b) => a + b, 0);
    if (sd) this.d = Math.sign(sd);
    if (sr) this.r = Math.sign(sr);
    return { d: this.d, r: this.r };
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

// razão largura/tronco de um quadro (como Pose.detectarVista): > 0,32 frontal, < 0,2 sagital
export function razaoVista(p) {
  if (!p) return NaN;
  const x = i => p[2 * i], y = i => p[2 * i + 1];
  const ombros = Math.abs(x(11) - x(12)), quadris = Math.abs(x(23) - x(24));
  const tronco = Math.hypot((x(11) + x(12)) / 2 - (x(23) + x(24)) / 2, (y(11) + y(12)) / 2 - (y(23) + y(24)) / 2);
  return Number.isFinite(tronco) ? (ombros + quadris) / 2 / Math.max(tronco, 1) : NaN;
}
export const vistaDaRazao = r => (r >= 0.26 ? "frontal" : "sagital");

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

// direção por quadro (vista de lado): maioria numa janela de ~1 s, para seguir quem vai e volta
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

// todas as séries da vista: [{id, lado, serie: Float64Array}]
export function seriesLivre(xy, n, fps, vista, ctx = null) {
  const C = ctx || contextoSerie(xy, n, fps);
  const fams = familiasDa(vista);
  const S = [];
  for (const F of fams) for (const l of F.lados ? ["D", "E"] : ["G"]) S.push({ id: F.id, lado: l, f: def(F, vista).f, serie: new Float64Array(n) });
  for (let t = 0; t < n; t++) {
    const p = quadro(xy, t), c = { d: C.d[t], r: C.r[t] };
    for (const s of S) s.serie[t] = s.f(p, s.lado === "G" ? null : s.lado, c);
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

// ------------------------------------------------------------------ análise de um vídeo inteiro
// dados: {n, fps, w, h, xy, z, vis, info} (rastreio de arquivo ou da câmera); op: {vista, movimento}
export function analisarLivre(dados, op = {}) {
  const P = new Pose(dados, 6.0);
  if (P.cobertura < 0.3) throw new ErroAnalise(`o corpo só foi encontrado em ${np.fixoPy(100 * P.cobertura, 0)}% dos quadros. Filme com o corpo inteiro visível, boa luz e a câmera parada.`);
  const vistaDet = P.detectarVista();
  const vista = VISTAS.includes(op.vista) ? op.vista : (vistaDet === "obliqua" ? vistaDaRazao(P.razao_vista) : vistaDet);
  const trocas = P.corrigirTrocaPernas();
  // mede a partir dos pontos como o replay guarda (décimos de pixel): o replay mostra os mesmos números
  const xyC = compactarXY(P.xy);
  const r3 = v => (fin(v) ? Math.round(v * 1000) / 1000 : null);
  const base = { n: P.n, fps: P.fps, cobertura: r3(P.cobertura), vista_detectada: vistaDet, razao_vista: r3(P.razao_vista),
    lado_perto: P.ladoPertoCamera(), vis_pontos: Array.from({ length: 33 }, (_, i) => r3(P.qualidade([i]))), trocas, vista_escolhida: op.vista || null };
  const m = medirLivre(xyC, base, vista, op);
  return { ...m, xyC, P };
}

// mede (ou mede de novo, em outra vista) a partir dos pontos guardados; base: dados do rastreio
export function medirLivre(xyC, base, vista, op = {}) {
  const { n, fps } = base;
  const xy = descompactarXY(xyC);
  const ctx = contextoSerie(xy, n, fps);
  const S = seriesLivre(xy, n, fps, vista, ctx);
  const perto = vista === "sagital" ? base.lado_perto : null;
  const visDe = pts => { const v = pts.map(i => base.vis_pontos?.[i]).filter(fin); return v.length ? Math.round(1000 * v.reduce((a, b) => a + b, 0) / v.length) / 1000 : null; };
  const angulos = S.map(s => {
    const F = FAMILIA[s.id], d0 = def(F, vista);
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
  const avisos = [], vd = base.vista_detectada;
  if (vd === "obliqua" && !base.vista_escolhida) avisos.push(`A câmera parece estar na diagonal (vista oblíqua). Os ângulos foram medidos como vista ${vista}; filme bem de lado ou bem de frente para medidas mais fiéis.`);
  if (vd !== "obliqua" && vd !== vista) avisos.push(`Os ângulos foram medidos como vista ${vista}, mas o vídeo parece ser ${vd}. Confira a vista: os nomes e os sinais dos ângulos dependem dela.`);
  if (base.cobertura < 0.85) avisos.push(`O corpo não foi encontrado em ${np.fixoPy(100 * (1 - base.cobertura), 0)}% dos quadros.`);
  if (base.trocas > 0) avisos.push(`O rastreamento trocou as pernas em ${base.trocas} quadro${base.trocas > 1 ? "s" : ""}; foram corrigidas automaticamente.`);
  if (perto) avisos.push(`Vista de lado: o lado ${NOME_L[perto]} está mais perto da câmera; o outro lado aparece por trás e é estimado.`);
  const resultado = {
    livre: true, nome: "Avaliação livre", movimento: String(op.movimento || "").trim(), vista, ...base, quadros: n,
    direcao: ctx.global.d, duracao: Math.round(n / fps * 100) / 100, angulos, selecionados: escolherDestaques(angulos, vista), avisos,
  };
  return { resultado, ctx, S, xy };
}

// famílias que mais se moveram (para abrir o resultado já mostrando o que importa)
export function escolherDestaques(angulos, vista, max = 4) {
  const amp = new Map();
  for (const a of angulos) {
    if (a.amplitude === null || FAMILIA[a.id]?.estimativa || FAMILIA[a.id]?.segmento) continue;
    if (a.lado !== "G" && a.confiavel === false && angulos.some(b => b.id === a.id && b.lado !== a.lado && b.confiavel)) continue;
    amp.set(a.id, Math.max(amp.get(a.id) ?? 0, a.amplitude));
  }
  const ordem = [...amp.entries()].filter(([, v]) => v >= 10).sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, max);
  return ordem.length >= 2 ? ordem : PADRAO[vista];
}

// "direito" ou "direita", conforme a palavra (joelho direito, coxa direita)
export function ladoDe(id, l) {
  if (l !== "D" && l !== "E") return "";
  const fem = FAMILIA[id]?.fem;
  return l === "D" ? (fem ? "direita" : "direito") : (fem ? "esquerda" : "esquerdo");
}
// texto curto de um ângulo para listas e legendas
export const rotuloAngulo = (a, { lado = true } = {}) => `${a.nome} (${a.medida})${lado && a.lado !== "G" ? ` ${ladoDe(a.id, a.lado)}` : ""}`;
