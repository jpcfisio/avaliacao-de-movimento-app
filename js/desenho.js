// Desenho do esqueleto sobre o vídeo (ao vivo, replay e quadros do laudo) e anonimização do rosto.
import { CONEXOES } from "./motor/pose.js";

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

// pixels do canvas por pixel da tela (o canvas é mostrado com object-fit: contain)
export const pxTela = cv => Math.max(cv.width / Math.max(1, cv.clientWidth || cv.width), cv.height / Math.max(1, cv.clientHeight || cv.height));

// rótulo de um ângulo perto da articulação: [{ponto | x, y, texto, status | cor, lado}]
// lado "D" à esquerda do ponto, "E" à direita, "C" centrado acima; rótulos que se cruzariam descem ou sobem
const COR_ST = { ok: "#3E9A45", atencao: "#C98A00", alterado: "#D23B3B", info: "#283727" };
export const COR_ROTULO = { D: "#1c64b8", E: "#b8431b", C: "#283727" };
export function rotulos(ctx, pts, itens, { esc = 1, dx = 0, dy = 0, espelhado = false, fonte = null } = {}) {
  const W = ctx.canvas.width;
  const fs = fonte || Math.max(13, Math.round(W / 55));
  const postos = [];
  const cruza = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  ctx.save();
  ctx.font = `600 ${fs}px Archivo, system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  for (const it of itens) {
    const x0 = (it.x ?? (pts ? pts[2 * it.ponto] : NaN)) * esc + dx, y0 = (it.y ?? (pts ? pts[2 * it.ponto + 1] : NaN)) * esc + dy;
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue;
    const tw = ctx.measureText(it.texto).width, pad = fs * 0.35, w = tw + 2 * pad, h = fs * 1.5;
    let x = it.lado === "C" ? x0 - w / 2 : x0 + (it.lado === "E" ? fs * 0.9 : -fs * 0.9 - w);
    let y = it.lado === "C" ? y0 - fs * 1.3 : y0;
    for (const k of [0, 1, -1, 2, -2, 3]) {
      const cx = { x, y: y + k * h * 1.08 - h / 2, w, h };
      if (!postos.some(b => cruza(cx, b))) { y = cx.y + h / 2; break; }
    }
    postos.push({ x, y: y - h / 2, w, h });
    ctx.save();
    if (espelhado) {   // o canvas é espelhado pelo CSS: desespelha o texto
      ctx.translate(2 * x + w, 0); ctx.scale(-1, 1);
    }
    ctx.fillStyle = it.cor || COR_ST[it.status] || COR_ST.info;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y - h / 2, w, h, fs * 0.4); else ctx.rect(x, y - h / 2, w, h);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(it.texto, x + pad, y + 1);
    ctx.restore();
  }
  ctx.restore();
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
export async function capturarQuadro(v, pts, { wPts = v.videoWidth, largura = 720, rosto = false, rotulosItens = null } = {}) {
  const w = v.videoWidth, h = v.videoHeight;
  const e = Math.min(1, largura / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * e); c.height = Math.round(h * e);
  const ctx = c.getContext("2d");
  ctx.drawImage(v, 0, 0, c.width, c.height);
  const esc = c.width / wPts;
  if (pts) {
    if (rosto) borrarRosto(ctx, pts, { esc });
    esqueleto(ctx, pts, { esc, espessura: Math.max(3, Math.round(c.width / 130)) });
    if (rotulosItens) rotulos(ctx, pts, rotulosItens, { esc });
  }
  return new Promise(ok => c.toBlob(b => ok(b), "image/jpeg", 0.85));
}
