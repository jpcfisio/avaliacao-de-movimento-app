// Painel da câmera ao vivo: ângulos de um único quadro, com as faixas de cor do protocolo, e contador
// de repetições. É uma visualização aproximada; os números oficiais saem da análise depois de gravar.
import { PROTOCOLOS } from "./motor/analisar.js";

const G = 180 / Math.PI;
const pt = (p, i) => [p[2 * i], p[2 * i + 1]];
const fin = (...v) => v.every(Number.isFinite);
function ang3(p, a, b, c) {   // ângulo em b
  const [ax, ay] = pt(p, a), [bx, by] = pt(p, b), [cx, cy] = pt(p, c);
  if (!fin(ax, ay, bx, by, cx, cy)) return NaN;
  const v1x = ax - bx, v1y = ay - by, v2x = cx - bx, v2y = cy - by;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  return d ? Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * G : NaN;
}
const meio = (p, i, j) => [(p[2 * i] + p[2 * j]) / 2, (p[2 * i + 1] + p[2 * j + 1]) / 2];
const L = { E: { ombro: 11, cotovelo: 13, punho: 15, quadril: 23, joelho: 25, tornozelo: 27, calcanhar: 29, pe: 31 },
  D: { ombro: 12, cotovelo: 14, punho: 16, quadril: 24, joelho: 26, tornozelo: 28, calcanhar: 30, pe: 32 } };
const OUTRO = { D: "E", E: "D" };

// lado mais visível (vista de lado) e perna de apoio (pé mais baixo na imagem)
function perto(p, vis) {
  const s = l => [L[l].quadril, L[l].joelho, L[l].tornozelo].reduce((a, i) => a + (vis ? vis[i] : 1), 0);
  return s("D") >= s("E") ? "D" : "E";
}
const apoio = p => (p[2 * L.D.tornozelo + 1] >= p[2 * L.E.tornozelo + 1] ? "D" : "E");

// ------------------------------------------------------------------ medidas de um quadro
const M = {
  joelho: (p, l) => 180 - ang3(p, L[l].quadril, L[l].joelho, L[l].tornozelo),
  valgo(p, l) {   // FPPA com sinal: positivo = joelho para dentro (lado do outro quadril)
    const q = L[l];
    const [hx, hy] = pt(p, q.quadril), [kx, ky] = pt(p, q.joelho), [ax, ay] = pt(p, q.tornozelo);
    const ox = p[2 * L[OUTRO[l]].quadril];
    if (!fin(hx, hy, kx, ky, ax, ay, ox)) return NaN;
    const t = (ky - hy) / ((ay - hy) || 1e-6);
    const xl = hx + (ax - hx) * t;
    const lado = Math.sign((kx - xl) * Math.sign(ox - hx));
    return (180 - ang3(p, q.quadril, q.joelho, q.tornozelo)) * (lado || 1);
  },
  pelve(p) {   // queda do lado livre em relação à horizontal (positivo = lado livre mais baixo)
    const s = apoio(p), l = OUTRO[s];
    const [sx, sy] = pt(p, L[s].quadril), [lx, ly] = pt(p, L[l].quadril);
    if (!fin(sx, sy, lx, ly)) return NaN;
    return Math.atan2(ly - sy, Math.abs(lx - sx) || 1e-6) * G;
  },
  tronco(p) {   // inclinação da linha pelve -> ombros em relação à vertical
    const [qx, qy] = meio(p, 23, 24), [ox, oy] = meio(p, 11, 12);
    if (!fin(qx, qy, ox, oy)) return NaN;
    return Math.atan2(Math.abs(ox - qx), Math.abs(qy - oy) || 1e-6) * G;
  },
  tibia(p, l) {
    const [kx, ky] = pt(p, L[l].joelho), [ax, ay] = pt(p, L[l].tornozelo);
    if (!fin(kx, ky, ax, ay)) return NaN;
    return Math.atan2(Math.abs(kx - ax), Math.abs(ay - ky) || 1e-6) * G;
  },
  coxa(p, l) {
    const [hx, hy] = pt(p, L[l].quadril), [kx, ky] = pt(p, L[l].joelho);
    if (!fin(hx, hy, kx, ky)) return NaN;
    return Math.atan2(Math.abs(kx - hx), Math.abs(ky - hy) || 1e-6) * G;
  },
  braco: (p, l) => ang3(p, L[l].quadril, L[l].ombro, L[l].cotovelo),
  pe(p, l) {   // inclinação calcanhar -> ponta do pé (sobe quando o calcanhar sobe)
    const [hx, hy] = pt(p, L[l].calcanhar), [tx, ty] = pt(p, L[l].pe);
    if (!fin(hx, hy, tx, ty)) return NaN;
    return Math.atan2(ty - hy, Math.abs(tx - hx) || 1e-6) * G;
  },
};

