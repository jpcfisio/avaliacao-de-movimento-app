// Figuras da goniometria: o paciente como deve aparecer na tela do celular, na posição escolhida, com o
// movimento (o começo em traço cheio, o fim tracejado e a seta do arco na articulação). Desenho esquemático
// em SVG; as cores vêm do CSS (.fig-adm), para valer no tema claro e no escuro.
const RAD = Math.PI / 180;
const C = { tronco: 46, pesc: 15, cab: 8.5, braco: 29, ante: 26, coxa: 41, perna: 39, pe: 13, ombro: 14, quadril: 9 };
const soma = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k];
const baixo = psi => [-Math.cos(psi * RAD), Math.sin(psi * RAD)];   // a partir de "para baixo", girando para a frente (ou para fora)
const n1 = v => Math.round(v * 10) / 10;

// corpo de lado, no referencial do corpo: quadril na origem, a = para cima, b = para a frente.
// tau: tronco à frente; gama: pescoço; phi: ombro; eps: cotovelo; theta: quadril; kappa: joelho; delta: tornozelo;
// rot: rotação do ombro com o braço a 90° apontando para a câmera (a partir da frente, para cima)
function sagital(q) {
  const t = q.tau || 0;
  const Q = [0, 0], O = [C.tronco * Math.cos(t * RAD), C.tronco * Math.sin(t * RAD)];
  const g = (t + (q.gama || 0) + 10) * RAD, gn = (t + (q.gama || 0)) * RAD;
  const Pc = soma(O, [Math.cos(g), Math.sin(g)], C.pesc);
  const Na = [soma(Pc, [-Math.sin(gn), Math.cos(gn)], C.cab * 0.75), soma(Pc, [-Math.sin(gn), Math.cos(gn)], C.cab * 1.45)];   // nariz: para onde a frente aponta
  const Om = [C.tronco * 0.86 * Math.cos(t * RAD), C.tronco * 0.86 * Math.sin(t * RAD)];   // o ombro, um pouco abaixo da base do pescoço
  let Co, Pu;
  if (Number.isFinite(q.rot)) { Co = Om; Pu = soma(Om, [Math.sin(q.rot * RAD), Math.cos(q.rot * RAD)], C.ante); }
  else { const ps = (q.phi || 0) - t; Co = soma(Om, baixo(ps), C.braco); Pu = soma(Co, baixo(ps + (q.eps || 0)), C.ante); }
  const th = q.theta || 0, k = q.kappa || 0;
  const J = soma(Q, baixo(th), C.coxa), T = soma(J, baixo(th - k), C.perna), Pe = soma(T, baixo(th - k + 90 + (q.delta || 0)), C.pe);
  return { Q, O, Om, Pc, Na0: Na[0], Na1: Na[1], Co, Pu, J, T, Pe };
}
// corpo de frente: a = para cima, s = para a direita do paciente. alfaD/E: abdução dos ombros; betaD/E: dos
// quadris; lam: pescoço (+ para a direita); tauL: tronco (+ para a direita); rhoD/E: rotação do quadril na
// posição sentada (+ pé para fora); sentado: coxas apontando para a câmera
function frontal(q) {
  const tl = (q.tauL || 0) * RAD;
  const gira = v => [v[0] * Math.cos(tl) - v[1] * Math.sin(tl), v[0] * Math.sin(tl) + v[1] * Math.cos(tl)];
  const N = gira([C.tronco, 0]), lc = tl + (q.lam || 0) * RAD;
  const P = { Qc: [0, 0], N, Pc: soma(N, [Math.cos(lc), Math.sin(lc)], C.pesc) };
  for (const [l, sg] of [["D", 1], ["E", -1]]) {
    const O = gira([C.tronco, sg * C.ombro]), al = (q[`alfa${l}`] || 0) * RAD;
    const db = gira([-Math.cos(al), sg * Math.sin(al)]);
    P[`O${l}`] = O; P[`Co${l}`] = soma(O, db, C.braco); P[`Pu${l}`] = soma(P[`Co${l}`], db, C.ante);
    const Q = [0, sg * C.quadril];
    P[`Q${l}`] = Q;
    if (q.sentado) {
      const J = soma(Q, [-6, sg * 1.5]), ro = (q[`rho${l}`] || 0) * RAD;
      P[`J${l}`] = J; P[`T${l}`] = soma(J, [-Math.cos(ro), sg * Math.sin(ro)], C.perna); P[`Pe${l}`] = soma(P[`T${l}`], [-1, sg * 6]);
    } else {
      const be = (q[`beta${l}`] || 0) * RAD, d = [-Math.cos(be), sg * Math.sin(be)];
      P[`J${l}`] = soma(Q, d, C.coxa); P[`T${l}`] = soma(P[`J${l}`], d, C.perna); P[`Pe${l}`] = soma(P[`T${l}`], [-1.5, sg * 6]);
    }
  }
  return P;
}

