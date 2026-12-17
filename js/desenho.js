// Desenho do esqueleto sobre o vídeo (ao vivo, replay e quadros do laudo) e anonimização do rosto.
import { CONEXOES } from "./motor/pose.js";
import { CONEXOES_MAO } from "./motor/mao.js";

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
export async function capturarQuadro(v, pts, { wPts = v?.videoWidth, hPts = null, largura = 720, rosto = false, rotulosItens = null, gonio = null, mao = null } = {}) {
  const w = v ? v.videoWidth : wPts, h = v ? v.videoHeight : (hPts || wPts);
  const e = Math.min(1, largura / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * e); c.height = Math.round(h * e);
  const ctx = c.getContext("2d");
  if (v) ctx.drawImage(v, 0, 0, c.width, c.height);
  else {
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, "#33452f"); g.addColorStop(1, "#1c261b");
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  }
  const esc = c.width / wPts;
  if (pts) {
    if (mao) esqueletoMao(ctx, pts, { esc, lado: mao.lado, destaque: mao.destaque, espessura: Math.max(2, Math.round(c.width / 200)) });
    else {
      if (rosto) borrarRosto(ctx, pts, { esc });
      esqueleto(ctx, pts, { esc, espessura: Math.max(3, Math.round(c.width / 130)) });
    }
    const ocupados = gonio ? goniometro(ctx, gonio, { esc }) : [];
    if (rotulosItens) rotulos(ctx, pts, rotulosItens, { esc, evitar: ocupados });
  }
  return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", 0.85));
}