// faixas [ok até, alterado desde] do protocolo; maior é pior se ok < alterado
const lim = (cod, k) => PROTOCOLOS[cod]?.LIMITES?.[k] || null;
export function statusFaixa(v, fx) {
  if (!fx || !Number.isFinite(v)) return "info";
  const [a, b] = fx;
  if (a <= b) return v < a ? "ok" : (v < b ? "atencao" : "alterado");
  return v > a ? "ok" : (v > b ? "atencao" : "alterado");
}

// itens do painel por teste e vista: {id, nome, unid, lados (D/E) ou um valor, faixas, ponto do rótulo}
function itensPara(cod, vista) {
  const fr = vista === "frontal";
  const valgo = { id: "valgo", nome: "Valgo do joelho", lados: true, f: M.valgo, ponto: "joelho" };
  const pelve = { id: "pelve", nome: "Queda da pelve", f: M.pelve };
  const tronco = { id: "tronco", nome: "Tronco (lateral)", f: M.tronco };
  const troncoF = { id: "tronco_frente", nome: "Tronco à frente", f: M.tronco };
  const joelho = { id: "joelho", nome: "Flexão do joelho", lados: "perto", f: M.joelho, ponto: "joelho" };
  const C = {
    step_down: fr ? [{ ...valgo, fx: lim(cod, "valgo") }, { ...pelve, fx: lim(cod, "pelve") }, { ...tronco, fx: lim(cod, "tronco") }]
      : [joelho, { ...troncoF, fx: lim(cod, "tronco_flexao") }],
    y_balance: fr ? [{ ...valgo, fx: lim(cod, "valgo") }, { ...pelve, fx: lim(cod, "pelve") }, { ...tronco, fx: lim(cod, "tronco_lateral") }]
      : [joelho, troncoF],
    lunge_test: fr ? [{ ...valgo }] : [{ id: "tibia", nome: "Ângulo da tíbia", lados: "perto", f: M.tibia, fx: lim(cod, "tibia"), ponto: "joelho" }, joelho],
    salto_vertical: fr ? [{ ...valgo, fx: lim(cod, "valgo") }, { ...pelve, fx: lim(cod, "pelve") }, { ...tronco, fx: lim(cod, "tronco_lateral") }]
      : [joelho, troncoF],
    saltos_horizontais: fr ? [{ ...valgo, fx: lim(cod, "valgo") }, { ...pelve, fx: lim(cod, "pelve") }, { ...tronco, fx: lim(cod, "tronco_lateral") }]
      : [joelho, { ...troncoF, fx: lim(cod, "tronco_flexao") }],
    corrida: fr ? [{ ...pelve, nome: "Queda da pelve", fx: lim(cod, "cpd") }, { ...valgo, fx: lim(cod, "valgo") }, { ...tronco, fx: lim(cod, "tronco_lateral") }]
      : [joelho, { id: "coxa", nome: "Coxa (da vertical)", lados: "perto", f: M.coxa, ponto: "quadril" }, troncoF],
    marcha: fr ? [{ ...pelve, fx: lim(cod, "cpd") }, { ...valgo, fx: lim(cod, "valgo") }, { ...tronco, fx: lim(cod, "tronco_lateral") }]
      : [joelho, { id: "coxa", nome: "Coxa (da vertical)", lados: "perto", f: M.coxa, ponto: "quadril" }, { ...troncoF, fx: lim(cod, "tronco_flexao") }],
    ombro_elevacao: [{ id: "braco", nome: "Elevação do braço", lados: true, f: M.braco, fx: lim(cod, "elevacao"), ponto: "ombro" },
      { id: "assim", nome: "Diferença entre braços", f: p => Math.abs(M.braco(p, "D") - M.braco(p, "E")), fx: lim(cod, "assimetria") },
      { ...tronco, fx: lim(cod, "tronco") }],
    elevacao_calcanhar: [{ id: "pe", nome: "Inclinação do pé", lados: "perto", f: M.pe, ponto: "tornozelo" },
      { ...joelho, nome: "Joelho (flexão)", fx: lim(cod, "joelho") }],
    ckcuest: [{ ...tronco }, { id: "braco", nome: "Braço (do tronco)", lados: true, f: M.braco, ponto: "ombro" }],
  };
  return C[cod] || [joelho, troncoF];
}

// ------------------------------------------------------------------ contador de repetições
// sinal por teste: altura do quadril (agachar e saltar), braço (ombro), pé (calcanhar), passos (corrida e marcha)
const CONTA = { step_down: "quadril", y_balance: "quadril", lunge_test: "joelho_frente", salto_vertical: "quadril",
  ombro_elevacao: "braco", elevacao_calcanhar: "calcanhar", corrida: "passos", marcha: "passos", ckcuest: "toques" };

// razão largura/tronco de um quadro (como Pose.detectarVista): > 0,32 frontal, < 0,2 sagital
export function razaoVista(p) {
  if (!p) return NaN;
  const x = i => p[2 * i], y = i => p[2 * i + 1];
  const ombros = Math.abs(x(11) - x(12)), quadris = Math.abs(x(23) - x(24));
  const tronco = Math.hypot((x(11) + x(12)) / 2 - (x(23) + x(24)) / 2, (y(11) + y(12)) / 2 - (y(23) + y(24)) / 2);
  return Number.isFinite(tronco) ? (ombros + quadris) / 2 / Math.max(tronco, 1) : NaN;
}