// o que muda em cada movimento: ini (começo) e fim (um ou dois, nos movimentos para os dois lados), a
// articulação do arco e os segmentos que se movem; por posição, o que for diferente
const MOV = {
  ombro_flexao: { fim: { phi: 170 }, junta: "Om", seg: ["Om", "Co", "Pu"], r: 30, decubito_dorsal: { ini: { theta: 45, kappa: 90, delta: -45 } } },   // de barriga para cima, joelhos dobrados
  ombro_extensao: { fim: { phi: -55 }, junta: "Om", seg: ["Om", "Co", "Pu"] },
  ombro_abducao: { fim: { alfaD: 170 }, junta: "OD", seg: ["OD", "CoD", "PuD"], r: 30 },
  ombro_rot_ext: { ini: { rot: 0 }, fim: { rot: 80 }, junta: "Co", seg: ["Co", "Pu"], r: 14, longe: true, foco: ["Om", "Co", "Pu", "Pc"] },
  ombro_rot_int: { ini: { rot: 0 }, fim: { rot: -65 }, junta: "Co", seg: ["Co", "Pu"], r: 14, longe: true, foco: ["Om", "Co", "Pu", "Pc"] },
  cotovelo_flexao: { ini: { eps: 0 }, fim: { eps: 140 }, junta: "Co", seg: ["Co", "Pu"], foco: ["O", "Co", "Pu", "Pc", "Q"] },
  cotovelo_extensao: { ini: { eps: 110 }, fim: { eps: 0 }, junta: "Co", seg: ["Co", "Pu"], foco: ["O", "Co", "Pu", "Pc", "Q"] },
  quadril_flexao: { fim: { theta: 100, kappa: 95 }, junta: "Q", seg: ["Q", "J", "T", "Pe"], decubito_dorsal: { fim: { theta: 115, kappa: 110 } } },
  quadril_extensao: { fim: { theta: -25 }, junta: "Q", seg: ["Q", "J", "T", "Pe"] },
  quadril_abducao: { fim: { betaD: 40 }, junta: "QD", seg: ["QD", "JD", "TD", "PeD"] },
  quadril_aducao: { fim: { betaD: -22 }, junta: "QD", seg: ["QD", "JD", "TD", "PeD"], decubito_dorsal: { ini: { betaE: 22 } } },
  quadril_rot_int: { fim: { rhoD: 40 }, junta: "JD", seg: ["JD", "TD", "PeD"], foco: ["Pc", "QD", "QE", "TD", "TE", "PeD", "PeE"] },
  quadril_rot_ext: { fim: { rhoD: -40 }, junta: "JD", seg: ["JD", "TD", "PeD"], foco: ["Pc", "QD", "QE", "TD", "TE", "PeD", "PeE"] },
  joelho_flexao: { fim: { kappa: 115 }, junta: "J", seg: ["J", "T", "Pe"], decubito_dorsal: { fim: { theta: 90, kappa: 125 }, seg: ["Q", "J", "T", "Pe"] }, decubito_ventral: { fim: { kappa: 130 } } },
  joelho_extensao: { ini: { kappa: 35 }, fim: { kappa: 0 }, junta: "J", seg: ["J", "T", "Pe"], sentado: { ini: { kappa: 90 }, fim: { kappa: 4 } }, decubito_dorsal: { ini: { theta: 14, kappa: 20 }, fim: { theta: 4, kappa: 0 }, rolo: true, foco: ["Q", "J", "T", "Pe"] }, em_pe: { ini: { kappa: 18 }, fim: { kappa: -6 } } },
  tornozelo_dorsi: { fim: { delta: 20 }, junta: "T", seg: ["T", "Pe"], foco: ["Q", "J", "T", "Pe"], sentado: { foco: null, r: 20 } },
  tornozelo_plantar: { fim: { delta: -45 }, junta: "T", seg: ["T", "Pe"], foco: ["Q", "J", "T", "Pe"], sentado: { foco: null, r: 20 } },
  pescoco_flexao: { fim: { gama: 45 }, junta: "O", seg: ["O", "Pc"], foco: ["Q", "O", "Pc"] },
  pescoco_extensao: { fim: { gama: -45 }, junta: "O", seg: ["O", "Pc"], foco: ["Q", "O", "Pc"] },
  pescoco_incl: { fim: [{ lam: 35 }, { lam: -35 }], junta: "N", seg: ["N", "Pc"], foco: ["Qc", "N", "Pc", "OD", "OE"] },
  tronco_flexao: { fim: { tau: 70, phi: 70 }, junta: "Q", seg: ["Q", "O", "Pc", "Co", "Pu"] },
  tronco_extensao: { fim: { tau: -22, phi: -22 }, junta: "Q", seg: ["Q", "O", "Pc", "Co", "Pu"] },
  tronco_incl: { fim: [{ tauL: 26 }, { tauL: -26 }], junta: "Qc", seg: ["Qc", "N", "Pc"] },
};
// base de cada posição (de lado ou de frente) e onde ela fica na tela: origem, "para cima" e "para a frente"
// (de lado) ou "para a direita" (de frente)
const BASE = {
  lado: {
    em_pe: { q: { eps: 8 }, vb: [170, 250], o: [80, 140], u: [0, -1], f: [1, 0], chao: 240 },
    sentado: { q: { theta: 90, kappa: 90, eps: 12 }, vb: [170, 250], o: [58, 132], u: [0, -1], f: [1, 0], banco: true },
    decubito_dorsal: { q: { phi: 6 }, vb: [280, 160], o: [128, 94], u: [-1, 0], f: [0, -1], maca: "dorsal" },
    decubito_ventral: { q: { phi: -6, gama: -10 }, vb: [280, 160], o: [128, 86], u: [-1, 0], f: [0, 1], maca: "ventral" },
  },
  frente: {
    em_pe: { q: { betaD: 4, betaE: 4 }, vb: [170, 250], o: [85, 140], u: [0, -1], f: [-1, 0], chao: 240 },
    sentado: { q: { sentado: true }, vb: [170, 250], o: [85, 132], u: [0, -1], f: [-1, 0], banco: true },
    decubito_lateral: { q: {}, vb: [280, 160], o: [142, 96], u: [-1, 0], f: [0, -1], maca: "lateral" },
  },
  cima: { decubito_dorsal: { q: { alfaD: 9, alfaE: 9, betaD: 5, betaE: 5 }, vb: [280, 160], o: [132, 70], u: [-1, 0], f: [0, 1], maca: "cima" } },
};
const K = 1.2;   // escala do corpo na figura

