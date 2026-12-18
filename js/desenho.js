// Desenho do esqueleto sobre o vídeo (ao vivo, replay e quadros do laudo) e anonimização do rosto.
import { CONEXOES, LADO, OUTRO } from "./motor/pose.js";
import { CONEXOES_MAO } from "./motor/mao.js";
import { MARCADORES, SEGMENTOS, vistaMarcadores } from "./motor/ciclo.js";

export const COR_LADO = { D: "#257de0", E: "#EC5A2B", C: "#F4F0E6" };
const ESQ = new Set([1, 2, 3, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]);
const DIR = new Set([4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);
const ladoDe = (i, j) => (ESQ.has(i) && ESQ.has(j) ? "E" : (DIR.has(i) && DIR.has(j) ? "D" : "C"));
const PONTOS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

// pts: 66 números em pixels da imagem de origem (x, y por ponto); esc: fator até o canvas
export function esqueleto(ctx, pts, { esc = 1, dx = 0, dy = 0, vis = null, espessura = null, alfa = 1 } = {}) {
  if (!pts) return;
  const W = ctx.canvas.width;
  const lw = espessura || Math.max(2, Math.round(W / 300));
  const P = i => [pts[2 * i] * esc + dx, pts[2 * i + 1] * esc + dy];
  const ok = i => Number.isFinite(pts[2 * i]) && (!vis || vis[i] > 0.2);
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.lineCap = "round";
  for (const [i, j] of CONEXOES) {
    if (!ok(i) || !ok(j)) continue;
    const [x1, y1] = P(i), [x2, y2] = P(j);
    ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = lw + 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = COR_LADO[ladoDe(i, j)]; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  const r = lw * 1.25;
  for (const i of PONTOS) {
    if (!ok(i)) continue;
    const [x, y] = P(i);
    ctx.fillStyle = COR_LADO[ESQ.has(i) ? "E" : "D"];
    ctx.strokeStyle = "#111"; ctx.lineWidth = Math.max(1, lw / 2);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// esqueleto da mão: pts com 42 números (x, y dos 21 pontos) em pixels da imagem de origem. Os ossos dos dedos na cor
// do lado da mão (como no corpo), a palma em creme; destaque: pontos do dedo escolhido, com os ossos mais grossos
const PALMA = new Set(["0-1", "0-5", "0-17", "5-9", "9-13", "13-17"]);
export function esqueletoMao(ctx, pts, { esc = 1, dx = 0, dy = 0, lado = "D", espessura = null, alfa = 1, destaque = null } = {}) {
  if (!pts || !Number.isFinite(pts[0])) return;
  const W = ctx.canvas.width;
  const lw = espessura || Math.max(2, Math.round(W / 320));
  const P = i => [pts[2 * i] * esc + dx, pts[2 * i + 1] * esc + dy];
  const dest = destaque ? new Set(destaque) : null;
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.lineCap = "round";
  for (const [i, j] of CONEXOES_MAO) {
    const [x1, y1] = P(i), [x2, y2] = P(j);
    if (!Number.isFinite(x1) || !Number.isFinite(x2)) continue;
    const forte = dest && dest.has(i) && dest.has(j), lg = forte ? lw * 1.6 : lw;
    ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = lg + 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = PALMA.has(`${i}-${j}`) ? COR_LADO.C : (forte ? COR_GONIO : COR_LADO[lado] || COR_LADO.D);
    ctx.lineWidth = lg;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  const r = lw * 1.1;
  for (let i = 0; i < 21; i++) {
    const [x, y] = P(i);
    if (!Number.isFinite(x)) continue;
    ctx.fillStyle = dest && dest.has(i) ? COR_GONIO : (COR_LADO[lado] || COR_LADO.D);
    ctx.strokeStyle = "#111"; ctx.lineWidth = Math.max(1, lw / 2);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
// goniômetro do punho no formato do goniometro(): eixo no punho, braço fixo na direção do antebraço (o contrário do
// eixo da mão na posição neutra), a linha do zero tracejada e o braço móvel até o meio das MCF. zero: eixo neutro
// na imagem (unitário)
// eixo "flex" ou "dev": o valor no vídeo vai com o sentido ("25° ulnar"), em vez do sinal
const SENTIDO_PUNHO = { flex: ["flexão", "extensão"], dev: ["radial", "ulnar"] };
export function gonioPunho(pts, zero, valor, eixo = null) {
  if (!pts || !zero || !Number.isFinite(pts[0]) || !Number.isFinite(valor)) return null;
  const E = [pts[0], pts[1]], D = [(pts[10] + pts[18] + pts[26] + pts[34]) / 4, (pts[11] + pts[19] + pts[27] + pts[35]) / 4];
  const lb = Math.hypot(D[0] - E[0], D[1] - E[1]);
  if (!(lb > 0)) return null;
  const g = Math.round(Math.abs(valor)), s = SENTIDO_PUNHO[eixo];
  const texto = s ? (g === 0 ? "0°" : `${g}° ${valor > 0 ? s[0] : s[1]}`) : null;
  return { prox: [E[0] - zero[0] * lb, E[1] - zero[1] * lb], eixo: E, dist: D, zero, valor, texto, nomes: ["antebraço", "punho", "mão"] };
}

// pixels do canvas por pixel da tela (o canvas é mostrado com object-fit: contain)
export const pxTela = cv => Math.max(cv.width / Math.max(1, cv.clientWidth || cv.width), cv.height / Math.max(1, cv.clientHeight || cv.height));

// rótulo de um ângulo perto da articulação: [{ponto | x, y, texto, status | cor, lado}]
// lado "D" à esquerda do ponto, "E" à direita, "C" centrado acima; rótulos que se cruzariam descem ou sobem
const COR_ST = { ok: "#3E9A45", atencao: "#C98A00", alterado: "#D23B3B", info: "#283727" };
export const COR_ROTULO = { D: "#1c64b8", E: "#b8431b", C: "#283727" };
// evitar: retângulos já ocupados no canvas (como as pílulas do goniômetro), que os rótulos contornam
export function rotulos(ctx, pts, itens, { esc = 1, dx = 0, dy = 0, espelhado = false, fonte = null, evitar = null } = {}) {
  const W = ctx.canvas.width;
  const fs = fonte || Math.max(13, Math.round(W / 55));
  const postos = Array.isArray(evitar) ? evitar.filter(Boolean).map(b => ({ ...b })) : [];
  const cruza = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const escuro = new Set([COR_ROTULO.C, COR_ST.info]);
  ctx.save();
  ctx.font = `600 ${fs}px Archivo, system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  for (const it of itens) {
    const x0 = (it.x ?? (pts ? pts[2 * it.ponto] : NaN)) * esc + dx, y0 = (it.y ?? (pts ? pts[2 * it.ponto + 1] : NaN)) * esc + dy;
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue;
    const tw = ctx.measureText(it.texto).width, pad = fs * 0.35, w = tw + 2 * pad, h = fs * 1.5;
    let x = it.lado === "C" ? x0 - w / 2 : x0 + (it.lado === "E" ? fs * 0.9 : -fs * 0.9 - w);
    let y = it.lado === "C" ? y0 - fs * 1.3 : y0;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const cx = { x, y: y + k * h * 1.08 - h / 2, w, h };
      if (!postos.some(b => cruza(cx, b))) { y = cx.y + h / 2; break; }
    }
    postos.push({ x, y: y - h / 2, w, h });
    ctx.save();
    if (espelhado) {   // o canvas é espelhado pelo CSS: desespelha o texto
      ctx.translate(2 * x + w, 0); ctx.scale(-1, 1);
    }
    const fundo = it.cor || COR_ST[it.status] || COR_ST.info;
    ctx.fillStyle = fundo;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y - h / 2, w, h, fs * 0.4); else ctx.rect(x, y - h / 2, w, h);
    ctx.fill();
    if (escuro.has(fundo)) { ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = Math.max(1, fs * 0.08); ctx.stroke(); }   // visível também sobre fundo escuro
    ctx.fillStyle = "#fff";
    ctx.fillText(it.texto, x + pad, y + 1);
    ctx.restore();
  }
  ctx.restore();
  return postos;
}

// goniômetro sobre a articulação, como o clínico posiciona o instrumento: eixo no ponto anatômico, braço fixo
// no segmento de referência (com a linha do zero tracejada), braço móvel no segmento que se move, o arco do
// ângulo com o valor e os nomes dos pontos. g: {prox, eixo, dist, zero, nomes, valor} (prox nulo: o braço fixo
// segue a direção do zero, como a vertical ou a frente do corpo)
export const COR_GONIO = "#FFD23F";
// retângulo que a pílula ocuparia no canvas (o mesmo com o canvas espelhado)
function caixaPilula(ctx, texto, x, y, { fs, peso = 600, centro = true } = {}) {
  ctx.font = `${peso} ${fs}px Archivo, system-ui, sans-serif`;
  const w = ctx.measureText(texto).width + 0.7 * fs, h = fs * 1.45;
  return { x: centro ? x - w / 2 : x, y: y - h / 2, w, h };
}
const cruzam = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// pílula de texto; devolve o retângulo que ocupa
function pilula(ctx, texto, x, y, { fs, fundo = "rgba(20,28,19,.82)", cor = "#fff", espelhado = false, peso = 600, centro = true, borda = null } = {}) {
  const { x: x0, y: y0, w, h } = caixaPilula(ctx, texto, x, y, { fs, peso, centro }), pad = fs * 0.35;
  ctx.save();
  if (espelhado) { ctx.translate(2 * x0 + w, 0); ctx.scale(-1, 1); }
  ctx.fillStyle = fundo;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, fs * 0.4); else ctx.rect(x0, y0, w, h);
  ctx.fill();
  if (borda) { ctx.strokeStyle = borda; ctx.lineWidth = Math.max(1.5, fs * 0.12); ctx.stroke(); }
  ctx.fillStyle = cor; ctx.textBaseline = "middle";
  ctx.fillText(texto, x0 + pad, y + 1);
  ctx.restore();
  return { x: x0, y: y0, w, h };
}
// devolve os retângulos das pílulas (valor e nomes), para os rótulos das outras articulações os evitarem
export function goniometro(ctx, g, { esc = 1, dx = 0, dy = 0, espelhado = false, fonte = null, nomes = true, texto = null } = {}) {
  if (!g || !Number.isFinite(g.valor)) return [];
  const W = ctx.canvas.width;
  const fs = fonte || Math.max(13, Math.round(W / 55));
  const P = a => [a[0] * esc + dx, a[1] * esc + dy];
  const E = P(g.eixo), D = P(g.dist);
  const lb = Math.hypot(D[0] - E[0], D[1] - E[1]);
  if (!(lb > 4) || !Number.isFinite(g.zero?.[0])) return [];
  const F = g.prox ? P(g.prox) : [E[0] + g.zero[0] * lb, E[1] + g.zero[1] * lb];
  const lw = Math.max(2, Math.round(W / 330));
  ctx.save();
  ctx.lineCap = "round";
  const linha = (a, b, { larg = lw, tracejado = false } = {}) => {
    ctx.setLineDash(tracejado ? [larg * 2.5, larg * 2] : []);
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = larg + 3;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.strokeStyle = COR_GONIO; ctx.lineWidth = larg;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  };
  linha(E, F);
  if (g.prox) linha(E, [E[0] + g.zero[0] * lb * 0.75, E[1] + g.zero[1] * lb * 0.75], { tracejado: true });
  linha(E, D, { larg: lw * 1.5 });
  ctx.setLineDash([]);
  // arco do zero até o braço móvel
  const a0 = Math.atan2(g.zero[1], g.zero[0]), a1 = Math.atan2(D[1] - E[1], D[0] - E[0]);
  let da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  if (Math.abs(g.valor) > 180.5 && Math.abs(da) < Math.PI) da = (da > 0 ? 1 : -1) * (2 * Math.PI - Math.abs(da)) * -1;   // além de 180° (abdução acima da cabeça)
  const R = Math.max(fs * 1.6, Math.min(lb * 0.42, fs * 5));
  ctx.beginPath(); ctx.moveTo(E[0], E[1]); ctx.arc(E[0], E[1], R, a0, a0 + da, da < 0); ctx.closePath();
  ctx.fillStyle = "rgba(255,210,63,.32)"; ctx.fill();
  ctx.strokeStyle = COR_GONIO; ctx.lineWidth = Math.max(1.5, lw * 0.8); ctx.stroke();
  // pontos anatômicos
  const ponto = q => { ctx.beginPath(); ctx.arc(q[0], q[1], lw * 1.9, 0, 2 * Math.PI); ctx.fillStyle = COR_GONIO; ctx.fill(); ctx.strokeStyle = "#111"; ctx.lineWidth = Math.max(1, lw / 2); ctx.stroke(); };
  ponto(E); ponto(D); if (g.prox) ponto(F);
  // valor no meio do arco, por fora
  // (borda amarela: o valor se destaca também sobre fundo escuro, como no replay só com o esqueleto)
  // com o arco pequeno (perto do zero), o meio do arco cai sobre os braços: o valor vai de lado, para cima na tela
  const am = a0 + da / 2, ocupados = [];
  let ax = Math.cos(am), ay = Math.sin(am), rv = R + fs * 1.5;
  if (Math.abs(da) < 0.45) { ax = Math.sin(am); ay = -Math.cos(am); if (ay > 0) { ax = -ax; ay = -ay; } rv = fs * 2.2; }
  ocupados.push(pilula(ctx, texto || g.texto || `${Math.round(g.valor)}°`, E[0] + ax * rv, E[1] + ay * rv, { fs: Math.round(fs * 1.25), fundo: "#283727", espelhado, peso: 700, borda: COR_GONIO }));
  // nomes só quando os braços na tela são longos o bastante para eles (na imagem pequena, cobririam os braços)
  const fn = Math.max(11, Math.round(fs * 0.72));
  if (nomes && g.nomes && Math.min(lb, Math.hypot(F[0] - E[0], F[1] - E[1])) >= fn * 6) {
    const fora = (q, base, k) => { const vx = q[0] - base[0], vy = q[1] - base[1], n = Math.hypot(vx, vy) || 1; return [q[0] + vx / n * k, q[1] + vy / n * k]; };
    // cada nome no seu ponto; se cruzaria o valor ou outro nome, sobe ou desce um pouco; sem lugar (imagem
    // pequena, segmentos curtos), fica de fora: o valor importa mais
    const nome = (txt, q) => {
      for (const k of [0, -1, 1, -2, 2]) {
        const y = q[1] + k * fn * 1.6, cx = caixaPilula(ctx, txt, q[0], y, { fs: fn });
        if (!ocupados.some(b => cruzam(cx, b))) { ocupados.push(pilula(ctx, txt, q[0], y, { fs: fn, espelhado })); return; }
      }
    };
    const [nf, ne, nd] = g.nomes;
    if (nd) nome(nd, fora(D, E, fn * 1.6));
    if (nf) nome(nf, fora(F, E, fn * 1.6));
    if (ne) nome(ne, [E[0] - ax * (fn * 2.2), E[1] - ay * (fn * 2.2)]);
  }
  ctx.restore();
  return ocupados;
}

// pixeliza o rosto (nariz, olhos e orelhas) a partir do que já está desenhado no canvas
let mini = null;
export function borrarRosto(ctx, pts, { esc = 1, dx = 0, dy = 0 } = {}) {
  if (!pts) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
  for (let i = 0; i <= 10; i++) {
    const x = pts[2 * i] * esc + dx, y = pts[2 * i + 1] * esc + dy;
    if (!Number.isFinite(x)) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++;
  }
  if (n < 3) return;
  const lo = Math.hypot(pts[22] - pts[24], pts[23] - pts[25]) * esc || (x1 - x0) * 2;
  const r = Math.max(x1 - x0, y1 - y0, lo * 0.55) * 0.95;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const sx = cx - r, sy = cy - r * 1.15, sw = 2 * r, sh = 2.3 * r;
  if (!mini) mini = document.createElement("canvas");
  mini.width = 10; mini.height = 12;
  const m = mini.getContext("2d");
  try { m.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, 10, 12); } catch { return; }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 1.15, 0, 0, 2 * Math.PI);
  ctx.clip();
  ctx.drawImage(mini, 0, 0, 10, 12, sx, sy, sw, sh);
  ctx.restore();
}

// quadro do vídeo com o esqueleto, como imagem JPEG (para o laudo)
// wPts: largura do espaço dos pontos (a imagem processada na análise)
// mao: {lado, destaque} para desenhar o esqueleto da mão (pts com 42 números) no lugar do corpo
// v nulo (sem vídeo): só o esqueleto, sobre fundo escuro do tamanho wPts × hPts
// esqueletoAlfa: esqueleto mais claro (por baixo dos marcadores); extra(ctx, esc): desenho por cima do esqueleto, que
// devolve os retângulos que ocupou (os rótulos os evitam); qualidade: do JPEG
// recorte: {x, y, w, h} nas unidades dos pontos (pode passar da borda do vídeo: o que fica fora sai escuro); sem ele, o
// quadro inteiro. extra(ctx, esc, dx, dy) desenha por cima e devolve os retângulos ocupados.
export async function capturarQuadro(v, pts, { wPts = v?.videoWidth, hPts = null, largura = 720, rosto = false, rotulosItens = null, gonio = null, mao = null,
  esqueletoAlfa = 1, extra = null, qualidade = 0.85, recorte = null } = {}) {
  const w = v ? v.videoWidth : wPts, h = v ? v.videoHeight : (hPts || wPts);
  const kv = w / wPts;   // pixels do vídeo por unidade dos pontos
  const c = document.createElement("canvas");
  let esc, dx = 0, dy = 0;
  if (recorte) {
    // no máximo 2 pixels da imagem por pixel do vídeo (vídeo pequeno não vira borrão)
    esc = Math.min(largura / Math.max(recorte.w, recorte.h), 2 * kv);
    c.width = Math.round(recorte.w * esc); c.height = Math.round(recorte.h * esc);
    dx = -recorte.x * esc; dy = -recorte.y * esc;
  } else {
    const e = Math.min(1, largura / Math.max(w, h));
    c.width = Math.round(w * e); c.height = Math.round(h * e);
    esc = c.width / wPts;
  }
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, "#33452f"); g.addColorStop(1, "#1c261b");
  ctx.fillStyle = v ? "#151b14" : g; ctx.fillRect(0, 0, c.width, c.height);
  if (v) ctx.drawImage(v, 0, 0, w, h, dx, dy, w / kv * esc, h / kv * esc);
  if (pts) {
    if (mao) esqueletoMao(ctx, pts, { esc, dx, dy, lado: mao.lado, destaque: mao.destaque, espessura: Math.max(2, Math.round(c.width / 200)) });
    else {
      if (rosto) borrarRosto(ctx, pts, { esc, dx, dy });
      esqueleto(ctx, pts, { esc, dx, dy, espessura: Math.max(3, Math.round(c.width / 130)), alfa: esqueletoAlfa });
    }
    let ocupados = gonio ? goniometro(ctx, gonio, { esc, dx, dy }) : [];
    if (extra) ocupados = ocupados.concat(extra(ctx, esc, dx, dy) || []);
    if (rotulosItens) rotulos(ctx, pts, rotulosItens, { esc, dx, dy, evitar: ocupados });
  }
  return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", qualidade));
}
// recortes quadrados em volta do corpo para as imagens do ciclo: o mesmo tamanho em todos os quadros (o maior que algum
// precisa), com espaço dos lados para os nomes e os ângulos e embaixo para a cota do calcanhar; centrado no corpo de cada
// quadro (perto da borda do vídeo, o recorte passa dela). lista: pontos (33 × [x, y]) de cada quadro. Margens em fração
// da altura do corpo.
export function recortesCorpo(lista, { lados = 0.42, cima = 0.12, baixo = 0.16 } = {}) {
  const caixas = lista.map(pts => {
    if (!pts) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
    for (let k = 0; k < 33; k++) {
      const x = pts[2 * k], y = pts[2 * k + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++;
    }
    return n >= 8 && y1 > y0 ? { x0, x1, y0, y1 } : null;
  });
  const ok = caixas.filter(Boolean);
  if (!ok.length) return lista.map(() => null);
  const alts = ok.map(c => c.y1 - c.y0).sort((a, b) => a - b), alt = alts[Math.floor(alts.length / 2)];
  const lado = Math.max(...ok.map(c => Math.max(c.x1 - c.x0 + 2 * lados * alt, c.y1 - c.y0 + (cima + baixo) * alt)));
  return caixas.map(c => c && { x: (c.x0 + c.x1) / 2 - lado / 2, y: (c.y0 - cima * alt + c.y1 + baixo * alt) / 2 - lado / 2, w: lado, h: lado });
}

// ------------------------------------------------------------------ marcha e corrida
// linha branca com contorno escuro (segmento entre marcadores)
function traco(ctx, a, b, larg, alfa = 1, cor = "#fff") {
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = larg + 2.5;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.strokeStyle = cor; ctx.lineWidth = larg;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.restore();
}
// marcador como os refletivos da análise 2D: bolinha branca com brilho, aro na cor do lado e borda escura
function bola(ctx, x, y, r, cor, alfa = 1) {
  ctx.save();
  ctx.globalAlpha = alfa;
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#c9cfd2");
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.34); ctx.strokeStyle = cor; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r + ctx.lineWidth / 2 + 0.5, 0, 2 * Math.PI); ctx.lineWidth = 1; ctx.strokeStyle = "#111"; ctx.stroke();
  ctx.restore();
}
// marcadores biomecânicos (acrômio, trocânter, epicôndilo lateral, maléolo lateral, calcâneo, antepé na vista lateral;
// quadril, joelho, tornozelo e calcâneo dos dois lados na vista de frente ou de costas) com os segmentos entre eles.
// Na vista lateral o lado longe da câmera fica menor e mais claro. nomes: o nome de cada marcador do lado perto
// (atrás do corpo, pelo sentido da marcha). Devolve os retângulos dos nomes.
export function marcadores(ctx, pts, { esc = 1, dx = 0, dy = 0, vista = "sagital", perto = null, nomes = false, direcao = 1, espelhado = false,
  fonte = null, raio = null, alfa = 1 } = {}) {
  if (!pts) return [];
  const W = ctx.canvas.width, V = vistaMarcadores(vista);
  const r0 = raio || Math.max(3.5, W / 150), lw = Math.max(1.5, r0 * 0.5);
  const P = i => [pts[2 * i] * esc + dx, pts[2 * i + 1] * esc + dy];
  const ok = i => Number.isFinite(pts[2 * i]) && Number.isFinite(pts[2 * i + 1]);
  const lateral = V === "sagital" && (perto === "E" || perto === "D");
  const lados = lateral ? [OUTRO[perto], perto] : ["E", "D"];
  if (V === "frontal") for (const [i, j] of [[23, 24], [11, 12]]) if (ok(i) && ok(j)) traco(ctx, P(i), P(j), lw, alfa * 0.9);
  for (const l of lados) {
    const forte = !lateral || l === perto, a = alfa * (forte ? 1 : 0.72);
    const ix = {};
    for (const m of MARCADORES[V]) ix[m.id] = LADO[l][m.ponto];
    for (const [s1, s2] of SEGMENTOS[V]) { const i = ix[s1], j = ix[s2]; if (ok(i) && ok(j)) traco(ctx, P(i), P(j), forte ? lw : lw * 0.8, a); }
    for (const m of MARCADORES[V]) { const i = ix[m.id]; if (ok(i)) { const [x, y] = P(i); bola(ctx, x, y, forte ? r0 : r0 * 0.78, COR_LADO[l], a); } }
  }
  if (!nomes) return [];
  // de frente ou de costas: os nomes do lado que está à esquerda na imagem, para fora do corpo. De lado, atrás do corpo,
  // menos o do antepé, que vai à frente da ponta do pé (atrás, ficaria em cima do pé)
  let l = perto, ladoTxt = direcao > 0 ? "D" : "E", frenteTxt = direcao > 0 ? "E" : "D";
  if (!lateral) { l = pts[2 * 23] <= pts[2 * 24] ? "E" : "D"; ladoTxt = frenteTxt = "D"; }
  const itens = MARCADORES[V].map(m => ({ ponto: LADO[l][m.ponto], texto: m.curto, lado: m.id === "antepe" ? frenteTxt : ladoTxt, cor: COR_ROTULO.C }));
  return rotulos(ctx, pts, itens, { esc, dx, dy, espelhado, fonte: fonte || Math.max(11, Math.round(W / 62)) });
}
// centro de massa: o símbolo clássico (círculo com dois quadrantes pretos); rastro: posições anteriores em pixels da
// imagem (a mais antiga primeiro), mais claras quanto mais antigas. Devolve o retângulo ocupado.
export function simboloCM(ctx, cm, { esc = 1, dx = 0, dy = 0, raio = null, rastro = null, rotulo = null, fonte = null, espelhado = false } = {}) {
  if (!cm || !Number.isFinite(cm[0]) || !Number.isFinite(cm[1])) return null;
  const W = ctx.canvas.width, r = raio || Math.max(6, W / 75);
  const x = cm[0] * esc + dx, y = cm[1] * esc + dy;
  ctx.save();
  if (rastro && rastro.length > 1) {
    ctx.lineCap = "round"; ctx.lineWidth = Math.max(2, r * 0.32);
    for (let k = 1; k < rastro.length; k++) {
      const a = rastro[k - 1], b = rastro[k];
      if (!a || !b || !Number.isFinite(a[0]) || !Number.isFinite(b[0])) continue;
      ctx.globalAlpha = 0.1 + 0.75 * k / rastro.length;
      ctx.strokeStyle = COR_GONIO;
      ctx.beginPath(); ctx.moveTo(a[0] * esc + dx, a[1] * esc + dy); ctx.lineTo(b[0] * esc + dx, b[1] * esc + dy); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 2 * Math.PI); ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.fillStyle = "#111";
  for (const a0 of [Math.PI, 0]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, a0, a0 + Math.PI / 2); ctx.closePath(); ctx.fill(); }
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.strokeStyle = "#111"; ctx.lineWidth = Math.max(1.2, r * 0.16); ctx.stroke();
  ctx.restore();
  if (rotulo) return pilula(ctx, rotulo, x + r * 1.5, y, { fs: fonte || Math.max(11, Math.round(W / 62)), centro: false, espelhado });
  return { x: x - r - 2, y: y - r - 2, w: 2 * r + 4, h: 2 * r + 4 };
}
// cota horizontal (distância entre x1 e x2 na altura y, em pixels da imagem) com o valor embaixo; prumo: linha
// tracejada do ponto (px, py) até a altura y
export function cota(ctx, x1, x2, y, texto, { esc = 1, dx = 0, dy = 0, fonte = null, prumo = null, espelhado = false } = {}) {
  const W = ctx.canvas.width, fs = fonte || Math.max(12, Math.round(W / 55)), lw = Math.max(2, Math.round(W / 320));
  const X1 = x1 * esc + dx, X2 = x2 * esc + dx, Y = y * esc + dy, t = fs * 0.45;
  if (![X1, X2, Y].every(Number.isFinite)) return [];
  if (prumo && prumo.every(Number.isFinite)) {
    ctx.save(); ctx.setLineDash([lw * 3, lw * 2.5]);
    traco(ctx, [prumo[0] * esc + dx, prumo[1] * esc + dy], [prumo[0] * esc + dx, Y], lw, 0.95, COR_GONIO);
    ctx.restore();
  }
  traco(ctx, [X1, Y], [X2, Y], lw, 1, COR_GONIO);
  for (const X of [X1, X2]) traco(ctx, [X, Y - t], [X, Y + t], lw, 1, COR_GONIO);
  return [pilula(ctx, texto, (X1 + X2) / 2, Y + fs * 1.25, { fs, fundo: "#283727", borda: COR_GONIO, peso: 700, espelhado })];
}

const grau = v => (Number.isFinite(v) ? `${Math.round(v) === 0 ? 0 : Math.round(v)}°` : "—");
// quadro-chave do ciclo: marcadores, centro de massa e os ângulos do lado analisado; na corrida, no contato inicial, a
// distância do calcanhar ao centro de massa. C: resultado.ciclo; q: um de C.quadros. Devolve os retângulos ocupados.
export function desenharQuadroCiclo(ctx, pts, C, q, { esc = 1, dx = 0, dy = 0, nomes = false, angulos = true, fonte = null, espelhado = false } = {}) {
  if (!pts || !C || !q) return [];
  const tam = Math.max(ctx.canvas.width, ctx.canvas.height), fs = fonte || Math.max(12, Math.round(tam / 30));
  const raio = Math.max(4, tam / 95);
  const o = { esc, dx, dy, espelhado };
  const ocup = [];
  const l = q.lado, S = LADO[l], cor = COR_ROTULO[l] || COR_ROTULO.C;
  const meio = (i, j) => [(pts[2 * i] + pts[2 * j]) / 2, (pts[2 * i + 1] + pts[2 * j + 1]) / 2];
  let itens;
  if (C.vista === "frontal") {
    ocup.push(...marcadores(ctx, pts, { ...o, vista: "frontal", nomes, raio, fonte: Math.round(fs * 0.85) }));
    const Vv = q.valores || {}, pel = meio(23, 24), omb = meio(11, 12);
    itens = [
      Vv.cpd && { x: pel[0], y: pel[1], texto: `Pelve ${grau(Vv.cpd.valor)}`, lado: "C", cor },
      Vv.valgo && { ponto: S.joelho, texto: `Valgo ${grau(Vv.valgo.valor)}`, lado: pts[2 * S.joelho] < pel[0] ? "D" : "E", cor },
      Vv.tronco_lateral && { x: omb[0], y: omb[1], texto: `Tronco ${grau(Vv.tronco_lateral.valor)}`, lado: "C", cor },
    ].filter(Boolean);
  } else {
    const d = C.direcao || 1;
    ocup.push(...marcadores(ctx, pts, { ...o, vista: "sagital", perto: l, nomes, direcao: d, raio, fonte: Math.round(fs * 0.85) }));
    if (angulos && C.modo === "corrida" && q.id === "contato" && Number.isFinite(q.calc_cm) && q.cm) {
      const yChao = Math.max(pts[2 * S.calcanhar + 1], pts[2 * S.pe + 1]) + fs * 0.4 / esc, v = Math.round(q.calc_cm);
      ocup.push(...cota(ctx, q.cm[0], pts[2 * S.calcanhar], yChao, C.unid === "cm" ? `${v} cm` : `${v}% perna`, { ...o, fonte: fs, prumo: q.cm }));
    }
    const frente = d > 0 ? "E" : "D", A = q.angulos || {};
    itens = [
      { ponto: S.quadril, texto: `Quadril ${grau(A.quadril)}`, lado: frente, cor },
      { ponto: S.joelho, texto: `Joelho ${grau(A.joelho)}`, lado: frente, cor },
      { ponto: S.tornozelo, texto: `Tornozelo ${grau(A.tornozelo)}`, lado: frente, cor },
    ];
    if (C.modo === "corrida" && q.id === "contato") itens.push({ ponto: S.calcanhar, texto: `Canela ${grau(A.perna)}`, lado: frente, cor });
  }
  const cm = simboloCM(ctx, q.cm, { ...o, raio: Math.max(7, tam / 52), rotulo: angulos ? null : "centro de massa", fonte: Math.round(fs * 0.85) });
  if (cm) ocup.push(cm);
  if (angulos) ocup.push(...rotulos(ctx, pts, itens, { ...o, fonte: fs, evitar: ocup }));
  return ocup;
}