export class PainelAoVivo {
  constructor(cod, vista = "frontal") { this.config(cod, vista); }
  config(cod, vista) {
    this.cod = cod; this.vista = vista; this.itens = itensPara(cod, vista);
    this.modo = CONTA[cod] || null; this.reps = 0; this._fase = 0; this._base = null; this._hist = []; this._passos = []; this._ultLado = null;
    this.serie = []; // [t, valor do item principal]
  }
  // troca só a vista (medidores), sem zerar a contagem de repetições
  trocarVista(vista) { this.vista = vista; this.itens = itensPara(this.cod, vista); }
  zerar() { this.reps = 0; this._fase = 0; this._base = null; this._hist = []; this._passos = []; this.serie = []; }

  // a: amostra do rastreio ({t, xy, vis}); devolve [{id, nome, unid, valores:[{lado, v, st}]}] e rótulos
  atualizar(a) {
    const p = a.xy;
    if (!p) return { linhas: this.itens.map(it => ({ ...it, valores: [] })), rotulos: [], pessoa: false };
    const ladoPerto = perto(p, a.vis);
    const rot = [];
    const linhas = this.itens.map(it => {
      const lados = it.lados === true ? ["D", "E"] : (it.lados === "perto" ? [ladoPerto] : [null]);
      const valores = lados.map(l => {
        const v = it.f(p, l);
        const st = statusFaixa(v, it.fx);
        if (l && it.ponto && Number.isFinite(v)) rot.push({ ponto: L[l][it.ponto], texto: `${Math.round(v)}°`, status: st, lado: l });
        return { lado: l, v, st };
      });
      return { ...it, valores };
    });
    const prin = linhas[0]?.valores.map(x => Math.abs(x.v)).filter(Number.isFinite);
    if (prin?.length) { this.serie.push([a.t, Math.max(...prin)]); while (this.serie.length && a.t - this.serie[0][0] > 6) this.serie.shift(); }
    this._contar(a, p, ladoPerto);
    return { linhas, rotulos: rot, pessoa: true };
  }

  _contar(a, p, lp) {
    if (!this.modo) return;
    const altura = Math.abs(meio(p, 27, 28)[1] - meio(p, 11, 12)[1]);   // tamanho do corpo na imagem
    if (!Number.isFinite(altura) || altura < 20) return;
    if (this.modo === "passos") {   // troca de qual pé está à frente (vista lateral) ou mais baixo (de frente/costas)
      const dif = this.vista === "frontal" ? p[2 * 28 + 1] - p[2 * 27 + 1] : p[2 * 28] - p[2 * 27];
      const lado = Math.abs(dif) > altura * 0.03 ? (dif > 0 ? "D" : "E") : null;
      if (lado && lado !== this._ultLado) { if (this._ultLado) { this.reps++; this._passos.push(a.t); } this._ultLado = lado; }
      while (this._passos.length && a.t - this._passos[0] > 8) this._passos.shift();
      return;
    }
    let s;
    if (this.modo === "quadril") s = -meio(p, 23, 24)[1] / altura;          // sobe = maior
    else if (this.modo === "joelho_frente") s = M.tibia(p, lp) / 60;
    else if (this.modo === "braco") s = Math.max(M.braco(p, "D"), M.braco(p, "E")) / 180;
    else if (this.modo === "calcanhar") s = -p[2 * L[lp].calcanhar + 1] / altura;
    else if (this.modo === "toques") s = Math.abs(p[2 * 15] - p[2 * 16]) / altura;
    if (!Number.isFinite(s)) return;
    this._hist.push([a.t, s]);
    while (this._hist.length && a.t - this._hist[0][0] > 4) this._hist.shift();
    const vals = this._hist.map(x => x[1]);
    const hi = Math.max(...vals), lo = Math.min(...vals);
    const limiar = { quadril: 0.06, joelho_frente: 0.15, braco: 0.35, calcanhar: 0.02, toques: 0.25 }[this.modo];
    if (hi - lo < limiar) return;
    const meioV = (hi + lo) / 2;
    // agachar, saltar e calcanhar: conta ao voltar; braço: conta ao descer depois de subir
    const longe = { quadril: s < meioV, joelho_frente: s > meioV, braco: s > meioV, calcanhar: s > meioV, toques: s < meioV }[this.modo];
    if (this._fase === 0 && longe) this._fase = 1;
    else if (this._fase === 1 && !longe) { this._fase = 0; this.reps++; }
  }
  get cadencia() {
    if (this._passos.length < 4) return null;
    const dt = this._passos[this._passos.length - 1] - this._passos[0];
    return dt > 0 ? 60 * (this._passos.length - 1) / dt : null;
  }
}