const linha = (pts, cls) => `<polyline class="${cls}" points="${pts.map(p => `${n1(p[0])},${n1(p[1])}`).join(" ")}"/>`;
const tracejado = pts => linha(pts, "halo") + linha(pts, "mov");   // o fim do movimento, com um contorno da cor da tela que o separa do corpo
function arco(c, a, b, r) {   // de a até b (direções a partir de c), pelo menor caminho, com a seta no fim
  let a0 = Math.atan2(a[1], a[0]), a1 = Math.atan2(b[1], b[0]), da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  if (Math.abs(da) < 0.05) return "";
  const p0 = [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0)], p1 = [c[0] + r * Math.cos(a0 + da), c[1] + r * Math.sin(a0 + da)];
  const tg = [-Math.sin(a0 + da) * Math.sign(da), Math.cos(a0 + da) * Math.sign(da)], nr = [Math.cos(a0 + da), Math.sin(a0 + da)];
  const s1 = soma(soma(p1, tg, -8), nr, 4), s2 = soma(soma(p1, tg, -8), nr, -4);
  const d = `M${n1(p0[0])},${n1(p0[1])} A${r},${r} 0 ${Math.abs(da) > Math.PI ? 1 : 0},${da > 0 ? 1 : 0} ${n1(p1[0])},${n1(p1[1])}`;
  return `<path class="halo fino" d="${d}"/><path class="arco" d="${d}"/><path class="seta" d="M${n1(p1[0])},${n1(p1[1])} L${n1(s1[0])},${n1(s1[1])} L${n1(s2[0])},${n1(s2[1])} Z"/>`;
}
// nome acessível da figura (sem nome, ela é só decoração e o leitor de tela a pula)
const aria = t => (t ? `role="img" aria-label="${String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])}"` : `aria-hidden="true"`);
const caixaDe = pts => ({ x0: Math.min(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), x1: Math.max(...pts.map(p => p[0])), y1: Math.max(...pts.map(p => p[1])) });
const rect = (x, y, w, h, cls = "apoio") => `<rect class="${cls}" x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="2"/>`;
// a moldura: a tela do celular, em pé (retrato) ou deitado (paisagem)
function moldura(W, H) {
  const ret = H > W;
  return `<rect class="tela" x="3" y="3" width="${W - 6}" height="${H - 6}" rx="16"/>` +
    (ret ? `<rect class="notch" x="${W / 2 - 14}" y="9" width="28" height="5" rx="2.5"/>` : `<rect class="notch" x="9" y="${H / 2 - 14}" width="5" height="28" rx="2.5"/>`);
}

// figura do movimento na posição: SVG (string) ou "" quando não há desenho para essa combinação
export function figuraMovimento(movId, postura, cam, rotulo = "") {
  if (MAO[movId]) return figuraMao(movId, rotulo);
  const M = MOV[movId];
  if (!M) return "";
  if (cam === "pes") return figuraPes(movId, M, rotulo);
  const B = BASE[cam]?.[postura];
  if (!B) return "";
  const X = { ...M, ...(M[postura] || {}) };
  const ini = { ...B.q, ...(X.ini || {}) };
  const fins = (Array.isArray(X.fim) ? X.fim : [X.fim]).map(f => ({ ...ini, ...f }));
  const lado = cam === "lado", corpo = lado ? sagital : frontal;
  const [W, H] = B.vb;
  const pontos = k => {   // o corpo na tela, na escala k (origem no quadril)
    const tela = p => [k * (p[0] * B.u[0] + p[1] * B.f[0]), k * (p[0] * B.u[1] + p[1] * B.f[1])];
    const naTela = q => Object.fromEntries(Object.entries(corpo(q)).map(([n, v]) => [n, tela(v)]));
    return { T0: naTela(ini), T1s: fins.map(naTela), rc: C.cab * k };
  };
  const cabeca = (T, rc) => [[T.Pc[0] - rc, T.Pc[1] - rc], [T.Pc[0] + rc, T.Pc[1] + rc]];
  // com foco, a figura amplia a parte do corpo que interessa (o resto pode sair da tela)
  let esc = 1;
  if (X.foco) {
    const { T0, T1s, rc } = pontos(K);
    const cf = caixaDe([T0, ...T1s].flatMap(T => [...X.foco.map(n => T[n]), ...(X.foco.includes("Pc") ? cabeca(T, rc) : [])]));
    esc = Math.min(1.8, (W - 40) / (cf.x1 - cf.x0), (H - 40) / (cf.y1 - cf.y0));
  }
  let { T0, T1s, rc } = pontos(K * esc);
  const membros = lado ? ["Q", "O", "Om", "Co", "Pu", "J", "T", "Pe"] : ["OD", "OE", "CoD", "CoE", "PuD", "PuE", "QD", "QE", "JD", "JE", "TD", "TE", "PeD", "PeE"];
  const cxCorpo = caixaDe([T0, ...T1s].flatMap(T => [...Object.values(T), ...cabeca(T, rc)]));
  const cxRepouso = caixaDe([...membros.map(k => T0[k]), ...cabeca(T0, rc)]);
  const baseY = Math.max(...membros.map(k => T0[k][1]));   // o ponto mais baixo do corpo em repouso (sem a cabeça)
  // apoio (chão, banco ou maca), no mesmo referencial do corpo
  const ap = [], extra = [];
  let chao = null;
  if (B.chao) chao = Math.max(...(lado ? [T0.T, T0.Pe] : [T0.TD, T0.TE, T0.PeD, T0.PeE]).map(p => p[1])) + 5;
  if (B.banco && lado) {
    const y = T0.Q[1] + 6, x0 = T0.Q[0] - 22 * esc, x1 = T0.J[0] + 3;
    chao = Math.max(T0.T[1], T0.Pe[1]) + 5;
    ap.push(rect(x0, y, x1 - x0, 7), rect(x0 + 5, y + 7, 5, chao - y - 7), rect(x1 - 10, y + 7, 5, chao - y - 7));
    extra.push([x0, y], [x1, chao]);
  }
  if (B.banco && !lado) {
    const y = Math.max(T0.JD[1], T0.JE[1]) + 3, x0 = Math.min(T0.QD[0], T0.QE[0]) - 30 * esc, x1 = Math.max(T0.QD[0], T0.QE[0]) + 30 * esc;
    chao = Math.max(T0.TD[1], T0.TE[1], T0.PeD[1], T0.PeE[1]) + 5;
    ap.push(rect(x0, y, x1 - x0, 7), rect(x0 + 3, y + 7, 5, chao - y - 7), rect(x1 - 8, y + 7, 5, chao - y - 7));
    extra.push([x0, y], [x1, chao]);
  }
  if (B.maca && B.maca !== "cima") {
    const y = baseY + 5, x0 = cxRepouso.x0 - 12, x1 = cxRepouso.x1 + 12;
    ap.push(rect(x0, y, x1 - x0, 9), rect(x0 + 12, y + 9, 7, 30), rect(x1 - 19, y + 9, 7, 30));
    extra.push([x0, y], [x1, y + 39]);
  }
  if (B.maca === "cima") {
    const x0 = cxRepouso.x0 - 14, x1 = cxRepouso.x1 + 14, y0 = cxRepouso.y0 - 12, y1 = cxRepouso.y1 + 12;
    ap.push(`<rect class="apoio cl" x="${n1(x0)}" y="${n1(y0)}" width="${n1(x1 - x0)}" height="${n1(y1 - y0)}" rx="6"/>`);
    extra.push([x0, y0], [x1, y1]);
  }
  if (X.rolo) { ap.push(`<circle class="apoio" cx="${n1(T0.T[0])}" cy="${n1(T0.T[1] + 8.5)}" r="6"/>`); extra.push([T0.T[0], T0.T[1] + 15]); }
  if (chao != null) { extra.push([cxCorpo.x0, chao + 1]); ap.unshift(`<line class="apoio-l" x1="${n1(cxCorpo.x0 - W)}" y1="${n1(chao)}" x2="${n1(cxCorpo.x1 + W)}" y2="${n1(chao)}"/>`); }
  // o centro da figura: o do foco (ampliada) ou o do corpo com o apoio
  let cx;
  if (X.foco) cx = caixaDe([T0, ...T1s].flatMap(T => [...X.foco.map(n => T[n]), ...(X.foco.includes("Pc") ? cabeca(T, rc) : [])]));
  else cx = caixaDe([[cxCorpo.x0, cxCorpo.y0], [cxCorpo.x1, cxCorpo.y1], ...extra]);
  const mx = (cx.x0 + cx.x1) / 2, my = (cx.y0 + cx.y1) / 2;
  const partes = [...ap];
  // corpo no começo (nos movimentos de rotação do ombro, o resto do corpo fica mais claro: o braço está mais perto da câmera)
  const cl = X.longe ? "corpo longe" : "corpo";
  const cab = (T, c) => `<circle class="${c}" cx="${n1(T.Pc[0])}" cy="${n1(T.Pc[1])}" r="${n1(rc)}"/>`;
  if (lado) {
    partes.push(linha([T0.Q, T0.O], cl), linha([T0.O, T0.Pc], cl), cab(T0, `${cl} cab`), linha([T0.Na0, T0.Na1], `${cl} nariz`), linha([T0.Q, T0.J, T0.T, T0.Pe], cl));
    if (Number.isFinite(ini.rot)) partes.push(`<circle class="corpo ponta" cx="${n1(T0.Co[0])}" cy="${n1(T0.Co[1])}" r="6"/>`, linha([T0.Co, T0.Pu], "corpo"));   // braço apontando para a câmera
    else partes.push(linha([T0.Om, T0.Co, T0.Pu], "corpo"));
  } else {
    partes.push(linha([T0.Qc, T0.N], "corpo"), linha([T0.N, T0.Pc], "corpo"), cab(T0, "corpo cab"), linha([T0.OD, T0.OE], "corpo"), linha([T0.QD, T0.QE], "corpo"));
    for (const l of ["D", "E"]) partes.push(linha([T0[`O${l}`], T0[`Co${l}`], T0[`Pu${l}`]], "corpo"), linha([T0[`Q${l}`], T0[`J${l}`], T0[`T${l}`], T0[`Pe${l}`]], "corpo"));
  }
  // o fim do movimento (tracejado) e o arco na articulação
  const arcos = [];
  for (const T1 of T1s) {
    const s = X.seg;
    if (s.includes("Pc")) partes.push(`<circle class="halo" cx="${n1(T1.Pc[0])}" cy="${n1(T1.Pc[1])}" r="${n1(rc)}"/>`, cab(T1, "mov cab"));
    const corrente = s.filter(k => k !== "Pc");
    if (s.includes("Pc") && corrente.length >= 1) partes.push(tracejado([T1[s[s.indexOf("Pc") - 1]], T1.Pc]));
    if (lado && s.includes("Pc") && s.includes("O") && !s.includes("Q")) partes.push(linha([T1.Na0, T1.Na1], "mov nariz"));
    if (lado && s.includes("O") && s.includes("Co")) partes.push(tracejado([T1.Q, T1.O]), tracejado([T1.Om, T1.Co, T1.Pu]), linha([T1.Na0, T1.Na1], "mov nariz"));
    else if (!lado && movId === "tronco_incl") partes.push(tracejado([T1.Qc, T1.N]), tracejado([T1.OD, T1.OE]));
    else if (corrente.length >= 2) partes.push(tracejado(corrente.map(k => T1[k])));
    const j = X.junta, prox = s[s.indexOf(j) + 1];
    const c = T1[j], a = [T0[prox][0] - T0[j][0], T0[prox][1] - T0[j][1]], b = [T1[prox][0] - c[0], T1[prox][1] - c[1]];
    arcos.push(arco(c, a, b, (X.r || (prox === "Pc" ? 28 : 17)) * K * esc));
  }
  partes.push(...arcos);
  const w = W - 8, h = H - 8;   // a área da tela, por dentro da moldura (o que passa dela é cortado)
  return `<svg class="fig-adm-svg ${W > H ? "paisagem" : "retrato"}" viewBox="0 0 ${W} ${H}" ${aria(rotulo)} xmlns="http://www.w3.org/2000/svg">${moldura(W, H)}<svg x="4" y="4" width="${w}" height="${h}" viewBox="${n1(mx - w / 2)} ${n1(my - h / 2)} ${w} ${h}">${partes.join("")}</svg></svg>`;
}

// de bruços, visto dos pés da maca (rotação do quadril com o joelho a 90°): a perna medida aponta para o teto
function figuraPes(movId, M, rotulo) {
  const ro = (M.fim?.rhoD || 0) * RAD, J = [168, 131], L = 72;
  const T0 = [J[0], J[1] - L], T1 = [J[0] + Math.sin(ro) * L, J[1] - Math.cos(ro) * L];
  return `<svg class="fig-adm-svg paisagem" viewBox="0 0 280 180" ${aria(rotulo)} xmlns="http://www.w3.org/2000/svg">${moldura(280, 180)}` +
    `<rect class="apoio" x="44" y="138" width="192" height="10" rx="2"/><rect class="apoio" x="58" y="148" width="7" height="24"/><rect class="apoio" x="215" y="148" width="7" height="24"/>` +
    `<circle class="corpo cab longe" cx="140" cy="111" r="10"/><path class="corpo tronco-v" d="M84,137 C84,111 196,111 196,137 Z"/>` +
    `<ellipse class="corpo ponta" cx="112" cy="128" rx="5" ry="8"/><circle class="corpo ponta" cx="${J[0]}" cy="${J[1]}" r="6.5"/>` +
    `${linha([J, T0], "corpo")}<ellipse class="corpo ponta" cx="${T0[0]}" cy="${T0[1] - 4}" rx="8" ry="5"/>` +
    `${tracejado([J, T1])}<ellipse class="mov ponta" cx="${n1(T1[0])}" cy="${n1(T1[1] - 4)}" rx="8" ry="5"/>` +
    `${arco(J, [T0[0] - J[0], T0[1] - J[1]], [T1[0] - J[0], T1[1] - J[1]], 42)}</svg>`;
}

// ------------------------------------------------------------------ punho e dedos
// a mão na tela do celular. De lado (lado do dedo mínimo): o antebraço na mesa, a mão para fora da borda, com a
// palma para baixo (ângulos em graus, + para baixo, a flexão). Do alto: a mão na mesa, vista pelo dorso (desvios)
// ou pela palma (polegar); mão direita, dedos para cima na tela
const MAO = {
  punho_flexao: { cam: "lado", ini: { th: 0 }, fim: { th: 70 } },
  punho_extensao: { cam: "lado", ini: { th: 0 }, fim: { th: -60 } },
  mao_fechar: { cam: "lado", ini: { th: 0, d: [0, 0, 0] }, fim: { th: 0, d: [85, 100, 70] }, dedos: true },
  punho_desvio_radial: { cam: "cima", vista: "dorso", fim: -20 },
  punho_desvio_ulnar: { cam: "cima", vista: "dorso", fim: 30 },
  polegar_flexao: { cam: "cima", vista: "palma", polegar: true },
};
const dirG = g => [Math.cos(g * RAD), Math.sin(g * RAD)];
// mão de lado a partir do punho W: metacarpo e as três falanges (MCF, IFP, IFD em d)
function maoLado(W, th, d = [8, 14, 8]) {
  const L = [30, 17, 11, 9], P = [W];
  let g = th;
  P.push(soma(W, dirG(g), L[0]));
  for (let k = 0; k < 3; k++) { g += d[k]; P.push(soma(P[P.length - 1], dirG(g), L[k + 1])); }
  return P;   // [punho, MCF, IFP, IFD, ponta]
}
// mão vista de cima (mão direita): palma, dedos e polegar, em coordenadas a partir do punho (y para baixo);
// espelho: a palma para a câmera (o polegar do outro lado); gira: desvio do punho (graus, + para o lado do mínimo
// na vista do dorso); polegar dobrado
function maoCima({ espelho = false, gira = 0, dobrado = false } = {}) {
  const sx = espelho ? -1 : 1, c = Math.cos(gira * RAD), s = Math.sin(gira * RAD);
  const T = p => [sx * p[0] * c - p[1] * s, sx * p[0] * s + p[1] * c];
  const palma = [[-13, 0], [-18, -40], [18, -40], [13, 0]].map(T);
  const dedos = [[[-13.5, -42], [-16, -80]], [[-4.5, -43], [-4.5, -86]], [[4.5, -42], [7, -81]], [[13.5, -39], [18, -69]]].map(l => l.map(T));
  const pol = (dobrado ? [[-11, -8], [-16, -28], [-3, -33], [8, -29]] : [[-11, -8], [-24, -26], [-31, -40], [-35, -52]]).map(T);
  return { palma, dedos, pol };
}
function figuraMao(movId, rotulo) {
  const M = MAO[movId], partes = [];
  const grosso = (pts, cls) => linha(pts, `${cls} grosso`);
  if (M.cam === "lado") {
    const W = [150, 96];
    partes.push(rect(14, 100, 136, 9), rect(28, 109, 7, 60), rect(128, 109, 7, 60));   // a mesa
    partes.push(grosso([[24, 96], W], "corpo"));   // o antebraço apoiado
    const A = maoLado(W, M.ini.th, M.ini.d), B = maoLado(W, M.fim.th, M.fim.d);
    partes.push(grosso(A.slice(0, 2), "corpo"), linha(A.slice(1), "corpo"));
    if (M.dedos) partes.push(tracejado(B.slice(1)));   // só os dedos se movem
    else partes.push(grosso(B.slice(0, 2), "halo"), linha(B.slice(1), "halo"), grosso(B.slice(0, 2), "mov"), linha(B.slice(1), "mov"));
    if (M.dedos) partes.push(arco(A[1], [A[2][0] - A[1][0], A[2][1] - A[1][1]], [B[2][0] - B[1][0], B[2][1] - B[1][1]], 13));
    else partes.push(arco(W, [A[1][0] - W[0], A[1][1] - W[1]], [B[1][0] - W[0], B[1][1] - W[1]], 24));
    const vb = M.dedos ? "118 52 140 89" : "62 34 206 130";   // ampliada na mão (a mão fechada ainda mais)
    return `<svg class="fig-adm-svg paisagem" viewBox="0 0 280 180" ${aria(rotulo)} xmlns="http://www.w3.org/2000/svg">${moldura(280, 180)}<svg x="4" y="4" width="272" height="172" viewBox="${vb}">${partes.join("")}</svg></svg>`;
  }
  // do alto: a mesa, o antebraço e a mão
  const W = [85, 168], em = p => [W[0] + p[0], W[1] + p[1]];
  partes.push(linha([[72, 250], [72, 168]], "corpo"), linha([[98, 250], [98, 168]], "corpo"));
  const desenha = (H, cls) => {
    const pal = [...H.palma, H.palma[0]].map(em);
    if (cls === "corpo") partes.push(`<polygon class="corpo palma" points="${H.palma.map(em).map(p => `${n1(p[0])},${n1(p[1])}`).join(" ")}"/>`);
    else partes.push(linha(pal, "halo"), linha(pal, "mov"));
    for (const d of H.dedos) partes.push(cls === "corpo" ? linha(d.map(em), "corpo") : tracejado(d.map(em)));
    partes.push(cls === "corpo" ? linha(H.pol.map(em), "corpo") : tracejado(H.pol.map(em)));
  };
  if (M.polegar) {
    const A = maoCima({ espelho: true }), B = maoCima({ espelho: true, dobrado: true });
    desenha(A, "corpo");
    partes.push(tracejado(B.pol.map(em)));
    const c = em(B.pol[1]), a = [A.pol[2][0] - A.pol[1][0], A.pol[2][1] - A.pol[1][1]], b = [B.pol[2][0] - B.pol[1][0], B.pol[2][1] - B.pol[1][1]];
    partes.push(arco(c, a, b, 13));
  } else {
    const A = maoCima(), B = maoCima({ gira: M.fim });
    desenha(A, "corpo"); desenha(B, "mov");
    partes.push(arco(W, [0, -1], [Math.sin(M.fim * RAD), -Math.cos(M.fim * RAD)], 98));
  }
  const vb = M.polegar ? "34 62 102 152" : "22 50 126 188";   // ampliada na mão
  // a mesa vista do alto, por baixo da mão (fora do zoom, para a moldura do celular continuar à vista)
  return `<svg class="fig-adm-svg retrato" viewBox="0 0 170 250" ${aria(rotulo)} xmlns="http://www.w3.org/2000/svg">${moldura(170, 250)}<rect class="apoio cl" x="14" y="22" width="142" height="214" rx="6"/><svg x="4" y="4" width="162" height="242" viewBox="${vb}">${partes.join("")}</svg></svg>`;
}

// o que a câmera vê, em palavras curtas (legenda da figura)
export const LEGENDA_CAM = { lado: "Câmera de lado", frente: "Câmera de frente (ou de costas)", cima: "Câmera no alto, olhando para baixo", pes: "Câmera nos pés da maca" };
